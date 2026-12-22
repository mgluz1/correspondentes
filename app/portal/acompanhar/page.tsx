import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound, Ticket } from "lucide-react";

export const metadata: Metadata = { title: "Acompanhar solicitação" };

export default function Page() {
  return (
    <main>
      <div className="narrow">
        <h1 className="title">Acompanhar solicitação</h1>
        <p>Veja em que etapa está a sua solicitação de credenciamento.</p>
        <div className="form soon">
          <h2>Em breve</h2>
          <p>
            O acompanhamento online ainda está em construção. Quando estiver pronto, você poderá consultar o andamento
            com segurança.
          </p>
          <ul>
            <li>
              <Ticket />
              <span>Enquanto isso, guarde o protocolo recebido ao enviar a solicitação e fale com a GELIC se precisar.</span>
            </li>
            <li>
              <KeyRound />
              <span>
                O <strong>número do protocolo sozinho não dá acesso</strong> a nenhuma informação. A consulta vai exigir
                uma confirmação enviada ao <span className="whitespace-nowrap">e-mail</span> da solicitação.
              </span>
            </li>
          </ul>
          <div className="cta">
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
