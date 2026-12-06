import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFile, writeFile, rename, lstat, mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";

// Local credential entry only. Never log submitted values or provider bodies.
const nonce = randomBytes(24).toString("hex");
const port = Number(process.env.GPM_CONNECT_PORT || 8766);
const origin = `http://127.0.0.1:${port}`;
const path = `/connect/${nonce}`;
const cookieName = "gpm_cloudinary_connect";
const defaultCloud = /^[a-zA-Z0-9_-]{1,100}$/.test(process.env.GPM_CONNECT_CLOUD_NAME || "") ? process.env.GPM_CONNECT_CLOUD_NAME : "";
const defaultKey = /^[0-9]{5,100}$/.test(process.env.GPM_CONNECT_API_KEY || "") ? process.env.GPM_CONNECT_API_KEY : "";
let busy = false;
let connected = false;
async function save(file, values) {
  try {
    if ((await lstat(file)).isSymbolicLink()) throw new Error("Unsafe config path");
  } catch (error) { if (error.code !== "ENOENT") throw error; }
  let source = "";
  try { source = await readFile(file, "utf8"); } catch (error) { if (error.code !== "ENOENT") throw error; }
  const lines = source.split(/\r?\n/).filter((line) => !Object.keys(values).some((key) => new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=`).test(line)));
  const content = lines.join("\n").trimEnd() + "\n" + Object.entries(values).map(([key,value]) => `${key}=${JSON.stringify(value)}`).join("\n") + "\n";
  const temporary = `${file}.tmp-${process.pid}`;
  await writeFile(temporary, content, { mode: 0o600, flag: "wx" });
  await rename(temporary, file);
}
function page(message = "", success = false) {
  return `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Подключение Cloudinary — GPM</title><style>body{font:18px/1.5 system-ui,sans-serif;max-width:560px;margin:60px auto;padding:0 24px;color:#222}label{display:block;margin:20px 0}input{display:block;box-sizing:border-box;width:100%;padding:12px;font:inherit}button{padding:14px 20px;font:inherit;cursor:pointer}p{overflow-wrap:anywhere}.message{font-weight:600}</style><main><h1>Фотографии GPM</h1><p>Эта форма работает только на твоём компьютере. Ключи сохранятся в локальных настройках магазина и будут использованы для проверки Cloudinary.</p><p class="message">${message}</p>${success ? '<p>Вернись в Codex и напиши «готово».</p>' : `<p>В Cloudinary открой <strong>Settings → API Keys</strong> или кнопку <strong>Go to API Keys</strong>. Скопируй оттуда три значения. Cloud name — имя среды, а не название ключа.</p><form method="post" action="${path}" autocomplete="off"><input type="hidden" name="csrf" value="${nonce}"><label>Cloud name<input name="cloud" value="${defaultCloud}" required maxlength="100" autocapitalize="none" spellcheck="false"></label><label>API Key<input name="key" value="${defaultKey}" required maxlength="100" autocapitalize="none" spellcheck="false"></label><label>API Secret<input type="password" name="secret" required maxlength="256" autocomplete="off"></label><button>Сохранить и проверить</button></form>`}</main></html>`;
}
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (req.headers.host !== `127.0.0.1:${port}` || req.url !== path) { res.writeHead(404); res.end("Not found"); return; }
  if (req.method === "GET") {
    res.setHeader("Set-Cookie", `${cookieName}=${nonce}; HttpOnly; SameSite=Strict; Path=${path}; Max-Age=1800`);
    res.end(page(connected ? "Cloudinary подключён. Проверка пройдена." : "", connected)); return;
  }
  if (req.method !== "POST" || (req.headers.origin && req.headers.origin !== "null" && req.headers.origin !== origin) || req.headers["sec-fetch-site"] === "cross-site") {
    res.writeHead(403); res.end(page("Отправка отклонена. Открой форму заново из Codex.")); return;
  }
  if (connected) { res.end(page("Cloudinary подключён. Проверка пройдена.", true)); return; }
  if (busy) { res.writeHead(409); res.end(page("Проверка уже выполняется. Подожди немного и обнови страницу.")); return; }
  busy = true;
  try {
    let body = "";
    for await (const chunk of req) { body += chunk.toString(); if (Buffer.byteLength(body) > 8192) throw new Error("Invalid form"); }
    const input = new URLSearchParams(body);
    const cookie = (req.headers.cookie || "").split(";").map((part) => part.trim()).find((part) => part.startsWith(cookieName + "="));
    if (cookie !== `${cookieName}=${nonce}` || input.get("csrf") !== nonce) {
      res.writeHead(403); res.end(page("Сессия формы не подтверждена. Открой форму заново из Codex и повтори ввод.")); return;
    }
    const cloud = (input.get("cloud") || "").trim();
    const key = (input.get("key") || "").trim();
    const secret = (input.get("secret") || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(cloud) || !/^[0-9]{5,100}$/.test(key) || !/^[^\s\x00-\x1f]{8,256}$/.test(secret)) { res.writeHead(400); res.end(page("Проверь, что скопированы Cloud name, числовой API Key и API Secret.")); return; }
    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/resources/image?max_results=1`, { headers: { Authorization: "Basic " + Buffer.from(`${key}:${secret}`).toString("base64") }, redirect: "error", signal: AbortSignal.timeout(20000) });
    const status = response.status;
    await response.body?.cancel();
    if (!response.ok) { res.writeHead(400); res.end(page(status === 401 || status === 403 ? "Cloudinary не подтвердил доступ. Проверь значения и права ключа в API Keys." : "Cloudinary пока недоступен. Попробуй ещё раз.")); return; }
    const values = { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: key, CLOUDINARY_API_SECRET: secret };
    await save(".env.migration", values);
    await save(".dev.vars", values);
    await mkdir(".dev", { recursive: true, mode: 0o700 });
    await writeFile(".dev/cloudinary-connection.json", JSON.stringify({ connected: true, cloud, verifiedAt: new Date().toISOString() }) + "\n", { mode: 0o600 });
    connected = true;
    console.log("Cloudinary credentials verified and saved privately. No secret values logged.");
    res.end(page("Cloudinary подключён. Проверка пройдена.", true));
  } catch { res.writeHead(500); res.end(page("Не удалось завершить подключение. Значения ключей не выводятся. Попробуй ещё раз.")); }
  finally { busy = false; }
});
server.requestTimeout = 30000;
server.listen(port, "127.0.0.1", () => {
  console.log(`Local setup form: ${origin}${path}`);
  if (!process.env.GPM_CONNECT_NO_BROWSER) spawn("/usr/bin/open", ["-a", "Safari", origin + path], { stdio: "ignore" });
});
setTimeout(() => { console.log("Local setup session expired. Restart if needed."); server.close(); server.closeAllConnections(); }, 30 * 60 * 1000).unref();
