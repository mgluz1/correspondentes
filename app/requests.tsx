"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Search,
  RefreshCw,
  Inbox,
  ChevronLeft,
  ChevronRight,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Mail,
  Phone,
  UserCheck,
  UserMinus,
} from "lucide-react";
import {
  kindInfo,
  maskPhone,
  moves,
  openStatuses,
  reasonNeeded,
  recordName,
  recordTab,
  statusInfo,
  type RequestEvent,
  type RequestRow,
  type Status,
  statuses,
} from "../lib/portal";
import { br, format, today } from "../lib/model";
import { days } from "../lib/contracts";

async function call(op: string, data: unknown = {}) {
  const r = await fetch("/api/requests?op=" + op, {
    method: "POST",
    headers: { "x-gelic": "1" },
    body: JSON.stringify(data),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401) dispatchEvent(new Event("gelic-401"));
    throw Error(body.error || "Não foi possível concluir.");
  }
  return body;
}

const zone = "America/Sao_Paulo";
const day = (iso: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(new Date(iso));
const clock = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: zone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(new Date(iso))
    .replace(", ", " às ");
const ago = (iso: string) => {
  const n = days(day(iso), today());
  return n <= 0 ? "hoje" : n === 1 ? "há 1 dia" : `há ${n} dias`;
};

const groups: [string, (s: Status) => boolean][] = [
  ["Em aberto", (s) => openStatuses.includes(s)],
  ["Novas", (s) => s === "recebida"],
  ["Em análise", (s) => s === "em_analise" || s === "conferida" || s === "encaminhada"],
  ["Com pendências", (s) => s === "com_pendencias"],
  ["Concluídas", (s) => s === "concluida"],
  ["Todas", () => true],
];
const verb = (from: Status, to: Status) =>
  to === "em_analise"
    ? from === "recebida"
      ? "Iniciar análise"
      : from === "com_pendencias"
        ? "Correção recebida"
        : "Reabrir análise"
    : {
        com_pendencias: "Registrar pendência",
        conferida: "Documentação conferida",
        encaminhada: "Encaminhar ao SEI",
        concluida: "Concluir no SEI",
        cancelada: "Cancelar ou arquivar",
        recebida: "Voltar para recebida",
        em_analise: "",
      }[to];
export function StatusChip({ status }: { status: Status }) {
  return (
    <span className={"chip st-" + status} title={statusInfo[status].hint}>
      {statusInfo[status].label}
    </span>
  );
}

type Saved = { name: string; entered: string; done: string | null };
const outcomeText = (outcome: string | undefined, tab: string) =>
  outcome === "created"
    ? "Cadastro criado em " + tab + "."
    : outcome === "completed"
      ? "Conclusão registrada no cadastro de " + tab + "."
      : "Já constava em " + tab + ", nada foi duplicado.";

type Order = "created" | "name" | "status";
export default function Requests() {
  const [rows, setRows] = useState<RequestRow[]>([]),
    [loaded, setLoaded] = useState(false),
    [group, setGroup] = useState(0),
    [query, search] = useState(""),
    [page, go] = useState(0),
    [order, sort] = useState<Order>("created"),
    [dir, direction] = useState(-1),
    [error, setError] = useState("");
  const [row, setRow] = useState<RequestRow | null>(null),
    [events, setEvents] = useState<RequestEvent[]>([]),
    [busy, setBusy] = useState(false),
    [warn, setWarn] = useState(""),
    [info, setInfo] = useState(""),
    [pick, setPick] = useState<Status | "">(""),
    [reason, setReason] = useState(""),
    [concluded, setConcluded] = useState(today()),
    [seiProcess, setSeiProcess] = useState(""),
    [note, setNote] = useState(""),
    [record, setRecord] = useState<Saved | null>(null),
    [title, setTitle] = useState(""),
    [processNumber, setProcessNumber] = useState(""),
    [registering, setRegistering] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  async function refresh() {
    setRows((await call("list")).rows);
    setLoaded(true);
  }
  useEffect(() => {
    refresh().catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (row) dialog.current?.showModal();
    else dialog.current?.close();
  }, [row]);

  function fill(next: RequestRow, list: RequestEvent[], saved: Saved | null = null) {
    setRecord(saved);
    setTitle(recordName(next.kind, next.name, next.city));
    setProcessNumber(next.seiProcess.replace(/\D/g, ""));
    setRegistering(false);
    setRow(next);
    setEvents(list);
    setSeiProcess(next.seiProcess);
    setNote(next.note);
    setPick("");
    setReason("");
    setConcluded(today());
    setRows((all) => all.map((r) => (r.id === next.id ? next : r)));
  }
  async function view(r: RequestRow) {
    setWarn("");
    setInfo("");
    fill(r, []);
    try {
      const body = await call("get", { id: r.id });
      fill(body.row, body.events, body.record);
    } catch (e) {
      setWarn((e as Error).message);
    }
  }
  async function act(op: "move" | "edit" | "register", data: Record<string, unknown>, done: string) {
    if (!row) return;
    setBusy(true);
    setWarn("");
    setInfo("");
    try {
      const body = await call(op, { id: row.id, version: row.version, ...data });
      fill(body.row, body.events, body.record);
      setInfo([done, body.outcome && outcomeText(body.outcome, recordTab(body.row.kind))].filter(Boolean).join(" "));
    } catch (e) {
      setWarn((e as Error).message);
      // Em conflito de versão, mostra o que está salvo agora: nada é sobrescrito em silêncio.
      call("get", { id: row.id })
        .then((body) => fill(body.row, body.events, body.record))
        .catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  function choose(to: Status) {
    if (!row) return;
    if (!reasonNeeded(row.status, to) && to !== "concluida") return act("move", { to }, "Status atualizado.");
    setPick(pick === to ? "" : to);
  }

  // Campos do cadastro, já preenchidos com os dados da solicitação.
  function recordFields() {
    if (!row) return null;
    const tab = recordTab(row.kind);
    const town = row.kind === "municipio";
    return (
      <fieldset className="rq-record">
        <legend>Cadastro em {tab}</legend>
        {record ? (
          <p className="muted">
            {record.done ? "Já consta como concluído: " : "Já há um cadastro pendente, que receberá a conclusão: "}
            <strong>{record.name}</strong>. Nada será duplicado.
          </p>
        ) : (
          <label>
            Nome no cadastro
            <input value={title} maxLength={300} required onChange={(e) => setTitle(e.target.value)} />
          </label>
        )}
        {town ? (
          <label>
            Processo SEI (15 dígitos)
            <input
              inputMode="numeric"
              required
              value={processNumber}
              maxLength={24}
              onChange={(e) => setProcessNumber(e.target.value.replace(/\D/g, "").slice(0, 15))}
              pattern="\d{15}"
            />
          </label>
        ) : (
          <p className="muted">
            CNPJ <span className="num">{format(row.cnpj)}</span>
          </p>
        )}
      </fieldset>
    );
  }

  const now = today();
  const counts = useMemo(() => groups.map(([, test]) => rows.filter((r) => test(r.status)).length), [rows]);
  const open = rows.filter((r) => openStatuses.includes(r.status));
  const waiting = open
    .filter((r) => r.status === "recebida")
    .sort((a, b) => a.created.localeCompare(b.created))[0];
  const finished = rows.filter((r) => r.status === "concluida" && r.concluded);
  const average =
    finished.length >= 3
      ? Math.round(finished.reduce((s, r) => s + Math.max(0, days(day(r.created), r.concluded!)), 0) / finished.length)
      : null;
  const q = query.toLowerCase().trim();
  const qd = q.replace(/\D/g, "");
  const list = rows
    .filter((r) => {
      if (!groups[group][1](r.status)) return false;
      if (!q) return true;
      return (
        [r.name, r.protocol, r.repName, r.repEmail, r.city, r.owner].some((v) => v.toLowerCase().includes(q)) ||
        (qd.length > 2 && r.cnpj.includes(qd))
      );
    })
    .sort((a, b) => {
      const c =
        order === "created"
          ? a.created.localeCompare(b.created)
          : order === "status"
            ? statuses.indexOf(a.status) - statuses.indexOf(b.status)
            : a.name.localeCompare(b.name, "pt-BR");
      return dir * c || a.id - b.id;
    });
  const per = 15;
  const columns: [Order, string][] = [
    ["name", "Entidade"],
    ["created", "Entrada"],
    ["status", "Status"],
  ];

  return (
    <main className="wrap py-8 rq">
      <div className="top">
        <div>
          <h1 className="rq-title">Solicitações</h1>
          <p className="muted rq-sub">Pedidos de credenciamento recebidos pelo portal público.</p>
        </div>
        <div className="flex flex-wrap gap-2" style={{ paddingBottom: 14 }}>
          <button onClick={() => refresh().catch((e) => setError(e.message))}>
            <RefreshCw />
            Atualizar
          </button>
        </div>
      </div>

      <section className="panel progress" aria-label="Situação das solicitações">
        <div className="progress-head">
          <p className="tally">
            <b>{open.length}</b> {open.length === 1 ? "solicitação em aberto" : "solicitações em aberto"}
            {counts[1] > 0 && (
              <>
                , <b className="warn">{counts[1]}</b> {counts[1] === 1 ? "nova" : "novas"}
              </>
            )}
          </p>
          <div className="segments" role="group" aria-label="Filtrar por situação">
            {groups.map(([label], i) => (
              <button
                key={label}
                aria-pressed={group === i}
                onClick={() => {
                  setGroup(i);
                  go(0);
                }}
              >
                {label}
                <span>{counts[i]}</span>
              </button>
            ))}
          </div>
        </div>
        {(waiting || average !== null) && (
          <div className="facts">
            {average !== null ? (
              <p className="muted">
                Tempo médio até a conclusão: <strong className="num">{average} dias</strong> ({finished.length} concluídas)
              </p>
            ) : (
              <span />
            )}
            {waiting && (
              <div className="upcoming">
                <span className="muted">Aguardando análise há mais tempo:</span>
                <button className="due" onClick={() => view(waiting)}>
                  <strong>{waiting.name}</strong>
                  <span>
                    {waiting.protocol}, {ago(waiting.created)}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {error && <p role="alert">{error}</p>}

      <section className="panel">
        <div className="flex gap-3 p-4 flex-wrap">
          <div className="relative grow">
            <Search className="absolute top-3 left-3 muted" />
            <input
              type="search"
              aria-label="Pesquisar"
              placeholder="Pesquisar entidade, CNPJ, protocolo ou pessoa"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                go(0);
              }}
            />
          </div>
        </div>
        <div className="overflow-auto">
          <table className="rq-table">
            <thead>
              <tr>
                {columns.map(([k, label]) => {
                  const Arrow = k !== order ? ArrowUpDown : dir === 1 ? ArrowUp : ArrowDown;
                  return (
                    <th key={k}>
                      <button
                        onClick={() => {
                          direction(order === k ? -dir : k === "created" ? -1 : 1);
                          sort(k);
                          go(0);
                        }}
                      >
                        {label}
                        <Arrow />
                      </button>
                    </th>
                  );
                })}
                <th>Responsável</th>
              </tr>
            </thead>
            <tbody>
              {list.slice(page * per, page * per + per).map((r) => (
                <tr key={r.id} onClick={() => view(r)} data-status={r.status}>
                  <td>
                    <button className="rq-open" onClick={(e) => (e.stopPropagation(), view(r))}>
                      {r.name}
                    </button>
                    <small className="muted">
                      <span className="num">{format(r.cnpj)}</span> · {kindInfo[r.kind].label}
                      {r.city && ` · ${r.city}`}
                    </small>
                    <small className="muted mono">{r.protocol}</small>
                  </td>
                  <td data-label="Entrada">
                    <span className="num">{br(day(r.created))}</span>
                    <small className="muted">{ago(r.created)}</small>
                  </td>
                  <td>
                    <StatusChip status={r.status} />
                  </td>
                  <td data-label="Responsável">
                    {r.owner ? <small className="clamp1">{r.owner.replace(/\s*\(.*$/, "")}</small> : <span className="muted">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.length && (
          <div className="text-center py-14 muted">
            <Inbox className="mx-auto mb-3" />
            {!loaded
              ? "Carregando…"
              : rows.length
                ? "Nenhuma solicitação para estes filtros."
                : "Nenhuma solicitação recebida ainda. Elas aparecem aqui quando alguém envia o formulário do portal."}
          </div>
        )}
        <footer className="flex items-center gap-2 px-4 py-3 muted">
          <span className="mr-auto">{list.length} solicitação(ões)</span>
          <button title="Anterior" disabled={!page} onClick={() => go(page - 1)}>
            <ChevronLeft />
          </button>
          {page + 1} de {Math.ceil(list.length / per) || 1}
          <button title="Próxima" disabled={(page + 1) * per >= list.length} onClick={() => go(page + 1)}>
            <ChevronRight />
          </button>
        </footer>
      </section>

      <dialog
        ref={dialog}
        className="wide rq-dialog"
        aria-label={row ? "Solicitação " + row.protocol : "Solicitação"}
        onCancel={() => setRow(null)}
      >
        {row && (
          <>
            <div className="flex items-start gap-3 mb-4">
              <div className="min-w-0">
                <p className="mono muted">{row.protocol}</p>
                <h2 className="rq-name">{row.name}</h2>
                <p>
                  <StatusChip status={row.status} /> <span className="muted">{statusInfo[row.status].hint}</span>
                </p>
              </div>
              <button className="ml-auto" title="Fechar" onClick={() => setRow(null)}>
                <X />
              </button>
            </div>
            {warn && <p role="alert">{warn}</p>}
            {info && <p role="status">{info}</p>}

            <div className="rq-cols">
              <section aria-label="Entidade">
                <h3 className="rq-h">Entidade</h3>
                <dl className="rq-dl">
                  <dt>Tipo</dt>
                  <dd>{kindInfo[row.kind].label}</dd>
                  <dt>CNPJ</dt>
                  <dd className="num">{format(row.cnpj)}</dd>
                  {row.city && (
                    <>
                      <dt>Cidade</dt>
                      <dd>{row.city}</dd>
                    </>
                  )}
                  <dt>Entrada</dt>
                  <dd>{clock(row.created)}</dd>
                </dl>
              </section>
              <section aria-label="Representante legal">
                <h3 className="rq-h">Representante legal</h3>
                <dl className="rq-dl">
                  <dt>Nome</dt>
                  <dd>
                    {row.repName}
                    {row.repRole && <span className="muted"> · {row.repRole}</span>}
                  </dd>
                  <dt>E-mail</dt>
                  <dd>
                    <a href={"mailto:" + row.repEmail}>
                      <Mail className="lucide inl" /> {row.repEmail}
                    </a>
                  </dd>
                  {row.repPhone && (
                    <>
                      <dt>Telefone</dt>
                      <dd>
                        <a href={"tel:+55" + row.repPhone}>
                          <Phone className="lucide inl" /> {maskPhone(row.repPhone)}
                        </a>
                      </dd>
                    </>
                  )}
                  <dt>Cadastro no SEI</dt>
                  <dd>
                    {row.sei === "tem" ? "Declara já ter cadastro" : "Declara que ainda vai fazer"}
                    <small className="muted rq-block">Informação declarada pelo interessado, sem confirmação.</small>
                  </dd>
                </dl>
              </section>
            </div>

            <section aria-label="Andamento" className="rq-box">
              <h3 className="rq-h">Andamento</h3>
              <div className="rq-moves" role="group" aria-label="Mudar status">
                {moves[row.status].map((to) => (
                  <button
                    key={to}
                    type="button"
                    disabled={busy}
                    aria-pressed={pick === to}
                    className={to === "cancelada" ? "rq-cancel" : to !== "em_analise" || row.status === "recebida" ? "primary" : ""}
                    onClick={() => choose(to)}
                  >
                    {verb(row.status, to)}
                  </button>
                ))}
              </div>
              {pick && (
                <form
                  className="rq-move-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    act(
                      "move",
                      { to: pick, reason, concluded, recordName: title, number: processNumber },
                      pick === "concluida" ? "Concluída." : "Status atualizado.",
                    );
                  }}
                >
                  <p>
                    <strong>{verb(row.status, pick)}</strong> · {statusInfo[row.status].label} → {statusInfo[pick].label}
                  </p>
                  {pick === "concluida" && (
                    <label>
                      Data de conclusão no SEI
                      <input
                        type="date"
                        required
                        value={concluded}
                        max={today()}
                        min={day(row.created)}
                        onChange={(e) => setConcluded(e.target.value)}
                      />
                    </label>
                  )}
                  {pick === "concluida" && recordFields()}
                  {row.status === "concluida" && (
                    <p className="muted">O cadastro em {recordTab(row.kind)} continua como está.</p>
                  )}
                  {(reasonNeeded(row.status, pick) || pick === "concluida") && (
                    <label>
                      {reasonNeeded(row.status, pick) ? "Motivo (fica no histórico)" : "Observação (opcional)"}
                      <textarea
                        rows={3}
                        required={reasonNeeded(row.status, pick)}
                        maxLength={500}
                        value={reason}
                        placeholder={pick === "com_pendencias" ? "Ex.: falta o comprovante de endereço da entidade" : ""}
                        onChange={(e) => setReason(e.target.value)}
                      />
                    </label>
                  )}
                  <div className="flex gap-2 justify-end">
                    <button type="button" onClick={() => setPick("")} disabled={busy}>
                      Voltar
                    </button>
                    <button className="primary" disabled={busy}>
                      Confirmar
                    </button>
                  </div>
                </form>
              )}
              {row.concluded && (
                <p className="muted">
                  Concluída no SEI em <strong className="num">{br(row.concluded)}</strong>.
                </p>
              )}
              {row.status === "concluida" && record?.done && (
                <p className="muted">
                  Em {recordTab(row.kind)}: <strong>{record.name}</strong>, entrada{" "}
                  <span className="num">{br(record.entered)}</span>.
                </p>
              )}
              {row.status === "concluida" && !record?.done && !pick && !registering && (
                <button type="button" onClick={() => setRegistering(true)} disabled={busy}>
                  Registrar em {recordTab(row.kind)}
                </button>
              )}
              {row.status === "concluida" && registering && !pick && (
                <form
                  className="rq-move-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    act("register", { recordName: title, number: processNumber }, "");
                  }}
                >
                  {recordFields()}
                  <div className="flex gap-2 justify-end">
                    <button type="button" onClick={() => setRegistering(false)} disabled={busy}>
                      Voltar
                    </button>
                    <button className="primary" disabled={busy}>
                      Registrar
                    </button>
                  </div>
                </form>
              )}
            </section>

            <form
              className="rq-box"
              aria-label="Controle interno"
              onSubmit={(e) => {
                e.preventDefault();
                act("edit", { seiProcess, note }, "Controle interno salvo.");
              }}
            >
              <h3 className="rq-h">Controle interno</h3>
              <div className="rq-owner">
                <span className="muted">Responsável:</span>
                <strong>{row.owner || "Ninguém ainda"}</strong>
                <span className="grow" />
                <button type="button" disabled={busy} onClick={() => act("edit", { owner: "me" }, "Você assumiu a solicitação.")}>
                  <UserCheck /> Assumir
                </button>
                {row.owner && (
                  <button type="button" disabled={busy} onClick={() => act("edit", { owner: "none" }, "Responsável removido.")}>
                    <UserMinus /> Liberar
                  </button>
                )}
              </div>
              <label>
                Número do processo SEI
                <input
                  value={seiProcess}
                  maxLength={40}
                  placeholder="Informe quando o processo existir"
                  onChange={(e) => setSeiProcess(e.target.value)}
                />
              </label>
              <label>
                <span>
                  Observações internas <small className="muted">(nunca aparecem para o interessado)</small>
                </span>
                <textarea rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              <div className="flex justify-end">
                <button className="primary" disabled={busy || (seiProcess === row.seiProcess && note === row.note)}>
                  Salvar
                </button>
              </div>
            </form>

            <details className="rq-box">
              <summary>Documentos esperados (lista preliminar)</summary>
              <ul className="rq-docs">
                {kindInfo[row.kind].docs.map((d) => (
                  <li key={d.name}>
                    {d.name}
                    {!d.required && <span className="muted"> · se aplicável</span>}
                  </li>
                ))}
              </ul>
              <p className="muted">
                Lista sujeita à validação da GELIC. O envio e a conferência de arquivos ainda não existem no sistema.
              </p>
            </details>

            <section aria-label="Histórico" className="rq-box">
              <h3 className="rq-h">Histórico</h3>
              <ol className="rq-timeline">
                {events.map((ev) => (
                  <li key={ev.id}>
                    <strong>{ev.action}</strong>
                    {ev.detail && <p>{ev.detail}</p>}
                    <small className="muted">
                      {ev.actor} · {clock(ev.at)}
                    </small>
                  </li>
                ))}
                <li>
                  <strong>Solicitação recebida pelo portal</strong>
                  <small className="muted">{clock(row.created)}</small>
                </li>
              </ol>
            </section>
          </>
        )}
      </dialog>
    </main>
  );
}
