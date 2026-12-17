import Excel from "exceljs";
import { format, validCnpj, type Entry } from "./model";
export class InputError extends Error {}
function date(v: unknown) {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number" && v > 0 && v < 100000)
    return new Date((Math.floor(v) - 25569) * 86400000)
      .toISOString()
      .slice(0, 10);
  return String(v ?? "")
    .trim()
    .replace(/^(\d{2})[/-](\d{2})[/-](\d{4})$/, "$3-$2-$1");
}
export function check(e: Entry, legacy = false) {
  if (typeof e.name !== "string" || !e.name.trim() || e.name.length > 300)
    throw new InputError("Nome inválido.");
  if (
    typeof e.number !== "string" ||
    (!validCnpj(e.number) && !/^\d{15}$/.test(e.number))
  )
    throw new InputError("Confira o CNPJ ou o processo.");
  for (const v of [e.entered, ...(e.done === null ? [] : [e.done])]) {
    if (
      typeof v !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(v) ||
      !Number.isFinite(Date.parse(v)) ||
      date(new Date(v)) !== v
    )
      throw new InputError("Data inválida.");
  }
  if (!legacy && e.done && e.done < e.entered)
    throw new InputError("Conclusão anterior à entrada.");
  return {
    name: e.name.trim(),
    number: e.number,
    entered: e.entered,
    done: e.done,
  };
}
const headers = (municipal: boolean) => [
  ...(municipal ? ["MUNICÍPIO", "PROCESSO"] : ["NOME DA EMPRESA", "CNPJ"]),
  "DATA DE ENTRADA",
  "DATA DE CONCLUSÃO NO SEI",
];
export async function readSheet(file: File) {
  if (!file || file.size > 2000000)
    throw new InputError("Selecione um XLSX de até 2 MB.");
  const book = new Excel.Workbook();
  try {
    await book.xlsx.load(await file.arrayBuffer());
  } catch {
    throw new InputError("Arquivo XLSX inválido.");
  }
  const s = book.worksheets[0],
    rows: Entry[] = [];
  let municipal = false,
    seen = false;
  if (!s || s.rowCount > 5000 || book.worksheets.length !== 1)
    throw new InputError("Use uma aba com até 5.000 linhas.");
  s.eachRow((r, i) => {
    const cells = [1, 2, 3, 4].map((n) => r.getCell(n).value);
    if (cells.every((v) => v == null || v === "")) return;
    const h = cells.map((v) => String(v).trim().toUpperCase()).join("|");
    if ([true, false].some((m) => headers(m).join("|") === h)) {
      municipal = h === headers(true).join("|");
      seen = true;
      return;
    }
    if (!seen) throw new InputError("Cabeçalho diferente do modelo GELIC.");
    const [name, id, start, end] = cells;
    const number = String(id).replace(/[.\/\s-]/g, "");
    try {
      if (number.length !== (municipal ? 15 : 14))
        throw new InputError("Identificador inválido.");
      rows.push(
        check(
          {
            name: name as string,
            number,
            entered: date(start),
            done: date(end) || null,
          },
          true,
        ),
      );
    } catch (e) {
      throw new InputError("Linha " + i + ": " + (e as Error).message);
    }
  });
  if (!rows.length) throw new InputError("Planilha vazia.");
  return rows;
}
export async function writeSheet(rows: Entry[]) {
  const b = new Excel.Workbook(),
    s = b.addWorksheet("Planilha1");
  s.columns = [86.42578125, 31, 39.85546875, 40.85546875].map((width) => ({
    width,
  }));
  for (const m of [false, true]) {
    const list = rows.filter((e) => (e.number.length === 15) === m);
    const start = m ? Math.max(43, s.rowCount + 3) : 1;
    const data = [
      headers(m),
      ...list.map((e) => [
        e.name,
        m ? e.number : format(e.number),
        new Date(e.entered),
        e.done ? new Date(e.done) : null,
      ]),
    ];
    data.forEach((values, i) => {
      const r = s.getRow(start + i);
      r.values = values;
      r.height = 22;
      for (let j = 1; j <= 4; j++) {
        const c = r.getCell(j);
        c.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: {
            argb: !i
              ? "FFA9D08E"
              : j === 1 || j === (m ? 4 : 3)
                ? "FFE2EFDA"
                : "FFE7E6E6",
          },
        };
        c.font = { name: "Times New Roman", size: 14, bold: i === 0 };
        c.alignment = {
          horizontal: i && j === 1 ? "left" : "center",
          vertical: "middle",
        };
        if (i && j > 2) c.numFmt = "dd/mm/yyyy";
        const side = { style: "thin" as const };
        c.border = { left: side, right: side, top: side, bottom: side };
      }
    });
  }
  return b.xlsx.writeBuffer();
}
