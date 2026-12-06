"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { complianceLabel, returnReasonLabels } from "@/lib/compliance-labels";
import { complianceApi } from "./compliance";
import { useTranslate, LocalizedForm } from "./localization";
import { useStore } from "./store-provider";
import { Field } from "./customer";
import { Button } from "./ui/button";
import { legalCopy, legalTitles } from "@/lib/legal-copy";
export function ComplianceAdmin() {
  const tr = useTranslate();
  const s = useStore();
  const [data, setData] = useState<any>(null),
    [reviews, setReviews] = useState<any[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [type, setType] = useState("privacy"),
    [content, setContent] = useState({
      en: legalCopy.privacy.join("\n\n"),
      ro: "",
      ru: "",
    });
  const load = () =>
    complianceApi("admin")
      .then(setData)
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
    complianceApi("admin/reviews")
      .then(setReviews)
      .catch((e) => setError(e.message));
  }, []);

  const submit = async (
    e: FormEvent<HTMLFormElement>,
    path: string,
    method: string,
    extra: any = {},
  ) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value: any = { ...Object.fromEntries(f), ...extra };
    for (const key of [
      "verified",
      "reviewed",
      "identityVerified",
      "executeLocalDeletion",
      "thirdPartyConfirmed",
    ])
      if (f.has(key) || ["company", "request"].some((p) => path.endsWith(p)))
        value[key] = f.get(key) === "on";
    setBusy(true);
    try {
      await complianceApi(path, value, method);
      s.toast(tr("Saved to your store."));
      await load();
    } catch (e) {
      s.toast(tr((e as Error).message));
    } finally {
      setBusy(false);
    }
  };
  if (error) return <p role="alert">{tr(error)}</p>;
  if (!data) return <p role="status">{tr("Loading…")}</p>;
  return (
    <div className="compliance-admin">
      <p className="policy-notice">
        {tr(
          "Legal review required. Unpublished sections remain incomplete until verified by the operator and a qualified legal professional.",
        )}
      </p>
      <details open>
        <summary>{tr("Company settings")}</summary>
        <ul>
          {data.checklist.map((c: string) => (
            <li key={c}>{tr(c)}</li>
          ))}
        </ul>
        <LocalizedForm
          onSubmit={(e) => submit(e, "admin/company", "PUT")}
          key={data.company?.at || "empty"}
        >
          {[
            ["legalName", "Legal company name"],
            ["idno", "IDNO"],
            ["address", "Registered address"],
            ["email", "Support email"],
            ["phone", "Phone"],
            ["hours", "Working hours"],
            ["tax", "Tax information"],
            ["retention", "Retention rules and legal basis"],
          ].map(([name, label]) => (
            <Field
              key={name}
              name={name}
              label={tr(label)}
              defaultValue={data.company?.[name] || ""}
              required={false}
            />
          ))}
          <label className="check-label">
            <input
              name="verified"
              type="checkbox"
              defaultChecked={data.company?.verified || false}
            />
            {tr("I have verified these company details and retention rules.")}
          </label>
          <Button disabled={busy}>{tr("Save company details")}</Button>
        </LocalizedForm>
      </details>
      <details>
        <summary>{tr("Legal documents")}</summary>
        <label className="field">
          {tr("Document")}
          <select
            value={type}
            onChange={(e) => {
              const next = e.target.value;
              setType(next);
              const doc = data.revisions
                .filter((r: any) => r.type === next)
                .sort((a: any, b: any) => b.at.localeCompare(a.at))[0];
              setContent(
                doc?.content || {
                  en: legalCopy[next].join("\n\n"),
                  ro: "",
                  ru: "",
                },
              );
            }}
          >
            {Object.entries(legalTitles).map(([key, label]) => (
              <option key={key} value={key}>
                {tr(label)}
              </option>
            ))}
          </select>
        </label>
        <LocalizedForm
          onSubmit={(e) => {
            const native = e.nativeEvent as SubmitEvent;
            void submit(e, "admin/documents", "POST", {
              type,
              content,
              publish:
                (native.submitter as HTMLButtonElement)?.value === "publish",
            });
          }}
        >
          {(["en", "ro", "ru"] as const).map((locale) => (
            <label className="field" key={locale}>
              {locale.toUpperCase()}
              <textarea
                required
                minLength={100}
                maxLength={25000}
                rows={8}
                value={content[locale]}
                onChange={(e) =>
                  setContent({ ...content, [locale]: e.target.value })
                }
              />
            </label>
          ))}
          <details>
            <summary>{tr("Preview")}</summary>
            <div className="legal-text">{content[tr.locale]}</div>
          </details>
          <label className="check-label">
            <input name="reviewed" type="checkbox" />
            {tr(
              "Reviewed by a qualified legal professional for the applicable markets.",
            )}
          </label>
          <Button
            disabled={busy}
            name="action"
            value="draft"
            variant="outline"
            formNoValidate
          >
            {tr("Save draft")}
          </Button>{" "}
          <Button disabled={busy} name="action" value="publish">
            {tr("Publish revision")}
          </Button>
        </LocalizedForm>
        <h3>{tr("Version history")}</h3>
        {data.revisions
          .filter((r: any) => r.type === type)
          .map((r: any) => (
            <p key={r.id}>
              {r.at} ·{" "}
              {r.publish ? tr("Published revision") : tr("Draft version")}{" "}
              <button onClick={() => setContent(r.content)}>
                {tr("Load revision")}
              </button>
            </p>
          ))}
      </details>
      <details>
        <summary>{tr("Privacy requests")}</summary>
        {data.requests.length === 0 && <p>{tr("No requests yet.")}</p>}
        {data.requests.map((r: any) => (
          <section
            className="compliance-record"
            key={r.id}
            data-request-id={r.id}
          >
            <h3>
              {tr(complianceLabel(r.type))} · {tr(complianceLabel(r.status))}
            </h3>
            <p>{r.email}</p>
            <p>{r.details}</p>
            <p>{r.notes}</p>
            {r.deletion && (
              <p>
                {tr(
                  "Local deletion performed. Orders retained; verify third-party tasks before completion.",
                )}
              </p>
            )}
            <LocalizedForm
              onSubmit={(e) =>
                submit(e, "admin/request", "PATCH", { id: r.id })
              }
            >
              <label className="field">
                {tr("Status")}
                <select name="status" defaultValue={r.status}>
                  {[
                    "RECEIVED",
                    "IDENTITY_VERIFICATION_REQUIRED",
                    "UNDER_REVIEW",
                    "IN_PROGRESS",
                    "COMPLETED",
                    "REJECTED",
                  ].map((v) => (
                    <option key={v} value={v}>
                      {tr(complianceLabel(v))}
                    </option>
                  ))}
                </select>
              </label>
              <Field
                name="notes"
                label={tr("Decision and customer update")}
                minLength={5}
                maxLength={3000}
              />
              <label className="check-label">
                <input type="checkbox" name="identityVerified" />
                {tr("Requester identity verified proportionately.")}
              </label>
              {r.type === "DELETION" && (
                <>
                  <label className="check-label">
                    <input type="checkbox" name="executeLocalDeletion" />
                    {tr(
                      "Erase nonessential local data and disable this account; retain accounting records.",
                    )}
                  </label>
                  <label className="check-label">
                    <input type="checkbox" name="thirdPartyConfirmed" />
                    {tr(
                      "Provider and backup outcomes verified and documented in decision notes.",
                    )}
                  </label>
                </>
              )}
              <Button
                disabled={busy || ["COMPLETED", "REJECTED"].includes(r.status)}
              >
                {tr("Update privacy request")}
              </Button>
            </LocalizedForm>
            <details>
              <summary>{tr("History")}</summary>
              {r.history.map((h: any, i: number) => (
                <p key={i}>
                  {h.at} · {tr(complianceLabel(h.status))} · {h.notes}
                </p>
              ))}
            </details>
          </section>
        ))}
      </details>
      <details>
        <summary>{tr("Return requests")}</summary>
        {data.returns.length === 0 && <p>{tr("No requests yet.")}</p>}
        {data.returns.map((r: any) => (
          <section
            className="compliance-record"
            key={r.id}
            data-request-id={r.id}
          >
            <h3>
              {tr(complianceLabel(r.status))} · {r.email}
            </h3>
            <p>
              {tr(returnReasonLabels[r.reason] || r.reason)}: {r.details}
            </p>
            <p>
              {tr("Order")}: {r.orderId}
            </p>
            <Link href="/admin">
              {tr(
                "Process refunds in the order payment panel. Return approval alone never issues money.",
              )}
            </Link>
            <LocalizedForm
              onSubmit={(e) => submit(e, "admin/return", "PATCH", { id: r.id })}
            >
              <label className="field">
                {tr("Status")}
                <select name="status" defaultValue={r.status}>
                  {[
                    "RECEIVED",
                    "APPROVED",
                    "REJECTED",
                    "IN_TRANSIT",
                    "RECEIVED_BY_STORE",
                    "REFUNDED",
                    "CLOSED",
                  ].map((v) => (
                    <option key={v} value={v}>
                      {tr(complianceLabel(v))}
                    </option>
                  ))}
                </select>
              </label>
              <Field
                name="notes"
                label={tr("Decision and customer update")}
                minLength={5}
              />
              <Button disabled={busy}>{tr("Update return request")}</Button>
            </LocalizedForm>
          </section>
        ))}
      </details>
      <details>
        <summary>{tr("Review moderation")}</summary>
        {data.reviewReports?.map((r: any, i: number) => (
          <p key={i}>
            {r.reviewId}: {r.reason}
          </p>
        ))}
        {reviews.map((r) => (
          <section
            className="compliance-record"
            key={r.id}
            data-request-id={r.id}
          >
            <p>
              {r.product.name} · {r.rating}/5 ·{" "}
              {tr(complianceLabel(r.moderation))}
            </p>
            <p>{r.body}</p>
            <LocalizedForm
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                try {
                  await complianceApi(
                    "admin/reviews",
                    {
                      id: r.id,
                      moderation: f.get("moderation"),
                      reason: f.get("reason"),
                    },
                    "PATCH",
                  );
                  setReviews(await complianceApi("admin/reviews"));
                  s.toast(tr("Saved to your store."));
                } catch (e) {
                  s.toast(tr((e as Error).message));
                }
              }}
            >
              <label className="field">
                {tr("Status")}
                <select name="moderation" defaultValue={r.moderation}>
                  {["PENDING", "APPROVED", "REJECTED"].map((v) => (
                    <option key={v} value={v}>
                      {tr(complianceLabel(v))}
                    </option>
                  ))}
                </select>
              </label>
              <Field
                name="reason"
                label={tr(
                  "Moderation reason; never reject solely for a negative rating",
                )}
                minLength={5}
              />
              <Button>{tr("Save moderation decision")}</Button>
            </LocalizedForm>
          </section>
        ))}
      </details>
      <details>
        <summary>{tr("Content compliance")}</summary>
        <LocalizedForm onSubmit={(e) => submit(e, "admin/flags", "POST")}>
          <label className="field">
            {tr("Type")}
            <select name="kind">
              {["CLAIM", "IMAGE", "FONT", "SDK"].map((v) => (
                <option key={v} value={v}>
                  {tr(complianceLabel(v))}
                </option>
              ))}
            </select>
          </label>
          <Field name="location" label={tr("Page or asset location")} />
          <Field
            name="evidence"
            label={tr("Evidence, licence and restrictions")}
            required={false}
          />
          <label className="field">
            {tr("Verification status")}
            <select name="status">
              {["UNVERIFIED", "VERIFIED", "REMOVED"].map((v) => (
                <option key={v} value={v}>
                  {tr(complianceLabel(v))}
                </option>
              ))}
            </select>
          </label>
          <Button disabled={busy}>{tr("Record content review")}</Button>
        </LocalizedForm>
        {data.flags.map((f: any) => (
          <p key={f.id}>
            {tr(f.kind)} · {f.location} · {tr(f.status)} · {tr(f.evidence)}
          </p>
        ))}
      </details>
      <details>
        <summary>{tr("Cookies, integrations & audit")}</summary>
        <p>
          {tr("Anonymous consent records")}: {data.consentCount}
        </p>
        <p>
          {tr(
            "Optional integrations are disabled pending provider, contract and transfer review.",
          )}
        </p>
        <Link href="/cookie-policy">{tr("Cookie policy")}</Link> ·{" "}
        <a
          href="/api/compliance/admin/audit"
          download="gpm-compliance-audit.json"
        >
          {tr("Export audit records")}
        </a>
        {data.logs.slice(0, 50).map((l: any, i: number) => (
          <p key={i}>
            {l.at} · {l.action} · {l.actor}
          </p>
        ))}
      </details>
    </div>
  );
}
