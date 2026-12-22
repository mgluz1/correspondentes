import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { chromium } from "playwright";
import Excel from "exceljs";
import { connect } from "../database.mjs";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { SETUP, installAdmin, sign } from "./support/session.mjs";

test("GELIC • fluxo institucional com dados fictícios", async (t) => {
  assert.ok(
    process.env.GELIC_TEST_SOCKET,
    "Informe o socket do PostgreSQL local de testes",
  );
  process.env.GELIC_TEST_SCHEMA = "test_" + randomUUID().replaceAll("-", "");
  const db = connect();
  await db.unsafe("create schema " + process.env.GELIC_TEST_SCHEMA);
  t.after(async () => {
    await db.unsafe(
      "drop schema " + process.env.GELIC_TEST_SCHEMA + " cascade",
    );
    await db.end();
  });
  await db.unsafe(readFileSync("schema.sql", "utf8"));
  const number = "12345678000195";
  const name = "Empresa Fictícia " + randomUUID().slice(0, 6);
  const mock = createServer((req, res) => {
    assert.equal(req.url, "/api/v1/cnpj/" + number);
    assert.equal(req.headers.authorization, "Bearer token-de-teste");
    res.end(JSON.stringify({ razao_social: name }));
  });
  await new Promise((resolve, reject) =>
    mock.on("error", reject).listen(3580, "127.0.0.1", resolve),
  );
  t.after(() => mock.close());
  const server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      "3579",
    ],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        DATABASE_URL: "",
        FICHARIO_API_KEY: "",
        GELIC_IMPORT: "enabled",
        GELIC_SETUP_CODE: SETUP,
        GELIC_MOCK_URL: "http://127.0.0.1:3580",
      },
    },
  );
  t.after(() => server.kill());
  const url = "http://127.0.0.1:3579";
  for (let i = 0; i < 80; i++) {
    try {
      await fetch(url);
      break;
    } catch {
      await wait(200);
    }
  }
  assert.equal(server.exitCode, null);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  });
  t.after(() => browser.close());
  const context = await browser.newContext();
  await sign(context, url, await installAdmin(url));
  const p = await context.newPage();
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => console.error(e.message));
  const api = (op, data = {}) =>
    p.request.post(url + "/api?op=" + op, {
      headers: { "x-gelic": "1" },
      data,
    });
  assert.equal((await api("list")).status(), 200);
  await p.goto(url);
  await p.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  if (process.env.GELIC_SCREENSHOTS)
    await p.screenshot({ path: "/tmp/painel.png" });
  const click = (label) =>
    p.getByRole("button", { name: label, exact: true }).click();
  const field = (label) => p.getByLabel(label, { exact: true });
  const situation = (label) =>
    p
      .getByRole("group", { name: "Filtrar por situação" })
      .getByRole("button", { name: new RegExp("^" + label) })
      .click();
  assert.equal(await p.locator("input[type=password]").count(), 0);
  await p.getByText("Novo registro", { exact: true }).waitFor();
  const initial = await (await api("list")).json();
  assert.equal(initial.rows.length, 0, "Use banco de teste vazio");
  await click("Novo registro");
  await field("CNPJ").fill("12.345.678/0001-95");
  await p.getByText(/preenchida pelo Fichário/).waitFor();
  assert.equal(await field("Nome da empresa").inputValue(), name);
  assert.match(await field("Data de entrada").inputValue(), /^20/);
  await field("Data de entrada").fill("2024-02-29");
  await click("Salvar");
  await p.getByRole("cell", { name }).waitFor();
  const [row] = (await (await api("list")).json()).rows;
  const entry = { number, name, entered: row.entered, done: null };
  assert.equal((await api("save", entry)).status(), 409);
  assert.equal(
    (await api("save", { ...entry, done: "2023-02-28" })).status(),
    400,
  );
  assert.equal(
    (await api("save", { ...entry, entered: "2024-03-01" })).status(),
    200,
  );
  await p.getByTitle("Editar", { exact: true }).click();
  await field("Nome da empresa").fill(name + " A");
  await click("Salvar");
  await p.getByRole("cell", { name: name + " A", exact: true }).waitFor();
  assert.equal((await api("delete", row)).status(), 400);
  await p
    .getByRole("row")
    .filter({ hasText: name + " A" })
    .getByTitle("Concluir no SEI")
    .click();
  await field("Data da conclusão").fill("2024-03-10");
  await click("Confirmar");
  await p.getByText("em 10/03/2024").waitFor();
  await p.locator("td .ok").waitFor();
  await situation("Concluídos");
  assert.equal(await p.locator("tbody tr").count(), 1);
  await field("Pesquisar").fill("inexistente");
  await p.getByText(/Nenhum resultado/).waitFor();
  await field("Pesquisar").fill("");
  await situation("Todos");
  await p.locator("th").getByText("Entrada", { exact: true }).click();
  assert.match(await p.locator("tbody tr").first().innerText(), /29\/02\/2024/);
  const download = p.waitForEvent("download");
  await click("Exportar");
  const b = new Excel.Workbook();
  await b.xlsx.readFile(await (await download).path());
  const s = b.worksheets[0];
  assert.equal(s.getCell("C2").value.toISOString().slice(0, 10), entry.entered);
  assert.ok(s.getCell("D2").value instanceof Date);
  assert.equal(s.getCell("B43").value, "PROCESSO");
  s.getRow(44).values = [
    "Município Inventado",
    123456789012345,
    "15-03-2024",
    "14/03/2024",
  ];
  await p.locator("tbody tr").first().getByTitle("Excluir").click();
  await p.locator("dialog").getByText("Excluir", { exact: true }).click();
  await p.getByText("Registro excluído.").waitFor();
  await click("Importar");
  await p
    .locator("input[type=file]")
    .setInputFiles({
      name: "teste.xlsx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: await b.xlsx.writeBuffer(),
    });
  await p.getByText(/datas serão preservadas/).waitFor();
  await click("Confirmar importação");
  await p.getByText(/Importados: 2 • Duplicados ignorados: 1/).waitFor();
  const result = (await (await api("list")).json()).rows;
  assert.equal(result.length, 3);
  assert.equal(result.find((r) => r.number.length === 15).done, "2024-03-14");
  const tab = (label) => p.getByRole("tab", { name: new RegExp(label) });
  await tab("Termos de Adesão").click();
  await p.getByRole("cell", { name: "Município Inventado" }).waitFor();
  assert.equal(await p.locator("tbody tr").count(), 1);
  await p.getByRole("columnheader", { name: /Processo/ }).waitFor();
  await click("Novo registro");
  await field("Número do processo").waitFor();
  await click("Cancelar");
  await tab("Correspondentes").click();
  await p.getByRole("columnheader", { name: /CNPJ/ }).waitFor();
  assert.equal(await p.locator("tbody tr").count(), 2);
  assert.equal(await p.getByText("Município Inventado").count(), 0);
  await field("Pesquisar").fill("municipio inventado");
  await click("1 resultado em Termos de Adesão");
  await p.getByRole("cell", { name: "Município Inventado" }).waitFor();
  await field("Pesquisar").fill("");
  await tab("Correspondentes").click();
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  await p.setViewportSize({ width: 1380, height: 850 });
  if (process.env.GELIC_SCREENSHOTS)
    await p.screenshot({ path: "/tmp/dashboard.png" });
  await click("Histórico");
  await p.getByText("Exclusão • GELIC").waitFor();
  await p.keyboard.press("Escape");
  await p.reload(); await p.getByText("Novo registro", {exact:true}).waitFor();
});
