import type { Metadata } from "next";
import { ExternalLink, Mail, Phone, ShieldAlert } from "lucide-react";

export const metadata: Metadata = { title: "Cadastro no SEI" };

const pre = [
  "Faça o Pré-Cadastro no site do SEI Goiás.",
  "Preencha o Termo de Declaração de Concordância e Veracidade, sem abreviações e com os mesmos dados do pré-cadastro. Só é aceito o Termo vigente em 2021, que está disponível no guia oficial.",
];
const modes = [
  {
    title: "Selfie pelo celular",
    text: "Autenticação por autorretrato, conforme a Portaria nº 483/2021-SEAD.",
    steps: [
      ...pre,
      "Assine o Termo com assinatura idêntica à do documento que aparecerá na selfie.",
      "Posicione seu documento de identificação, com foto recente, e tire uma selfie que mostre o documento legível ao lado do rosto. Se for o RG, mostre o lado da foto e da assinatura.",
      "Envie um e-mail para sei@goias.gov.br com o assunto CADASTRO DE USUÁRIO EXTERNO e, em anexo, o Termo assinado, a cópia legível do documento de identificação e o arquivo da selfie.",
      "Guarde o original do Termo: o usuário externo deve mantê-lo para verificação futura.",
      "O SEI verifica a documentação e, se houver divergência, pode pedir novos documentos ou selfies. Após a liberação, você recebe um e-mail com o resultado.",
    ],
  },
  {
    title: "Certificado digital (ICP-Brasil)",
    text: "Para quem já possui certificado digital no padrão ICP-Brasil.",
    steps: [
      ...pre,
      "Assine o Termo eletronicamente, com o seu token (Certificado Digital ICP-Brasil).",
      "Envie um e-mail para sei@goias.gov.br com o assunto CADASTRO DE USUÁRIO EXTERNO e, em anexo, o Termo assinado com o certificado e a cópia legível, em alta resolução, do documento de identificação.",
      "O SEI valida a assinatura digital e, se houver divergência, pode pedir novos documentos. Após a liberação, você recebe um e-mail com o resultado.",
    ],
  },
  {
    title: "Entrega presencial",
    text: "Entrega da documentação na Secretaria de Estado da Administração (SEAD), em horário comercial.",
    steps: [
      ...pre,
      "Compareça ao endereço abaixo levando o Termo preenchido, para assinar na presença do servidor, uma cópia legível do documento de identificação e o original do documento, para conferência.",
      "O SEI verifica a documentação e, se houver divergência, pode pedir novos documentos. Após a liberação, você recebe um e-mail com o resultado.",
    ],
    address:
      "Secretaria de Estado da Administração (SEAD) · Av. Universitária, 609, 2º andar, Gerência de Logística Documental (GELD), Setor Leste Universitário, Goiânia-GO, CEP 74610-250",
  },
  {
    title: "Correios ou entrega por terceiros",
    text: "Envio da documentação com firma reconhecida em cartório.",
    steps: [
      ...pre,
      "Em cartório, faça o reconhecimento de firma da sua assinatura no Termo por verdadeira ou por autenticidade. Não é aceito o reconhecimento por semelhança. Providencie também fotocópia autenticada dos seus documentos pessoais.",
      "Envie ao endereço abaixo, aos cuidados da Equipe SEI, o Termo assinado e com firma reconhecida e a fotocópia autenticada dos documentos pessoais.",
      "O SEI verifica a documentação e, se houver divergência, pode pedir novos documentos. Após a liberação, você recebe um e-mail com o resultado.",
    ],
    address:
      "SEAD · Equipe SEI · Av. Universitária, 609, 2º andar, Gerência de Logística Documental (GELD), Setor Leste Universitário, Goiânia-GO, CEP 74610-250",
  },
];

export default function Page() {
  return (
    <main>
      <div className="narrow prose">
        <h1 className="title">Como se cadastrar no SEI</h1>
        <p>
          O cadastro de <strong>usuário externo</strong> no SEI Goiás serve para assinar contratos, convênios e
          documentos com o Poder Executivo do Estado de Goiás. Existem quatro formas de fazê-lo, e todas começam pelo
          Pré-Cadastro e pelo Termo de Declaração de Concordância e Veracidade.
        </p>

        <p style={{ margin: "18px 0" }}>
          <a
            className="btn primary"
            href="http://sei.goias.gov.br/como_se_cadastrar-externo.php"
            target="_blank"
            rel="noopener noreferrer"
          >
            Guia oficial do SEI Goiás <ExternalLink />
          </a>
        </p>

        <div className="warnbox" role="note">
          <ShieldAlert />
          <div>
            <strong>Cuidado com golpes.</strong> Este portal e a GELIC <strong>nunca</strong> pedem sua senha do SEI,
            selfie, documento de identificação ou token. Termo, selfie e documentos do cadastro vão somente ao SEI
            Goiás, pelos canais oficiais descritos no guia deles.
          </div>
        </div>

        <h2>Escolha a forma que combina com você</h2>
        {modes.map((m, i) => (
          <details key={m.title} className="mode" open={i === 0}>
            <summary>{m.title}</summary>
            <div className="inner">
              <p>{m.text}</p>
              <ol>
                {m.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              {m.address && (
                <p>
                  <strong>Endereço:</strong> {m.address}
                </p>
              )}
            </div>
          </details>
        ))}

        <p className="muted" style={{ fontSize: 13, marginTop: 14 }}>
          Resumo do guia oficial do SEI Goiás. Os requisitos são definidos por eles e podem mudar: confira sempre o
          guia oficial.
        </p>

        <h2>Dúvidas sobre o cadastro</h2>
        <p>Fale com o suporte do SEI Goiás:</p>
        <ul style={{ listStyle: "none", margin: "8px 0" }}>
          <li style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Mail className="lucide" /> <a href="mailto:sei@goias.gov.br">sei@goias.gov.br</a>
          </li>
          <li style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Phone className="lucide" /> <a href="tel:+556232018765">(62) 3201-8765</a>
          </li>
        </ul>
      </div>
    </main>
  );
}
