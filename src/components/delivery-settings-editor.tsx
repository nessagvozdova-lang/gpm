"use client";

import { useState, type FormEvent } from "react";
import {
  deliveryMethods,
  deliverySettingsSchema,
  promotionActive,
  type DeliverySettings,
} from "@/lib/delivery-settings";
import { DELIVERY_OPTIONS } from "@/lib/store-config";
import { api, useRemote, useStore } from "./store-provider";
import { LocalizedForm, useTranslate } from "./localization";
import { Button } from "./ui/button";
import { Loading, ErrorState } from "./catalog";

export function DeliverySettingsEditor() {
  const { data, loading, error, reload } = useRemote<DeliverySettings>(
    "admin/delivery-settings",
  );
  if (loading && !data) return <Loading />;
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return null;
  return (
    <DeliverySettingsForm
      key={JSON.stringify(data)}
      value={data}
      onSaved={reload}
    />
  );
}

function DeliverySettingsForm({
  value,
  onSaved,
}: {
  value: DeliverySettings;
  onSaved: () => void;
}) {
  const tr = useTranslate();
  const store = useStore();
  const [promotion, setPromotion] = useState(value.promotion);
  const [thresholds, setThresholds] = useState({
    standard: value.standard.freeFrom !== null,
    express: value.express.freeFrom !== null,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaved(false);
    const form = new FormData(event.currentTarget);
    const amount = (name: string) => Math.round(Number(form.get(name)) * 100);
    const parsed = deliverySettingsSchema.safeParse({
      standard: {
        fee: amount("standard-fee"),
        freeFrom: thresholds.standard ? amount("standard-freeFrom") : null,
      },
      express: {
        fee: amount("express-fee"),
        freeFrom: thresholds.express ? amount("express-freeFrom") : null,
      },
      promotion: {
        ...promotion,
        startsOn: String(
          form.get("promotion-startsOn") ?? value.promotion.startsOn,
        ),
        endsOn: String(form.get("promotion-endsOn") ?? value.promotion.endsOn),
      },
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setBusy(true);
    try {
      await api("admin/delivery-settings", parsed.data, "PUT");
      const persisted = await api<DeliverySettings>("admin/delivery-settings");
      store.setDeliverySettings(persisted);
      setSaved(true);
      store.toast("Delivery settings saved.");
      onSaved();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <LocalizedForm
      className="delivery-settings-editor"
      onSubmit={submit}
      onInput={() => setSaved(false)}
    >
      <p className="muted">
        {tr(
          "Set delivery prices in MDL. Changes apply to new orders; existing orders keep their original delivery price.",
        )}
      </p>
      <fieldset disabled={busy}>
        <legend className="sr-only">{tr("Delivery settings")}</legend>
        <div className="delivery-tariffs">
          {deliveryMethods.map((method) => (
            <section key={method} className="delivery-tariff">
              <h2>{tr(DELIVERY_OPTIONS[method].title)}</h2>
              <p className="muted">{tr(DELIVERY_OPTIONS[method].timing)}</p>
              <label>
                {tr("Delivery price (MDL)")}
                <input
                  name={`${method}-fee`}
                  aria-label={`${tr(DELIVERY_OPTIONS[method].title)}: ${tr("Delivery price (MDL)")}`}
                  type="number"
                  min="0"
                  max="1000000"
                  step="0.01"
                  required
                  defaultValue={value[method].fee / 100}
                />
              </label>
              <p className="small muted">
                {tr("Set the price to 0 for free delivery on every order.")}
              </p>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={thresholds[method]}
                  onChange={(e) =>
                    setThresholds({ ...thresholds, [method]: e.target.checked })
                  }
                />
                {tr("Offer free delivery from an order amount")}
              </label>
              <label>
                {tr("Free delivery from (MDL)")}
                <input
                  name={`${method}-freeFrom`}
                  aria-label={`${tr(DELIVERY_OPTIONS[method].title)}: ${tr("Free delivery from (MDL)")}`}
                  type="number"
                  min="0"
                  max="1000000"
                  step="0.01"
                  required
                  disabled={!thresholds[method]}
                  defaultValue={(value[method].freeFrom ?? 0) / 100}
                />
              </label>
            </section>
          ))}
        </div>
        <p className="small muted">
          {tr(
            "Free delivery is based on the product subtotal before discounts.",
          )}
        </p>
        <section className="delivery-promotion">
          <h2>{tr("Free delivery promotion")}</h2>
          <p className="muted">
            {tr(
              "During the selected dates, delivery is free for any order amount. Your usual prices return automatically afterwards.",
            )}
          </p>
          <label className="check-label">
            <input
              type="checkbox"
              checked={promotion.enabled}
              onChange={(e) =>
                setPromotion({ ...promotion, enabled: e.target.checked })
              }
            />
            {tr("Enable free delivery promotion")}
          </label>
          <fieldset
            disabled={!promotion.enabled}
            className="delivery-promotion-fields"
          >
            <legend className="sr-only">
              {tr("Promotion dates and delivery methods")}
            </legend>
            <div className="delivery-date-fields">
              <label>
                {tr("First day")}
                <input
                  type="date"
                  required={promotion.enabled}
                  name="promotion-startsOn"
                  defaultValue={value.promotion.startsOn}
                />
              </label>
              <label>
                {tr("Last day (included)")}
                <input
                  type="date"
                  required={promotion.enabled}
                  name="promotion-endsOn"
                  defaultValue={value.promotion.endsOn}
                />
              </label>
            </div>
            <p className="small muted">
              {tr(
                "Dates follow Moldova time. The promotion starts at 00:00 on the first day and ends after the last day.",
              )}
            </p>
            <p>{tr("Delivery methods included")}</p>
            <div className="delivery-method-checks">
              {deliveryMethods.map((method) => (
                <label className="check-label" key={method}>
                  <input
                    type="checkbox"
                    checked={promotion.methods.includes(method)}
                    onChange={(e) =>
                      setPromotion({
                        ...promotion,
                        methods: e.target.checked
                          ? [...promotion.methods, method]
                          : promotion.methods.filter((item) => item !== method),
                      })
                    }
                  />
                  {tr(DELIVERY_OPTIONS[method].title)}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="small muted">
            {tr(
              !value.promotion.enabled
                ? "No free delivery promotion is enabled."
                : promotionActive(value)
                  ? "The saved promotion is active now."
                  : "The saved promotion is outside its active dates.",
            )}
          </p>
        </section>
        {error && (
          <p role="alert" className="form-error">
            {tr(error)}
          </p>
        )}
        {saved && <p role="status">{tr("Delivery settings saved.")}</p>}
        <Button disabled={busy}>
          {tr(busy ? "Saving…" : "Save delivery settings")}
        </Button>
      </fieldset>
    </LocalizedForm>
  );
}
