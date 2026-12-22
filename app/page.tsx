"use client";
import { useEffect, useRef, useState } from "react";
import {
  Plus,
  FolderOpen,
  History,
  Download,
  Upload,
  Search,
  X,
  Pencil,
  Trash2,
  Check,
  Copy,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  UserRound,
  ExternalLink,
} from "lucide-react";
import {
  type Entry,
  type RecordRow,
  format,
  br,
  today,
  validCnpj,
} from "../lib/model";
import Contracts, { ContractSummary } from "./contracts";
import Requests from "./requests";
import SubNav from "./subnav";
import { Login, AccountDialog, authCall, type User } from "./account";
import type { Contract } from "../lib/contracts";

type Change = {
  id: number;
  action: string;
  actor: string;
  at: string;
  previous?: Entry | Contract | Person;
  current?: Entry | Contract | Person;
};
type Person = { name: string; email: string; role: string };
const PAGE = 25;
/** Compara sem acento nem maiúscula: "credito" encontra "CRÉDITO". */
const plain = (v: string) => v.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const ago = (d: string) => {
  const n = Math.max(0, Math.round((Date.parse(today()) - Date.parse(d)) / 864e5));
  return n === 0 ? "hoje" : n === 1 ? "há 1 dia" : `há ${n} dias`;
};
const blank = () =>
  ({ name: "", number: "", entered: today(), done: null }) as Entry &
    Partial<RecordRow>;
async function api(op: string, data: unknown = {}, signal?: AbortSignal) {
  const r = await fetch("/api?op=" + op, {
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
function Any({ row }: { row: Entry | Contract | Person }) {
  if ("email" in row)
    return (
      <p>
        <strong>{row.name}</strong> · {row.email} · {row.role}
      </p>
    );
  return "party" in row ? <ContractSummary row={row} /> : <Summary row={row} />;
}
function Summary({ row }: { row: Entry }) {
  return (
    <p>
      <strong>{row.name}</strong> · {format(row.number)}
      <br />
      Entrada {br(row.entered)} · SEI {br(row.done)}
    </p>
  );
}
function Panel({ user, onExit }: { user: User; onExit: () => void }) {
  const admin = user.role === "admin";
  const [account, setAccount] = useState<"" | "account">("");
  const [loaded, setLoaded] = useState(false),
    [copied, setCopied] = useState(0);
  const [rows, setRows] = useState<RecordRow[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [modal, show] = useState(""),
    dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState(blank),
    [municipal, municipality] = useState(false),
    [hint, setHint] = useState("");
  const [changes, setChanges] = useState<Change[]>([]),
    [file, setFile] = useState<File>(),
    [preview, setPreview] = useState<Entry[]>([]);
  const [area, setArea] = useState<"correspondentes" | "contratos" | "solicitacoes">(
      "correspondentes",
    ),
    [openRequests, setOpenRequests] = useState<number>();
  // O endereço guarda a seção: recarregar ou voltar no navegador mantém o lugar.
  useEffect(() => {
    const read = () => {
      const at = location.hash.slice(1);
      setArea(at === "contratos" || at === "solicitacoes" ? at : "correspondentes");
      if (at === "termos") setKind("15");
      else if (at !== "contratos" && at !== "solicitacoes") setKind("14");
      go(0);
    };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  const [query, search] = useState(""),
    [status, filter] = useState(0),
    [kind, setKind] = useState("14"),
    [page, go] = useState(0);
  const [order, sort] = useState<keyof Entry>("entered"),
    [dir, direction] = useState(-1);
  async function refresh() {
    const data = await api("list");
    setRows(data.rows);
    setLoaded(true);
  }
  // Recarrega ao voltar para a aba: uma solicitação concluída pode ter criado cadastro.
  useEffect(() => {
    if (area === "contratos") return;
    refresh().catch((e) => setError(e.message));
    if (area === "correspondentes")
      fetch("/api/requests?op=count", { method: "POST", headers: { "x-gelic": "1" }, body: "{}" })
        .then((r) => (r.ok ? r.json() : null))
        .then((r) => r && setOpenRequests(r.open))
        .catch(() => {});
  }, [area]);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
    setError("");
  }, [modal]);
  useEffect(() => {
    if (modal !== "save" || municipal || !validCnpj(form.number) || form.name)
      return;
    const controller = new AbortController();
    setHint("Consultando CNPJ…");
    const id = setTimeout(
      () =>
        api("lookup", { number: form.number }, controller.signal)
          .then(({ name, source }) => {
            if (!controller.signal.aborted) {
              setForm((v) => (v.name ? v : { ...v, name }));
              setHint("Razão social preenchida pelo " + source + ".");
            }
          })
          .catch((e) => {
            if (!controller.signal.aborted) setHint(e.message);
          }),
      280,
    );
    return () => {
      clearTimeout(id);
      controller.abort();
    };
  }, [modal, municipal, form.number, form.name]);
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
  function open(op: string, row?: RecordRow) {
    setHint("");
    setNotice("");
    setForm(row ? (op === "finish" ? { ...row, done: today() } : row) : blank());
    municipality(row ? row.number.length === 15 : kind === "15");
    show(op);
  }
  function upload(f: File) {
    const body = new FormData();
    body.set("file", f);
    body.set("confirm", "yes");
    return body;
  }
  async function submit() {
    if (modal === "save" && form.number.length !== (municipal ? 15 : 14))
      throw Error("Confira o identificador.");
    const result = await api(modal, modal === "import" ? upload(file!) : form);
    show("");
    await refresh();
    go(0);
    if (modal === "save") location.hash = municipal ? "termos" : "correspondentes";
    setNotice(
      modal === "import"
        ? "Importados: " + result.added + " • Duplicados ignorados: " + result.skipped
        : modal === "delete"
          ? "Registro excluído."
          : modal === "finish"
            ? "Conclusão registrada."
            : "Registro salvo.",
    );
  }
  const q = plain(query.trim()),
    digits = q.replace(/\D/g, "");
  const found = rows.filter(
    (r) => !q || plain(r.name).includes(q) || (digits && r.number.includes(digits)),
  );
  const list = found
    .filter((r) => (!status || (r.done ? 2 : 1) === status) && r.number.length === Number(kind))
    .sort(
      (a, b) =>
        dir *
        ((a[order] || "").localeCompare(b[order] || "", "pt-BR") ||
          a.id - b.id),
    );
  const scope = rows.filter((r) => r.number.length === Number(kind)),
    terms = kind === "15",
    done = scope.filter((r) => r.done).length,
    oldest = scope
      .filter((r) => !r.done)
      .sort((a, b) => a.entered.localeCompare(b.entered))[0],
    elsewhere = q ? found.filter((r) => r.number.length !== Number(kind)).length : 0,
    other = terms ? "Correspondentes" : "Termos de Adesão";
  const size = (n: number) => rows.filter((r) => r.number.length === n).length;
  const section = area === "solicitacoes" ? "solicitacoes" : terms ? "termos" : "correspondentes";
  const columns = [
    ["name", terms ? "Município" : "Empresa"],
    ["number", terms ? "Processo" : "CNPJ"],
    ["entered", "Entrada"],
    ["done", "Situação no SEI"],
  ] as const;
  const titles: Record<string, string> = {
    save: form.id ? "Editar registro" : "Novo registro",
    finish: "Concluir no SEI",
    delete: "Excluir registro",
    history: "Histórico de alterações",
    import: "Importar planilha",
  };
  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <div className="brand">
          <img src="/goias.png" width="112" alt="GoiásFomento" />
          <div className="hidden md:block border-l pl-4 border-stone-200">
            <strong className="display text-lg">Controle GELIC</strong>
            <p className="muted text-xs">Gerência de Licitações e Contratos</p>
          </div>
          </div>
          <nav className="areas" aria-label="Área">
            <a
              href="#correspondentes"
              aria-current={area !== "contratos" ? "page" : undefined}
            >
              Correspondentes
            </a>
            <a
              href="#contratos"
              aria-current={area === "contratos" ? "page" : undefined}
            >
              Contratos
            </a>
          </nav>
          <div className="tools">
          <a
            className="portal-link"
            href="/portal"
            target="_blank"
            rel="noopener"
            title="Ver portal do correspondente (abre em nova aba)"
            aria-label="Ver portal do correspondente (abre em nova aba)"
          >
            <ExternalLink />
            <span className="hide-sm">Ver portal</span>
          </a>
          <button
            title="Histórico"
            onClick={() =>
              run(async () => {
                setChanges(await api("history"));
                show("history");
              })
            }
          >
            <History />
            <span className="hide-sm">Histórico</span>
          </button>
          <button
            title={"Minha conta · " + user.name}
            aria-label="Conta"
            onClick={() => setAccount("account")}
          >
            <UserRound />
            <span className="hide-sm">Conta</span>
          </button>
          </div>
        </div>
      </header>
      {area !== "contratos" && (
        <SubNav
          label="Seção"
          value={section}
          items={[
            { id: "correspondentes", label: "Correspondentes", count: loaded ? size(14) : undefined },
            { id: "termos", label: "Termos de Adesão", count: loaded ? size(15) : undefined },
            { id: "solicitacoes", label: "Solicitações", count: openRequests },
          ]}
          onSelect={(id) => {
            filter(0);
            search("");
            setNotice("");
            location.hash = id;
          }}
        >
          {area === "correspondentes" && (
            <>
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
                    a.href = URL.createObjectURL(await api("export"));
                    a.download = "PLANILHA DE CORRESPONDENTES - GELIC.xlsx";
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
                Novo registro
              </button>
            </>
          )}
        </SubNav>
      )}
      {area === "contratos" ? (
        <Contracts admin={admin} />
      ) : area === "solicitacoes" ? (
        <Requests onOpenCount={setOpenRequests} />
      ) : (
      <main className="wrap py-6">
        <h1 className="sr-only">{terms ? "Termos de Adesão" : "Correspondentes"}</h1>
        <section className="panel progress" aria-label="Situação da seção">
          <p className="tally">
            <b>{done}</b> de <b>{scope.length}</b>{" "}
            {terms ? "termos concluídos" : "processos concluídos"} no SEI
          </p>
          <div
            className="bar"
            role="img"
            aria-label={
              scope.length
                ? Math.round((done / scope.length) * 100) + "% concluído"
                : "Sem registros"
            }
          >
            <i style={{ width: (scope.length ? (done / scope.length) * 100 : 0) + "%" }} />
          </div>
          <p className="muted oldest">
            {!loaded
              ? "Carregando…"
              : oldest
                ? <>Pendência mais antiga: <strong>{oldest.name}</strong>, aberta {ago(oldest.entered)}, desde {br(oldest.entered)}.</>
                : scope.length
                  ? "Nenhuma pendência nesta seção."
                  : "Nenhum registro nesta seção ainda."}
          </p>
        </section>
        {!modal && error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <section className="panel">
          <div className="toolbar">
            <div className="relative grow">
              <Search className="absolute top-3 left-3 muted" />
              <input
                type="search"
                aria-label="Pesquisar"
                placeholder={terms ? "Pesquisar município ou processo" : "Pesquisar nome ou CNPJ"}
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  go(0);
                }}
              />
            </div>
            <div className="segments" role="group" aria-label="Filtrar por situação">
              {["Todos", "Pendentes", "Concluídos"].map((label, i) => (
                <button
                  key={i}
                  aria-pressed={status === i}
                  onClick={() => {
                    filter(i);
                    go(0);
                  }}
                >
                  {label}
                  <span>{[scope.length, scope.length - done, done][i]}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-auto">
            <table className="records">
              <thead>
                <tr>
                  {columns.map(([k, label]) => {
                    const Arrow =
                      k !== order
                        ? ArrowUpDown
                        : dir === 1
                          ? ArrowUp
                          : ArrowDown;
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
                  <th className="text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {list.slice(page * PAGE, (page + 1) * PAGE).map((r) => (
                  <tr key={r.id}>
                    <td>
                      <button className="rq-open" onClick={() => open("save", r)}>
                        {r.name}
                      </button>
                    </td>
                    <td className="mono" data-label={columns[1][1]}>
                      {format(r.number)}
                      <button
                        className="copy"
                        title={copied === r.id ? "Copiado" : "Copiar " + columns[1][1]}
                        onClick={() =>
                          navigator.clipboard?.writeText(format(r.number)).then(() => {
                            setCopied(r.id);
                            setTimeout(() => setCopied((id) => (id === r.id ? 0 : id)), 1500);
                          })
                        }
                      >
                        {copied === r.id ? <Check /> : <Copy />}
                      </button>
                    </td>
                    <td className="num" data-label="Entrada">{br(r.entered)}</td>
                    <td className="state">
                      <span className={r.done ? "badge ok" : "badge"}>
                        {r.done ? "Concluído" : "Pendente"}
                      </span>
                      <span className="age">{r.done ? "em " + br(r.done) : ago(r.entered)}</span>
                    </td>
                    <td>
                      <div className="flex justify-end items-center">
                        {!r.done && (
                          <button
                            className="finish"
                            title="Concluir no SEI"
                            onClick={() => open("finish", r)}
                          >
                            <Check />
                            Concluir
                          </button>
                        )}
                        <button title="Editar" onClick={() => open("save", r)}>
                          <Pencil />
                        </button>
                        {admin && (
                          <button
                            title="Excluir"
                            onClick={() => open("delete", r)}
                          >
                            <Trash2 />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!list.length && (
            <div className="text-center py-14 muted">
              <FolderOpen className="mx-auto mb-3" />
              {!loaded
                ? error
                  ? "Não foi possível carregar os registros."
                  : "Carregando registros…"
                : scope.length
                  ? "Nenhum resultado para estes filtros."
                  : "Nenhum registro nesta seção. Clique em Novo registro para começar."}
            </div>
          )}
          {elsewhere > 0 && (
            <p className="elsewhere">
              <button
                className="link"
                onClick={() => {
                  location.hash = terms ? "correspondentes" : "termos";
                  filter(0);
                  go(0);
                }}
              >
                {elsewhere === 1 ? "1 resultado" : elsewhere + " resultados"} em {other}
              </button>
            </p>
          )}
          <footer className="flex items-center gap-2 px-4 py-3 muted">
            <span className="mr-auto num">
              {list.length > PAGE
                ? `${page * PAGE + 1} a ${Math.min((page + 1) * PAGE, list.length)} de ${list.length} registros`
                : list.length === 1
                  ? "1 registro"
                  : list.length + " registros"}
            </span>
            <button
              title="Anterior"
              disabled={!page}
              onClick={() => go(page - 1)}
            >
              <ChevronLeft />
            </button>
            {page + 1} de {Math.ceil(list.length / PAGE) || 1}
            <button
              title="Próxima"
              disabled={(page + 1) * PAGE >= list.length}
              onClick={() => go(page + 1)}
            >
              <ChevronRight />
            </button>
          </footer>
        </section>
      </main>
      )}
      <dialog ref={dialog} onCancel={() => show("")} aria-label={titles[modal]}>
        <div className="flex items-center mb-6">
          <h2>{titles[modal]}</h2>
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
              <label>
                Tipo
                <select
                  value={municipal ? "m" : "e"}
                  onChange={(e) => {
                    municipality(e.target.value === "m");
                    setForm({ ...form, number: "", name: "" });
                    setHint("");
                  }}
                >
                  <option value="e">Correspondente (empresa)</option>
                  <option value="m">Termo de adesão (município)</option>
                </select>
              </label>
              <label>
                {municipal ? "Número do processo" : "CNPJ"}
                <input
                  required
                  inputMode="numeric"
                  placeholder={municipal ? "15 dígitos" : "00.000.000/0000-00"}
                  value={municipal ? form.number : format(form.number)}
                  onChange={(e) => {
                    setForm({
                      ...form,
                      number: e.target.value.replace(/\D/g, ""),
                      name: municipal ? form.name : "",
                    });
                    setHint("");
                  }}
                />
              </label>
              {hint && (
                <p className="muted mb-3" aria-live="polite">
                  {hint}
                </p>
              )}
              <label>
                {municipal ? "Município" : "Nome da empresa"}
                <input
                  required
                  maxLength={300}
                  value={form.name}
                  onChange={(e) => {
                    setForm({ ...form, name: e.target.value });
                    setHint("");
                  }}
                />
              </label>
              <div className="grid sm:grid-cols-2 gap-4">
                <label>
                  Data de entrada
                  <input
                    required
                    type="date"
                    value={form.entered}
                    onChange={(e) =>
                      setForm({ ...form, entered: e.target.value })
                    }
                  />
                </label>
                <label>
                  Conclusão no SEI
                  <input
                    type="date"
                    min={form.entered}
                    value={form.done || ""}
                    onChange={(e) =>
                      setForm({ ...form, done: e.target.value || null })
                    }
                  />
                </label>
              </div>
            </>
          )}
          {modal === "history" &&
            (!changes.length
              ? "Sem alterações."
              : changes.map((c) => (
                  <article key={c.id}>
                    <strong>
                      {c.action} • {c.actor}
                    </strong>
                    <p className="muted">
                      {new Date(c.at).toLocaleString("pt-BR", {
                        timeZone: "America/Sao_Paulo",
                      })}
                    </p>
                    {c.previous && (
                      <>
                        <small>Antes</small>
                        <Any row={c.previous} />
                      </>
                    )}
                    {c.current && (
                      <>
                        <small>Depois</small>
                        <Any row={c.current} />
                      </>
                    )}
                  </article>
                )))}
          {modal === "import" && (
            <>
              <label>
                Planilha GELIC (.xlsx)
                <input
                  type="file"
                  accept=".xlsx"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    setPreview([]);
                    setFile(f);
                    if (f)
                      run(async () =>
                        setPreview(await api("preview", upload(f))),
                      );
                  }}
                />
              </label>
              <p>
                Importe dados reais somente com autorização do órgão. Duplicados
                serão ignorados.
              </p>
              {!!preview.length && (
                <>
                  <b>{preview.length} registros para conferir</b>
                  <div className="max-h-60 overflow-auto">
                    {preview.map((r, i) => (
                      <article key={i}>
                        <Summary row={r} />
                        {r.done && r.done < r.entered && (
                          <p role="alert">
                            Conclusão anterior à entrada. As datas serão
                            preservadas.
                          </p>
                        )}
                      </article>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
          {modal === "delete" && (
            <>
              <Summary row={form} />
              <p className="mt-4">Confirmar exclusão deste registro?</p>
            </>
          )}
          {modal === "finish" && (
            <>
              <p className="mb-4">
                <strong>{form.name}</strong>
                <br />
                <span className="muted">
                  {format(form.number)} · entrada em {br(form.entered)}
                </span>
              </p>
              <label>
                Data da conclusão
                <input
                  required
                  type="date"
                  min={form.entered}
                  max={today()}
                  value={form.done || ""}
                  onChange={(e) => setForm({ ...form, done: e.target.value || null })}
                />
              </label>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          {modal !== "history" && (
            <div className="flex gap-2 justify-end mt-5">
              <button type="button" onClick={() => show("")}>
                Cancelar
              </button>
              <button
                className={modal === "delete" ? "danger" : "primary"}
                disabled={busy || (modal === "import" && !preview.length)}
              >
                {modal === "save"
                  ? "Salvar"
                  : modal === "import"
                    ? "Confirmar importação"
                    : modal === "delete"
                      ? "Excluir"
                      : "Confirmar"}
              </button>
            </div>
          )}
        </form>
      </dialog>
      {account === "account" && (
        <AccountDialog user={user} onClose={() => setAccount("")} onExit={onExit} />
      )}
    </>
  );
}
export default function Page() {
  const [auth, setAuth] = useState<{ user: User | null; install?: boolean; open?: boolean }>();
  useEffect(() => {
    authCall("me")
      .then(setAuth)
      .catch(() => setAuth({ user: null }));
    const expired = () => setAuth({ user: null });
    addEventListener("gelic-401", expired);
    return () => removeEventListener("gelic-401", expired);
  }, []);
  if (!auth)
    return (
      <main className="wrap py-8">
        <p className="muted" role="status">
          Carregando…
        </p>
      </main>
    );
  if (!auth.user)
    return <Login install={auth.install} open={auth.open} onDone={(user) => setAuth({ user })} />;
  return <Panel user={auth.user} onExit={() => setAuth({ user: null })} />;
}
