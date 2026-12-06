import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFile, writeFile, rename, lstat, mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import pg from "pg";
import { postgresConnectionOptions } from "../../src/lib/postgres-tls.ts";

const project = "rzoeuhwigyuqtqkyvxku";
const nonce = randomBytes(24).toString("hex");
const port = Number(process.env.GPM_CONNECT_PORT || 8768);
const origin = `http://127.0.0.1:${port}`;
const path = `/connect/${nonce}`;
const cookieName = "gpm_database_connect";
const defaultConnection =
  "postgresql://postgres.rzoeuhwigyuqtqkyvxku:[YOUR-PASSWORD]@aws-0-eu-west-2.pooler.supabase.com:5432/postgres";
let busy = false;
let connected = false;
async function save(file, values) {
  try {
    if ((await lstat(file)).isSymbolicLink())
      throw new Error("Unsafe config path");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  let source = "";
  try {
    source = await readFile(file, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const lines = source
    .split(/\r?\n/)
    .filter(
      (line) =>
        !Object.keys(values).some((key) =>
          new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=`).test(line),
        ),
    );
  const content =
    lines.join("\n").trimEnd() +
    "\n" +
    Object.entries(values)
      .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
      .join("\n") +
    "\n";
  const temporary = `${file}.tmp-${process.pid}`;
  await writeFile(temporary, content, { mode: 0o600, flag: "wx" });
  await rename(temporary, file);
}
function page(message = "", success = false) {
  return `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Подключение базы — GPM</title><style>body{font:18px/1.5 system-ui,sans-serif;max-width:600px;margin:50px auto;padding:0 24px;color:#222}label{display:block;margin:24px 0}input{display:block;box-sizing:border-box;width:100%;padding:12px;font:inherit}button{padding:14px 20px;font:inherit;cursor:pointer}.message{font-weight:600}small{display:block;margin-top:6px}</style><main><h1>База данных GPM</h1><p>Форма работает только на твоём компьютере. Пароль не отправляется в чат. Проверка подключения не изменяет данные базы.</p><p class="message">${message}</p>${success ? "<p>Вернись в Codex и напиши «готово».</p>" : `<p>В существующем проекте Supabase открой <strong>Connect → Session pooler → URI</strong>. Скопируй всю строку, которая начинается с <strong>postgresql://</strong>.</p><form method="post" action="${path}" autocomplete="off"><input type="hidden" name="csrf" value="${nonce}"><label>Строка подключения URI<input type="password" name="connection" value="${defaultConnection}" required maxlength="4096" autocomplete="off"><small>Строка скрыта, поскольку может содержать пароль.</small></label><label>Пароль базы данных<input type="password" name="password" maxlength="512" autocomplete="off"><small>Введи сюда пароль базы, если в строке стоит [YOUR-PASSWORD]. Это пароль PostgreSQL, а не пароль входа в Supabase. Если строка уже содержит настоящий пароль, это поле можно оставить пустым.</small></label><button>Сохранить и проверить</button></form>`}</main></html>`;
}
function connectionFor(input) {
  let url;
  try {
    url = new URL((input.get("connection") || "").trim());
  } catch {
    return null;
  }
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    (url.port && url.port !== "5432") ||
    url.pathname !== "/postgres" ||
    url.hash
  )
    return null;
  let user;
  try {
    user = decodeURIComponent(url.username);
  } catch {
    return null;
  }
  const direct = url.hostname === `db.${project}.supabase.co`;
  const pooled =
    /^[a-z0-9.-]+\.pooler\.supabase\.com$/.test(url.hostname) &&
    user.endsWith("." + project);
  if (!direct && !pooled) return null;
  const password = input.get("password");
  if (password) url.password = encodeURIComponent(password);
  let actual;
  try {
    actual = decodeURIComponent(url.password);
  } catch {
    return null;
  }
  if (!actual || /YOUR[-_ ]?PASSWORD|\[.*PASSWORD.*\]/i.test(actual))
    return null;
  // Keep transport validation independent of user-supplied query parameters.
  url.search = "?sslmode=verify-full";
  return url;
}
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  );
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (req.headers.host !== `127.0.0.1:${port}` || req.url !== path) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  if (req.method === "GET") {
    res.setHeader(
      "Set-Cookie",
      `${cookieName}=${nonce}; HttpOnly; SameSite=Strict; Path=${path}; Max-Age=1800`,
    );
    res.end(
      page(connected ? "База подключена. Проверка пройдена." : "", connected),
    );
    return;
  }
  if (
    req.method !== "POST" ||
    (req.headers.origin &&
      req.headers.origin !== "null" &&
      req.headers.origin !== origin) ||
    req.headers["sec-fetch-site"] === "cross-site"
  ) {
    res.writeHead(403);
    res.end(page("Открой форму заново из Codex."));
    return;
  }
  if (connected) {
    res.end(page("База подключена. Проверка пройдена.", true));
    return;
  }
  if (busy) {
    res.writeHead(409);
    res.end(
      page("Проверка уже выполняется. Подожди немного и обнови страницу."),
    );
    return;
  }
  busy = true;
  let client;
  try {
    let body = "";
    for await (const chunk of req) {
      body += chunk.toString();
      if (Buffer.byteLength(body) > 16384) throw new Error("Invalid form");
    }
    const input = new URLSearchParams(body);
    const cookie = (req.headers.cookie || "")
      .split(";")
      .map((p) => p.trim())
      .find((p) => p.startsWith(cookieName + "="));
    if (cookie !== `${cookieName}=${nonce}` || input.get("csrf") !== nonce) {
      res.writeHead(403);
      res.end(
        page("Сессия формы не подтверждена. Открой форму заново из Codex."),
      );
      return;
    }
    const url = connectionFor(input);
    if (!url) {
      res.writeHead(400);
      res.end(
        page(
          "Проверь URI существующего проекта, метод Session pooler, порт 5432 и пароль базы. Строка должна начинаться с postgresql://.",
        ),
      );
      return;
    }
    client = new pg.Client({
      ...postgresConnectionOptions(url.toString()),
      connectionTimeoutMillis: 10000,
      query_timeout: 10000,
    });
    client.on("error", () => {});
    await client.connect();
    await client.query("BEGIN READ ONLY");
    const result = await client.query(
      "SELECT current_database() AS database, current_setting('server_version') AS version",
    );
    await client.query("COMMIT");
    await save(".env.migration", { MIGRATION_DATABASE_URL: url.toString() });
    await save(".dev.vars", { DATABASE_URL: url.toString() });
    await mkdir(".dev", { recursive: true, mode: 0o700 });
    await writeFile(
      ".dev/database-connection.json",
      JSON.stringify({
        connected: true,
        project,
        host: url.hostname,
        database: result.rows[0].database,
        version: result.rows[0].version,
        verifiedAt: new Date().toISOString(),
      }) + "\n",
      { mode: 0o600 },
    );
    connected = true;
    console.log(
      "PostgreSQL connection verified read-only and saved privately. No credentials logged.",
    );
    res.end(page("База подключена. Проверка пройдена.", true));
  } catch (error) {
    const code = /^[A-Z0-9_]{1,64}$/.test(error.code || "")
      ? error.code
      : "CONNECTION_ERROR";
    await mkdir(".dev", { recursive: true, mode: 0o700 });
    await writeFile(
      ".dev/database-connection-error.json",
      JSON.stringify({ code, at: new Date().toISOString() }) + "\n",
      { mode: 0o600 },
    );
    console.log(
      "Database check failed with code " + code + ". No credentials logged.",
    );
    res.writeHead(400);
    res.end(
      page(
        ["28P01", "28000"].includes(error.code)
          ? "База не приняла имя пользователя или пароль. Проверь пароль PostgreSQL."
          : [
                "SELF_SIGNED_CERT_IN_CHAIN",
                "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
                "ERR_TLS_CERT_ALTNAME_INVALID",
              ].includes(code)
            ? "Не удалось подтвердить сертификат базы. Сообщи в Codex — менять пароль не нужно."
            : "Не удалось установить соединение. Сообщи в Codex — пароль присылать не нужно.",
      ),
    );
  } finally {
    if (client) await client.end().catch(() => {});
    busy = false;
  }
});
server.requestTimeout = 30000;
server.listen(port, "127.0.0.1", () => {
  console.log(`Local database setup form: ${origin}${path}`);
  if (!process.env.GPM_CONNECT_NO_BROWSER)
    spawn("/usr/bin/open", ["-a", "Safari", origin + path], {
      stdio: "ignore",
    });
});
setTimeout(
  () => {
    server.close();
    server.closeAllConnections();
  },
  30 * 60 * 1000,
).unref();
