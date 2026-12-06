"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslate } from "./localization";
import { Button } from "./ui/button";
import { Panel } from "./shell";
import {
  Choices,
  CONSENT_KEY,
  CONSENT_VERSION,
  readConsent,
  applyOptionalStorage,
} from "@/lib/consent";
import { complianceApi } from "./compliance";
const off: Choices = { preferences: false, analytics: false, marketing: false };
export function CookieConsent() {
  const tr = useTranslate();
  const [show, setShow] = useState(false),
    [custom, setCustom] = useState(false),
    [choices, setChoices] = useState<Choices>(off),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const c = readConsent();
    Promise.resolve().then(() => {
      setShow(!c);
      if (c) setChoices(c.choices);
    });
    applyOptionalStorage(c?.choices || off);
    const open = () => {
      setChoices(readConsent()?.choices || off);
      setCustom(true);
    };
    window.addEventListener("gpm-cookie-settings", open);
    return () => window.removeEventListener("gpm-cookie-settings", open);
  }, []);
  useEffect(() => {
    if (!show) return;
    const focus = (event: FocusEvent) => {
      const target = event.target as HTMLElement;
      const banner = document.querySelector(".cookie-note");
      if (!banner || !target || banner.contains(target)) return;
      const rect = target.getBoundingClientRect();
      const top = banner.getBoundingClientRect().top;
      if (rect.bottom > top && rect.top < innerHeight)
        target.scrollIntoView({ block: "center", behavior: "instant" });
    };
    document.addEventListener("focusin", focus);
    return () => document.removeEventListener("focusin", focus);
  }, [show]);
  const save = async (value: Choices) => {
    setBusy(true);
    setError("");
    try {
      const record = await complianceApi("consent", value);
      localStorage.setItem(
        CONSENT_KEY,
        JSON.stringify({
          version: CONSENT_VERSION,
          at: Date.now(),
          choices: value,
          receipt: record.id,
        }),
      );
      localStorage.setItem(
        "gpm-cookie-choice",
        value.analytics ? "analytics" : "essential",
      );
      applyOptionalStorage(value);
      window.dispatchEvent(new Event("gpm-consent"));
      setChoices(value);
      setShow(false);
      setCustom(false);
    } catch {
      setError(
        tr(
          "Preferences could not be saved. Optional tracking remains disabled.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {show && (
        <section className="cookie-note" aria-label={tr("Cookie preferences")}>
          <p>
            {tr(
              "Necessary storage keeps your account and bag working. Optional choices start off.",
            )}{" "}
            <Link href="/cookie-policy">{tr("Cookie policy")}</Link>
          </p>
          <div className="cookie-actions">
            <Button disabled={busy} onClick={() => save(off)}>
              {tr("Reject optional")}
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                save({ preferences: true, analytics: true, marketing: true })
              }
            >
              {tr("Accept all")}
            </Button>
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => setCustom(true)}
            >
              {tr("Customize preferences")}
            </Button>
          </div>
          {error && <p role="alert">{error}</p>}
        </section>
      )}
      <Panel
        open={custom}
        onOpenChange={setCustom}
        title={tr("Cookie preferences")}
      >
        <p>
          {tr(
            "Necessary storage is always active. No analytics or marketing provider is currently enabled.",
          )}
        </p>
        {(["preferences", "analytics", "marketing"] as const).map((key) => (
          <label className="check-label" key={key}>
            <input
              type="checkbox"
              checked={choices[key]}
              onChange={(e) =>
                setChoices({ ...choices, [key]: e.target.checked })
              }
            />
            {tr(
              key === "preferences"
                ? "Preferences"
                : key === "analytics"
                  ? "Analytics"
                  : "Marketing",
            )}
          </label>
        ))}
        {error && <p role="alert">{error}</p>}
        <div className="cookie-preference-actions">
          <Button disabled={busy} onClick={() => save(choices)}>
            {tr("Save preferences")}
          </Button>
          <Button disabled={busy} variant="outline" onClick={() => save(off)}>
            {tr("Reject optional")}
          </Button>
        </div>
      </Panel>
    </>
  );
}
