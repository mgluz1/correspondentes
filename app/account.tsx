"use client";
import { useEffect, useRef, useState } from "react";
import { X, Copy, LogOut, ExternalLink } from "lucide-react";
import { Tiles } from "./tiles";

export type User = { email: string; name: string; role: "admin" | "analista" };
export const roleName = { admin: "Administrador", analista: "Analista" } as const;

export async function authCall(op: string, data: unknown = {}, path = "/api/auth") {
  const r = await fetch(path + "?op=" + op, {
    method: "POST",
    headers: { "x-gelic": "1" },
    body: JSON.stringify(data),
  });
  const body = await r.json().catch(() => ({ error: "Resposta inválida do servidor." }));
  if (!r.ok) {
    if (r.status === 401 && path !== "/api/auth") dispatchEvent(new Event("gelic-401"));
    throw Error(body.error);
  }
  return body;
}

const brand = (
  <header>
    <div className="wrap flex items-center gap-4">
      <img src="/goias.png" width="112" alt="GoiásFomento" />
      <div className="hidden md:block border-l pl-4 border-stone-200">
        <strong className="display text-lg">Controle GELIC</strong>
        <p className="muted text-xs">Gerência de Licitações e Contratos</p>
      </div>
    </div>
  </header>
);

type Mode = "entrar" | "primeiro" | "instalar";
const titles: Record<Mode, string> = {
  entrar: "Entrar",
  primeiro: "Primeiro acesso",
  instalar: "Instalação do sistema",
};
const lead: Record<Mode, string> = {
  entrar: "Acesso restrito a funcionários autorizados da GELIC.",
  primeiro:
    "Use o e-mail cadastrado e o código entregue pelo administrador para criar a sua senha.",
  instalar:
    "Crie a conta do primeiro administrador com o código de instalação definido no servidor.",
};

export function Login({
  install,
  open,
  onDone,
}: {
  install?: boolean;
  open?: boolean;
  onDone: (user: User) => void;
}) {
  const [mode, setMode] = useState<Mode>(install ? "instalar" : "entrar");
  const [f, setF] = useState({ name: "", email: "", password: "", confirm: "", code: "" });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode !== "entrar" && f.password !== f.confirm)
        throw Error("As senhas digitadas não são iguais.");
      const body =
        mode === "entrar"
          ? { email: f.email, password: f.password }
          : mode === "primeiro"
            ? { email: f.email, code: f.code, password: f.password }
            : { name: f.name, email: f.email, code: f.code, password: f.password };
      const op = mode === "entrar" ? "login" : mode === "primeiro" ? "first-access" : "install";
      onDone((await authCall(op, body)).user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {brand}
      <main className="wrap py-8">
        <section className="panel login" aria-labelledby="login-title">
          <div className="login-form">
            <h1 id="login-title" className="display">
              {mode === "instalar" && open ? "Crie seu acesso" : titles[mode]}
            </h1>
            <p className="muted">
              {mode === "instalar" && open
                ? "Primeiro acesso deste ambiente de teste. Escolha seu e-mail e uma senha."
                : lead[mode]}
            </p>
            <form onSubmit={submit}>
              {mode === "instalar" && (
                <label>
                  Nome
                  <input value={f.name} onChange={set("name")} autoComplete="name" required />
                </label>
              )}
              <label>
                E-mail
                <input
                  type="email"
                  value={f.email}
                  onChange={set("email")}
                  autoComplete="username"
                  required
                />
              </label>
              {mode !== "entrar" && !(mode === "instalar" && open) && (
                <label>
                  {mode === "instalar" ? "Código de instalação" : "Código de primeiro acesso"}
                  <input
                    value={f.code}
                    onChange={set("code")}
                    autoComplete="off"
                    spellCheck={false}
                    required
                  />
                </label>
              )}
              <label>
                {mode === "entrar" ? "Senha" : "Nova senha (mínimo de 10 caracteres)"}
                <input
                  type="password"
                  value={f.password}
                  onChange={set("password")}
                  autoComplete={mode === "entrar" ? "current-password" : "new-password"}
                  required
                />
              </label>
              {mode !== "entrar" && (
                <label>
                  Repita a nova senha
                  <input
                    type="password"
                    value={f.confirm}
                    onChange={set("confirm")}
                    autoComplete="new-password"
                    required
                  />
                </label>
              )}
              {error && <p role="alert">{error}</p>}
              <button className="primary" disabled={busy}>
                {busy ? "Aguarde…" : mode === "entrar" ? "Entrar" : "Criar senha e entrar"}
              </button>
            </form>
            {mode !== "instalar" && (
              <p className="switch">
                {mode === "entrar" ? (
                  <button type="button" className="link" onClick={() => setMode("primeiro")}>
                    Primeiro acesso ou senha redefinida
                  </button>
                ) : (
                  <button type="button" className="link" onClick={() => setMode("entrar")}>
                    Voltar para entrar
                  </button>
                )}
              </p>
            )}
            <a className="portal-link login-portal" href="/portal">
              <ExternalLink />
              Ver o portal do correspondente
            </a>
          </div>
          <div className="login-art">
            <Tiles />
          </div>
        </section>
      </main>
    </>
  );
}

function Modal({
  title,
  onClose,
  wide,
  children,
}: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className={wide ? "wide" : undefined} aria-label={title} onCancel={onClose}>
      <div className="flex items-center mb-6">
        <h2>{title}</h2>
        <button className="ml-auto" title="Fechar" onClick={onClose}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function AccountDialog({
  user,
  onClose,
  onExit,
}: {
  user: User;
  onClose: () => void;
  onExit: () => void;
}) {
  const [f, setF] = useState({ current: "", next: "", confirm: "" });
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (f.next !== f.confirm) throw Error("As senhas digitadas não são iguais.");
      await authCall("password", { current: f.current, next: f.next });
      setF({ current: "", next: "", confirm: "" });
      setNotice("Senha alterada. Seus outros acessos foram encerrados.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Minha conta" onClose={onClose}>
      <p>
        <strong>{user.name}</strong>
        <br />
        <span className="muted">
          {user.email} · {roleName[user.role]}
        </span>
      </p>
      <form onSubmit={submit} className="mt-4">
        <label>
          Senha atual
          <input
            type="password"
            value={f.current}
            onChange={(e) => setF({ ...f, current: e.target.value })}
            autoComplete="current-password"
            required
          />
        </label>
        <label>
          Nova senha (mínimo de 10 caracteres)
          <input
            type="password"
            value={f.next}
            onChange={(e) => setF({ ...f, next: e.target.value })}
            autoComplete="new-password"
            required
          />
        </label>
        <label>
          Repita a nova senha
          <input
            type="password"
            value={f.confirm}
            onChange={(e) => setF({ ...f, confirm: e.target.value })}
            autoComplete="new-password"
            required
          />
        </label>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <div className="flex gap-2 justify-between mt-5">
          <button
            type="button"
            onClick={async () => {
              await authCall("logout").catch(() => null);
              onExit();
            }}
          >
            <LogOut />
            Sair
          </button>
          <button className="primary" disabled={busy}>
            Alterar senha
          </button>
        </div>
      </form>
    </Modal>
  );
}

type Row = {
  id: number;
  email: string;
  name: string;
  role: User["role"];
  active: boolean;
  pending: boolean;
  expires: string | null;
  self: boolean;
};

export function UsersDialog({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [f, setF] = useState({ name: "", email: "", role: "analista" });
  const [error, setError] = useState(""),
    [issued, setIssued] = useState<{ email: string; code: string }>(),
    [copied, setCopied] = useState(false),
    [busy, setBusy] = useState(false);
  const call = (op: string, data: unknown = {}) => authCall(op, data, "/api/users");
  const load = () =>
    call("list")
      .then((b) => setRows(b.rows))
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);
  async function act(fn: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const state = (u: Row) =>
    !u.active ? "Desativado" : u.pending ? "Aguardando primeiro acesso" : "Ativo";
  return (
    <Modal title="Usuários" onClose={onClose} wide>
      <form
        className="invite"
        onSubmit={(e) => {
          e.preventDefault();
          act(async () => {
            const { code } = await call("invite", f);
            setIssued({ email: f.email.trim().toLowerCase(), code });
            setCopied(false);
            setF({ name: "", email: "", role: "analista" });
          });
        }}
      >
        <label>
          Nome
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        </label>
        <label>
          E-mail
          <input
            type="email"
            value={f.email}
            onChange={(e) => setF({ ...f, email: e.target.value })}
            required
          />
        </label>
        <label>
          Perfil
          <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
            <option value="analista">Analista</option>
            <option value="admin">Administrador</option>
          </select>
        </label>
        <button className="primary" disabled={busy}>
          Convidar
        </button>
      </form>
      {issued && (
        <div role="status" className="issued">
          <p>
            Código de primeiro acesso de <strong>{issued.email}</strong> (vale por 72 horas e
            aparece só agora):
          </p>
          <p>
            <code>{issued.code}</code>{" "}
            <button
              type="button"
              title="Copiar código"
              onClick={() =>
                navigator.clipboard?.writeText(issued.code).then(() => setCopied(true))
              }
            >
              <Copy />
              {copied ? "Copiado" : "Copiar"}
            </button>
          </p>
          <p className="muted">
            Entregue por um canal seguro. A pessoa abre o sistema, escolhe “Primeiro acesso” e
            cria a própria senha.
          </p>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="people">
        {rows.map((u) => (
          <article key={u.id}>
            <div>
              <strong>{u.name}</strong>
              {u.self && <span className="chip active">você</span>}
              <br />
              <span className="muted">{u.email}</span>
              <br />
              <span className={"chip " + (u.active ? (u.pending ? "soon" : "active") : "ended")}>
                {state(u)}
              </span>
            </div>
            <div className="actions">
              <select
                aria-label={"Perfil de " + u.name}
                value={u.role}
                disabled={busy || u.self}
                onChange={(e) =>
                  act(async () => {
                    await call("update", { id: u.id, role: e.target.value });
                  })
                }
              >
                <option value="analista">Analista</option>
                <option value="admin">Administrador</option>
              </select>
              {!u.self && (
                <>
                  <button
                    disabled={busy || !u.active}
                    onClick={() =>
                      act(async () => {
                        const { code } = await call("reissue", { id: u.id });
                        setIssued({ email: u.email, code });
                        setCopied(false);
                      })
                    }
                  >
                    Redefinir acesso
                  </button>
                  <button
                    disabled={busy}
                    className={u.active ? "danger" : undefined}
                    onClick={() =>
                      act(async () => {
                        await call("update", { id: u.id, active: !u.active });
                      })
                    }
                  >
                    {u.active ? "Desativar" : "Reativar"}
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
    </Modal>
  );
}
