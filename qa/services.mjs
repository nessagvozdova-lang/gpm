import { createServer } from "node:http";
import {
  randomUUID,
  randomBytes,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import { readFile, appendFile, mkdir } from "node:fs/promises";
export async function startServices({
  port = 3911,
  appURL = "http://127.0.0.1:3100",
} = {}) {
  const base = `http://127.0.0.1:${port}`,
    jwtSecret = randomBytes(32),
    users = new Map(),
    sessions = new Map(),
    refreshTokens = new Map(),
    profiles = new Map(),
    tokens = new Map(),
    payments = new Map(),
    refunds = new Map(),
    idempotency = new Map();
  const state = {
    outbox: [],
    requests: [],
    failNextPayment: false,
    failNextUpload: false,
    refundStatus: "succeeded",
  };
  const fixture = (id, email, name, role) => {
    const u = {
      id,
      email,
      password: "Qa-password-2026!",
      confirmed: true,
      name,
    };
    users.set(email, u);
    profiles.set(id, { user_id: id, display_name: name, role });
  };
  fixture(
    "11111111-1111-4111-8111-111111111111",
    "customer@example.test",
    "QA Customer",
    "CUSTOMER",
  );
  fixture(
    "22222222-2222-4222-8222-222222222222",
    "admin@example.test",
    "QA Administrator",
    "ADMIN",
  );
  fixture(
    "33333333-3333-4333-8333-333333333333",
    "other@example.test",
    "QA Other",
    "CUSTOMER",
  );
  function userJSON(u) {
    return {
      id: u.id,
      aud: "authenticated",
      role: "authenticated",
      email: u.email,
      email_confirmed_at: u.confirmed ? new Date(0).toISOString() : null,
      confirmed_at: u.confirmed ? new Date(0).toISOString() : null,
      created_at: new Date(0).toISOString(),
      updated_at: new Date(0).toISOString(),
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: { full_name: u.name, ...u.metadata },
      identities: [],
      is_anonymous: false,
    };
  }
  function issue(u) {
    const now = Math.floor(Date.now() / 1000);
    const h = Buffer.from(
      JSON.stringify({ alg: "HS256", typ: "JWT" }),
    ).toString("base64url");
    const p = Buffer.from(
      JSON.stringify({
        sub: u.id,
        aud: "authenticated",
        role: "authenticated",
        email: u.email,
        iss: `${base}/auth/v1`,
        iat: now,
        exp: now + 3600,
        session_id: randomUUID(),
      }),
    ).toString("base64url");
    const token = `${h}.${p}.${createHmac("sha256", jwtSecret).update(`${h}.${p}`).digest("base64url")}`,
      refresh = randomUUID();
    sessions.set(token, u.id);
    refreshTokens.set(refresh, u.id);
    return {
      access_token: token,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: now + 3600,
      refresh_token: refresh,
      user: userJSON(u),
    };
  }
  const findId = (id) => [...users.values()].find((u) => u.id === id);
  function authenticated(req) {
    const token = req.headers.authorization?.replace(/^Bearer /, "");
    return token && sessions.has(token) ? findId(sessions.get(token)) : null;
  }
  async function notify(type, session) {
    const event = {
      id: `evt_${randomUUID()}`,
      object: "event",
      type,
      created: Math.floor(Date.now() / 1000),
      livemode: false,
      data: { object: session },
    };
    const raw = JSON.stringify(event),
      t = Math.floor(Date.now() / 1000),
      sig = createHmac("sha256", "whsec_qa_local_only")
        .update(`${t}.${raw}`)
        .digest("hex");
    const r = await fetch(`${appURL}/api/store/payments/webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "stripe-signature": `t=${t},v1=${sig}`,
      },
      body: raw,
    });
    return { status: r.status, body: await r.text(), event };
  }
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, base);
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const raw = Buffer.concat(chunks);
      let data = {};
      if (
        raw.length &&
        String(req.headers["content-type"]).includes("application/json")
      ) {
        try {
          data = JSON.parse(raw);
        } catch {}
      }
      state.requests.push({ method: req.method, path: url.pathname });
      const send = (value, status = 200) => {
        res.writeHead(status, {
          "content-type": "application/json",
          "cache-control": "no-store",
        });
        res.end(JSON.stringify(value));
      };
      const fail = (
        message = "Invalid credentials",
        status = 400,
        code = "invalid_credentials",
      ) =>
        send(
          {
            error: "invalid_grant",
            error_description: message,
            msg: message,
            message,
            code,
          },
          status,
        );
      if (url.pathname === "/emails" && req.method === "POST") {
        if (req.headers.authorization !== "Bearer re_qa_local_only")
          return send({ error: "Invalid synthetic mail credential" }, 401);
        if (state.failNextEmail) {
          state.failNextEmail = false;
          return send({ error: "Synthetic email failure" }, 503);
        }
        await mkdir(".qa", { recursive: true });
        await appendFile(
          ".qa/mail.jsonl",
          JSON.stringify({
            to: data.to,
            subject: data.subject,
            text: data.text,
            at: new Date().toISOString(),
            provider: "local-resend-sandbox",
          }) + "\n",
          { mode: 0o600 },
        );
        return send({ id: `qa-email-${randomUUID()}` });
      }
      if (url.pathname === "/__qa/state") {
        if (req.method === "POST") Object.assign(state, data);
        return send({
          ...state,
          payments: [...payments.values()],
          profiles: [...profiles.values()],
        });
      }
      if (url.pathname === "/__qa/revoke") {
        const u = users.get(data.email);
        for (const [t, id] of sessions) if (id === u?.id) sessions.delete(t);
        for (const [t, id] of refreshTokens)
          if (id === u?.id) refreshTokens.delete(t);
        return send({ ok: true });
      }
      if (url.pathname === "/__qa/event") {
        const session = payments.get(data.sessionId);
        if (!session) return fail("Session missing", 404);
        if (data.patch) Object.assign(session, data.patch);
        return send(await notify(data.type, session));
      }
      if (url.pathname === "/__qa/role") {
        const u = users.get(data.email);
        if (u)
          profiles.set(u.id, {
            user_id: u.id,
            display_name: u.name,
            role: data.role,
          });
        return send({ ok: true });
      }
      if (url.pathname === "/auth/v1/settings")
        return send({
          external: { email: true },
          mailer_autoconfirm: false,
          disable_signup: false,
        });
      if (url.pathname === "/auth/v1/signup") {
        if (users.has(data.email))
          return fail("User already registered", 422, "user_already_exists");
        const u = {
          id: randomUUID(),
          email: data.email,
          password: data.password,
          name: data.data?.full_name || "QA Member",
          metadata: data.data,
          confirmed: false,
        };
        users.set(u.email, u);
        const token = randomUUID();
        tokens.set(token, { id: u.id, type: "signup" });
        state.outbox.push({ to: u.email, type: "signup", token });
        return send({ user: userJSON(u) });
      }
      if (url.pathname === "/auth/v1/recover") {
        const u = users.get(data.email);
        if (u) {
          const token = randomUUID();
          tokens.set(token, { id: u.id, type: "recovery" });
          state.outbox.push({ to: u.email, type: "recovery", token });
        }
        return send({});
      }
      if (url.pathname === "/auth/v1/verify") {
        const t = tokens.get(data.token_hash);
        if (!t || t.type !== data.type)
          return fail("Token expired", 403, "otp_expired");
        tokens.delete(data.token_hash);
        const u = findId(t.id);
        u.confirmed = true;
        return send(issue(u));
      }
      if (url.pathname === "/auth/v1/token") {
        if (url.searchParams.get("grant_type") === "refresh_token") {
          const id = refreshTokens.get(data.refresh_token),
            u = id && findId(id);
          if (!u)
            return fail(
              "Refresh token expired",
              400,
              "refresh_token_not_found",
            );
          return send(issue(u));
        }
        const u = users.get(data.email);
        if (!u || u.password !== data.password) return fail();
        if (!u.confirmed)
          return fail("Email not confirmed", 400, "email_not_confirmed");
        return send(issue(u));
      }
      if (url.pathname === "/auth/v1/user") {
        const u = authenticated(req);
        if (!u) return fail("Invalid token", 401, "bad_jwt");
        if (req.method === "PUT") {
          if (data.password) u.password = data.password;
          if (data.data) u.metadata = { ...u.metadata, ...data.data };
        }
        return send(userJSON(u));
      }
      if (url.pathname === "/auth/v1/logout") {
        const u = authenticated(req);
        if (u) {
          if (url.searchParams.get("scope") === "global") {
            for (const [t, id] of sessions) if (id === u.id) sessions.delete(t);
            for (const [t, id] of refreshTokens)
              if (id === u.id) refreshTokens.delete(t);
          } else
            sessions.delete(req.headers.authorization.replace(/^Bearer /, ""));
        }
        return send({});
      }
      if (url.pathname === "/rest/v1/gpm_profiles") {
        const u = authenticated(req);
        if (!u)
          return send({ message: "Permission denied", code: "42501" }, 403);
        const requested = url.searchParams.get("user_id")?.replace("eq.", "");
        if (requested && requested !== u.id) return send([]);
        if (req.method === "POST") {
          if (data.user_id !== u.id || data.role !== "CUSTOMER")
            return send({ message: "RLS denied", code: "42501" }, 403);
          if (profiles.has(u.id))
            return send({ message: "Duplicate profile", code: "23505" }, 409);
          profiles.set(u.id, { ...data });
        }
        if (req.method === "PATCH") {
          if ("role" in data)
            return send(
              { message: "Column permission denied", code: "42501" },
              403,
            );
          const p = profiles.get(u.id);
          if (p) Object.assign(p, { display_name: data.display_name });
        }
        const p = profiles.get(u.id);
        if (String(req.headers.accept).includes("vnd.pgrst.object"))
          return p
            ? send(p)
            : send(
                { message: "No rows", code: "PGRST116", details: "0 rows" },
                406,
              );
        return send(p ? [p] : []);
      }
      if (url.pathname.startsWith("/v1/")) {
        const f = new URLSearchParams(raw.toString());
        const key = req.headers["idempotency-key"];
        if (url.pathname === "/v1/checkout/sessions" && req.method === "POST") {
          if (state.failNextPayment) {
            state.failNextPayment = false;
            return send(
              { error: { message: "QA provider outage", type: "api_error" } },
              503,
            );
          }
          if (key && idempotency.has(key)) return send(idempotency.get(key));
          const id = `cs_test_${randomUUID()}`;
          const session = {
            id,
            object: "checkout.session",
            metadata: { orderId: f.get("metadata[orderId]") },
            amount_total: Number(
              f.get("line_items[0][price_data][unit_amount]"),
            ),
            currency: f.get("line_items[0][price_data][currency]"),
            url: `${base}/pay/${id}`,
            status: "open",
            payment_status: "unpaid",
            payment_intent: `pi_${id}`,
            success_url: f.get("success_url"),
            cancel_url: f.get("cancel_url"),
          };
          payments.set(id, session);
          if (key) idempotency.set(key, session);
          return send(session);
        }
        const match = url.pathname.match(
          /^\/v1\/checkout\/sessions\/([^/]+)(\/expire)?$/,
        );
        if (match) {
          const s = payments.get(match[1]);
          if (!s)
            return send(
              {
                error: {
                  message: "Unknown session",
                  type: "invalid_request_error",
                },
              },
              404,
            );
          if (match[2]) {
            if (s.status !== "open")
              return send(
                {
                  error: {
                    message: "Session is not open",
                    type: "invalid_request_error",
                  },
                },
                400,
              );
            s.status = "expired";
          }
          return send(s);
        }
        if (url.pathname === "/v1/refunds" && req.method === "POST") {
          if (key && idempotency.has(key)) return send(idempotency.get(key));
          const refund = {
            id: `re_${randomUUID()}`,
            object: "refund",
            status: state.refundStatus,
            amount: [...payments.values()].find(
              (s) => s.payment_intent === f.get("payment_intent"),
            )?.amount_total,
            currency: [...payments.values()].find(
              (s) => s.payment_intent === f.get("payment_intent"),
            )?.currency,
            payment_intent: f.get("payment_intent"),
            metadata: { orderId: f.get("metadata[orderId]") },
          };
          refunds.set(refund.id, refund);
          if (key) idempotency.set(key, refund);
          return send(refund);
        }
        if (url.pathname.startsWith("/v1/refunds/"))
          return send(refunds.get(url.pathname.split("/").pop()) || {});
      }
      if (url.pathname.startsWith("/pay/")) {
        const id = url.pathname.split("/")[2],
          s = payments.get(id);
        if (!s) return fail("Missing checkout", 404);
        if (req.method === "POST") {
          const action = new URLSearchParams(raw.toString()).get("action");
          if (action === "success") {
            s.status = "complete";
            s.payment_status = "paid";
            await notify("checkout.session.completed", s);
          } else {
            s.status = "expired";
            await notify(
              action === "fail"
                ? "checkout.session.async_payment_failed"
                : "checkout.session.expired",
              s,
            );
          }
          res.writeHead(303, { location: s.success_url });
          return res.end();
        }
        res.writeHead(200, { "content-type": "text/html" });
        return res.end(
          `<html lang="en"><title>Local sandbox payment</title><body><h1>QA payment sandbox</h1><p>No money is transferred.</p><form method="POST"><button name="action" value="success">Pay successfully</button><button name="action" value="fail">Fail payment</button><button name="action" value="cancel">Cancel payment</button></form></body></html>`,
        );
      }
      if (url.pathname.endsWith("/image/upload")) {
        if (state.failNextUpload) {
          state.failNextUpload = false;
          return send({ error: { message: "Upload failed" } }, 503);
        }
        return send({
          secure_url: "https://res.cloudinary.com/qa/image/upload/qa-image.jpg",
          public_id: "qa-image",
        });
      }
      return send(
        { error: `Unknown mock endpoint ${req.method} ${url.pathname}` },
        404,
      );
    } catch (e) {
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: String(e) }));
    }
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return {
    server,
    state,
    stop: () => new Promise((resolve) => server.close(resolve)),
  };
}
