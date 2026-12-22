"use client";
import { useEffect, useRef, useState } from "react";
import { X, LogOut, ExternalLink } from "lucide-react";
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

type Mode = "entrar" | "instalar";
const titles: Record<Mode, string> = {
  entrar: "Entrar",
  instalar: "Instalação do sistema",
};
const lead: Record<Mode, string> = {
  entrar: "Acesso restrito a funcionários autorizados da GELIC.",
  instalar:
    "Defina a senha do usuário gelic com o código de instalação definido no servidor.",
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
  const mode: Mode = install ? "instalar" : "entrar";
  const [f, setF] = useState({ user: "", password: "", confirm: "", code: "" });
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
      const op = mode === "entrar" ? "login" : "install";
      const body = mode === "entrar" ? { user: f.user, password: f.password } : { code: f.code, password: f.password };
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
                ? "Primeiro acesso deste ambiente de teste. Defina a senha do usuário gelic."
                : lead[mode]}
            </p>
            <form onSubmit={submit}>
              {mode === "entrar" && (
                <label>
                  Usuário
                  <input
                    value={f.user}
                    onChange={set("user")}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                  />
                </label>
              )}
              {mode === "instalar" && !open && (
                <label>
                  Código de instalação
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
          Usuário {user.email} · {roleName[user.role]}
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
