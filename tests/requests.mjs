import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { connect } from "../database.mjs";
import { SETUP, installAdmin, sign } from "./support/session.mjs";

function cnpj(base) {
  const d = [...base].map(Number);
  for (const size of [12, 13]) {
    const sum = d.slice(0, size).reduce((s, n, j) => s + n * (((size - j - 1) % 8) + 2), 0) % 11;
    d.push(sum < 2 ? 0 : 11 - sum);
  }
  return d.join("");
}

test("Solicitações • painel interno com dados fictícios", async (t) => {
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
    ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3598"],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        DATABASE_URL: "",
        FICHARIO_API_KEY: "",
        GELIC_SETUP_CODE: SETUP,
        GELIC_PORTAL_LIMIT: "100",
        GELIC_MOCK_BRASIL_URL: "http://127.0.0.1:9",
      },
    },
  );
  t.after(() => server.kill());
  const url = "http://127.0.0.1:3598";
  for (let i = 0; i < 80; i++) {
    try {
      await fetch(url);
      break;
    } catch {
      await wait(200);
    }
  }
  assert.equal(server.exitCode, null);
  const token = await installAdmin(url);

  const seed = (n, name, kind, base, status, age, extra = "") =>
    db.unsafe(
      `insert into gelic_requests (protocol, kind, name, cnpj, city, rep_name, rep_role, rep_email, rep_phone, sei, status, ip_hash, created ${extra ? ", " + extra.split("=")[0] : ""})
       values ($1, $2, $3, $4, 'Cidade Teste', 'Pessoa Fictícia ' || $5::text, 'Cargo Teste', 'pessoa' || $5::text || '@teste.local', '62999990000', 'vai', $6, 'hash-secreto', now() - ($7 || ' days')::interval ${extra ? ", " + extra.split("=")[1] : ""})`,
      [`GC-2026-TEST0${n}`, kind, name, cnpj(base), n, status, String(age)],
    );
  await seed(1, "Prefeitura Fictícia de Alfa", "municipio", "100000000001", "recebida", 10);
  await seed(2, "Empresa Beta Teste Ltda", "empresa", "200000000001", "em_analise", 5);
  await seed(3, "Associação Gama de Teste", "outra", "300000000001", "com_pendencias", 3);
  for (const [n, age, took] of [[4, 40, 10], [5, 30, 20], [6, 20, 30]]) {
    await seed(
      n,
      "Concluída Fictícia " + n,
      "empresa",
      "40000000000" + n,
      "concluida",
      age,
      `concluded=((now() at time zone 'America/Sao_Paulo') - interval '${age - took} days')::date`,
    );
  }
  await seed(7, "Cancelada Fictícia Ltda", "empresa", "500000000001", "cancelada", 8);

  const call = async (op, body = {}, cookie = token) => {
    const r = await fetch(url + "/api/requests?op=" + op, {
      method: "POST",
      headers: { "x-gelic": "1", ...(cookie ? { cookie: "gelic_session=" + cookie } : {}) },
      body: JSON.stringify(body),
    });
    return { status: r.status, body: await r.json() };
  };
  const find = async (n) => (await call("list")).body.rows.find((r) => r.protocol === "GC-2026-TEST0" + n);

  await t.test("exige sessão e nunca expõe o hash do IP", async () => {
    for (const op of ["list", "get", "move", "edit"]) {
      assert.equal((await call(op, { id: 1 }, null)).status, 401, op);
    }
    const noHeader = await fetch(url + "/api/requests?op=list", { method: "POST", headers: { cookie: "gelic_session=" + token } });
    assert.equal(noHeader.status, 403, "sem x-gelic");
    const list = await call("list");
    assert.equal(list.status, 200);
    assert.equal(list.body.rows.length, 7);
    assert.ok(!JSON.stringify(list.body).includes("hash-secreto"), "ip_hash fica no servidor");
    assert.ok(!("ipHash" in list.body.rows[0]));
    assert.equal(list.body.rows[0].created > list.body.rows.at(-1).created, true, "mais recentes primeiro");
    assert.equal((await call("nada")).status, 400);
  });

  await t.test("segue o fluxo: transições válidas, motivo, responsável e trilha", async () => {
    const alfa = await find(1);
    assert.equal(alfa.status, "recebida");
    assert.equal(alfa.owner, "");
    let r = await call("move", { id: alfa.id, version: alfa.version, to: "concluida", concluded: "2026-01-01" });
    assert.equal(r.status, 400, "recebida não vai direto a concluída");
    assert.match(r.body.error, /não é permitida/);

    r = await call("move", { id: alfa.id, version: alfa.version, to: "em_analise" });
    assert.equal(r.status, 200);
    assert.equal(r.body.row.status, "em_analise");
    assert.equal(r.body.row.version, alfa.version + 1);
    assert.match(r.body.row.owner, /^Admin Teste \(admin@teste\.local\)$/, "quem inicia a análise assume");
    assert.equal(r.body.events[0].action, "Status: Recebida → Em análise");

    r = await call("move", { id: alfa.id, version: alfa.version, to: "com_pendencias", reason: "x" });
    assert.equal(r.status, 409, "versão antiga é recusada antes de tudo");
    const v2 = r.status && (await find(1)).version;
    r = await call("move", { id: alfa.id, version: v2, to: "com_pendencias" });
    assert.equal(r.status, 400);
    assert.match(r.body.error, /motivo/i);
    r = await call("move", { id: alfa.id, version: v2, to: "com_pendencias", reason: "Falta o comprovante de endereço" });
    assert.equal(r.status, 200);
    assert.equal(r.body.events[0].detail, "Falta o comprovante de endereço");

    // volta ao fluxo sem motivo (correção recebida) e segue até encaminhar
    let v = r.body.row.version;
    for (const to of ["em_analise", "conferida", "encaminhada"]) {
      r = await call("move", { id: alfa.id, version: v, to });
      assert.equal(r.status, 200, to);
      v = r.body.row.version;
    }
    r = await call("move", { id: alfa.id, version: v, to: "em_analise" });
    assert.equal(r.status, 400, "voltar a partir de encaminhada exige motivo");

    // conclusão: data obrigatória, não futura, não anterior à entrada
    for (const [concluded, text] of [
      [undefined, /data de conclusão/],
      ["2999-01-01", /futura/],
      ["2000-01-01", /anterior/],
    ]) {
      r = await call("move", { id: alfa.id, version: v, to: "concluida", concluded });
      assert.equal(r.status, 400, String(concluded));
      assert.match(r.body.error, text);
    }
    const hoje = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
    r = await call("move", { id: alfa.id, version: v, to: "concluida", concluded: hoje, reason: "Processo finalizado", number: "202600059000001" });
    assert.equal(r.status, 200);
    assert.equal(r.body.row.concluded, hoje);
    assert.match(
      r.body.events.find((e) => e.action.endsWith("→ Concluída no SEI")).detail,
      /Concluída no SEI em \d{2}\/\d{2}\/\d{4}\. Processo finalizado/,
    );
    // a conclusão também registra o processo e o cadastro criado
    assert.deepEqual(
      r.body.events.slice(0, 2).map((e) => e.action),
      ["Cadastro criado em Termos de Adesão", "Processo SEI informado"],
    );
    assert.equal(r.body.events.length, 8, "uma linha na trilha por mudança");

    // reabertura: exige motivo e limpa a data de conclusão
    v = r.body.row.version;
    r = await call("move", { id: alfa.id, version: v, to: "em_analise", reason: "Documento novo chegou" });
    assert.equal(r.status, 200);
    assert.equal(r.body.row.concluded, null);
    assert.equal(r.body.row.status, "em_analise");
  });

  await t.test("controle interno: responsável, processo SEI e observações", async () => {
    const beta = await find(2);
    let r = await call("edit", { id: beta.id, version: beta.version, owner: "me", seiProcess: " 2026000000123 ", note: "Ligar na segunda" });
    assert.equal(r.status, 200);
    assert.equal(r.body.row.seiProcess, "2026000000123");
    assert.equal(r.body.row.note, "Ligar na segunda");
    assert.match(r.body.row.owner, /Admin Teste/);
    const actions = r.body.events.map((e) => e.action);
    assert.ok(actions.includes("Observação interna atualizada"));
    assert.ok(actions.includes("Processo SEI informado"));
    assert.ok(!JSON.stringify(r.body.events).includes("Ligar na segunda"), "o texto da observação não vai para a trilha");

    const same = await call("edit", { id: beta.id, version: r.body.row.version, seiProcess: "2026000000123", note: "Ligar na segunda" });
    assert.equal(same.status, 200);
    assert.equal(same.body.row.version, r.body.row.version, "sem mudança não gasta versão");
    assert.equal(same.body.events.length, r.body.events.length);

    r = await call("edit", { id: beta.id, version: same.body.row.version, owner: "none" });
    assert.equal(r.body.row.owner, "");
    assert.equal(r.body.events[0].action, "Responsável removido");
    assert.equal((await call("edit", { id: 99999, version: 1, note: "x" })).status, 404);
    assert.equal((await call("get", { id: "abc" })).status, 400);
    assert.equal((await call("edit", { id: beta.id, version: "x" })).status, 400);
  });

  await t.test("reabrir respeita um CNPJ por solicitação em andamento", async () => {
    const cancelada = await find(7);
    const rival = await fetch(url + "/api/portal?op=submit", {
      method: "POST",
      headers: { "x-gelic": "1", "x-forwarded-for": "203.0.113.50" },
      body: JSON.stringify({
        kind: "empresa",
        name: "Nova Solicitação Fictícia",
        cnpj: cancelada.cnpj,
        repName: "Pessoa Nova Teste",
        repEmail: "nova@teste.local",
        sei: "tem",
      }),
    });
    assert.equal(rival.status, 201, "cancelada libera o CNPJ para um novo pedido");
    const r = await call("move", { id: cancelada.id, version: cancelada.version, to: "em_analise", reason: "Reabertura" });
    assert.equal(r.status, 409);
    assert.match(r.body.error, /em andamento/);
    assert.equal((await find(7)).status, "cancelada", "nada mudou");
    assert.equal((await db.unsafe("select count(*)::int n from gelic_request_events where request_id = $1", [cancelada.id]))[0].n, 0);
  });

  await t.test("tela: resumo, filtros, busca e fluxo no navegador", async () => {
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
      args: ["--no-sandbox"],
    });
    t.after(() => browser.close());
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await sign(context, url, token);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(url + "/#solicitacoes");
    await page.getByRole("heading", { name: "Solicitações" }).waitFor();
    assert.equal(await page.getByRole("link", { name: "Solicitações" }).getAttribute("aria-current"), "page");
    await page.getByText("Prefeitura Fictícia de Alfa").first().waitFor();

    // Resumo: Alfa voltou a "em análise" no teste anterior; Nova entrou como recebida.
    const segment = (name) => page.getByRole("button", { name: new RegExp("^" + name) });
    const count = async (name) => Number((await segment(name).innerText()).replace(/\D/g, ""));
    assert.equal(await count("Novas"), 1);
    assert.equal(await count("Com pendências"), 1);
    assert.equal(await count("Concluídas"), 3);
    assert.equal(await count("Todas"), 8);
    assert.match(await page.locator(".tally").innerText(), /4 solicitações em aberto, 1 nova/);
    assert.match(await page.locator(".facts").innerText(), /Tempo médio até a conclusão: 20 dias \(3 concluídas\)/);
    assert.match(await page.locator(".facts").innerText(), /Aguardando análise há mais tempo/);

    await segment("Com pendências").click();
    assert.equal(await page.locator(".rq-table tbody tr").count(), 1);
    await segment("Todas").click();
    await page.getByLabel("Pesquisar").fill("beta");
    assert.equal(await page.locator(".rq-table tbody tr").count(), 1);
    await page.getByLabel("Pesquisar").fill(cnpj("200000000001").slice(0, 8));
    assert.equal(await page.locator(".rq-table tbody tr").count(), 1, "busca por dígitos do CNPJ");
    await page.getByLabel("Pesquisar").fill("test03");
    assert.match(await page.locator(".rq-table tbody").innerText(), /Associação Gama/, "busca por protocolo");
    await page.getByLabel("Pesquisar").fill("");
    await segment("Novas").click();

    // Abre a nova solicitação, inicia análise com um clique e registra pendência com motivo
    await page.getByRole("button", { name: "Nova Solicitação Fictícia", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("heading", { name: "Nova Solicitação Fictícia" }).waitFor();
    assert.match(await dialog.innerText(), /Declara que já ter cadastro|Declara já ter cadastro/);
    assert.match(await dialog.innerText(), /sem confirmação/);
    assert.equal(await dialog.locator('a[href="mailto:nova@teste.local"]').count(), 1);
    await dialog.getByRole("button", { name: "Iniciar análise" }).click();
    await dialog.getByRole("status").waitFor();
    assert.equal(await dialog.locator(".chip").first().innerText(), "Em análise");
    assert.match(await dialog.locator(".rq-owner").innerText(), /Admin Teste/);

    await dialog.getByRole("button", { name: "Registrar pendência" }).click();
    await dialog.getByRole("button", { name: "Confirmar" }).click(); // motivo é obrigatório
    assert.equal(await dialog.locator(".chip").first().innerText(), "Em análise", "sem motivo nada muda");
    await dialog.getByLabel(/Motivo/).fill("Falta o estatuto atualizado");
    await dialog.getByRole("button", { name: "Confirmar" }).click();
    await page.waitForFunction(() => document.querySelector("dialog .chip")?.textContent === "Com pendências");
    assert.match(await dialog.locator(".rq-timeline").innerText(), /Falta o estatuto atualizado/);
    assert.match(await dialog.locator(".rq-timeline").innerText(), /Solicitação recebida pelo portal/);

    // Controle interno
    await dialog.getByLabel("Número do processo SEI").fill("2026000099999");
    await dialog.getByLabel(/Observações internas/).fill("Combinado retorno por e-mail");
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await dialog.getByText("Controle interno salvo.").waitFor();
    assert.match(await dialog.locator(".rq-timeline").innerText(), /Processo SEI informado/);
    assert.equal(await dialog.getByRole("button", { name: "Salvar" }).isDisabled(), true, "sem mudanças, salvar fica desligado");

    // Documentos esperados: lista da empresa, preliminar
    await dialog.locator("summary").click();
    assert.match(await dialog.locator(".rq-docs").innerText(), /Ato constitutivo atualizado/);
    assert.match(await dialog.innerText(), /ainda não existem/);

    // Cancelar pede motivo; reabrir concluída exige motivo e a data some
    await dialog.getByRole("button", { name: "Fechar" }).click();
    assert.equal(await dialog.isVisible(), false);
    await segment("Com pendências").click();
    assert.equal(await page.locator(".rq-table tbody tr").count(), 2, "a lista reflete a mudança sem recarregar");

    await segment("Concluídas").click();
    await page.getByRole("button", { name: "Concluída Fictícia 4", exact: true }).click();
    await dialog.getByText(/Concluída no SEI em/).waitFor();
    await dialog.getByRole("button", { name: "Reabrir análise" }).click();
    assert.equal(await dialog.getByLabel(/Motivo/).isVisible(), true);
    await dialog.getByRole("button", { name: "Voltar" }).click();
    await dialog.getByRole("button", { name: "Fechar" }).click();

    assert.deepEqual(errors, [], "sem erros no console");

    // Celular: sem rolagem horizontal, tabela vira cartões e o detalhe cabe na tela
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 } });
    await sign(phone, url, token);
    const small = await phone.newPage();
    await small.goto(url + "/#solicitacoes");
    await small.getByText("Prefeitura Fictícia de Alfa").first().waitFor();
    assert.ok((await small.evaluate(() => document.documentElement.scrollWidth)) <= 390, "lista estoura a largura");
    await small.getByRole("button", { name: "Prefeitura Fictícia de Alfa", exact: true }).click();
    await small.getByRole("dialog").getByRole("heading", { name: "Prefeitura Fictícia de Alfa" }).waitFor();
    assert.ok((await small.evaluate(() => document.documentElement.scrollWidth)) <= 390, "detalhe estoura a largura");
    const box = await small.getByRole("dialog").boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390, "diálogo cabe na tela");
  });

  await t.test("solicitação concluída vira cadastro, sem duplicar", async (s) => {
    const hoje = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
    await seed(8, "Registro Novo Fictício Ltda", "empresa", "600000000001", "encaminhada", 4);
    await seed(9, "Prefeitura Municipal de Beta Teste", "municipio", "700000000001", "encaminhada", 2);
    await seed(10, "Pendente Fictícia Ltda", "empresa", "800000000001", "encaminhada", 2);
    await db`insert into gelic_records (name, number, entered) values ('PENDENTE MANUAL LTDA', ${cnpj("800000000001")}, ${hoje}::date - 10)`;
    const stored = (number) =>
      db`select name, number, entered::text, done::text from gelic_records where number = ${number} order by id`;
    const request = async (n) => (await call("list")).body.rows.find((r) => r.protocol === "GC-2026-TEST0" + n);
    const conclude = async (n, extra = {}) => {
      const row = await request(n);
      return call("move", { id: row.id, version: row.version, to: "concluida", concluded: hoje, ...extra });
    };

    await s.test("empresa: entra em Correspondentes com os dados da solicitação", async () => {
      const r = await conclude(8);
      assert.equal(r.status, 200, r.body.error);
      assert.equal(r.body.outcome, "created");
      const [entry] = await stored(cnpj("600000000001"));
      const [{ entered }] = await db`select (created at time zone 'America/Sao_Paulo')::date::text as entered from gelic_requests where protocol = 'GC-2026-TEST08'`;
      assert.deepEqual({ ...entry }, { name: "REGISTRO NOVO FICTÍCIO LTDA", number: cnpj("600000000001"), entered, done: hoje });
      assert.equal(r.body.record.name, "REGISTRO NOVO FICTÍCIO LTDA");
      assert.equal(r.body.events[0].action, "Cadastro criado em Correspondentes");
      const [log] = await db`select actor, action from gelic_history order by id desc limit 1`;
      assert.equal(log.action, "Cadastro");
      assert.match(log.actor, /^Admin Teste/);
    });

    await s.test("prefeitura: exige processo de 15 dígitos e vira termo de adesão", async () => {
      let r = await conclude(9);
      assert.equal(r.status, 400);
      assert.match(r.body.error, /15 dígitos/);
      assert.equal((await request(9)).status, "encaminhada", "nada mudou");
      r = await conclude(9, { number: "2026.0005.9000-999" });
      assert.equal(r.status, 200, r.body.error);
      const [entry] = await stored("202600059000999");
      assert.equal(entry.name, "TERMO DE ADESÃO CIDADE TESTE");
      assert.equal(r.body.row.seiProcess, "202600059000999");
      assert.equal(r.body.events[0].action, "Cadastro criado em Termos de Adesão");
    });

    await s.test("cadastro pendente recebe a conclusão, sem duplicar", async () => {
      const r = await conclude(10);
      assert.equal(r.body.outcome, "completed");
      const rows = await stored(cnpj("800000000001"));
      assert.equal(rows.length, 1);
      assert.equal(rows[0].name, "PENDENTE MANUAL LTDA", "o nome já cadastrado é mantido");
      assert.equal(rows[0].done, hoje);
      const [log] = await db`select action from gelic_history order by id desc limit 1`;
      assert.equal(log.action, "Conclusão no SEI");
    });

    await s.test("concluída antiga: registrar depois, uma vez só, com nome corrigido", async () => {
      let row = await request(5);
      let r = await call("register", { id: row.id, version: row.version, recordName: "  Nome Corrigido Ltda " });
      assert.equal(r.status, 200, r.body.error);
      assert.equal(r.body.outcome, "created");
      assert.equal(r.body.record.name, "Nome Corrigido Ltda");
      row = r.body.row;
      r = await call("register", { id: row.id, version: row.version });
      assert.equal(r.body.outcome, "exists");
      assert.equal((await stored(cnpj("400000000005"))).length, 1);
      const beta = await request(2);
      assert.equal((await call("register", { id: beta.id, version: beta.version })).status, 400, "só concluídas");
    });

    await s.test("tela: concluir e ver o cadastro na aba, sem recarregar", async () => {
      await seed(11, "Tela Fictícia Ltda", "empresa", "900000000001", "encaminhada", 1);
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
        args: ["--no-sandbox"],
      });
      s.after(() => browser.close());
      const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
      await sign(context, url, token);
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      await page.goto(url + "/#solicitacoes");
      await page.getByRole("button", { name: "Tela Fictícia Ltda", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("button", { name: "Concluir no SEI" }).click();
      assert.equal(await dialog.getByLabel("Nome no cadastro").inputValue(), "TELA FICTÍCIA LTDA");
      assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390, "formulário estoura a largura");
      await dialog.getByRole("button", { name: "Confirmar" }).click();
      await dialog.getByText("Concluída. Cadastro criado em Correspondentes.").waitFor();
      await dialog.getByText(/^Em Correspondentes:/).waitFor();
      await dialog.getByRole("button", { name: "Fechar" }).click();
      await page.getByRole("link", { name: "Correspondentes", exact: true }).click();
      await page.getByText("TELA FICTÍCIA LTDA").first().waitFor();
    });
  });
});
