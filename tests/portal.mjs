import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { connect } from "../database.mjs";

/** Gera CNPJs válidos fictícios a partir de uma base de 12 dígitos. */
function cnpj(base) {
  const d = [...base].map(Number);
  for (const size of [12, 13]) {
    const sum = d.slice(0, size).reduce((s, n, j) => s + n * (((size - j - 1) % 8) + 2), 0) % 11;
    d.push(sum < 2 ? 0 : 11 - sum);
  }
  return d.join("");
}
const fmt = (c) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

test("Portal • solicitação pública com dados fictícios", async (t) => {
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
    ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3597"],
    {
      stdio: "inherit",
      env: { ...process.env, DATABASE_URL: "", FICHARIO_API_KEY: "", GELIC_PORTAL_LIMIT: "4" },
    },
  );
  t.after(() => server.kill());
  const url = "http://127.0.0.1:3597";
  for (let i = 0; i < 80; i++) {
    try {
      await fetch(url);
      break;
    } catch {
      await wait(200);
    }
  }
  assert.equal(server.exitCode, null);

  const valid = (extra = {}) => ({
    kind: "empresa",
    name: "Empresa Fictícia de Teste Ltda",
    cnpj: fmt(cnpj("112223330001")),
    city: "Goiânia",
    repName: "Maria da Silva Teste",
    repRole: "Sócia-administradora",
    repEmail: "Maria@Teste.Local",
    repPhone: "(62) 99999-0000",
    sei: "vai",
    site: "",
    ...extra,
  });
  const submit = (body, ip = "203.0.113.1", headers = { "x-gelic": "1" }) =>
    fetch(url + "/api/portal?op=submit", {
      method: "POST",
      headers: { "x-forwarded-for": ip, ...headers },
      body: JSON.stringify(body),
    });
  const rows = () => db.unsafe("select * from gelic_requests order by id");

  await t.test("recusa origem inválida, ação desconhecida e dados ruins", async () => {
    assert.equal((await submit(valid(), "203.0.113.2", {})).status, 403, "sem cabeçalho");
    assert.equal(
      (await submit(valid(), "203.0.113.2", { "x-gelic": "1", origin: "https://outro.exemplo" })).status,
      403,
      "origem diferente",
    );
    const other = await fetch(url + "/api/portal?op=status", { method: "POST", headers: { "x-gelic": "1" }, body: "{}" });
    assert.equal(other.status, 400, "não existe consulta pública por protocolo");
    const list = await fetch(url + "/api/portal?op=list", { method: "POST", headers: { "x-gelic": "1" }, body: "{}" });
    assert.equal(list.status, 400, "a API pública não lista solicitações");
    assert.equal((await fetch(url + "/api/portal?op=submit")).status, 405, "GET não é aceito");
    for (const [patch, text] of [
      [{ kind: "x" }, /tipo de entidade/],
      [{ name: "ab" }, /nome da entidade/i],
      [{ cnpj: "11.111.111/1111-11" }, /CNPJ/],
      [{ repName: "Maria" }, /nome completo/],
      [{ repEmail: "sem-arroba" }, /e-mail/],
      [{ repPhone: "123" }, /Telefone/],
      [{ sei: "" }, /SEI/],
    ]) {
      const r = await submit(valid(patch), "203.0.113.3");
      assert.equal(r.status, 400, JSON.stringify(patch));
      assert.match((await r.json()).error, text);
    }
    assert.equal((await rows()).length, 0, "nada gravado");
  });

  let first;
  await t.test("grava a solicitação normalizada e devolve o protocolo", async () => {
    const r = await submit(valid(), "203.0.113.4");
    assert.equal(r.status, 201);
    first = (await r.json()).protocol;
    assert.match(first, /^GC-\d{4}-[A-Z2-9]{6}$/);
    const [row] = await rows();
    assert.equal(row.protocol, first);
    assert.equal(row.status, "recebida");
    assert.equal(row.cnpj, cnpj("112223330001"), "CNPJ só com dígitos");
    assert.equal(row.rep_email, "maria@teste.local", "e-mail em minúsculas");
    assert.equal(row.rep_phone, "62999990000");
    assert.notEqual(row.ip_hash, "203.0.113.4", "o IP não é guardado em claro");
    assert.ok(!JSON.stringify(row).includes("203.0.113"));
  });

  await t.test("impede duas solicitações em andamento para o mesmo CNPJ", async () => {
    const r = await submit(valid({ name: "Outra Razão Social Teste" }), "203.0.113.5");
    assert.equal(r.status, 409);
    assert.match((await r.json()).error, /em andamento/);
    assert.equal((await rows()).length, 1);
    await db.unsafe("update gelic_requests set status = 'cancelada'");
    const again = await submit(valid(), "203.0.113.5");
    assert.equal(again.status, 201, "depois de encerrada, pode pedir de novo");
    assert.notEqual((await again.json()).protocol, first);
  });

  await t.test("campo isca descarta robôs sem avisar", async () => {
    const before = (await rows()).length;
    const r = await submit(valid({ cnpj: fmt(cnpj("445556660001")), site: "http://spam.exemplo" }), "203.0.113.6");
    assert.equal(r.status, 200);
    assert.match((await r.json()).protocol, /^GC-/);
    assert.equal((await rows()).length, before);
  });

  await t.test("limita envios repetidos do mesmo acesso", async () => {
    const ip = "198.51.100.9";
    const codes = [];
    for (let i = 0; i < 6; i++) {
      codes.push((await submit(valid({ cnpj: fmt(cnpj(String(700000000001 + i * 1000))) }), ip)).status);
    }
    assert.deepEqual(codes, [201, 201, 201, 201, 429, 429]);
    const r = await submit(valid({ cnpj: fmt(cnpj("800000000001")) }), "198.51.100.10");
    assert.equal(r.status, 201, "outro acesso não é afetado");
  });

  await t.test("telas do portal: conteúdo, segurança e navegação", async () => {
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
      args: ["--no-sandbox"],
    });
    t.after(() => browser.close());
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

    await page.goto(url + "/portal");
    await page.getByRole("heading", { level: 1 }).waitFor();
    assert.match(await page.getByRole("heading", { level: 1 }).innerText(), /correspondente/i);
    assert.match(await page.locator(".notice").innerText(), /Não envie dados reais/);
    assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
    const tirador = page.getByRole("link", { name: /Tirador de Certidões/ });
    assert.equal(await tirador.getAttribute("target"), "_blank");
    assert.match(await tirador.getAttribute("rel"), /noopener/);

    await page.getByRole("link", { name: "Cadastro no SEI" }).first().click();
    await page.getByRole("heading", { name: "Como se cadastrar no SEI" }).waitFor();
    const official = page.getByRole("link", { name: /Guia oficial/ });
    assert.equal(await official.getAttribute("href"), "http://sei.goias.gov.br/como_se_cadastrar-externo.php");
    assert.equal(await page.getByText("Selfie pelo celular").count(), 1);
    assert.equal(await page.getByText("não é aceito o reconhecimento por semelhança", { exact: false }).count() > 0, true);
    assert.equal(await page.locator('a[href="mailto:sei@goias.gov.br"]').count(), 1);
    assert.match(await page.locator(".warnbox").innerText(), /nunca/i);

    await page.getByRole("link", { name: "Acompanhar" }).first().click();
    await page.getByRole("heading", { name: "Acompanhar solicitação" }).waitFor();
    assert.match(await page.locator("main").innerText(), /protocolo sozinho não dá acesso/);
    assert.equal(await page.locator("main input").count(), 0, "sem formulário falso de consulta");

    await page.getByRole("link", { name: "Solicitar" }).first().click();
    await page.getByRole("heading", { name: "Solicitar credenciamento" }).waitFor();
    const next = page.getByRole("button", { name: "Continuar" });

    // Passo 1: validação
    await next.click();
    assert.match(await page.locator("form.form [role=alert]").innerText(), /tipo de entidade/);
    await page.getByLabel("Associação ou outra entidade").check();
    assert.equal(await page.getByText(/prefeitura|município/i).count(), 0, "prefeitura não solicita pelo portal");
    await page.getByLabel("Nome da entidade").fill("Associação Fictícia de Teste");
    await page.getByLabel("CNPJ").fill("12345678000100");
    assert.equal(await page.getByLabel("CNPJ").inputValue(), "12.345.678/0001-00", "máscara de CNPJ");
    await next.click();
    assert.match(await page.locator("form.form [role=alert]").innerText(), /CNPJ/);
    await page.getByLabel("CNPJ").fill(cnpj("900100200001"));
    await page.getByLabel(/Cidade/).fill("Cidade Teste");
    await next.click();

    // Passo 2
    await page.getByRole("heading", { name: "Representante legal" }).waitFor();
    await next.click();
    assert.match(await page.locator("form.form [role=alert]").innerText(), /nome completo/);
    await page.getByLabel("Nome completo").fill("Joana Dirigente Teste");
    await page.getByLabel("E-mail de contato").fill("joana@teste.local");
    await page.getByLabel(/Telefone/).fill("62988887777");
    assert.equal(await page.getByLabel(/Telefone/).inputValue(), "(62) 98888-7777");
    await next.click();

    // Passo 3
    await page.getByRole("heading", { name: "Cadastro no SEI" }).waitFor();
    await next.click();
    assert.match(await page.locator("form.form [role=alert]").innerText(), /SEI/);
    assert.equal(await page.getByText("senha do SEI", { exact: false }).count() > 0, true);
    await page.getByLabel(/Ainda vou fazer o cadastro/).check();
    await next.click();

    // Passo 4: lista preliminar do tipo escolhido
    await page.getByRole("heading", { name: /Documentos que você vai precisar/ }).waitFor();
    assert.equal(await page.getByText("Ata de eleição e posse da diretoria atual").count(), 1);
    assert.equal(await page.getByText("Ato constitutivo atualizado").count(), 0, "lista de empresa não aparece");
    assert.match(await page.locator(".notice-box").innerText(), /preliminar/i);
    assert.equal(await page.locator('input[type="file"]').count(), 0, "ainda não há envio de arquivos");
    await page.getByRole("button", { name: "Voltar" }).click();
    await page.getByRole("heading", { name: "Cadastro no SEI" }).waitFor();
    assert.ok(await page.getByLabel(/Ainda vou fazer o cadastro/).isChecked(), "volta sem perder respostas");
    await next.click();
    await next.click();

    // Passo 5: revisão e envio
    await page.getByRole("heading", { name: "Revise e envie" }).waitFor();
    const review = await page.locator("dl.review").innerText();
    assert.match(review, /Associação Fictícia de Teste/);
    assert.match(review, /Joana Dirigente Teste/);
    await page.getByRole("button", { name: "Enviar solicitação" }).click();
    assert.match(await page.locator("form.form [role=alert]").innerText(), /confirme/i);
    await page.getByRole("checkbox").check();
    assert.equal(await page.locator(".trap").evaluate((e) => e.getBoundingClientRect().left < -1000), true, "isca fora da tela");
    await page.getByRole("button", { name: "Enviar solicitação" }).click();
    await page.getByRole("heading", { name: "Solicitação recebida" }).waitFor();
    const shown = await page.locator(".protocol code").innerText();
    assert.match(shown, /^GC-\d{4}-[A-Z2-9]{6}$/);
    assert.match(await page.locator(".done-card").innerText(), /sozinho não dá acesso/);

    const saved = (await rows()).find((r) => r.protocol === shown);
    assert.ok(saved, "gravado no banco");
    assert.equal(saved.kind, "outra");
    assert.equal((await submit(valid({ kind: "municipio" }), "203.0.113.77")).status, 400, "o servidor também recusa prefeitura");
    assert.equal(saved.cnpj, cnpj("900100200001"));
    assert.equal(saved.rep_phone, "62988887777");

    // Nada pessoal fica no navegador
    const stored = await page.evaluate(() => ({
      local: Object.keys(localStorage),
      session: Object.keys(sessionStorage),
    }));
    assert.deepEqual(stored, { local: [], session: [] });
    assert.deepEqual(await context.cookies(), [], "o portal não cria cookies");
    assert.deepEqual(errors, [], "sem erros no console");

    // Celular: sem rolagem horizontal
    const phone = await browser.newContext({ viewport: { width: 375, height: 800 } });
    const small = await phone.newPage();
    for (const path of ["/portal", "/portal/solicitar", "/portal/sei", "/portal/acompanhar"]) {
      await small.goto(url + path);
      await small.getByRole("heading", { level: 1 }).waitFor();
      const width = await small.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(width <= 375, path + " estoura a largura: " + width);
    }
  });
});
