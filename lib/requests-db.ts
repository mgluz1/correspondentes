import { pgTable, serial, text, timestamp, integer, date } from "drizzle-orm/pg-core";

/** Tabelas das solicitações do portal, usadas pela rota pública (somente inserção) e pela rota do painel. */
export const requests = pgTable("gelic_requests", {
  id: serial().primaryKey(),
  protocol: text().notNull(),
  kind: text().notNull(),
  name: text().notNull(),
  cnpj: text().notNull(),
  city: text().notNull(),
  repName: text("rep_name").notNull(),
  repRole: text("rep_role").notNull(),
  repEmail: text("rep_email").notNull(),
  repPhone: text("rep_phone").notNull(),
  sei: text().notNull(),
  status: text().notNull(),
  ipHash: text("ip_hash").notNull(),
  version: integer().notNull().default(1),
  owner: text().notNull().default(""),
  seiProcess: text("sei_process").notNull().default(""),
  concluded: date(),
  note: text().notNull().default(""),
  created: timestamp({ withTimezone: true, mode: "string" }),
  updated: timestamp({ withTimezone: true, mode: "string" }),
});
export const requestEvents = pgTable("gelic_request_events", {
  id: serial().primaryKey(),
  requestId: integer("request_id").notNull(),
  actor: text().notNull(),
  action: text().notNull(),
  detail: text().notNull(),
  at: timestamp({ withTimezone: true, mode: "string" }),
});
