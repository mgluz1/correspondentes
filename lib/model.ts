export type Entry = {
  name: string;
  number: string;
  entered: string;
  done: string | null;
};
export type RecordRow = Entry & { id: number; version: number };
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
export const br = (s: string | null) =>
  s ? s.split("-").reverse().join("/") : "—";
export const format = (s: string) =>
  s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
export function validCnpj(s: string) {
  if (!/^\d{14}$/.test(s) || /^(.)\1+$/.test(s)) return false;
  return [12, 13].every((i) => {
    const mod =
      [...s.slice(0, i)].reduce(
        (sum, n, j) => sum + Number(n) * (((i - j - 1) % 8) + 2),
        0,
      ) % 11;
    return Number(s[i]) === (mod < 2 ? 0 : 11 - mod);
  });
}
