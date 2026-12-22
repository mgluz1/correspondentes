import Link from "next/link";
import { ArrowRight, ExternalLink } from "lucide-react";
import { Tiles } from "../tiles";

export default function Home() {
  return (
    <main style={{ padding: 0 }}>
      <section className="hero">
        <div className="wrap">
          <Tiles />
          <div className="hero-text">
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
        </div>
      </section>

      <section className="how">
        <div className="wrap">
          <div className="how-lead">
            <h2>Como funciona</h2>
            <p>Quatro passos, do primeiro contato à análise da GELIC.</p>
            <p>O formulário leva alguns minutos. Tenha à mão o CNPJ e os dados do representante legal.</p>
            <Link href="/portal/solicitar" className="btn primary">
              Iniciar solicitação <ArrowRight />
            </Link>
          </div>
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

      <section className="after">
        <div className="wrap">
          <div>
            <h2>Já enviou uma solicitação?</h2>
            <p>Veja como vai funcionar o acompanhamento e o que fazer enquanto ele não está disponível.</p>
            <Link href="/portal/acompanhar" className="btn">
              Acompanhar solicitação
            </Link>
          </div>
          <div>
            <h2>Sua segurança vem primeiro</h2>
            <p>
              A GELIC nunca solicita senha do SEI, selfie ou tokens, e o número do protocolo, sozinho, não dá acesso a
              nenhuma informação.
            </p>
            <p>
              Precisa emitir certidões? Use o{" "}
              <a href="https://tirador-de-certidoes-gelic.netlify.app/" target="_blank" rel="noopener noreferrer">
                Tirador de Certidões <ExternalLink />
              </a>
              , ferramenta separada da GELIC.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
