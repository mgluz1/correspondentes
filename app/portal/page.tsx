import Link from "next/link";
import { ArrowRight, ExternalLink, ShieldCheck } from "lucide-react";

export default function Home() {
  return (
    <main style={{ padding: 0 }}>
      <section className="hero">
        <div className="wrap">
          <p className="eyebrow">GoiásFomento · Correspondentes</p>
          <h1>Credencie sua entidade como correspondente.</h1>
          <p className="lead">
            Faça a solicitação em poucos minutos, saiba exatamente quais documentos reunir e acompanhe cada etapa do
            processo.
          </p>
          <div className="cta">
            <Link href="/portal/solicitar" className="btn primary">
              Quero ser correspondente <ArrowRight />
            </Link>
            <Link href="/portal/sei" className="btn">
              Como me cadastrar no SEI
            </Link>
          </div>
        </div>
      </section>

      <section className="block">
        <div className="wrap">
          <h2>Como funciona</h2>
          <p className="sub">Quatro passos, do primeiro contato à análise da GELIC.</p>
          <ol className="steps">
            <li>
              <h3>Conte quem você é</h3>
              <p>Informe a entidade, o CNPJ e o representante legal. É rápido e você revisa tudo antes de enviar.</p>
            </li>
            <li>
              <h3>Cadastre-se no SEI</h3>
              <p>
                O processo corre no SEI. Mostramos as quatro formas de cadastro de usuário externo e como cada uma
                funciona.
              </p>
            </li>
            <li>
              <h3>Reúna os documentos</h3>
              <p>A lista muda conforme o tipo de entidade. Você vê só o que se aplica ao seu caso.</p>
            </li>
            <li>
              <h3>Acompanhe</h3>
              <p>Cada solicitação recebe um protocolo. A GELIC analisa e informa se falta alguma coisa.</p>
            </li>
          </ol>
        </div>
      </section>

      <section className="block">
        <div className="wrap">
          <div className="twin">
            <div className="card">
              <h3>Pronto para começar?</h3>
              <p>O formulário leva alguns minutos. Tenha à mão o CNPJ e os dados do representante legal.</p>
              <Link href="/portal/solicitar" className="btn primary">
                Iniciar solicitação <ArrowRight />
              </Link>
            </div>
            <div className="card">
              <h3>Já enviou uma solicitação?</h3>
              <p>Veja como vai funcionar o acompanhamento e o que fazer enquanto ele não está disponível.</p>
              <Link href="/portal/acompanhar" className="btn">
                Acompanhar solicitação
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="block" style={{ paddingBottom: 64 }}>
        <div className="wrap">
          <div className="guard">
            <ShieldCheck />
            <div>
              <strong>Sua segurança vem primeiro.</strong> A GELIC nunca solicita senha do SEI, selfie ou tokens, e o
              número do protocolo, sozinho, não dá acesso a nenhuma informação. Precisa emitir certidões? Use o{" "}
              <a
                href="https://tirador-de-certidoes-gelic.netlify.app/"
                target="_blank"
                rel="noopener noreferrer"
                style={{ textDecoration: "underline" }}
              >
                Tirador de Certidões <ExternalLink style={{ width: 13, height: 13, display: "inline" }} />
              </a>
              , ferramenta separada da GELIC.
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
