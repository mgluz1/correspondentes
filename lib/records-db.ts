import { pgTable, serial, text, date, integer, jsonb, timestamp } from "drizzle-orm/pg-core";
import { desc, eq, sql } from "drizzle-orm";
import type { Db } from "./auth";
import { check } from "./excel";
import type { Entry } from "./model";

/** Cadastro (abas Correspondentes e Termos de Adesão) e sua trilha, usados pelo painel e pelas solicitações. */
export const records = pgTable("gelic_records", {
  id: serial().primaryKey(),
  name: text().notNull(),
  number: text().notNull(),
  entered: date().notNull(),
  done: date(),
  version: integer().notNull().default(1),
});
export const history = pgTable("gelic_history", {
  id: serial().primaryKey(),
  actor: text(),
  action: text(),
  previous: jsonb(),
  current: jsonb("current_row"),
  at: timestamp({ withTimezone: true }),
});

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Outcome = "created" | "completed" | "exists";

/** O cadastro de um CNPJ ou processo que mais interessa: o pendente ou, se não houver, o mais recente. */
export async function findRecord(db: Db | Tx, number: string) {
  const rows = await db.select().from(records).where(eq(records.number, number)).orderBy(desc(records.entered), desc(records.id));
  return rows.find((r) => !r.done) ?? rows[0] ?? null;
}

/**
 * Leva uma conclusão ao cadastro sem duplicar: completa o registro pendente, respeita o que já está concluído
 * ou cria um novo.
 */
export async function registerConcluded(tx: Tx, actor: string, entry: Entry & { done: string }): Promise<Outcome> {
  const row = check(entry);
  const current = await findRecord(tx, row.number);
  if (current) {
    // Pendente com entrada posterior à conclusão: as datas não batem, fica para conferência manual.
    if (current.done || row.done! < current.entered) return "exists";
    const [updated] = await tx
      .update(records)
      .set({ done: row.done, version: sql`${records.version} + 1` })
      .where(eq(records.id, current.id))
      .returning();
    await tx.insert(history).values({ actor, action: "Conclusão no SEI", previous: current, current: updated });
    return "completed";
  }
  const [created] = await tx.insert(records).values(row).onConflictDoNothing().returning();
  if (!created) return "exists";
  await tx.insert(history).values({ actor, action: "Cadastro", current: created });
  return "created";
}
