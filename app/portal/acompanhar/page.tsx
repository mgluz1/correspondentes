import type { Metadata } from "next";
import Link from "next/link";
import { Clock3, KeyRound } from "lucide-react";

export const metadata: Metadata = { title: "Acompanhar solicitação" };

export default function Page() {
  return (
    <main>
      <div className="narrow">
        <h1 className="title">Acompanhar solicitação</h1>
        <p>Veja em que etapa está a sua solicitação de credenciamento.</p>
        <div className="form soon-card">
          <div className="tick">
            <Clock3 />
          </div>
          <h2>Em breve</h2>
          <p>
            O acompanhamento online ainda está em construção. Quando estiver pronto, você poderá consultar o andamento
            com segurança.
          </p>
          <p style={{ display: "flex", gap: 8, justifyContent: "center", alignItems: "flex-start" }}>
            <KeyRound style={{ marginTop: 3 }} className="lucide" />
            <span>
              O <strong>número do protocolo sozinho não dá acesso</strong> a nenhuma informação. A consulta vai exigir
              uma confirmação enviada ao e-mail da solicitação.
            </span>
          </p>
          <p className="muted" style={{ fontSize: 13 }}>
            Enquanto isso, guarde o protocolo recebido ao enviar a solicitação e fale com a GELIC se precisar.
          </p>
          <div className="btns" style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 18 }}>
            <Link href="/portal/solicitar" className="btn primary">
              Fazer uma solicitação
            </Link>
            <Link href="/portal" className="btn">
              Voltar ao início
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
