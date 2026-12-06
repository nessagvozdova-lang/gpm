import { DELIVERY_OPTIONS } from "./store-config";
import type { DeliveryOptions } from "./delivery-settings";

export type PricingLine = { price: number; quantity: number };

export function deliveryFee(
  subtotal: number,
  delivery: string,
  options: DeliveryOptions = DELIVERY_OPTIONS,
) {
  const option = delivery === "express" ? options.express : options.standard;
  return option.freeFrom !== null && subtotal >= option.freeFrom
    ? 0
    : option.fee;
}

/** Sum native MDL unit amounts without exchange-rate conversions. */
export function calculateTotals(
  lines: PricingLine[],
  delivery: string,
  percent = 0,
  rate = 1,
  options: DeliveryOptions = DELIVERY_OPTIONS,
) {
  if (rate !== 1) throw new Error("Only MDL is supported.");
  const subtotal = lines.reduce(
    (sum, line) => sum + line.price * line.quantity,
    0,
  );
  const shipping = deliveryFee(subtotal, delivery, options);
  const discount = Math.round((subtotal * percent) / 100);
  return {
    subtotal,
    shipping,
    discount,
    total: subtotal + shipping - discount,
  };
}
