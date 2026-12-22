import {
  randomBytes,
  createHash,
  scrypt as scryptCb,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
} from "drizzle-orm/pg-core";
import { and, eq, gt, sql } from "drizzle-orm";

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

export const users = pgTable("gelic_users", {
  id: serial().primaryKey(),
  email: text().notNull(),
  name: text().notNull(),
  role: text().notNull().$type<Role>(),
  passwordHash: text("password_hash"),
  setupHash: text("setup_hash"),
  setupExpires: timestamp("setup_expires", { withTimezone: true }),
  active: boolean().notNull().default(true),
  failed: integer().notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  created: timestamp({ withTimezone: true }),
});
export const sessions = pgTable("gelic_sessions", {
  id: text().primaryKey(),
  userId: integer("user_id").notNull(),
  expires: timestamp({ withTimezone: true }).notNull(),
  created: timestamp({ withTimezone: true }),
});

export type Role = "admin" | "analista";
export type Db = PostgresJsDatabase<Record<string, unknown>>;
export type Account = { id: number; email: string; name: string; role: Role };

export const COOKIE = "gelic_session";
const HOURS = 12;
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
const SETUP_HOURS = 72;
const COST = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/**
 * No Preview da Vercel, que já fica atrás do login da própria Vercel, o primeiro acesso dispensa o código de
 * instalação. Em qualquer outro caso (produção, ou variável ausente) o código continua obrigatório.
 */
export const openInstall = () => process.env.VERCEL_ENV === "preview";

export class AuthError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
const sha = (value: string) => createHash("sha256").update(value).digest("hex");
export const normalize = (email: unknown) =>
  typeof email === "string" ? email.trim().toLowerCase() : "";
export const validEmail = (email: string) =>
  email.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export function checkPassword(password: unknown): string {
  if (typeof password !== "string" || password.length < 10)
    throw new AuthError("A senha precisa ter pelo menos 10 caracteres.");
  if (password.length > 128)
    throw new AuthError("A senha pode ter no máximo 128 caracteres.");
  if (/^(.)\1+$/.test(password) || /^\s+$/.test(password))
    throw new AuthError("Escolha uma senha menos previsível.");
  return password;
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 32, COST);
  return ["scrypt", COST.N, COST.r, COST.p, salt.toString("base64"), key.toString("base64")].join("$");
}
const dummy = hashPassword("senha-ficticia-para-igualar-o-tempo");
export async function verifyPassword(password: string, stored: string | null) {
  const parts = (stored ?? (await dummy)).split("$");
  const [, N, r, p, salt, key] = parts;
  const expected = Buffer.from(key, "base64");
  const actual = await scrypt(password, Buffer.from(salt, "base64"), expected.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
    maxmem: COST.maxmem,
  });
  return stored !== null && timingSafeEqual(actual, expected);
}
export function newCode() {
  const text = randomBytes(10).toString("hex").toUpperCase();
  return [text.slice(0, 5), text.slice(5, 10), text.slice(10, 15), text.slice(15, 20)].join("-");
}
export const codeHash = (code: string) =>
  sha(code.replace(/[^0-9a-z]/gi, "").toUpperCase());
export const setupExpiry = () => new Date(Date.now() + SETUP_HOURS * 3600e3);

const secure = () => !process.env.GELIC_TEST_SOCKET;
export function startSession(res: NextResponse, token: string) {
  res.cookies.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: secure(),
    path: "/",
    maxAge: HOURS * 3600,
  });
  return res;
}
export function endSessionCookie(res: NextResponse) {
  res.cookies.set(COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: secure(),
    path: "/",
    maxAge: 0,
  });
  return res;
}
export async function openSession(db: Db, userId: number) {
  const token = randomBytes(32).toString("base64url");
  await db.insert(sessions).values({
    id: sha(token),
    userId,
    expires: new Date(Date.now() + HOURS * 3600e3),
  });
  await db.delete(sessions).where(sql`${sessions.expires} < now()`);
  return token;
}
export async function closeSession(db: Db, req: NextRequest) {
  const token = req.cookies.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, sha(token)));
}
export async function currentUser(db: Db, req: NextRequest): Promise<Account | null> {
  const token = req.cookies.get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({ id: users.id, email: users.email, name: users.name, role: users.role })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sha(token)), gt(sessions.expires, sql`now()`), eq(users.active, true)));
  return row ?? null;
}
export async function requireUser(db: Db, req: NextRequest, role?: Role): Promise<Account> {
  const user = await currentUser(db, req);
  if (!user) throw new AuthError("Sessão expirada. Entre novamente.", 401);
  if (role && user.role !== role)
    throw new AuthError("Seu perfil não tem permissão para esta ação.", 403);
  return user;
}
export const actorOf = (user: Account) => `${user.name} (${user.email})`;
export function guard(req: NextRequest) {
  const origin = req.headers.get("origin");
  return (
    req.headers.get("x-gelic") === "1" &&
    (!origin || new URL(origin).host === req.headers.get("host"))
  );
}
export function fromBody(error: unknown) {
  return error instanceof AuthError
    ? NextResponse.json({ error: error.message }, { status: error.status })
    : null;
}
export async function savePassword(db: Db, userId: number, passwordHash: string) {
  await db
    .update(users)
    .set({ passwordHash, setupHash: null, setupExpires: null, failed: 0, lockedUntil: null })
    .where(eq(users.id, userId));
}
export { LOCK_MINUTES, MAX_FAILS };
