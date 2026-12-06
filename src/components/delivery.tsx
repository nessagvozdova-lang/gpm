"use client";

import { useStore } from "./store-provider";
import { money } from "@/lib/utils";
import { useTranslate } from "./localization";

export function DeliveryOptions() {
  const tr = useTranslate();
  const { deliveryOptions } = useStore();
  return (
    <>
      {Object.values(deliveryOptions).map((option) => (
        <p key={option.title}>
          <strong>{tr(option.title)}</strong>
          <br />
          {tr(option.timing)} ·{" "}
          {option.fee === 0 || option.freeFrom === 0 ? (
            tr("Complimentary")
          ) : (
            <>
              {money(option.fee, "MDL", tr.locale)}
              {option.freeFrom !== null && (
                <>
                  {" "}
                  ·{" "}
                  {tr(`Free from ${money(option.freeFrom, "MDL", tr.locale)}`)}
                </>
              )}
            </>
          )}
        </p>
      ))}
      <p>
        {tr("Free delivery is based on the product subtotal before discounts.")}
      </p>
    </>
  );
}
