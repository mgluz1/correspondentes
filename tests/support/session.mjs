import assert from "node:assert/strict";

export const SETUP = "codigo-de-instalacao-de-teste";
export const ADMIN = { email: "admin@teste.local", password: "senha-de-teste-123" };

/** Instala o primeiro administrador fictício e devolve o valor do cookie de sessão. */
export async function installAdmin(url) {
  const r = await fetch(url + "/api/auth?op=install", {
    method: "POST",
    headers: { "x-gelic": "1" },
    body: JSON.stringify({ name: "Admin Teste", code: SETUP, ...ADMIN }),
  });
  if (r.status === 403) {
    // outro servidor de teste do mesmo banco já instalou o administrador
    const login = await fetch(url + "/api/auth?op=login", {
      method: "POST",
      headers: { "x-gelic": "1" },
      body: JSON.stringify(ADMIN),
    });
    assert.equal(login.status, 200, "entrada do administrador de teste");
    return cookieOf(login);
  }
  assert.equal(r.status, 200, "instalação do administrador de teste");
  return cookieOf(r);
}
export function cookieOf(response) {
  const line = response.headers.getSetCookie().find((c) => c.startsWith("gelic_session="));
  assert.ok(line, "o servidor deve emitir o cookie de sessão");
  return line.split(";")[0].slice("gelic_session=".length);
}
/** Coloca a sessão no contexto do navegador de teste. */
export const sign = (context, url, token) =>
  context.addCookies([{ name: "gelic_session", value: token, url }]);
