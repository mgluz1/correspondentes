import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import Excel from "exceljs";
import { connect } from "../database.mjs";
import { spawn } from "node:child_process";
import { SETUP, installAdmin, sign } from "./support/session.mjs";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

// Dados inteiramente fictícios, no mesmo layout da planilha de contratos da GELIC.
const iso = (offset) => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + offset);
  return d;
};
const br = (d) => d.toISOString().slice(0, 10).split("-").reverse().join("/");
const year = new Date().getFullYear();

async function sample() {
  const b = new Excel.Workbook();
  const c = b.addWorksheet("CONTRATOS - " + year);
  c.addRow(["RELAÇÃO DE TERMOS DE CONTRATOS CELEBRADOS EM ATÉ DEZEMBRO - " + year]);
  c.addRow(["PROCESSO", "LICITAÇÃO/MODALIDADE E N° ", "NÚMERO DO CONTRATO", "CONTRATADA", "OBJETO", "VALOR ANUAL R$", "VIGÊNCIA", "CNPJ", "CONTRATO ORIGINAL", "GESTOR", "DATAS (Inicial - Final)", "Cálculo de Tempo (DIAS)"]);
  c.addRow([202600000000011, "Dispensa de Licitação", `001/${year} de Prestação de Serviços`, "Empresa Fictícia Alfa", "Serviço fictício de limpeza.", 1200.5, iso(30), "11.222.333/0001-81", iso(-335), "Sr. Fulano Teste - GEPAT", `${br(iso(-360))} - ${br(iso(-340))}`, "99 DIAS"]);
  c.addRow([202600000000012, "Inexigibilidade de Licitação", `002/${year} de Locação`, "Empresa Fictícia Beta", "Locação fictícia.", "SEM VALOR DEFINIDO", "ATÉ O TÉRMINO DO EVENTO.", "11.222.333/0001-81", iso(-10), "Sra. Ciclana Teste - GECOM", null, null]);
  const a = b.addWorksheet("ADITIVOS - " + year);
  a.addRow(["RELAÇÃO DE TERMOS ADITIVOS CELEBRADOS EM ATÉ DEZEMBRO - " + year]);
  a.addRow(["PROCESSO", "EMPRESA", "OBJETO", "ADITIVO", "CNPJ", "VALOR ANUAL R$", "VIGÊNCIA", "GESTOR"]);
  a.addRow([202500000000021, "Empresa Fictícia Gama", "Primeiro termo aditivo fictício.", "1° TERMO ADITIVO", "11.222.333/0001-81", 5000, `${br(iso(-400))} e ${br(iso(-35))}`, "Sr. Fulano Teste - GEPAT"]);
  const v = b.addWorksheet("CONVÊNIOS - " + year);
  v.addRow(["RELAÇÃO DE TERMOS DE CONVÊNIOS CELEBRADOS PELA AGÊNCIA DE FOMENTO DE GOIAS S/A - " + year]);
  v.addRow(["PROCESSO", "LICITAÇÃO/MODALIDADE E N° ", "NÚMERO DO CONVÊNIO", "MUNICÍPIO", "OBJETO", "VALOR ANUAL R$", "VIGÊNCIA", "CNPJ", "CONTRATO ORIGINAL", "GESTOR"]);
  v.addRow([202600000000031, "CONVÊNIO", `001/${year}`, "MUNICÍPIO INVENTADO", "Convênio fictício.", 100000, iso(500), "11.222.333/0001-81", iso(-200), "Sr. Beltrano Teste - GEPROS"]);
  return Buffer.from(await b.xlsx.writeBuffer());
}

test("Contratos • importação, cadastro, vigências e exportação", async (t) => {
  assert.ok(process.env.GELIC_TEST_SOCKET, "Informe o socket do PostgreSQL local de testes");
  process.env.GELIC_TEST_SCHEMA = "test_" + randomUUID().replaceAll("-", "");
  const db = connect();
  await db.unsafe("create schema " + process.env.GELIC_TEST_SCHEMA);
  t.after(async () => {
    await db.unsafe("drop schema " + process.env.GELIC_TEST_SCHEMA + " cascade");
    await db.end();
  });
  await db.unsafe(readFileSync("schema.sql", "utf8"));
  const server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3595"],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        DATABASE_URL: "",
        FICHARIO_API_KEY: "",
        GELIC_IMPORT: "enabled",
        GELIC_SETUP_CODE: SETUP,
        GELIC_MOCK_BRASIL_URL: "http://127.0.0.1:9",
      },
    },
  );
  t.after(() => server.kill());
  const url = "http://127.0.0.1:3595";
  for (let i = 0; i < 80; i++) {
    try {
      await fetch(url);
      break;
    } catch {
      await wait(200);
    }
  }
  const token = await installAdmin(url);
  const call = async (op, body, json = true) => {
    const r = await fetch(url + "/api/contracts?op=" + op, {
      method: "POST",
      headers: { "x-gelic": "1", cookie: "gelic_session=" + token },
      body,
    });
    return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? await r.json() : await r.arrayBuffer() };
  };
  const file = await sample();
  const form = (confirm) => {
    const f = new FormData();
    f.set("file", new Blob([file]), "contratos.xlsx");
    if (confirm) f.set("confirm", "yes");
    return f;
  };

  await t.test("prévia lê as três abas e aponta inconsistências", async () => {
    const { status, body } = await call("preview", form());
    assert.equal(status, 200);
    assert.deepEqual(body.map((r) => r.kind), ["contrato", "contrato", "aditivo", "convenio"]);
    const [alfa, beta, gama] = body;
    assert.equal(alfa.value, 1200.5);
    assert.match(alfa.warnings.join(), /Planilha informa 99 dias; as datas somam 20/);
    assert.equal(beta.value, null);
    assert.equal(beta.valueNote, "SEM VALOR DEFINIDO");
    assert.equal(beta.termNote, "ATÉ O TÉRMINO DO EVENTO.");
    assert.equal(gama.ends, iso(-35).toISOString().slice(0, 10));
  });

  await t.test("importa uma vez e ignora repetição", async () => {
    assert.deepEqual((await call("import", form(true))).body, { added: 4, skipped: 0 });
    assert.deepEqual((await call("import", form(true))).body, { added: 0, skipped: 4 });
  });

  await t.test("rejeita origem externa e dados inválidos", async () => {
    const r = await fetch(url + "/api/contracts?op=list", { method: "POST" });
    assert.equal(r.status, 403);
    const bad = await call("save", JSON.stringify({ kind: "contrato", number: "", party: "X" }));
    assert.equal(bad.status, 400);
  });

  await t.test("tela: abas, vigências, cadastro, edição e exclusão", async () => {
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
    });
    t.after(() => browser.close());
    const context = await browser.newContext({ viewport: { width: 1380, height: 900 } });
    await sign(context, url, token);
    const p = await context.newPage();
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => console.error(e.message));
    await p.goto(url + "/#contratos");
    const tab = (label) => p.getByRole("tab", { name: new RegExp("^" + label) });
    await tab("Contratos").waitFor();
    await p.getByRole("cell", { name: /Empresa Fictícia Alfa/ }).waitFor();
    await p.getByText(/^Vence em (29|30|31) dias$/).waitFor();
    await p.getByText("ATÉ O TÉRMINO DO EVENTO.").waitFor();
    const segment = (label) =>
      p.getByRole("group", { name: "Filtrar por vigência" }).getByRole("button", { name: new RegExp("^" + label) }).click();
    await segment("A vencer");
    assert.equal(await p.locator("tbody tr").count(), 1);
    await segment("Todos");

    await p.getByRole("button", { name: "Novo contrato", exact: true }).click();
    const field = (label) => p.locator("dialog").getByLabel(label, { exact: true });
    assert.equal(await field("Número do contrato").inputValue(), `003/${year}`);
    await field("Contratada").fill("Empresa Fictícia Delta");
    await field("Objeto").fill("Fornecimento fictício de café.");
    await field("Valor anual (R$)").fill("12.345,67");
    await field("Fim da vigência").fill(iso(200).toISOString().slice(0, 10));
    await field("Data inicial").fill(iso(-20).toISOString().slice(0, 10));
    await field("Data final").fill(iso(-5).toISOString().slice(0, 10));
    await p.locator("dialog").getByText("15", { exact: true }).waitFor();
    await p.getByRole("button", { name: "Salvar" }).click();
    await p.getByText("Registro salvo.").waitFor();
    await p.getByRole("cell", { name: /Empresa Fictícia Delta/ }).waitFor();
    await p.getByText("R$ 12.345,67").waitFor();

    await tab("Aditivos").click();
    await p.locator("td .chip.ended", { hasText: "Encerrado" }).waitFor();
    await tab("Convênios").click();
    await p.getByRole("cell", { name: /MUNICÍPIO INVENTADO/ }).waitFor();
    await tab("Contratos").click();

    const row = p.getByRole("row").filter({ hasText: "Empresa Fictícia Delta" });
    await row.getByTitle("Editar").click();
    await field("Contratada").fill("Empresa Fictícia Delta Editada");
    await p.getByRole("button", { name: "Salvar" }).click();
    await p.getByRole("cell", { name: /Delta Editada/ }).waitFor();
    await p.getByRole("row").filter({ hasText: "Delta Editada" }).getByTitle("Excluir").click();
    await p.locator("dialog").getByRole("button", { name: "Excluir" }).click();
    await p.getByText("Registro excluído.").waitFor();

    await p.setViewportSize({ width: 390, height: 844 });
    await wait(300);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
    if (process.env.GELIC_SCREENSHOTS) await p.screenshot({ path: "/tmp/contratos-mobile.png", fullPage: true });
    await p.setViewportSize({ width: 1380, height: 900 });

    await p.getByRole("button", { name: "Histórico" }).click();
    await p.getByText("Exclusão de contrato • Admin Teste (admin@teste.local)").waitFor();
    await p.getByText("Edição de contrato • Admin Teste (admin@teste.local)").waitFor();
    await p.keyboard.press("Escape");
    await p.getByRole("link", { name: "Correspondentes" }).click();
    await p.getByText("Novo registro", { exact: true }).waitFor();
  });

  await t.test("exportação mantém o layout da planilha", async () => {
    const { status, body } = await call("export");
    assert.equal(status, 200);
    const b = new Excel.Workbook();
    await b.xlsx.load(body);
    assert.deepEqual(b.worksheets.map((s) => s.name), [
      "CONTRATOS - " + year,
      "ADITIVOS - " + year,
      "CONVÊNIOS - " + year,
    ]);
    const c = b.worksheets[0];
    assert.equal(c.getCell("A2").value, "PROCESSO");
    assert.equal(c.getCell("L2").value, "Cálculo de Tempo (DIAS)");
    assert.equal(c.getCell("D3").value, "Empresa Fictícia Alfa");
    assert.equal(c.getCell("F3").value, 1200.5);
    assert.ok(c.getCell("G3").value instanceof Date);
    assert.equal(c.getCell("L3").value, "20 DIAS");
    assert.equal(c.getCell("F4").value, "SEM VALOR DEFINIDO");
    assert.equal(c.getCell("G4").value, "ATÉ O TÉRMINO DO EVENTO.");
    const a = b.worksheets[1];
    assert.equal(a.getCell("G3").value, `${br(iso(-400))} a ${br(iso(-35))}`);
    assert.equal(b.worksheets[2].getCell("D3").value, "MUNICÍPIO INVENTADO");
  });
});
