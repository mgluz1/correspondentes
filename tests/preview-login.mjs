import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { connect } from "../database.mjs";
import { ADMIN } from "./support/session.mjs";

test("Acesso • primeiro acesso sem código só existe no Preview", async (t) => {
  assert.ok(process.env.GELIC_TEST_SOCKET, "Informe o socket do PostgreSQL local de testes");
  process.env.GELIC_TEST_SCHEMA = "test_" + randomUUID().replaceAll("-", "");
  const db = connect();
  await db.unsafe("create schema " + process.env.GELIC_TEST_SCHEMA);
  t.after(async () => {
    await db.unsafe("drop schema " + process.env.GELIC_TEST_SCHEMA + " cascade");
    await db.end();
  });
  await db.unsafe(readFileSync("schema.sql", "utf8"));

  async function serve(port, vercelEnv) {
    const server = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          DATABASE_URL: "",
          FICHARIO_API_KEY: "",
          GELIC_SETUP_CODE: "",
          VERCEL_ENV: vercelEnv,
          GELIC_MOCK_BRASIL_URL: "http://127.0.0.1:9",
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
    return url;
  }
  const call = async (url, op, body = {}) => {
    const r = await fetch(url + "/api/auth?op=" + op, {
      method: "POST",
      headers: { "x-gelic": "1" },
      body: JSON.stringify(body),
    });
    return { status: r.status, body: await r.json() };
  };
  const account = { name: "Admin Teste", ...ADMIN };

  await t.test("produção continua exigindo o código", async () => {
    const url = await serve(3599, "production");
    assert.deepEqual((await call(url, "me")).body, { user: null, install: false });
    assert.equal((await call(url, "install", account)).status, 403);
    const [{ total }] = await db`select count(*)::int as total from gelic_users`;
    assert.equal(total, 0);
  });

  await t.test("no Preview o primeiro acesso pede só nome, e-mail e senha", async () => {
    const url = await serve(3600, "preview");
    assert.deepEqual((await call(url, "me")).body, { user: null, install: true, open: true });
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
    });
    t.after(() => browser.close());
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    p.setDefaultTimeout(5000);
    await p.goto(url);
    await p.getByRole("heading", { name: "Crie seu acesso" }).waitFor();
    assert.equal(await p.getByLabel(/Código/).count(), 0);
    await p.getByLabel("Nome").fill(account.name);
    await p.getByLabel("E-mail").fill(ADMIN.email);
    await p.getByLabel("Nova senha (mínimo de 10 caracteres)").fill(ADMIN.password);
    await p.getByLabel("Repita a nova senha").fill(ADMIN.password);
    await p.locator("form button[type=submit], form button:not([type])").first().click();
    await p.getByRole("button", { name: "Novo registro", exact: true }).waitFor();
    const portal = p.getByRole("link", { name: /portal do correspondente/i });
    assert.equal(await portal.getAttribute("href"), "/portal");
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);

    // criada a primeira conta, a porta fecha
    assert.deepEqual((await call(url, "me")).body, { user: null, install: false });
    const second = await call(url, "install", { ...account, email: "outro@teste.local" });
    assert.equal(second.status, 403);
  });
});
