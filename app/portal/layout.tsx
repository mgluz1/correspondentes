import "./portal.css";
import Link from "next/link";
import type { Metadata } from "next";
import { Nav } from "./nav";

// Portal em desenvolvimento: fora dos buscadores até a GoiásFomento autorizar a abertura.
export const metadata: Metadata = {
  title: { default: "Portal de Correspondentes | GoiásFomento", template: "%s | Portal de Correspondentes" },
  description: "Solicite o credenciamento como correspondente da GoiásFomento e acompanhe cada etapa.",
  robots: { index: false, follow: false },
};

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="portal">
      <div className="notice" role="note">
        <div className="wrap">
          <strong>Portal em desenvolvimento.</strong> Não envie dados reais por enquanto: use apenas informações
          fictícias de teste.
        </div>
      </div>
      <header className="ph">
        <div className="wrap pbar">
          <Link href="/portal" className="brand">
            <img src="/goias.png" width="104" alt="GoiásFomento" />
            <span>
              <strong>Portal de Correspondentes</strong>
              <small>Credenciamento e acompanhamento</small>
            </span>
          </Link>
          <Nav />
        </div>
      </header>
      {children}
      <footer className="pf">
        <div className="wrap cols">
          <div>
            <strong>GoiásFomento · GELIC</strong>
            <br />
            Gerência de Licitações e Contratos
          </div>
          <div>
            A GELIC <strong>nunca</strong> pede senha do SEI, selfie ou token.
            <br />
            <Link href="/portal/sei">Como se cadastrar no SEI</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
