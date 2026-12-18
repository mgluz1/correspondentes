import { NextRequest, NextResponse } from "next/server";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, desc, eq, sql } from "drizzle-orm";
import { connect } from "../../../database.mjs";
import { actorOf, fromBody, guard, requireUser, type Db } from "../../../lib/auth";
import { moves, reasonNeeded, statusInfo, statuses, type Status } from "../../../lib/portal";
import { requestEvents, requests } from "../../../lib/requests-db";
import { br, today } from "../../../lib/model";

class RequestError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
let pool: ReturnType<typeof drizzle>;

// Nunca devolve o hash do IP: ele serve só ao limite de envios do portal.
const columns = {
  id: requests.id,
  protocol: requests.protocol,
  kind: requests.kind,
  name: requests.name,
  cnpj: requests.cnpj,
  city: requests.city,
  repName: requests.repName,
  repRole: requests.repRole,
  repEmail: requests.repEmail,
  repPhone: requests.repPhone,
  sei: requests.sei,
  status: requests.status,
  owner: requests.owner,
  seiProcess: requests.seiProcess,
  concluded: requests.concluded,
  note: requests.note,
  version: requests.version,
  created: requests.created,
  updated: requests.updated,
};
const text = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u200b-\u200d\ufeff]/g, "").trim().slice(0, max) : "";

async function detail(db: Db, id: number) {
  const [row] = await db.select(columns).from(requests).where(eq(requests.id, id));
  if (!row) throw new RequestError("Solicitação não encontrada.", 404);
  const events = await db
    .select()
    .from(requestEvents)
    .where(eq(requestEvents.requestId, id))
    .orderBy(desc(requestEvents.at), desc(requestEvents.id));
  return { row, events };
}
const wanted = (data: Record<string, unknown>) => {
  const id = Number(data.id),
    version = Number(data.version);
  if (!Number.isInteger(id) || !Number.isInteger(version)) throw new RequestError("Dados inválidos.");
  return { id, version };
};
const stale = () => new RequestError("Esta solicitação foi alterada por outra pessoa. Atualize e tente de novo.", 409);

export async function POST(req: NextRequest) {
  try {
    if (!guard(req)) return fail("Origem inválida.", 403);
    if (!process.env.GELIC_TEST_SOCKET && !process.env.DATABASE_URL)
      return fail("Configure DATABASE_URL no servidor.", 503);
    const db = (pool ??= drizzle(connect()));
    const user = await requireUser(db, req);
    const actor = actorOf(user);
    const op = req.nextUrl.searchParams.get("op");
    if (op === "list") {
      const rows = await db.select(columns).from(requests).orderBy(desc(requests.created), desc(requests.id)).limit(5000);
      return NextResponse.json({ rows });
    }
    const data = await req.json().catch(() => null);
    if (!data || typeof data !== "object") return fail("Dados inválidos.");
    if (op === "get") {
      const id = Number(data.id);
      if (!Number.isInteger(id)) return fail("Dados inválidos.");
      return NextResponse.json(await detail(db, id));
    }
    if (op !== "move" && op !== "edit") return fail("Ação inválida.");
    const { id, version } = wanted(data);

    await db.transaction(async (tx) => {
      const [previous] = await tx
        .select()
        .from(requests)
        .where(and(eq(requests.id, id), eq(requests.version, version)))
        .for("update");
      if (!previous) {
        const [exists] = await tx.select({ id: requests.id }).from(requests).where(eq(requests.id, id));
        throw exists ? stale() : new RequestError("Solicitação não encontrada.", 404);
      }
      const events: { action: string; detail: string }[] = [];
      const patch: Partial<typeof requests.$inferInsert> = {};

      if (op === "move") {
        const from = previous.status as Status;
        const to = data.to as Status;
        if (!statuses.includes(to) || !moves[from]?.includes(to))
          throw new RequestError("Esta mudança de status não é permitida.");
        const reason = text(data.reason, 500);
        if (reasonNeeded(from, to) && reason.length < 3) throw new RequestError("Informe o motivo desta mudança.");
        patch.status = to;
        let extra = reason;
        if (to === "concluida") {
          const day = text(data.concluded, 10);
          const entered = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(
            new Date(previous.created as string),
          );
          if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)))
            throw new RequestError("Informe a data de conclusão no SEI.");
          if (day > today()) throw new RequestError("A data de conclusão não pode ser futura.");
          if (day < entered) throw new RequestError("A data de conclusão não pode ser anterior à entrada.");
          patch.concluded = day;
          extra = ["Concluída no SEI em " + br(day), reason].filter(Boolean).join(". ");
        } else if (previous.concluded) {
          patch.concluded = null; // a conclusão só vale enquanto o status for "concluída"
        }
        if (to === "em_analise" && !previous.owner) patch.owner = actor;
        events.push({ action: `Status: ${statusInfo[from].label} → ${statusInfo[to].label}`, detail: extra });
      } else {
        if (data.owner === "me" && previous.owner !== actor) {
          patch.owner = actor;
          events.push({ action: "Responsável: " + actor, detail: "" });
        } else if (data.owner === "none" && previous.owner) {
          patch.owner = "";
          events.push({ action: "Responsável removido", detail: "Era " + previous.owner });
        }
        if (typeof data.seiProcess === "string") {
          const value = text(data.seiProcess, 40);
          if (value !== previous.seiProcess) {
            patch.seiProcess = value;
            events.push({ action: value ? "Processo SEI informado" : "Processo SEI removido", detail: value });
          }
        }
        if (typeof data.note === "string") {
          const value = text(data.note, 2000);
          if (value !== previous.note) {
            patch.note = value;
            events.push({ action: "Observação interna atualizada", detail: "" });
          }
        }
        if (!events.length) return; // nada mudou: não gasta versão nem enche a trilha
      }
      try {
        await tx
          .update(requests)
          .set({ ...patch, version: sql`${requests.version} + 1`, updated: sql`now()` })
          .where(eq(requests.id, id));
      } catch (e) {
        if ((e as { cause?: { code?: string } }).cause?.code === "23505")
          throw new RequestError("Já existe outra solicitação em andamento para este CNPJ.", 409);
        throw e;
      }
      await tx.insert(requestEvents).values(events.map((event) => ({ ...event, requestId: id, actor })));
    });
    return NextResponse.json(await detail(db, id));
  } catch (e) {
    const known = fromBody(e);
    if (known) return known;
    if (e instanceof RequestError) return fail(e.message, e.status);
    return fail("Não foi possível concluir. Verifique a conexão e a configuração do servidor.", 500);
  }
}
