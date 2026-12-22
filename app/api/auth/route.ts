import { NextRequest, NextResponse } from "next/server";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq, ne, sql } from "drizzle-orm";
import { timingSafeEqual, createHash } from "node:crypto";
import { connect } from "../../../database.mjs";
import {
  openInstall,
  AuthError,
  MAX_FAILS,
  LOCK_MINUTES,
  checkPassword,
  closeSession,
  codeHash,
  currentUser,
  endSessionCookie,
  fromBody,
  guard,
  hashPassword,
  normalize,
  openSession,
  requireUser,
  savePassword,
  sessions,
  startSession,
  users,
  validEmail,
  verifyPassword,
  type Db,
} from "../../../lib/auth";

let pool: Db;
const json = NextResponse.json;
const fail = (error: string, status = 400) => json({ error }, { status });
const same = (a: string, b: string) => {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
};
const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const publicUser = (u: { email: string; name: string; role: string }) => ({
  email: u.email,
  name: u.name,
  role: u.role,
});

async function failed(db: Db, id: number) {
  const fresh = sql`case when ${users.lockedUntil} < now() then 1 else ${users.failed} + 1 end`;
  await db
    .update(users)
    .set({
      failed: fresh,
      lockedUntil: sql`case when (${fresh}) >= ${MAX_FAILS} then now() + make_interval(mins => ${LOCK_MINUTES}) else null end`,
    })
    .where(eq(users.id, id));
}
const locked = (u: { lockedUntil: Date | null }) =>
  Boolean(u.lockedUntil && u.lockedUntil.getTime() > Date.now());

export async function POST(req: NextRequest) {
  try {
    if (!guard(req)) return fail("Origem inválida.", 403);
    if (!process.env.GELIC_TEST_SOCKET && !process.env.DATABASE_URL)
      return fail("Configure DATABASE_URL no servidor.", 503);
    const db = (pool ??= drizzle(connect()));
    const op = req.nextUrl.searchParams.get("op");
    const body = await req.json().catch(() => ({}));

    if (op === "me") {
      const user = await currentUser(db, req);
      if (user) return json({ user: publicUser(user) });
      const [{ total }] = await db
        .select({ total: sql<number>`count(*)::int` })
        .from(users);
      const open = openInstall();
      return json({
        user: null,
        install: total === 0 && (open || Boolean(process.env.GELIC_SETUP_CODE)),
        ...(total === 0 && open && { open }),
      });
    }

    if (op === "login") {
      const email = normalize(body.email);
      const password = typeof body.password === "string" ? body.password : "";
      const [user] = await db.select().from(users).where(eq(users.email, email));
      const ok = await verifyPassword(
        password.slice(0, 200),
        user?.passwordHash ?? null,
      );
      if (!user || !user.active || locked(user) || !ok) {
        if (user && user.active && !locked(user)) await failed(db, user.id);
        return fail(
          "E-mail ou senha incorretos, ou acesso bloqueado por alguns minutos.",
          401,
        );
      }
      await db
        .update(users)
        .set({ failed: 0, lockedUntil: null })
        .where(eq(users.id, user.id));
      return startSession(
        json({ user: publicUser(user) }),
        await openSession(db, user.id),
      );
    }

    if (op === "logout") {
      await closeSession(db, req);
      return endSessionCookie(json({ ok: true }));
    }

    if (op === "first-access") {
      const email = normalize(body.email);
      const password = checkPassword(body.password);
      const invalid = () =>
        fail("Dados de primeiro acesso inválidos ou expirados.", 401);
      const [user] = await db.select().from(users).where(eq(users.email, email));
      if (!user || !user.active || locked(user)) return invalid();
      const valid =
        typeof body.code === "string" &&
        user.setupHash !== null &&
        user.setupExpires !== null &&
        user.setupExpires.getTime() > Date.now() &&
        same(codeHash(body.code), user.setupHash);
      if (!valid) {
        await failed(db, user.id);
        return invalid();
      }
      await savePassword(db, user.id, await hashPassword(password));
      return startSession(
        json({ user: publicUser(user) }),
        await openSession(db, user.id),
      );
    }

    if (op === "install") {
      const email = normalize(body.email);
      const name = text(body.name, 120);
      if (!openInstall()) {
        const expected = process.env.GELIC_SETUP_CODE;
        if (!expected) return fail("Instalação indisponível.", 403);
        if (typeof body.code !== "string" || !same(body.code, expected))
          return fail("Código de instalação incorreto.", 401);
      }
      if (!validEmail(email)) return fail("Informe um e-mail válido.");
      if (!name) return fail("Informe o nome.");
      const hash = await hashPassword(checkPassword(body.password));
      const created = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(7311)`);
        const [{ total }] = await tx
          .select({ total: sql<number>`count(*)::int` })
          .from(users);
        if (total > 0) return null;
        const [row] = await tx
          .insert(users)
          .values({ email, name, role: "admin", passwordHash: hash })
          .returning();
        return row;
      });
      if (!created) return fail("A instalação já foi concluída.", 403);
      return startSession(
        json({ user: publicUser(created) }),
        await openSession(db, created.id),
      );
    }

    if (op === "password") {
      const user = await requireUser(db, req);
      const next = checkPassword(body.next);
      const [row] = await db.select().from(users).where(eq(users.id, user.id));
      const ok = await verifyPassword(
        typeof body.current === "string" ? body.current.slice(0, 200) : "",
        row.passwordHash,
      );
      if (!ok) return fail("A senha atual não confere.");
      await savePassword(db, user.id, await hashPassword(next));
      const token = req.cookies.get("gelic_session")?.value;
      const keep = token
        ? createHash("sha256").update(token).digest("hex")
        : "";
      await db
        .delete(sessions)
        .where(and(eq(sessions.userId, user.id), ne(sessions.id, keep)));
      return json({ ok: true });
    }

    return fail("Ação inválida.");
  } catch (e) {
    const known = fromBody(e);
    if (known) return known;
    if ((e as { cause?: { code?: string } }).cause?.code === "23505")
      return fail("Já existe um usuário com este e-mail.", 409);
    return fail(
      "Não foi possível concluir. Verifique a conexão e a configuração do servidor.",
      500,
    );
  }
}
