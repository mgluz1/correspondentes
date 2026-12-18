import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { SETUP, installAdmin } from "./support/session.mjs";
import { setTimeout as wait } from "node:timers/promises";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { connect } from "../database.mjs";

// Gera CNPJs válidos e fictícios a partir de uma base de 12 dígitos.
function cnpj(base) {
  const digits = [...base].map(Number);
  for (const size of [12, 13]) {
    const sum = digits
      .slice(0, size)
      .reduce((total, n, i) => total + n * (((size - i - 1) % 8) + 2), 0);
    const mod = sum % 11;
    digits.push(mod < 2 ? 0 : 11 - mod);
  }
  return digits.join("");
}
const cases = {
  fichario: cnpj("111111110001"),
  caiFichario: cnpj("222222220001"),
  ratelimit: cnpj("333333330001"),
  nenhum: cnpj("444444440001"),
  fora: cnpj("555555550001"),
  semNome: cnpj("666666660001"),
};

function listen(handler, port) {
  const server = createServer(handler);
  return new Promise((resolve, reject) =>
    server.on("error", reject).listen(port, "127.0.0.1", () => resolve(server)),
  );
}
const reply = (res, status, body) => {
  res.statusCode = status;
  res.end(JSON.stringify(body ?? {}));
};

test("Consulta de CNPJ • Fichário com fallback para BrasilAPI", async (t) => {
  assert.ok(
    process.env.GELIC_TEST_SOCKET,
    "Informe o socket do PostgreSQL local de testes",
  );
  process.env.GELIC_TEST_SCHEMA = "test_" + randomUUID().replaceAll("-", "");
  const db = connect();
  await db.unsafe("create schema " + process.env.GELIC_TEST_SCHEMA);
  t.after(async () => {
    await db.unsafe("drop schema " + process.env.GELIC_TEST_SCHEMA + " cascade");
    await db.end();
  });
  await db.unsafe(readFileSync("schema.sql", "utf8"));
  const calls = [];
  const fichario = await listen((req, res) => {
    const number = req.url.split("/").pop();
    calls.push({ source: "fichario", number, auth: req.headers.authorization });
    if (number === cases.fichario)
      return reply(res, 200, { razao_social: "Empresa Fichário Fictícia" });
    if (number === cases.ratelimit) return reply(res, 429);
    if (number === cases.nenhum) return reply(res, 404);
    reply(res, 500);
  }, 3591);
  const brasil = await listen((req, res) => {
    const number = req.url.split("/").pop();
    calls.push({ source: "brasilapi", number, auth: req.headers.authorization });
    assert.ok(req.url.startsWith("/api/cnpj/v1/"));
    if (number === cases.caiFichario || number === cases.fichario)
      return reply(res, 200, { razao_social: " Empresa BrasilAPI Fictícia " });
    if (number === cases.semNome) return reply(res, 200, { razao_social: "" });
    if (number === cases.ratelimit || number === cases.nenhum)
      return reply(res, 404);
    reply(res, 503);
  }, 3592);
  t.after(() => {
    fichario.close();
    brasil.close();
  });

  const start = async (port, extra) => {
    const server = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", port],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          DATABASE_URL: "",
          FICHARIO_API_KEY: "",
          GELIC_IMPORT: "disabled",
          GELIC_SETUP_CODE: SETUP,
          GELIC_MOCK_BRASIL_URL: "http://127.0.0.1:3592",
          ...extra,
        },
      },
    );
    t.after(() => server.kill());
    const url = "http://127.0.0.1:" + port;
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
    return (number) =>
      fetch(url + "/api?op=lookup", {
        method: "POST",
        headers: {
          "x-gelic": "1",
          "content-type": "application/json",
          cookie: "gelic_session=" + token,
        },
        body: JSON.stringify({ number }),
      }).then(async (res) => ({ status: res.status, body: await res.json() }));
  };

  const withKey = await start("3593", { GELIC_MOCK_URL: "http://127.0.0.1:3591" });
  const withoutKey = await start("3594", {});

  await t.test("usa o Fichário quando ele responde", async () => {
    calls.length = 0;
    const res = await withKey(cases.fichario);
    assert.deepEqual(res, {
      status: 200,
      body: { name: "Empresa Fichário Fictícia", source: "Fichário" },
    });
    assert.deepEqual(
      calls.map((c) => c.source),
      ["fichario"],
    );
  });

  await t.test("cai para a BrasilAPI se o Fichário falha", async () => {
    calls.length = 0;
    const res = await withKey(cases.caiFichario);
    assert.deepEqual(res, {
      status: 200,
      body: { name: "Empresa BrasilAPI Fictícia", source: "BrasilAPI" },
    });
    assert.deepEqual(
      calls.map((c) => c.source),
      ["fichario", "brasilapi"],
    );
    assert.equal(calls[1].auth, undefined, "BrasilAPI não recebe o token");
  });

  await t.test("sem chave do Fichário consulta só a BrasilAPI", async () => {
    calls.length = 0;
    // O servidor sem GELIC_MOCK_URL não tem chave e não tenta o Fichário.
    const res = await withoutKey(cases.caiFichario);
    assert.equal(res.status, 200);
    assert.equal(res.body.source, "BrasilAPI");
    assert.deepEqual(
      calls.map((c) => c.source),
      ["brasilapi"],
    );
  });

  await t.test("não encontrada em nenhuma fonte devolve 404", async () => {
    const res = await withKey(cases.nenhum);
    assert.equal(res.status, 404);
    assert.match(res.body.error, /não encontrada/);
  });

  await t.test("limite do Fichário prevalece sobre 404 da BrasilAPI", async () => {
    const res = await withKey(cases.ratelimit);
    assert.equal(res.status, 429);
  });

  await t.test("indisponibilidade das fontes devolve 502", async () => {
    const res = await withKey(cases.fora);
    assert.equal(res.status, 502);
    assert.match(res.body.error, /Informe o nome manualmente/);
  });

  await t.test("resposta sem razão social é tratada como não encontrada", async () => {
    const res = await withoutKey(cases.semNome);
    assert.equal(res.status, 404);
  });

  await t.test("CNPJ inválido nem chama as fontes", async () => {
    calls.length = 0;
    const res = await withKey("12345678000196");
    assert.equal(res.status, 400);
    assert.equal(calls.length, 0);
  });
});
