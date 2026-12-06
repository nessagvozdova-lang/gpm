import { localIntegrationEndpoint } from "./integration-endpoint";
import { mkdir, appendFile } from "node:fs/promises";
export async function sendEmail(to: string, subject: string, text: string) {
  if (process.env.RESEND_API_KEY && process.env.EMAIL_FROM) {
    const endpoint = localIntegrationEndpoint(
      process.env.RESEND_API_BASE_URL,
      process.env.RESEND_API_KEY === "re_qa_local_only",
    );
    if (process.env.RESEND_API_KEY === "re_qa_local_only" && !endpoint)
      throw new Error("Local email sandbox endpoint is required");
    const res = await fetch(
      `${endpoint?.origin || "https://api.resend.com"}/emails`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM,
          to,
          subject,
          text,
        }),
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!res.ok) throw new Error("Email provider unavailable");
    return;
  }
  if (process.env.NODE_ENV === "production")
    throw new Error("Email service is not configured");
  await mkdir(".dev", { recursive: true });
  await appendFile(
    process.env.GPM_MAIL_OUTBOX || ".dev/mail.jsonl",
    JSON.stringify({ to, subject, text, at: new Date().toISOString() }) + "\n",
    { mode: 0o600 },
  );
}
