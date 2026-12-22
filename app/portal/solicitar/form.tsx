"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { Check, CheckCircle2, Copy, FileCheck2 } from "lucide-react";
import { validCnpj } from "../../../lib/model";
import {
  kindInfo,
  portalKinds,
  maskCnpj,
  maskPhone,
  digits,
  validEmail,
  type Kind,
} from "../../../lib/portal";

// Os dados ficam só na memória desta página: nada vai para localStorage ou cookies.
type Data = {
  kind: Kind | "";
  name: string;
  cnpj: string;
  city: string;
  repName: string;
  repRole: string;
  repEmail: string;
  repPhone: string;
  sei: "tem" | "vai" | "";
  agree: boolean;
  site: string;
};
const empty: Data = {
  kind: "",
  name: "",
  cnpj: "",
  city: "",
  repName: "",
  repRole: "",
  repEmail: "",
  repPhone: "",
  sei: "",
  agree: false,
  site: "",
};
const steps = ["Entidade", "Representante", "SEI", "Documentos", "Revisão"];

function problem(step: number, d: Data): string {
  if (step === 0) {
    if (!d.kind) return "Escolha o tipo de entidade.";
    if (d.name.trim().length < 3) return "Informe o nome da entidade.";
    if (!validCnpj(digits(d.cnpj))) return "Confira o CNPJ: ele não parece válido.";
  }
  if (step === 1) {
    if (d.repName.trim().split(/\s+/).length < 2) return "Informe o nome completo do representante legal.";
    if (!validEmail(d.repEmail.trim())) return "Informe um e-mail válido para contato.";
    const phone = digits(d.repPhone);
    if (phone && (phone.length < 10 || phone.length > 11)) return "Telefone com DDD, por exemplo (62) 99999-9999.";
  }
  if (step === 2 && !d.sei) return "Diga em que ponto está o seu cadastro no SEI.";
  if (step === 4 && !d.agree) return "Para enviar, confirme que as informações estão corretas.";
  return "";
}

export function Form() {
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Data>(empty);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [protocol, setProtocol] = useState("");
  const [copied, setCopied] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const set = <K extends keyof Data>(k: K, v: Data[K]) => setD((o) => ({ ...o, [k]: v }));
  const info = d.kind ? kindInfo[d.kind] : null;

  const go = (to: number) => {
    setError("");
    setStep(to);
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const next = () => {
    const issue = problem(step, d);
    if (issue) return setError(issue);
    go(step + 1);
  };
  const send = async () => {
    const issue = problem(4, d);
    if (issue) return setError(issue);
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/portal?op=submit", {
        method: "POST",
        headers: { "content-type": "application/json", "x-gelic": "1" },
        body: JSON.stringify(d),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Não foi possível enviar agora.");
      setProtocol(body.protocol);
      setD(empty);
      top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível enviar agora.");
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    await navigator.clipboard?.writeText(protocol).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (protocol)
    return (
      <div ref={top} className="form done-card" aria-live="polite">
        <div className="tick">
          <CheckCircle2 />
        </div>
        <h2>Solicitação recebida</h2>
        <p>Guarde o número do protocolo. Você vai precisar dele para falar com a GELIC sobre esta solicitação.</p>
        <div className="protocol">
          <code>{protocol}</code>
          <button type="button" onClick={copy} aria-label="Copiar protocolo">
            <Copy /> {copied ? "Copiado" : "Copiar"}
          </button>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>
          O protocolo identifica a solicitação, mas <strong>sozinho não dá acesso</strong> a nenhuma informação.
        </p>
        <p>
          <strong>Próximo passo:</strong> se ainda não tem cadastro de usuário externo no SEI, comece por ele.
        </p>
        <div className="btns">
          <Link href="/portal/sei" className="btn primary">
            Como me cadastrar no SEI
          </Link>
          <Link href="/portal" className="btn">
            Voltar ao início
          </Link>
        </div>
      </div>
    );

  return (
    <div ref={top}>
      <ol className="pstages" aria-label="Etapas">
        {steps.map((s, i) => (
          <li key={s} className={i < step ? "done" : i === step ? "now" : ""} aria-current={i === step ? "step" : undefined}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      <form
        className="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (step === 4) send();
          else next();
        }}
      >
        {step === 0 && (
          <>
            <h2>Sobre a entidade</h2>
            <p>Que tipo de entidade quer ser correspondente?</p>
            <div className="choices" role="radiogroup" aria-label="Tipo de entidade">
              {portalKinds.map((k) => (
                <label key={k} className="choice">
                  <input type="radio" name="kind" checked={d.kind === k} onChange={() => set("kind", k)} />
                  <div>
                    <strong>{kindInfo[k].label}</strong>
                    <span>{kindInfo[k].hint}</span>
                  </div>
                </label>
              ))}
            </div>
            <label>
              {info?.nameLabel ?? "Nome da entidade"}
              <input type="text" value={d.name} onChange={(e) => set("name", e.target.value)} maxLength={160} autoComplete="organization" />
            </label>
            <div className="grid2">
              <label>
                CNPJ
                <input
                  type="text"
                  inputMode="numeric"
                  value={d.cnpj}
                  onChange={(e) => set("cnpj", maskCnpj(e.target.value))}
                  placeholder="00.000.000/0000-00"
                  autoComplete="off"
                />
              </label>
              <label>
                <span>
                  Cidade <small>(opcional)</small>
                </span>
                <input type="text" value={d.city} onChange={(e) => set("city", e.target.value)} maxLength={80} autoComplete="address-level2" />
              </label>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h2>Representante legal</h2>
            <p>Quem responde pela entidade neste processo.</p>
            <label>
              Nome completo
              <input type="text" value={d.repName} onChange={(e) => set("repName", e.target.value)} maxLength={120} autoComplete="name" />
            </label>
            <div className="grid2">
              <label>
                <span>
                  Cargo ou função <small>(opcional)</small>
                </span>
                <input type="text" value={d.repRole} onChange={(e) => set("repRole", e.target.value)} maxLength={80} autoComplete="organization-title" />
              </label>
              <label>
                <span>
                  Telefone <small>(opcional)</small>
                </span>
                <input
                  type="tel"
                  value={d.repPhone}
                  onChange={(e) => set("repPhone", maskPhone(e.target.value))}
                  placeholder="(62) 99999-9999"
                  autoComplete="tel"
                />
              </label>
            </div>
            <label>
              E-mail de contato
              <input type="email" value={d.repEmail} onChange={(e) => set("repEmail", e.target.value)} maxLength={160} autoComplete="email" />
            </label>
          </>
        )}

        {step === 2 && (
          <>
            <h2>Cadastro no SEI</h2>
            <p>O processo de credenciamento corre no SEI. Em que ponto você está?</p>
            <div className="choices" role="radiogroup" aria-label="Cadastro no SEI">
              <label className="choice">
                <input type="radio" name="sei" checked={d.sei === "tem"} onChange={() => set("sei", "tem")} />
                <div>
                  <strong>Já tenho cadastro de usuário externo no SEI</strong>
                  <span>O cadastro está liberado e consigo acessar o sistema.</span>
                </div>
              </label>
              <label className="choice">
                <input type="radio" name="sei" checked={d.sei === "vai"} onChange={() => set("sei", "vai")} />
                <div>
                  <strong>Ainda vou fazer o cadastro</strong>
                  <span>Sem problema: depois do envio mostramos o passo a passo.</span>
                </div>
              </label>
            </div>
            <div className="notice-box">
              Nunca informe aqui sua senha do SEI. O portal não pede senha, selfie nem token.
            </div>
          </>
        )}

        {step === 3 && info && (
          <>
            <h2>Documentos que você vai precisar</h2>
            <p>
              Lista para <strong>{info.label.toLowerCase()}</strong>. Nesta etapa você só confere: o envio dos arquivos
              será habilitado mais adiante.
            </p>
            <ul className="checklist">
              {info.docs.map((doc) => (
                <li key={doc.name}>
                  <FileCheck2 />
                  <div>
                    <strong>{doc.name}</strong>
                    {!doc.required && <span className="opt">se aplicável</span>}
                    {doc.note && <em>{doc.note}</em>}
                  </div>
                </li>
              ))}
            </ul>
            <div className="notice-box">
              Lista preliminar, sujeita à confirmação da GELIC. Documentos exigidos podem variar conforme o caso.
            </div>
          </>
        )}

        {step === 4 && info && (
          <>
            <h2>Revise e envie</h2>
            <p>Confira os dados. Se algo estiver errado, volte e corrija.</p>
            <dl className="review">
              <dt>Tipo</dt>
              <dd>{info.label}</dd>
              <dt>{info.nameLabel}</dt>
              <dd>{d.name}</dd>
              <dt>CNPJ</dt>
              <dd>{d.cnpj}</dd>
              {d.city && (
                <>
                  <dt>Cidade</dt>
                  <dd>{d.city}</dd>
                </>
              )}
              <dt>Representante</dt>
              <dd>
                {d.repName}
                {d.repRole && ` · ${d.repRole}`}
              </dd>
              <dt>E-mail</dt>
              <dd>{d.repEmail}</dd>
              {d.repPhone && (
                <>
                  <dt>Telefone</dt>
                  <dd>{d.repPhone}</dd>
                </>
              )}
              <dt>SEI</dt>
              <dd>{d.sei === "tem" ? "Já tenho cadastro" : "Ainda vou fazer o cadastro"}</dd>
            </dl>
            <label className="consent">
              <input type="checkbox" checked={d.agree} onChange={(e) => set("agree", e.target.checked)} />
              <span>Confirmo que as informações estão corretas e autorizo a GELIC a usá-las para analisar esta solicitação.</span>
            </label>
            <div className="trap" aria-hidden="true">
              <label>
                Não preencha este campo
                <input type="text" tabIndex={-1} autoComplete="off" value={d.site} onChange={(e) => set("site", e.target.value)} />
              </label>
            </div>
          </>
        )}

        {error && <p role="alert">{error}</p>}
        <div className="actions">
          {step > 0 ? (
            <button type="button" onClick={() => go(step - 1)} disabled={busy}>
              Voltar
            </button>
          ) : (
            <span />
          )}
          <button type="submit" className="primary" disabled={busy}>
            {step === 4 ? (busy ? "Enviando…" : "Enviar solicitação") : "Continuar"}
            {step === 4 && !busy && <Check />}
          </button>
        </div>
      </form>
    </div>
  );
}
