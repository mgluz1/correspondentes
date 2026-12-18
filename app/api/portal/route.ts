import { NextRequest, NextResponse } from "next/server";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { createHash, randomBytes } from "node:crypto";
import { connect } from "../../../database.mjs";
import { guard } from "../../../lib/auth";
import { checkRequest, PortalError } from "../../../lib/portal";

const requests = pgTable("gelic_requests", {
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
  created: timestamp({ withTimezone: true }),
});
const json = NextResponse.json;
const fail = (error: string, status = 400) => json({ error }, { status });
const ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
const protocol = () =>
  `GC-${new Date().getFullYear()}-` +
  [...randomBytes(6)].map((b) => ALPHABET[b % ALPHABET.length]).join("");
let pool: ReturnType<typeof drizzle>;

export async function POST(req: NextRequest) {
  try {
    if (!guard(req)) return fail("Origem inválida.", 403);
    if (req.nextUrl.searchParams.get("op") !== "submit") return fail("Ação inválida.");
    if (!process.env.GELIC_TEST_SOCKET && !process.env.DATABASE_URL)
      return fail("Serviço indisponível no momento.", 503);
    const data = await req.json().catch(() => null);
    if (!data || typeof data !== "object") return fail("Dados inválidos.");
    // Campo isca: pessoas não o veem; robôs costumam preenchê-lo. Finge sucesso e descarta.
    if (typeof data.site === "string" && data.site.trim())
      return json({ protocol: protocol() });
    const request = checkRequest(data);
    const db = (pool ??= drizzle(connect()));
    const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
    const ipHash = createHash("sha256")
      .update(forwarded + (process.env.GELIC_IP_SALT || "gelic"))
      .digest("hex")
      .slice(0, 32);
    const limit = Number(process.env.GELIC_PORTAL_LIMIT) || 8;
    const [{ recent }] = await db
      .select({ recent: count() })
      .from(requests)
      .where(and(eq(requests.ipHash, ipHash), gt(requests.created, sql`now() - interval '1 hour'`)));
    if (recent >= limit)
      return fail("Muitos envios feitos deste acesso. Tente novamente mais tarde.", 429);
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = protocol();
      try {
        await db.insert(requests).values({ ...request, protocol: code, status: "recebida", ipHash });
        return json({ protocol: code }, { status: 201 });
      } catch (e) {
        const cause = (e as { cause?: { code?: string; constraint_name?: string } }).cause;
        if (cause?.code === "23505" && cause.constraint_name === "gelic_requests_open")
          return fail(
            "Já existe uma solicitação em andamento para este CNPJ. Fale com a GELIC para acompanhá-la.",
            409,
          );
        if (cause?.code !== "23505") throw e;
      }
    }
    return fail("Não foi possível gerar o protocolo. Tente novamente.", 500);
  } catch (e) {
    if (e instanceof PortalError) return fail(e.message);
    return fail("Não foi possível enviar agora. Tente novamente em instantes.", 500);
  }
}
