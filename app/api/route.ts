import { NextRequest, NextResponse } from "next/server";
import { drizzle } from "drizzle-orm/postgres-js";
import {
  pgTable,
  serial,
  text,
  date,
  integer,
  jsonb,
  timestamp,
} from "drizzle-orm/pg-core";
import { and, eq, desc, sql } from "drizzle-orm";
import { connect } from "../../database.mjs";
import { check, readSheet, writeSheet, InputError } from "../../lib/excel";
import { today, validCnpj, type Entry } from "../../lib/model";
import { actorOf, fromBody, guard, requireUser } from "../../lib/auth";

const records = pgTable("gelic_records", {
  id: serial().primaryKey(),
  name: text().notNull(),
  number: text().notNull(),
  entered: date().notNull(),
  done: date(),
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
const json = NextResponse.json;
type Source = { label: string; url: string; headers: Record<string, string> };
async function consult({ label, url, headers }: Source) {
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", ...headers },
      signal: AbortSignal.timeout(6000),
      redirect: "error",
      cache: "no-store",
    });
    if (res.ok) {
      const name = (await res.json()).razao_social;
      if (typeof name === "string" && name.trim())
        return { name: name.trim(), source: label };
      return { status: 404 };
    }
    return { status: res.status === 404 || res.status === 429 ? res.status : 502 };
  } catch {
    return { status: 502 };
  }
}
function open() {
  return drizzle(connect());
}
let pool: ReturnType<typeof open>;
export async function POST(req: NextRequest) {
  try {
    if (!guard(req)) return fail("Origem inválida.", 403);
    const op = req.nextUrl.searchParams.get("op");
    if (!process.env.GELIC_TEST_SOCKET && !process.env.DATABASE_URL) return fail("Configure DATABASE_URL no servidor.", 503);
    const db = (pool ??= open());
    const user = await requireUser(
      db,
      req,
      ["preview", "import", "delete"].includes(op || "") ? "admin" : undefined,
    );
    const actor = actorOf(user);
    if (op === "history")
      return json(await db.select().from(history).orderBy(desc(history.id)));
    if (op === "list" || op === "export") {
      const rows = await db.select().from(records).orderBy(records.id);
      if (op === "list") return json({ rows });
      return new Response(new Uint8Array(await writeSheet(rows)), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": 'attachment; filename="GELIC.xlsx"',
        },
      });
    }
    if (op === "lookup") {
      const { number } = await req.json();
      if (typeof number !== "string" || !validCnpj(number))
        return fail("CNPJ inválido.");
      const test = Boolean(process.env.GELIC_TEST_SOCKET);
      const mock = test ? process.env.GELIC_MOCK_URL : undefined;
      const key = mock ? "token-de-teste" : process.env.FICHARIO_API_KEY;
      const sources: Source[] = [];
      if (key)
        sources.push({
          label: "Fichário",
          url: (mock || "https://fichario.app") + "/api/v1/cnpj/" + number,
          headers: { Authorization: "Bearer " + key },
        });
      sources.push({
        label: "BrasilAPI",
        url:
          ((test && process.env.GELIC_MOCK_BRASIL_URL) ||
            "https://brasilapi.com.br") +
          "/api/cnpj/v1/" +
          number,
        headers: {},
      });
      const failures: number[] = [];
      for (const source of sources) {
        const found = await consult(source);
        if ("name" in found) return json(found);
        failures.push(found.status);
      }
      if (failures.every((code) => code === 404))
        return fail("Empresa não encontrada. Informe o nome manualmente.", 404);
      if (failures.includes(429))
        return fail("Limite de consultas atingido. Tente mais tarde.", 429);
      return fail(
        "Consulta de CNPJ indisponível. Informe o nome manualmente.",
        502,
      );
    }
    if (op === "preview" || op === "import") {
      if (process.env.GELIC_IMPORT !== "enabled")
        return fail("Importação desabilitada pelo administrador.", 403);
      const form = await req.formData();
      const rows = await readSheet(form.get("file") as File);
      if (op === "preview") return json(rows);
      if (form.get("confirm") !== "yes") return fail("Confirme a importação.");
      const added = await db.transaction(async (tx) => {
        let count = 0;
        for (const row of rows) {
          const [current] = await tx
            .insert(records)
            .values(row)
            .onConflictDoNothing()
            .returning();
          if (current) {
            await tx
              .insert(history)
              .values({ actor, action: "Importação", current });
            count++;
          }
        }
        return count;
      });
      return json({ added, skipped: rows.length - added });
    }
    if (!["save", "delete", "finish"].includes(op || ""))
      return fail("Ação inválida.");
    const data = await req.json();
    await db.transaction(async (tx) => {
      if (op === "save" && !data.id) {
        const [current] = await tx
          .insert(records)
          .values(check(data))
          .returning();
        await tx.insert(history).values({ actor, action: "Cadastro", current });
        return;
      }
      const where = and(
        eq(records.id, data.id),
        eq(records.version, data.version),
      );
      const [previous] = await tx
        .select()
        .from(records)
        .where(where)
        .for("update");
      if (!previous)
        throw new InputError("Registro alterado. Atualize a página.");
      if (op === "delete") {
        await tx.delete(records).where(where);
        await tx
          .insert(history)
          .values({ actor, action: "Exclusão", previous });
        return;
      }
      const row: Entry =
        op === "finish" ? { ...previous, done: today() } : data;
      const [current] = await tx
        .update(records)
        .set({ ...check(row), version: sql`version + 1` })
        .where(where)
        .returning();
      await tx
        .insert(history)
        .values({
          actor,
          action: op === "finish" ? "Conclusão no SEI" : "Edição",
          previous,
          current,
        });
    });
    return json({ ok: true });
  } catch (e) {
    const known = fromBody(e);
    if (known) return known;
    if (e instanceof InputError) return fail(e.message);
    if ((e as { cause?: { code?: string } }).cause?.code === "23505")
      return fail(
        "Já existe um registro com este CNPJ e entrada ou número de processo.",
        409,
      );
    return fail(
      "Não foi possível concluir. Verifique a conexão e a configuração do servidor.",
      500,
    );
  }
}
