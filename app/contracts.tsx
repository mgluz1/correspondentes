"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Download,
  Upload,
  Search,
  X,
  Pencil,
  Trash2,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
} from "lucide-react";
import {
  type Contract,
  type ContractRow,
  type Kind,
  blankContract,
  days,
  money,
  parseMoney,
  term,
} from "../lib/contracts";
import { br, today, validCnpj } from "../lib/model";
type Preview = Contract & { warnings: string[] };

async function call(op: string, data: unknown = {}, signal?: AbortSignal) {
  const r = await fetch((op === "lookup" ? "/api" : "/api/contracts") + "?op=" + op, {
    method: "POST",
    headers: { "x-gelic": "1" },
    body: data instanceof FormData ? data : JSON.stringify(data),
    signal,
  });
  if (r.ok && op === "export") return r.blob();
  const body = await r.json();
  if (!r.ok) {
    if (r.status === 401) dispatchEvent(new Event("gelic-401"));
    throw Error(body.error);
  }
  return body;
}

const words: Record<Kind, { tab: string; one: string; many: string; party: string; number: string; add: string }> = {
  contrato: { tab: "Contratos", one: "contrato", many: "contratos", party: "Contratada", number: "Contrato", add: "Novo contrato" },
  aditivo: { tab: "Aditivos", one: "aditivo", many: "aditivos", party: "Empresa", number: "Aditivo", add: "Novo aditivo" },
  convenio: { tab: "Convênios", one: "convênio", many: "convênios", party: "Município", number: "Convênio", add: "Novo convênio" },
};

/** "Sr. Gibran Abrão - GEPAT" → ["Gibran Abrão", "GEPAT"] */
function manager(s: string) {
  const [name, area] = s.split(/\s+-\s+(?=[A-ZÀ-Ú]{2,}$)/);
  return [name.replace(/^(Sr|Sra|Dr|Dra)\.?\s+/i, ""), area || ""];
}
function Term({ row }: { row: Contract }) {
  const t = term(row);
  if (t === "none")
    return <span className="muted note">{row.termNote || "Sem data"}</span>;
  const left = days(today(), row.ends!);
  return (
    <>
      <span className="num">{br(row.ends)}</span>
      <span className={"chip " + t}>
        {t === "ended"
          ? "Encerrado"
          : t === "soon"
            ? left === 0
              ? "Vence hoje"
              : `Vence em ${left} ${left === 1 ? "dia" : "dias"}`
            : "Vigente"}
      </span>
    </>
  );
}
export function ContractSummary({ row }: { row: Contract }) {
  return (
    <p>
      <strong>{row.party}</strong> · {words[row.kind]?.number} {row.number}
      <br />
      {row.value !== null ? money(row.value) : row.valueNote || "Sem valor"} · Vigência{" "}
      {row.starts ? br(row.starts) + " a " : ""}
      {row.ends ? br(row.ends) : row.termNote || "—"}
    </p>
  );
}

type Form = Contract & Partial<Pick<ContractRow, "id" | "version">> & { valueText: string };
const toForm = (c: Contract & Partial<ContractRow>): Form => ({
  ...c,
  valueText: c.value !== null ? c.value.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : c.valueNote,
});

export default function Contracts({ admin }: { admin: boolean }) {
  const [rows, setRows] = useState<ContractRow[]>([]),
    [kind, setKind] = useState<Kind>("contrato"),
    [status, filter] = useState(0),
    [query, search] = useState(""),
    [page, go] = useState(0),
    [order, sort] = useState<"number" | "party" | "value" | "ends">("number"),
    [dir, direction] = useState(-1);
  const [modal, show] = useState(""),
    dialog = useRef<HTMLDialogElement>(null),
    [form, setForm] = useState<Form>(toForm(blankContract("contrato"))),
    [hint, setHint] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [file, setFile] = useState<File>(),
    [preview, setPreview] = useState<Preview[]>([]);

  async function refresh() {
    setRows((await call("list")).rows);
  }
  useEffect(() => {
    refresh().catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
    setError("");
  }, [modal]);
  const digits = form.cnpj.replace(/\D/g, "");
  useEffect(() => {
    if (modal !== "save" || form.id || !validCnpj(digits) || form.party) return;
    const controller = new AbortController();
    setHint("Consultando CNPJ…");
    const id = setTimeout(
      () =>
        call("lookup", { number: digits }, controller.signal)
          .then(({ name, source }) => {
            if (controller.signal.aborted) return;
            setForm((v) => (v.party ? v : { ...v, party: name }));
            setHint("Nome preenchido pelo " + source + ".");
          })
          .catch((e) => !controller.signal.aborted && setHint(e.message)),
      280,
    );
    return () => {
      clearTimeout(id);
      controller.abort();
    };
  }, [modal, digits, form.id, form.party]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const scope = useMemo(() => rows.filter((r) => r.kind === kind), [rows, kind]);
  const managers = useMemo(() => [...new Set(rows.map((r) => r.manager).filter(Boolean))].sort(), [rows]);
  const modalities = useMemo(() => [...new Set(rows.map((r) => r.modality).filter(Boolean))].sort(), [rows]);
  function nextNumber(k: Kind) {
    const y = today().slice(0, 4);
    const max = Math.max(
      0,
      ...rows
        .filter((r) => r.kind === k)
        .map((r) => r.number.match(/^(\d{1,4})\/(\d{4})/))
        .filter((m) => m && m[2] === y)
        .map((m) => Number(m![1])),
    );
    return String(max + 1).padStart(3, "0") + "/" + y;
  }
  function open(op: string, row?: ContractRow) {
    setHint("");
    setNotice("");
    const base = row || { ...blankContract(kind), number: kind === "aditivo" ? "" : nextNumber(kind) };
    setForm(toForm(base));
    show(op);
  }
  async function submit() {
    if (modal === "import") {
      const body = new FormData();
      body.set("file", file!);
      body.set("confirm", "yes");
      const r = await call("import", body);
      show("");
      await refresh();
      setNotice(`Importados: ${r.added} • Já existentes ignorados: ${r.skipped}`);
      return;
    }
    const { valueText, ...rest } = form;
    const parsed = parseMoney(valueText);
    const data = { ...rest, value: parsed, valueNote: parsed === null ? valueText : "" };
    await call(modal, data);
    show("");
    await refresh();
    go(0);
    setNotice(modal === "delete" ? "Registro excluído." : "Registro salvo.");
  }

  const now = today();
  const states = scope.map((r) => term(r, now));
  const count = (...t: string[]) => states.filter((s) => t.includes(s)).length;
  const active = count("active", "soon"),
    soon = count("soon"),
    ended = count("ended");
  const yearly = scope
    .filter((r) => ["active", "soon"].includes(term(r, now)))
    .reduce((s, r) => s + (r.value ?? 0), 0);
  const upcoming = scope
    .filter((r) => term(r, now) === "soon")
    .sort((a, b) => a.ends!.localeCompare(b.ends!))
    .slice(0, 3);
  const q = query.toLowerCase().trim();
  const list = scope
    .filter((r) => {
      const t = term(r, now);
      if (status === 1 && t !== "active" && t !== "soon") return false;
      if (status === 2 && t !== "soon") return false;
      if (status === 3 && t !== "ended") return false;
      if (!q) return true;
      const qd = q.replace(/\D/g, "");
      return (
        [r.party, r.object, r.number, r.manager, r.modality].some((v) => v.toLowerCase().includes(q)) ||
        (qd.length > 2 && (r.process.includes(qd) || r.cnpj.replace(/\D/g, "").includes(qd)))
      );
    })
    .sort((a, b) => {
      const x = a[order], y = b[order];
      const c =
        order === "value"
          ? (Number(x ?? -1) - Number(y ?? -1))
          : String(x ?? "").localeCompare(String(y ?? ""), "pt-BR", { numeric: true });
      return dir * c || a.id - b.id;
    });
  const per = 15;
  const w = words[kind];
  const set = (patch: Partial<Form>) => setForm((v) => ({ ...v, ...patch }));
  const valueParsed = parseMoney(form.valueText);
  const columns = [
    ["number", w.number],
    ["party", w.party],
    ["value", "Valor anual"],
    ["ends", "Vigência"],
  ] as const;

  return (
    <main className="wrap py-8">
      <h1 className="sr-only">Contratos, aditivos e convênios</h1>
      <div className="top">
        <div className="tabs" role="tablist" aria-label="Tipo de instrumento">
          {(Object.keys(words) as Kind[]).map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={kind === k}
              onClick={() => {
                setKind(k);
                filter(0);
                search("");
                go(0);
              }}
            >
              {words[k].tab}
              <span className="count">{rows.filter((r) => r.kind === k).length}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {admin && (
            <button
              onClick={() => {
                setFile(undefined);
                setPreview([]);
                open("import");
              }}
            >
              <Upload />
              Importar
            </button>
          )}
          <button
            onClick={() =>
              run(async () => {
                const a = document.createElement("a");
                a.href = URL.createObjectURL(await call("export"));
                a.download = `Planilha de Relação de Contratos, Termos Aditivos e Convênios - ${now.slice(0, 4)}.xlsx`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 30000);
              })
            }
          >
            <Download />
            Exportar
          </button>
          <button className="primary" onClick={() => open("save")}>
            <Plus />
            {w.add}
          </button>
        </div>
      </div>

      <section className="panel progress" aria-label="Situação das vigências">
        <div className="progress-head">
          <p className="tally">
            <b>{active}</b> {active === 1 ? w.one + " vigente" : w.many + " vigentes"}
            {soon > 0 && (
              <>
                , <b className="warn">{soon}</b> {soon === 1 ? "vence" : "vencem"} em até 90 dias
              </>
            )}
          </p>
          <div className="segments" role="group" aria-label="Filtrar por vigência">
            {[
              ["Todos", scope.length],
              ["Vigentes", active],
              ["A vencer", soon],
              ["Encerrados", ended],
            ].map(([label, n], i) => (
              <button
                key={i}
                aria-pressed={status === i}
                onClick={() => {
                  filter(i);
                  go(0);
                }}
              >
                {label}
                <span>{n}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="facts">
          <p className="muted">
            Valor anual dos vigentes: <strong className="num">{money(yearly) || "R$ 0,00"}</strong>
          </p>
          {upcoming.length > 0 && (
            <div className="upcoming">
              <span className="muted">Próximos vencimentos:</span>
              {upcoming.map((r) => (
                <button key={r.id} className="due" onClick={() => open("save", r)}>
                  <strong>{r.party}</strong>
                  <span className="num">
                    {br(r.ends)}, em {days(now, r.ends!)} dias
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {!modal && error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}

      <section className="panel">
        <div className="flex gap-3 p-4 flex-wrap">
          <div className="relative grow">
            <Search className="absolute top-3 left-3 muted" />
            <input
              type="search"
              aria-label="Pesquisar"
              placeholder={`Pesquisar ${w.party.toLowerCase()}, objeto, número, processo, CNPJ ou gestor`}
              value={query}
              onChange={(e) => {
                search(e.target.value);
                go(0);
              }}
            />
          </div>
        </div>
        <div className="overflow-auto">
          <table className="ct">
            <thead>
              <tr>
                {columns.map(([k, label]) => {
                  const Arrow = k !== order ? ArrowUpDown : dir === 1 ? ArrowUp : ArrowDown;
                  return (
                    <th key={k}>
                      <button
                        onClick={() => {
                          direction(order === k ? -dir : 1);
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
                <th>Gestor</th>
                <th className="text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {list.slice(page * per, page * per + per).map((r) => {
                const [name, area] = manager(r.manager);
                return (
                  <tr key={r.id} onDoubleClick={() => open("save", r)}>
                    <td>
                      <strong className="mono">{r.number.match(/^\d{1,4}\/\d{4}/)?.[0] || r.number}</strong>
                      <small className="muted clamp1">
                        {kind === "aditivo" ? "Processo " + r.process : r.modality || r.number}
                      </small>
                    </td>
                    <td>
                      <strong>{r.party}</strong>
                      <small className="muted clamp2" title={r.object}>
                        {r.object}
                      </small>
                    </td>
                    <td className="num" data-label="Valor">
                      {r.value !== null ? money(r.value) : <span className="muted note">{r.valueNote || "—"}</span>}
                    </td>
                    <td data-label="Vigência">
                      <Term row={r} />
                    </td>
                    <td data-label="Gestor">
                      {area && <span className="area">{area}</span>}
                      <small className="muted">{name}</small>
                    </td>
                    <td>
                      <div className="flex justify-end">
                        <button title="Editar" onClick={() => open("save", r)}>
                          <Pencil />
                        </button>
                        {admin && (
                          <button title="Excluir" onClick={() => open("delete", r)}>
                            <Trash2 />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!list.length && (
          <div className="text-center py-14 muted">
            <FolderOpen className="mx-auto mb-3" />
            {scope.length
              ? "Nenhum resultado para estes filtros."
              : `Nenhum ${w.one} cadastrado. Use ${w.add} ou importe a planilha.`}
          </div>
        )}
        <footer className="flex items-center gap-2 px-4 py-3 muted">
          <span className="mr-auto">{list.length} registro(s)</span>
          <button title="Anterior" disabled={!page} onClick={() => go(page - 1)}>
            <ChevronLeft />
          </button>
          {page + 1} de {Math.ceil(list.length / per) || 1}
          <button title="Próxima" disabled={(page + 1) * per >= list.length} onClick={() => go(page + 1)}>
            <ChevronRight />
          </button>
        </footer>
      </section>

      <datalist id="gestores">
        {managers.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      <datalist id="modalidades">
        {modalities.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>

      <dialog
        ref={dialog}
        className={modal === "save" ? "wide" : ""}
        onCancel={() => show("")}
        aria-label={
          modal === "save"
            ? (form.id ? "Editar " : "Novo ") + words[form.kind].one
            : modal === "delete"
              ? "Excluir registro"
              : "Importar planilha de contratos"
        }
      >
        <div className="flex items-center mb-5">
          <h2>
            {modal === "save"
              ? (form.id ? "Editar " : words[form.kind].add.split(" ")[0] + " ") + words[form.kind].one
              : modal === "delete"
                ? "Excluir registro"
                : "Importar planilha"}
          </h2>
          <button className="ml-auto" title="Fechar" onClick={() => show("")}>
            <X />
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(submit);
          }}
        >
          {modal === "save" && (
            <>
              <fieldset>
                <legend>Identificação</legend>
                <div className="grid sm:grid-cols-2 gap-x-4">
                  <label>
                    Número do {words[form.kind].one}
                    <input
                      required
                      value={form.number}
                      placeholder={form.kind === "aditivo" ? "Ex.: 2° TERMO ADITIVO" : "Ex.: 046/2026"}
                      onChange={(e) => set({ number: e.target.value })}
                    />
                  </label>
                  <label>
                    Processo SEI
                    <input
                      inputMode="numeric"
                      value={form.process}
                      placeholder="Somente números"
                      onChange={(e) => set({ process: e.target.value.replace(/\D/g, "") })}
                    />
                  </label>
                  {form.kind !== "aditivo" && (
                    <label className="sm:col-span-2">
                      Licitação ou modalidade
                      <input
                        list="modalidades"
                        value={form.modality}
                        placeholder="Ex.: Dispensa de Licitação"
                        onChange={(e) => set({ modality: e.target.value })}
                      />
                    </label>
                  )}
                </div>
              </fieldset>
              <fieldset>
                <legend>{words[form.kind].party}</legend>
                <div className="grid sm:grid-cols-2 gap-x-4">
                  <label>
                    CNPJ
                    <input
                      inputMode="numeric"
                      value={form.cnpj}
                      placeholder="00.000.000/0000-00"
                      onChange={(e) => {
                        set({ cnpj: e.target.value });
                        setHint("");
                      }}
                    />
                  </label>
                  <label>
                    {words[form.kind].party}
                    <input
                      required
                      value={form.party}
                      onChange={(e) => set({ party: e.target.value })}
                    />
                  </label>
                </div>
                {hint && (
                  <p className="muted mb-3" aria-live="polite">
                    {hint}
                  </p>
                )}
                <label>
                  Objeto
                  <textarea
                    rows={3}
                    value={form.object}
                    onChange={(e) => set({ object: e.target.value })}
                  />
                </label>
              </fieldset>
              <fieldset>
                <legend>Valor e vigência</legend>
                <div className="grid sm:grid-cols-3 gap-x-4">
                  <label>
                    Valor anual (R$)
                    <input
                      value={form.valueText}
                      placeholder="0,00"
                      onChange={(e) => set({ valueText: e.target.value })}
                    />
                  </label>
                  <label>
                    Início da vigência
                    <input type="date" value={form.starts || ""} onChange={(e) => set({ starts: e.target.value || null })} />
                  </label>
                  <label>
                    Fim da vigência
                    <input
                      type="date"
                      min={form.starts || undefined}
                      value={form.ends || ""}
                      onChange={(e) => set({ ends: e.target.value || null })}
                    />
                  </label>
                </div>
                {form.valueText && valueParsed === null && (
                  <p className="muted mb-3">O valor será guardado como texto, sem entrar nas somas.</p>
                )}
                {!form.ends && (
                  <label>
                    Vigência sem data
                    <input
                      value={form.termNote}
                      placeholder="Ex.: Até o término do evento"
                      onChange={(e) => set({ termNote: e.target.value })}
                    />
                  </label>
                )}
                <label>
                  Gestor
                  <input
                    list="gestores"
                    value={form.manager}
                    placeholder="Ex.: Sr. Fulano de Tal - GEPAT"
                    onChange={(e) => set({ manager: e.target.value })}
                  />
                </label>
              </fieldset>
              {form.kind === "contrato" && (
                <fieldset>
                  <legend>Tramitação na GELIC</legend>
                  <div className="grid sm:grid-cols-3 gap-x-4 items-end">
                    <label>
                      Data inicial
                      <input type="date" value={form.opened || ""} onChange={(e) => set({ opened: e.target.value || null })} />
                    </label>
                    <label>
                      Data final
                      <input type="date" value={form.signed || ""} onChange={(e) => set({ signed: e.target.value || null })} />
                    </label>
                    <p className="elapsed">
                      {form.opened && form.signed ? (
                        <>
                          <b className="num">{days(form.opened, form.signed)}</b> dias
                        </>
                      ) : (
                        <span className="muted">Informe as duas datas</span>
                      )}
                    </p>
                  </div>
                </fieldset>
              )}
            </>
          )}
          {modal === "delete" && (
            <>
              <ContractSummary row={form} />
              <p className="mt-4">Confirmar exclusão deste registro?</p>
            </>
          )}
          {modal === "import" && (
            <>
              <label>
                Planilha de contratos (.xlsx)
                <input
                  type="file"
                  accept=".xlsx"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    setPreview([]);
                    setFile(f);
                    if (f) {
                      const body = new FormData();
                      body.set("file", f);
                      run(async () => setPreview(await call("preview", body)));
                    }
                  }}
                />
              </label>
              <p>
                Lê as abas Contratos, Aditivos e Convênios no modelo atual. Registros que já existem são
                ignorados. Importe dados reais somente com autorização do órgão.
              </p>
              {!!preview.length && (
                <>
                  <p className="mt-3">
                    <b>
                      {(Object.keys(words) as Kind[])
                        .map((k) => `${preview.filter((p) => p.kind === k).length} ${words[k].many}`)
                        .join(", ")}
                    </b>
                  </p>
                  {preview.some((p) => p.warnings.length) && (
                    <div className="max-h-60 overflow-auto">
                      {preview
                        .filter((p) => p.warnings.length)
                        .map((p, i) => (
                          <article key={i}>
                            <strong>
                              {words[p.kind].number} {p.number}
                            </strong>{" "}
                            <span className="muted">{p.party}</span>
                            <ul className="warns">
                              {p.warnings.map((w) => (
                                <li key={w}>{w}</li>
                              ))}
                            </ul>
                          </article>
                        ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="flex gap-2 justify-end mt-5">
            <button type="button" onClick={() => show("")}>
              Cancelar
            </button>
            <button
              className={modal === "delete" ? "danger" : "primary"}
              disabled={busy || (modal === "import" && !preview.length)}
            >
              {modal === "save" ? "Salvar" : modal === "import" ? "Confirmar importação" : "Excluir"}
            </button>
          </div>
        </form>
      </dialog>
    </main>
  );
}
