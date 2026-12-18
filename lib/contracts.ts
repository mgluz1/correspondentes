import { format, today } from "./model";

export const kinds = ["contrato", "aditivo", "convenio"] as const;
export type Kind = (typeof kinds)[number];
export type Contract = {
  kind: Kind;
  process: string;
  modality: string;
  number: string;
  party: string;
  object: string;
  value: number | null;
  valueNote: string;
  starts: string | null;
  ends: string | null;
  termNote: string;
  cnpj: string;
  manager: string;
  opened: string | null;
  signed: string | null;
};
export type ContractRow = Contract & { id: number; version: number };
export class ContractError extends Error {}

export const blankContract = (kind: Kind): Contract => ({
  kind,
  process: "",
  modality: "",
  number: "",
  party: "",
  object: "",
  value: null,
  valueNote: "",
  starts: null,
  ends: null,
  termNote: "",
  cnpj: "",
  manager: "",
  opened: null,
  signed: null,
});

const iso = /^\d{4}-\d{2}-\d{2}$/;
export const validDate = (v: string) =>
  iso.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;
export const days = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 864e5);

export function money(v: number | null) {
  return v === null
    ? ""
    : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
/** Lê "19.896,00", "R$ 1.234,5" ou "1234.56". Devolve null se não for número. */
export function parseMoney(s: string) {
  const t = s.replace(/R\$|\s/g, "");
  if (!/^-?[\d.,]+$/.test(t)) return null;
  const n = Number(
    t.includes(",")
      ? /^-?\d{1,3}(\.\d{3})*,\d{1,2}$|^-?\d+,\d{1,2}$/.test(t)
        ? t.replace(/\./g, "").replace(",", ".")
        : NaN
      : /^-?\d{1,3}(\.\d{3})+$/.test(t)
        ? t.replace(/\./g, "")
        : t,
  );
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

export type Term = "none" | "ended" | "soon" | "active";
export function term(c: Contract, now = today()): Term {
  if (!c.ends) return "none";
  if (c.ends < now) return "ended";
  return days(now, c.ends) <= 90 ? "soon" : "active";
}

export const clean = (v: unknown, max = 2000) =>
  String(v ?? "")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
export function formatCnpj(v: string) {
  const d = v.replace(/\D/g, "");
  return d.length === 14 ? format(d) : clean(v, 40);
}

export function checkContract(raw: Contract): Contract {
  if (!kinds.includes(raw.kind)) throw new ContractError("Tipo inválido.");
  const c: Contract = {
    kind: raw.kind,
    process: clean(raw.process, 40).replace(/\D/g, ""),
    modality: clean(raw.modality, 200),
    number: clean(raw.number, 200),
    party: clean(raw.party, 300),
    object: clean(raw.object),
    value: raw.value === null || raw.value === undefined ? null : Number(raw.value),
    valueNote: clean(raw.valueNote, 300),
    starts: raw.starts || null,
    ends: raw.ends || null,
    termNote: clean(raw.termNote, 300),
    cnpj: formatCnpj(String(raw.cnpj ?? "")),
    manager: clean(raw.manager, 200),
    opened: raw.kind === "contrato" ? raw.opened || null : null,
    signed: raw.kind === "contrato" ? raw.signed || null : null,
  };
  if (!c.party)
    throw new ContractError(
      c.kind === "convenio" ? "Informe o município." : "Informe a empresa.",
    );
  if (!c.number) throw new ContractError("Informe o número.");
  if (c.value !== null && (!Number.isFinite(c.value) || c.value < 0))
    throw new ContractError("Valor inválido.");
  for (const d of [c.starts, c.ends, c.opened, c.signed])
    if (d !== null && !validDate(d)) throw new ContractError("Data inválida.");
  return c;
}

