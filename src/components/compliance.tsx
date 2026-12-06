"use client";
import { DeliveryOptions } from "./delivery";
import { useEffect, useState, useCallback, type FormEvent } from "react";
import Link from "next/link";
import { complianceLabel } from "@/lib/compliance-labels";
import { useTranslate, LocalizedForm } from "./localization";
import { Button } from "./ui/button";
import { Field } from "./customer";
import { useStore } from "./store-provider";
import { legalCopy, legalTitles } from "@/lib/legal-copy";
export async function complianceApi(
  path: string,
  data?: unknown,
  method = data ? "POST" : "GET",
) {
  const r = await fetch(`/api/compliance/${path}`, {
    method,
    headers: data ? { "Content-Type": "application/json" } : undefined,
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error);
  return result;
}
function useCompliance(path: string) {
  const [data, setData] = useState<any>(null),
    [error, setError] = useState("");
  const load = useCallback(
    () =>
      complianceApi(path)
        .then(setData)
        .catch((e) => setError(e.message)),
    [path],
  );
  useEffect(() => {
    void load();
  }, [load]);
  return { data, error, reload: load };
}
export function PrivacyNotice() {
  const tr = useTranslate();
  return (
    <p className="privacy-notice">
      {tr(
        "We use the information you submit to handle your request. Optional marketing is separate.",
      )}{" "}
      <Link href="/privacy-policy">{tr("Privacy policy")}</Link>
    </p>
  );
}
export function CompanyDetails() {
  const tr = useTranslate();
  const { data } = useCompliance("public");
  const c = data?.company;
  return c ? (
    <address className="company-details">
      {c.legalName} · {tr("IDNO")}: {c.idno}
      <br />
      {c.address}
      <br />
      <a href={`mailto:${c.email}`}>{c.email}</a> ·{" "}
      <a href={`tel:${c.phone}`}>{c.phone}</a>
      <br />
      {c.hours}
      <br />
      {c.tax}
    </address>
  ) : null;
}
export function ComplianceLegal({ type }: { type: string }) {
  const tr = useTranslate();
  const { data, error } = useCompliance("public");
  const doc = data?.documents?.[type];
  const showDraftNotice = type !== "returns" && type !== "cookies";
  return (
    <article className="wrap info-page compliance-page">
      <span className="eyebrow">{tr("GPM")}</span>
      <h1>{tr(legalTitles[type])}</h1>
      {showDraftNotice && (
        <p className="policy-notice">
          {tr(
            "Legal review required. Unpublished sections remain incomplete until verified by the operator and a qualified legal professional.",
          )}
        </p>
      )}
      {error && <p role="alert">{tr(error)}</p>}
      <CompanyDetails />
      {doc ? (
        <>
          <p>
            {tr("Published revision")}: {doc.id} · {doc.at.slice(0, 10)}
          </p>
          <div className="legal-text">{doc.content[tr.locale]}</div>
        </>
      ) : (
        <>
          {showDraftNotice && <p>{tr("Draft version")}: 2026-11-10.1</p>}
          {(legalCopy[type] || []).map((p) => (
            <p key={p}>{tr(p)}</p>
          ))}
        </>
      )}
      {type === "terms" && (
        <section>
          <h2>{tr("Delivery options & costs")}</h2>
          <DeliveryOptions />
          <p>
            <Link href="/returns-and-refunds">
              {tr("Returns & statutory rights")}
            </Link>
          </p>
        </section>
      )}
      {(type === "cookies" || type === "privacy") && (
        <Button
          onClick={() => window.dispatchEvent(new Event("gpm-cookie-settings"))}
        >
          {tr("Cookie settings")}
        </Button>
      )}
      <p>
        <Link href="/contact">{tr("Contact us")}</Link>
        {type === "privacy" && (
          <>
            {" "}
            · <Link href="/account/privacy">{tr("Privacy & Data")}</Link> ·{" "}
            <Link href="/cookie-policy">{tr("Cookie policy")}</Link>
          </>
        )}
      </p>
    </article>
  );
}
const rights = [
  "ACCESS",
  "DELETION",
  "CORRECTION",
  "RESTRICTION",
  "OBJECTION",
  "WITHDRAWAL",
];
export function PrivacyAccount() {
  const tr = useTranslate();
  const s = useStore();
  const { data, error, reload } = useCompliance("account");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    try {
      await complianceApi("requests", Object.fromEntries(f));
      s.toast(tr("Request received."));
      form.reset();
      await reload();
    } catch (e) {
      s.toast(tr((e as Error).message));
    } finally {
      setBusy(false);
    }
  };
  if (error) return <p role="alert">{tr(error)}</p>;
  if (!data) return <p role="status">{tr("Loading…")}</p>;
  return (
    <div className="wrap info-page compliance-page">
      <h1>{tr("Privacy & Data")}</h1>
      <p>
        {tr(
          "Manage your information, marketing choices and statutory requests.",
        )}
      </p>
      <Link href="/account">{tr("Your account")}</Link>
      <section>
        <h2>{tr("Your information")}</h2>
        <Button
          variant="outline"
          onClick={async () => {
            try {
              const value = await complianceApi("export");
              const url = URL.createObjectURL(
                new Blob([JSON.stringify(value, null, 2)], {
                  type: "application/json",
                }),
              );
              const a = document.createElement("a");
              a.href = url;
              a.download = "gpm-personal-data.json";
              a.click();
              URL.revokeObjectURL(url);
            } catch (e) {
              s.toast(tr((e as Error).message));
            }
          }}
        >
          {tr("Export personal data")}
        </Button>{" "}
        <Button
          variant="outline"
          onClick={async () => {
            try {
              await complianceApi("withdraw", {});
              s.toast(tr("You have been unsubscribed."));
              await reload();
            } catch (e) {
              s.toast(tr((e as Error).message));
            }
          }}
        >
          {tr("Withdraw marketing consent")}
        </Button>
        <p>
          {tr("Newsletter status")}: {tr(complianceLabel(data.subscription))}
        </p>
      </section>
      <section>
        <h2>{tr("Request help with your data")}</h2>
        <p>
          {tr(
            "You can export your information immediately using the button above. Submit a request when you need our team to review or change your data.",
          )}
        </p>
        <LocalizedForm onSubmit={submit}>
          <label className="field">
            {tr("Request type")}
            <select name="type">
              {rights.map((type) => (
                <option key={type} value={type}>
                  {tr(complianceLabel(type))}
                </option>
              ))}
            </select>
          </label>
          <Field
            name="details"
            label={tr("Request details")}
            minLength={5}
            maxLength={3000}
          />
          <PrivacyNotice />
          <Button disabled={busy}>{tr("Submit privacy request")}</Button>
        </LocalizedForm>
      </section>
      <section>
        <h2>{tr("Your requests")}</h2>
        <p>
          {tr(
            "Our team will review your request. Check this section for the decision and any identity-verification instructions.",
          )}
        </p>
        {data.requests.length === 0 && <p>{tr("No requests yet.")}</p>}
        {data.requests.map((r: any) => (
          <div className="compliance-record" key={r.id}>
            <strong>
              {tr(complianceLabel(r.type))} · {tr(complianceLabel(r.status))}
            </strong>
            <p>{r.details}</p>
            {r.notes && <p>{r.notes}</p>}
            <small>{r.at.slice(0, 10)}</small>
          </div>
        ))}
      </section>
      {data.returns.length > 0 && (
        <section>
          <h2>{tr("Return requests")}</h2>
          {data.returns.map((r: any) => (
            <div className="compliance-record" key={r.id}>
              <strong>{tr(complianceLabel(r.status))}</strong>
              <p>{r.details}</p>
              {r.notes && <p>{r.notes}</p>}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
export function NewsletterManage() {
  const tr = useTranslate();
  const [message, setMessage] = useState("");
  return (
    <div className="wrap info-page">
      <h1>{tr("Email preferences")}</h1>
      <p>{tr("Confirm your choice to update your email subscription.")}</p>
      <Button
        onClick={async () => {
          const p = new URLSearchParams(location.search);
          try {
            const result = await complianceApi("newsletter", {
              token: p.get("token"),
              action: p.get("action"),
            });
            setMessage(result.message);
          } catch (e) {
            setMessage((e as Error).message);
          }
        }}
      >
        {tr("Confirm email preference")}
      </Button>
      <p role="status">{tr(message)}</p>
    </div>
  );
}
