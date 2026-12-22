import { validCnpj } from "./model";

export const kinds = ["empresa", "municipio", "outra"] as const;
export type Kind = (typeof kinds)[number];
/** Tipos oferecidos no portal. Município não solicita por aqui, mas segue válido para pedidos já recebidos. */
export const portalKinds: readonly Kind[] = ["empresa", "outra"];
export type Doc = { name: string; note?: string; required: boolean };

/**
 * Listas PRELIMINARES de documentos por tipo de entidade.
 * A GELIC precisa validar cada lista antes do uso real (contexto do projeto, seções 4 e 10).
 */
export const kindInfo: Record<
  Kind,
  { label: string; hint: string; nameLabel: string; docs: Doc[] }
> = {
  empresa: {
    label: "Empresa",
    hint: "Sociedade empresária, MEI ou empresário individual",
    nameLabel: "Razão social",
    docs: [
      { name: "Ato constitutivo atualizado", note: "Contrato social, requerimento de empresário ou equivalente.", required: true },
      { name: "Comprovante de inscrição no CNPJ", required: true },
      { name: "Documento de identificação do representante legal", note: "Com foto e CPF.", required: true },
      { name: "Comprovante de endereço da empresa", required: true },
      { name: "Procuração", note: "Somente se o representante não constar do ato constitutivo.", required: false },
    ],
  },
  municipio: {
    label: "Prefeitura ou órgão municipal",
    hint: "Município que deseja firmar termo de adesão",
    nameLabel: "Nome da prefeitura ou do órgão",
    docs: [
      { name: "Ofício de solicitação de adesão", required: true },
      { name: "Diploma da Justiça Eleitoral", note: "Do chefe do Poder Executivo.", required: true },
      { name: "Termo de posse", required: true },
      { name: "Comprovante de CNPJ e de endereço da prefeitura", required: true },
      { name: "Documento de identificação e CPF do representante", required: true },
      { name: "Qualificação do representante", note: "Nacionalidade, estado civil e profissão.", required: true },
      { name: "Comprovante de residência do representante", required: false },
    ],
  },
  outra: {
    label: "Associação ou outra entidade",
    hint: "Associações, cooperativas, sindicatos e demais entidades",
    nameLabel: "Nome da entidade",
    docs: [
      { name: "Estatuto ou ato constitutivo vigente", required: true },
      { name: "Ata de eleição e posse da diretoria atual", required: true },
      { name: "Comprovante de inscrição no CNPJ", required: true },
      { name: "Documento de identificação e CPF do representante", required: true },
      { name: "Comprovante de endereço da entidade", required: true },
    ],
  },
};

/** Aba do painel onde a solicitação concluída fica cadastrada. */
export const recordTab = (kind: Kind) => (kind === "municipio" ? "Termos de Adesão" : "Correspondentes");
/** Nome sugerido para o cadastro, no padrão das duas abas (maiúsculas; município como "Termo de Adesão X"). */
export function recordName(kind: Kind, name: string, city: string) {
  if (kind !== "municipio") return name.toLocaleUpperCase("pt-BR");
  const place = (city || name)
    .replace(/^(prefeitura(\s+municipal)?|munic[ií]pio)\s+(de|do|da|dos|das)\s+/i, "")
    .replace(/\s*[-/]\s*GO$/i, "");
  return ("Termo de Adesão " + place).toLocaleUpperCase("pt-BR");
}

export type Request = {
  kind: Kind;
  name: string;
  cnpj: string;
  city: string;
  repName: string;
  repRole: string;
  repEmail: string;
  repPhone: string;
  sei: "tem" | "vai";
};
export class PortalError extends Error {}

const clean = (v: unknown, max: number) =>
  typeof v === "string"
    ? v.replace(/[\u200b-\u200d\ufeff\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, max)
    : "";
export const digits = (v: unknown) => (typeof v === "string" ? v.replace(/\D/g, "") : "");
export const validEmail = (s: string) =>
  s.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);

/** Valida e normaliza. As mensagens falam com quem preenche o formulário. */
export function checkRequest(data: Record<string, unknown>): Request {
  const kind = data.kind as Kind;
  if (!portalKinds.includes(kind)) throw new PortalError("Escolha o tipo de entidade.");
  const name = clean(data.name, 160);
  if (name.length < 3) throw new PortalError("Informe o nome da entidade.");
  const cnpj = digits(data.cnpj);
  if (!validCnpj(cnpj)) throw new PortalError("Confira o CNPJ: ele não parece válido.");
  const repName = clean(data.repName, 120);
  if (repName.split(" ").length < 2) throw new PortalError("Informe o nome completo do representante legal.");
  const repEmail = clean(data.repEmail, 160).toLowerCase();
  if (!validEmail(repEmail)) throw new PortalError("Informe um e-mail válido para contato.");
  const repPhone = digits(data.repPhone);
  if (repPhone && (repPhone.length < 10 || repPhone.length > 11))
    throw new PortalError("Telefone com DDD, por exemplo (62) 99999-9999.");
  if (data.sei !== "tem" && data.sei !== "vai")
    throw new PortalError("Diga em que ponto está o seu cadastro no SEI.");
  return {
    kind,
    name,
    cnpj,
    city: clean(data.city, 80),
    repName,
    repRole: clean(data.repRole, 80),
    repEmail,
    repPhone,
    sei: data.sei,
  };
}

export const maskCnpj = (v: string) => {
  const d = digits(v).slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
};
export const maskPhone = (v: string) => {
  const d = digits(v).slice(0, 11);
  return d.length > 10
    ? d.replace(/^(\d{2})(\d{5})(\d{0,4})/, "($1) $2-$3")
    : d.replace(/^(\d{2})(\d{0,4})(\d{0,4})/, (_, a, b, c) => (b ? `(${a}) ${b}${c ? "-" + c : ""}` : a ? `(${a}` : ""));
};

/** Fluxo operacional da solicitação (contexto do projeto, seção 6). Status operacional não é decisão de credenciamento. */
export const statuses = [
  "recebida",
  "em_analise",
  "com_pendencias",
  "conferida",
  "encaminhada",
  "concluida",
  "cancelada",
] as const;
export type Status = (typeof statuses)[number];
export const statusInfo: Record<Status, { label: string; hint: string }> = {
  recebida: { label: "Recebida", hint: "Aguardando o início da análise" },
  em_analise: { label: "Em análise", hint: "A equipe da GELIC está analisando" },
  com_pendencias: { label: "Com pendências", hint: "Falta algo do interessado" },
  conferida: { label: "Documentação conferida", hint: "Conferência concluída pela equipe" },
  encaminhada: { label: "Encaminhada ao SEI", hint: "Seguiu para o processo no SEI" },
  concluida: { label: "Concluída no SEI", hint: "Evento confirmado pela equipe" },
  cancelada: { label: "Cancelada ou arquivada", hint: "Encerrada sem seguimento" },
};
/** Estados em andamento: só um por CNPJ (índice único no banco). */
export const openStatuses: readonly Status[] = ["recebida", "em_analise", "com_pendencias", "conferida", "encaminhada"];
export const moves: Record<Status, Status[]> = {
  recebida: ["em_analise", "cancelada"],
  em_analise: ["com_pendencias", "conferida", "cancelada"],
  com_pendencias: ["em_analise", "cancelada"],
  conferida: ["encaminhada", "em_analise", "cancelada"],
  encaminhada: ["concluida", "em_analise", "cancelada"],
  concluida: ["em_analise"],
  cancelada: ["em_analise"],
};
/** Pendência, cancelamento e qualquer volta no fluxo (reabertura) exigem motivo, que fica na trilha. */
export function reasonNeeded(from: Status, to: Status) {
  if (to === "com_pendencias" || to === "cancelada") return true;
  return statuses.indexOf(to) < statuses.indexOf(from) && from !== "com_pendencias";
}
export type RequestRow = {
  id: number;
  protocol: string;
  kind: Kind;
  name: string;
  cnpj: string;
  city: string;
  repName: string;
  repRole: string;
  repEmail: string;
  repPhone: string;
  sei: "tem" | "vai";
  status: Status;
  owner: string;
  seiProcess: string;
  concluded: string | null;
  note: string;
  version: number;
  created: string;
  updated: string;
};
export type RequestEvent = { id: number; actor: string; action: string; detail: string; at: string };
