import { NextRequest, NextResponse } from "next/server";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { pgTable, serial, text, jsonb, timestamp } from "drizzle-orm/pg-core";
import { connect } from "../../../database.mjs";
import {
  AuthError,
  actorOf,
  codeHash,
  fromBody,
  guard,
  newCode,
  normalize,
  requireUser,
  sessions,
  setupExpiry,
  users,
  validEmail,
  type Db,
  type Role,
} from "../../../lib/auth";

const history = pgTable("gelic_history", {
  id: serial().primaryKey(),
  actor: text(),
  action: text(),
  previous: jsonb(),
  current: jsonb("current_row"),
  at: timestamp({ withTimezone: true }),
});
let pool: Db;
const json = NextResponse.json;
const fail = (error: string, status = 400) => json({ error }, { status });
const roles: Role[] = ["admin", "analista"];
const summary = (u: { name: string; email: string; role: string }) => ({
  name: u.name,
  email: u.email,
  role: u.role,
});

export async function POST(req: NextRequest) {
  try {
    if (!guard(req)) return fail("Origem inválida.", 403);
    if (!process.env.GELIC_TEST_SOCKET && !process.env.DATABASE_URL)
      return fail("Configure DATABASE_URL no servidor.", 503);
    const db = (pool ??= drizzle(connect()));
    const admin = await requireUser(db, req, "admin");
    const actor = actorOf(admin);
    const op = req.nextUrl.searchParams.get("op");
    const body = await req.json().catch(() => ({}));

    if (op === "list") {
      const rows = await db.select().from(users).orderBy(users.id);
      return json({
        rows: rows.map((u) => ({
          id: u.id,
          email: u.email,
          name: u.name,
          role: u.role,
          active: u.active,
          pending: u.passwordHash === null,
          expires: u.setupExpires,
          self: u.id === admin.id,
        })),
      });
    }

    if (op === "invite") {
      const email = normalize(body.email);
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
      if (!validEmail(email)) return fail("Informe um e-mail válido.");
      if (!name) return fail("Informe o nome.");
      if (!roles.includes(body.role)) return fail("Escolha o perfil.");
      const code = newCode();
      await db.transaction(async (tx) => {
        const [current] = await tx
          .insert(users)
          .values({
            email,
            name,
            role: body.role,
            setupHash: codeHash(code),
            setupExpires: setupExpiry(),
          })
          .returning();
        await tx
          .insert(history)
          .values({ actor, action: "Convite de usuário", current: summary(current) });
      });
      return json({ code });
    }

    const id = Number(body.id);
    const [target] = Number.isInteger(id)
      ? await db.select().from(users).where(eq(users.id, id))
      : [];
    if (!target) return fail("Usuário não encontrado.", 404);
    const self = target.id === admin.id;

    if (op === "reissue") {
      if (self) return fail("Para trocar a sua senha, use Conta.");
      const code = newCode();
      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            passwordHash: null,
            setupHash: codeHash(code),
            setupExpires: setupExpiry(),
            failed: 0,
            lockedUntil: null,
          })
          .where(eq(users.id, target.id));
        await tx.delete(sessions).where(eq(sessions.userId, target.id));
        await tx.insert(history).values({
          actor,
          action: "Redefinição de acesso",
          current: summary(target),
        });
      });
      return json({ code });
    }

    if (op === "update") {
      const role: Role = roles.includes(body.role) ? body.role : target.role;
      const active = typeof body.active === "boolean" ? body.active : target.active;
      if (self && (role !== target.role || !active))
        return fail("Você não pode alterar o próprio perfil nem desativar a si mesmo.");
      await db.transaction(async (tx) => {
        const [current] = await tx
          .update(users)
          .set({ role, active })
          .where(eq(users.id, target.id))
          .returning();
        if (!active) await tx.delete(sessions).where(eq(sessions.userId, target.id));
        await tx.insert(history).values({
          actor,
          action: !active
            ? "Usuário desativado"
            : active !== target.active
              ? "Usuário reativado"
              : "Perfil alterado",
          previous: summary(target),
          current: summary(current),
        });
      });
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
