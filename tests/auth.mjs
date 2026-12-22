import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { connect } from "../database.mjs";
import { SETUP, ADMIN, cookieOf } from "./support/session.mjs";

test("Acesso • login único, perfis e sessões com dados fictícios", async (t) => {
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
    ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3596"],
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
  const url = "http://127.0.0.1:3596";
  for (let i = 0; i < 80; i++) {
    try {
      await fetch(url);
      break;
    } catch {
      await wait(200);
    }
  }
  assert.equal(server.exitCode, null);
  const call = async (path, op, body = {}, token) => {
    const r = await fetch(url + path + "?op=" + op, {
      method: "POST",
      headers: { "x-gelic": "1", ...(token ? { cookie: "gelic_session=" + token } : {}) },
      body: JSON.stringify(body),
    });
    const type = r.headers.get("content-type") || "";
    return {
      status: r.status,
      res: r,
      body: type.includes("json") ? await r.json() : null,
    };
  };
  const auth = (op, body, token) => call("/api/auth", op, body, token);
  let admin, ana;

  await t.test("sem sessão nenhuma rota entrega dados", async () => {
    assert.deepEqual((await auth("me")).body, { user: null, install: true });
    for (const [path, op] of [
      ["/api", "list"],
      ["/api", "history"],
      ["/api", "export"],
      ["/api", "lookup"],
      ["/api/contracts", "list"],
      ["/api/contracts", "export"],
    ]) {
      const r = await call(path, op, {});
      assert.equal(r.status, 401, path + "?op=" + op);
    }
    const noHeader = await fetch(url + "/api/auth?op=me", { method: "POST" });
    assert.equal(noHeader.status, 403);
  });

  await t.test("instalação do primeiro administrador", async () => {
    const base = { password: ADMIN.password, code: SETUP };
    assert.equal((await auth("install", { ...base, code: "errado" })).status, 401);
    assert.equal((await auth("install", { ...base, password: "curta" })).status, 400);
    const ok = await auth("install", base);
    assert.equal(ok.status, 200);
    admin = cookieOf(ok.res);
    const cookie = ok.res.headers.getSetCookie().find((c) => c.startsWith("gelic_session="));
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);
    assert.equal((await auth("install", base)).status, 403, "só instala uma vez");
    const [row] = await db`select password_hash from gelic_users`;
    assert.match(row.password_hash, /^scrypt\$/);
    assert.ok(!row.password_hash.includes(ADMIN.password));
    const [{ id }] = await db`select id from gelic_sessions`;
    assert.notEqual(id, admin, "só o hash da sessão fica no banco");
    assert.deepEqual((await auth("me", {}, admin)).body.user, {
      email: "gelic",
      name: "GELIC",
      role: "admin",
    });
  });

  await t.test("login rejeita credenciais erradas sem revelar o motivo e bloqueia tentativas", async () => {
    const wrong = await auth("login", { user: ADMIN.user, password: "senha-errada-123" });
    const unknown = await auth("login", { user: "ninguem", password: "senha-errada-123" });
    assert.equal(wrong.status, 401);
    assert.deepEqual(wrong.body, unknown.body);
    for (let i = 0; i < 4; i++)
      await auth("login", { user: ADMIN.user, password: "senha-errada-123" });
    const blocked = await auth("login", ADMIN);
    assert.equal(blocked.status, 401, "a senha certa não passa durante o bloqueio");
    await db`update gelic_users set locked_until = now() - interval '1 minute'`;
    const again = await auth("login", ADMIN);
    assert.equal(again.status, 200, "o bloqueio termina sozinho");
    assert.equal((await auth("login", { ...ADMIN, user: " GELIC " })).status, 200, "maiúsculas e espaços não atrapalham");
    const [row] = await db`select failed, locked_until from gelic_users`;
    assert.equal(row.failed, 0);
    assert.equal(row.locked_until, null);
  });

  await t.test("só o usuário gelic entra: sem convite, código nem outras contas", async () => {
    const [{ password_hash }] = await db`select password_hash from gelic_users`;
    const [{ id }] = await db`insert into gelic_users (email, name, role, password_hash)
      values ('ana@teste.local', 'Ana Analista', 'analista', ${password_hash}) returning id`;
    assert.equal((await auth("login", { ...ADMIN, user: "ana@teste.local" })).status, 401);
    assert.equal((await auth("first-access", { email: "gelic", code: "x", password: "outra-senha-123" })).status, 400);
    assert.equal((await fetch(url + "/api/users?op=list", { method: "POST" })).status, 404);
    // sessão direta no banco, para conferir que o servidor ainda separa os perfis
    ana = randomUUID();
    await db`insert into gelic_sessions (id, user_id, expires)
      values (${createHash("sha256").update(ana).digest("hex")}, ${id}, now() + interval '1 hour')`;
  });

  await t.test("analista trabalha, mas não importa nem exclui", async () => {
    const row = { name: "Empresa Fictícia Acesso", number: "12345678000195", entered: "2024-02-29", done: null };
    assert.equal((await call("/api", "save", row, ana)).status, 200);
    const list = (await call("/api", "list", {}, ana)).body.rows;
    assert.equal(list.length, 1);
    for (const [path, op] of [
      ["/api", "delete"],
      ["/api", "import"],
      ["/api", "preview"],
      ["/api/contracts", "delete"],
      ["/api/contracts", "import"],
    ]) {
      const r = await call(path, op, { id: list[0].id, version: list[0].version }, ana);
      assert.equal(r.status, 403, path + "?op=" + op);
    }
    assert.equal((await call("/api", "list", {}, ana)).body.rows.length, 1, "nada foi excluído");
    const history = (await call("/api", "history", {}, ana)).body;
    assert.equal(history[0].actor, "Ana Analista (ana@teste.local)");
    const admins = (await call("/api", "delete", { id: list[0].id, version: list[0].version }, admin));
    assert.equal(admins.status, 200, "administrador exclui");
  });

  await t.test("troca de senha encerra as outras sessões", async () => {
    const other = cookieOf((await auth("login", ADMIN)).res);
    const next = "terceira-senha-123";
    assert.equal((await auth("password", { current: "errada-errada", next }, admin)).status, 400);
    assert.equal((await auth("password", { current: ADMIN.password, next: "curta" }, admin)).status, 400);
    assert.equal((await auth("password", { current: ADMIN.password, next }, admin)).status, 200);
    assert.equal((await auth("me", {}, other)).body.user, null, "a outra sessão caiu");
    assert.equal((await auth("me", {}, admin)).body.user.role, "admin", "a atual continua");
    assert.equal((await auth("login", ADMIN)).status, 401, "a senha antiga deixa de valer");
    assert.equal((await auth("password", { current: next, next: ADMIN.password }, admin)).status, 200);
  });

  await t.test("sair e sessão vencida derrubam o acesso", async () => {
    assert.equal((await auth("logout", {}, ana)).status, 200);
    assert.equal((await call("/api", "list", {}, ana)).status, 401);
    await db`update gelic_sessions set expires = now() - interval '1 second'`;
    assert.equal((await call("/api", "list", {}, admin)).status, 401);
    const fresh = cookieOf((await auth("login", ADMIN)).res);
    assert.equal((await call("/api", "list", {}, fresh)).status, 200);
    admin = fresh;
  });

  await t.test("tela: entrar, conta e sair", async () => {
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
    });
    t.after(() => browser.close());
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => console.error(e.message));
    await p.goto(url);
    await p.getByRole("heading", { name: "Entrar" }).waitFor();
    assert.equal(await p.getByText("Novo registro").count(), 0, "sem dados antes do login");
    const portal = p.getByRole("link", { name: "Ver o portal do correspondente" });
    assert.equal(await portal.getAttribute("href"), "/portal");
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
    await p.getByLabel("Usuário").fill(ADMIN.user);
    await p.getByLabel("Senha", { exact: true }).fill("senha-errada-123");
    await p.getByRole("button", { name: "Entrar", exact: true }).click();
    await p.getByRole("alert").getByText(/incorretos/).waitFor();
    await p.getByLabel("Senha", { exact: true }).fill(ADMIN.password);
    await p.getByRole("button", { name: "Entrar", exact: true }).click();
    await p.getByRole("button", { name: "Novo registro", exact: true }).waitFor();
    await p.setViewportSize({ width: 1380, height: 900 });

    assert.equal(await p.getByRole("button", { name: "Usuários" }).count(), 0);
    await p.getByRole("button", { name: "Conta" }).click();
    await p.locator("dialog[open]").getByText("Usuário gelic").waitFor();
    await p.locator("dialog[open]").getByRole("button", { name: "Sair" }).click();
    await p.getByRole("heading", { name: "Entrar" }).waitFor();
    await p.reload();
    await p.getByRole("heading", { name: "Entrar" }).waitFor();
    assert.equal(await p.getByText(/primeiro acesso/i).count(), 0);
  });
});
