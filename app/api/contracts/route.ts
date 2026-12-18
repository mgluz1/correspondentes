import { NextRequest, NextResponse } from "next/server";
import { drizzle } from "drizzle-orm/postgres-js";
import {
  pgTable,
  serial,
  text,
  date,
  integer,
  jsonb,
  numeric,
  timestamp,
} from "drizzle-orm/pg-core";
import { and, eq, sql } from "drizzle-orm";
import { connect } from "../../../database.mjs";
import { checkContract, ContractError } from "../../../lib/contracts";
import { actorOf, fromBody, guard, requireUser } from "../../../lib/auth";
import { readContracts, writeContracts } from "../../../lib/contracts-sheet";

const contracts = pgTable("gelic_contracts", {
  id: serial().primaryKey(),
  kind: text().notNull().$type<"contrato" | "aditivo" | "convenio">(),
  process: text().notNull(),
  modality: text().notNull(),
  number: text().notNull(),
  party: text().notNull(),
  object: text().notNull(),
  value: numeric({ precision: 14, scale: 2, mode: "number" }),
  valueNote: text("value_note").notNull(),
  starts: date(),
  ends: date(),
  termNote: text("term_note").notNull(),
  cnpj: text().notNull(),
  manager: text().notNull(),
  opened: date(),
  signed: date(),
  version: integer().notNull().default(1),
});
const history = pgTable("gelic_history", {
  id: serial().primaryKey(),
  actor: text(),
  action: text(),
  previous: jsonb(),
  current: jsonb("current_row"),
  at: timestamp({ withTimezone: true }),
});
const fail = (error: string, status = 400) =>
  NextResponse.json({ error }, { status });
const label = { contrato: "contrato", aditivo: "aditivo", convenio: "convênio" };
let pool: ReturnType<typeof drizzle>;

export async function POST(req: NextRequest) {
  try {
    if (!guard(req)) return fail("Origem inválida.", 403);
    if (!process.env.GELIC_TEST_SOCKET && !process.env.DATABASE_URL)
      return fail("Configure DATABASE_URL no servidor.", 503);
    const db = (pool ??= drizzle(connect()));
    const op = req.nextUrl.searchParams.get("op");
    const user = await requireUser(
      db,
      req,
      ["preview", "import", "delete"].includes(op || "") ? "admin" : undefined,
    );
    const actor = actorOf(user);
    if (op === "list" || op === "export") {
      const rows = await db.select().from(contracts).orderBy(contracts.id);
      if (op === "list") return NextResponse.json({ rows });
      return new Response(new Uint8Array(await writeContracts(rows)), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": 'attachment; filename="CONTRATOS.xlsx"',
        },
      });
    }
    if (op === "preview" || op === "import") {
      if (process.env.GELIC_IMPORT !== "enabled")
        return fail("Importação desabilitada pelo administrador.", 403);
      const form = await req.formData();
      const rows = await readContracts(form.get("file") as File);
      if (op === "preview") return NextResponse.json(rows);
      if (form.get("confirm") !== "yes") return fail("Confirme a importação.");
      const added = await db.transaction(async (tx) => {
        let count = 0;
        for (const { warnings: _, ...row } of rows) {
          const [current] = await tx
            .insert(contracts)
            .values(row)
            .onConflictDoNothing()
            .returning();
          if (current) {
            await tx.insert(history).values({ actor, action: "Importação", current });
            count++;
          }
        }
        return count;
      });
      return NextResponse.json({ added, skipped: rows.length - added });
    }
    if (op !== "save" && op !== "delete") return fail("Ação inválida.");
    const data = await req.json();
    await db.transaction(async (tx) => {
      if (op === "save" && !data.id) {
        const [current] = await tx
          .insert(contracts)
          .values(checkContract(data))
          .returning();
        await tx.insert(history).values({
          actor,
          action: "Cadastro de " + label[current.kind],
          current,
        });
        return;
      }
      const where = and(eq(contracts.id, data.id), eq(contracts.version, data.version));
      const [previous] = await tx.select().from(contracts).where(where).for("update");
      if (!previous) throw new ContractError("Registro alterado. Atualize a página.");
      if (op === "delete") {
        await tx.delete(contracts).where(where);
        await tx.insert(history).values({
          actor,
          action: "Exclusão de " + label[previous.kind],
          previous,
        });
        return;
      }
      const [current] = await tx
        .update(contracts)
        .set({ ...checkContract({ ...data, kind: previous.kind }), version: sql`version + 1` })
        .where(where)
        .returning();
      await tx.insert(history).values({
        actor,
        action: "Edição de " + label[current.kind],
        previous,
        current,
      });
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const known = fromBody(e);
    if (known) return known;
    if (e instanceof ContractError) return fail(e.message);
    if ((e as { cause?: { code?: string } }).cause?.code === "23505")
      return fail("Já existe um registro com este processo, número e parte.", 409);
    return fail(
      "Não foi possível concluir. Verifique a conexão e a configuração do servidor.",
      500,
    );
  }
}
