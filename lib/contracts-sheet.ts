import Excel from "exceljs";
import { today } from "./model";
import {
  type Contract,
  blankContract,
  checkContract,
  clean,
  ContractError,
  days,
  kinds,
  parseMoney,
  validDate,
} from "./contracts";

/* ---------- Planilha ---------- */

const year = () => today().slice(0, 4);
const layout = {
  contrato: {
    sheet: "CONTRATOS",
    title: (y: string) =>
      "RELAÇÃO DE TERMOS DE CONTRATOS CELEBRADOS EM ATÉ DEZEMBRO - " + y,
    headers: [
      "PROCESSO",
      "LICITAÇÃO/MODALIDADE E N° ",
      "NÚMERO DO CONTRATO",
      "CONTRATADA",
      "OBJETO",
      "VALOR ANUAL R$",
      "VIGÊNCIA",
      "CNPJ",
      "CONTRATO ORIGINAL",
      "GESTOR",
      "DATAS (Inicial - Final)",
      "Cálculo de Tempo (DIAS)",
    ],
    widths: [18.1, 29.6, 31.6, 27.9, 51, 21.6, 17.9, 21.9, 22.6, 23.6, 21.9, 22.7],
  },
  aditivo: {
    sheet: "ADITIVOS",
    title: (y: string) =>
      "RELAÇÃO DE TERMOS ADITIVOS CELEBRADOS EM ATÉ DEZEMBRO - " + y,
    headers: [
      "PROCESSO",
      "EMPRESA",
      "OBJETO",
      "ADITIVO",
      "CNPJ",
      "VALOR ANUAL R$",
      "VIGÊNCIA",
      "GESTOR",
    ],
    widths: [29.9, 31.3, 44.9, 26, 24.9, 30.4, 33.3, 45],
  },
  convenio: {
    sheet: "CONVÊNIOS",
    title: (y: string) =>
      "RELAÇÃO DE TERMOS DE CONVÊNIOS CELEBRADOS PELA AGÊNCIA DE FOMENTO DE GOIAS S/A - " +
      y,
    headers: [
      "PROCESSO",
      "LICITAÇÃO/MODALIDADE E N° ",
      "NÚMERO DO CONVÊNIO",
      "MUNICÍPIO",
      "OBJETO",
      "VALOR ANUAL R$",
      "VIGÊNCIA",
      "CNPJ",
      "CONTRATO ORIGINAL",
      "GESTOR",
    ],
    widths: [22.4, 27.6, 26.3, 20, 43.9, 23.1, 18.6, 19.4, 29, 27.4],
  },
} as const;

const br = (d: string) => d.split("-").reverse().join("/");
const utc = (d: string) => new Date(d + "T00:00:00Z");
function cellDate(v: unknown) {
  if (v instanceof Date && !isNaN(+v)) return v.toISOString().slice(0, 10);
  const m = clean(v).match(/^(\d{2})\/(\d{2})\/(\d{4})\.?$/);
  const d = m ? `${m[3]}-${m[2]}-${m[1]}` : "";
  return d && validDate(d) ? d : null;
}
function cellText(v: unknown) {
  if (v && typeof v === "object" && "richText" in v)
    return (v as { richText: { text: string }[] }).richText
      .map((t) => t.text)
      .join("");
  if (v && typeof v === "object" && "result" in v)
    return cellText((v as { result: unknown }).result);
  if (v instanceof Date) return br(v.toISOString().slice(0, 10));
  return clean(v);
}
function cellValue(v: unknown) {
  if (typeof v === "number") return { value: Math.round(v * 100) / 100, valueNote: "" };
  const t = cellText(v);
  const n = parseMoney(t);
  return n === null ? { value: null, valueNote: t } : { value: n, valueNote: "" };
}
function range(v: unknown) {
  const t = cellText(v);
  const m = t.match(
    /^(\d{2}\/\d{2}\/\d{4})\s*(?:a|e|-|até)\s*(\d{2}\/\d{2}\/\d{4})\.?$/i,
  );
  if (!m) return null;
  const [a, b] = [cellDate(m[1]), cellDate(m[2])];
  return a && b ? [a, b] : null;
}

export type Preview = Contract & { warnings: string[] };
export async function readContracts(file: File) {
  if (!file || file.size > 4000000)
    throw new ContractError("Selecione um XLSX de até 4 MB.");
  const book = new Excel.Workbook();
  try {
    await book.xlsx.load(await file.arrayBuffer());
  } catch {
    throw new ContractError("Arquivo XLSX inválido.");
  }
  const rows: Preview[] = [];
  for (const kind of kinds) {
    const name = layout[kind].sheet;
    const s = book.worksheets.find((w) =>
      w.name.toUpperCase().replace(/\s+/g, " ").startsWith(name),
    );
    if (!s) continue;
    if (s.rowCount > 5000) throw new ContractError("Aba " + s.name + " muito grande.");
    let header = 0;
    s.eachRow((r, i) => {
      const get = (n: number) => r.getCell(n).value;
      if (!header) {
        if (cellText(get(1)).toUpperCase() === "PROCESSO") header = i;
        return;
      }
      const cells = layout[kind].headers.map((_, j) => get(j + 1));
      if (cells.every((v) => v == null || cellText(v) === "")) return;
      const warnings: string[] = [];
      const c = blankContract(kind);
      c.process = cellText(cells[0]).replace(/\D/g, "");
      if (kind === "aditivo") {
        c.party = cellText(cells[1]);
        c.object = cellText(cells[2]);
        c.number = cellText(cells[3]);
        c.cnpj = cellText(cells[4]);
        Object.assign(c, cellValue(cells[5]));
        const span = range(cells[6]);
        if (span) [c.starts, c.ends] = span;
        else c.termNote = cellText(cells[6]);
        c.manager = cellText(cells[7]);
      } else {
        c.modality = cellText(cells[1]);
        c.number = cellText(cells[2]);
        c.party = cellText(cells[3]);
        c.object = cellText(cells[4]);
        Object.assign(c, cellValue(cells[5]));
        c.ends = cellDate(cells[6]);
        if (!c.ends) c.termNote = cellText(cells[6]);
        c.cnpj = cellText(cells[7]);
        c.starts = cellDate(cells[8]);
        c.manager = cellText(cells[9]);
        if (kind === "contrato") {
          const span = range(cells[10]);
          if (span) [c.opened, c.signed] = span;
          else if (cellText(cells[10]))
            warnings.push("Datas de tramitação não reconhecidas.");
          const informed = Number(cellText(cells[11]).replace(/\D/g, ""));
          if (span && informed && informed !== days(span[0], span[1]))
            warnings.push(
              `Planilha informa ${informed} dias; as datas somam ${days(span[0], span[1])}.`,
            );
          if (span && span[1] < span[0])
            warnings.push("Data final da tramitação anterior à inicial.");
        }
      }
      if (c.valueNote) warnings.push("Valor guardado como texto.");
      if (c.termNote) warnings.push("Vigência guardada como texto.");
      if (c.cnpj && c.cnpj.replace(/\D/g, "").length !== 14)
        warnings.push("CNPJ fora do padrão, mantido como está.");
      try {
        rows.push({ ...checkContract(c), warnings });
      } catch (e) {
        throw new ContractError(`${s.name}, linha ${i}: ${(e as Error).message}`);
      }
    });
  }
  if (!rows.length)
    throw new ContractError(
      "Nenhuma linha encontrada. Use as abas CONTRATOS, ADITIVOS e CONVÊNIOS do modelo.",
    );
  return rows;
}

export async function writeContracts(rows: Contract[]) {
  const b = new Excel.Workbook();
  const y = year();
  const side = (style: "thin" | "medium") => ({ style });
  for (const kind of kinds) {
    const l = layout[kind];
    const s = b.addWorksheet(l.sheet + " - " + y);
    s.columns = l.widths.map((width) => ({ width }));
    s.getCell("A1").value = l.title(y);
    const border = kind === "aditivo" ? side("thin") : side("medium");
    const head = s.getRow(2);
    head.values = [...l.headers];
    head.height = kind === "aditivo" ? 30 : 60;
    head.eachCell((c, j) => {
      c.font = { name: "Aptos Narrow", size: 11, color: { argb: "FF006100" } };
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: kind !== "aditivo" && j === 7 ? "FF92D050" : "FFC6EFCE" },
      };
      c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      c.border = { left: border, right: border, top: border, bottom: border };
    });
    const list = rows
      .filter((c) => c.kind === kind)
      .sort((a, b) => a.number.localeCompare(b.number, "pt-BR", { numeric: true }));
    list.forEach((c, i) => {
      const value = c.value ?? (c.valueNote || null);
      const span = (sep: string) =>
        c.starts && c.ends ? br(c.starts) + sep + br(c.ends) : c.termNote || null;
      const values =
        kind === "aditivo"
          ? [Number(c.process) || c.process, c.party, c.object, c.number, c.cnpj, value, span(" a "), c.manager]
          : [
              Number(c.process) || c.process,
              c.modality,
              c.number,
              c.party,
              c.object,
              value,
              c.ends ? utc(c.ends) : c.termNote || null,
              c.cnpj,
              c.starts ? utc(c.starts) : null,
              c.manager,
              ...(kind === "contrato"
                ? [
                    c.opened && c.signed ? br(c.opened) + " - " + br(c.signed) : null,
                    c.opened && c.signed ? days(c.opened, c.signed) + " DIAS" : null,
                  ]
                : []),
            ];
      const r = s.getRow(3 + i);
      r.values = values;
      r.height = 86;
      for (let j = 1; j <= l.headers.length; j++) {
        const cell = r.getCell(j);
        cell.font = { name: "Aptos Narrow", size: kind === "contrato" && j > 10 ? 10 : 11 };
        cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        cell.border = { left: border, right: border, top: border, bottom: border };
        if (j === 1) cell.numFmt = "0";
        if (j === 6) cell.numFmt = '_-"R$"\\ * #,##0.00_-;\\-"R$"\\ * #,##0.00_-;_-"R$"\\ * "-"??_-;_-@_-';
        if (kind !== "aditivo" && (j === 7 || j === 9)) cell.numFmt = "dd/mm/yyyy";
        if (kind !== "aditivo" && j === 7)
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF92D050" } };
      }
    });
  }
  return b.xlsx.writeBuffer();
}
