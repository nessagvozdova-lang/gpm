import { z } from "zod";
import { DELIVERY_OPTIONS } from "./store-config";

export const DELIVERY_SETTINGS_KEY = "delivery-settings";
export const deliveryMethods = ["standard", "express"] as const;
export type DeliveryMethod = (typeof deliveryMethods)[number];
const amount = z.number().int().min(0).max(100000000);
const tariff = z.object({ fee: amount, freeFrom: amount.nullable() });
const calendarDate = z.string().refine((value) => {
  if (value === "") return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}, "Choose valid promotion dates.");
export const deliverySettingsSchema = z
  .object({
    standard: tariff,
    express: tariff,
    promotion: z.object({
      enabled: z.boolean(),
      startsOn: calendarDate,
      endsOn: calendarDate,
      methods: z
        .array(z.enum(deliveryMethods))
        .min(1, "Choose at least one delivery method.")
        .max(2),
    }),
  })
  .superRefine(({ promotion }, ctx) => {
    if (
      promotion.enabled &&
      (!promotion.startsOn ||
        !promotion.endsOn ||
        promotion.startsOn > promotion.endsOn)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["promotion", "endsOn"],
        message: "Choose a start and end date in the correct order.",
      });
    }
  });
export type DeliverySettings = z.infer<typeof deliverySettingsSchema>;
export type DeliveryOptions = Record<
  DeliveryMethod,
  {
    title: string;
    timing: string;
    fee: number;
    freeFrom: number | null;
  }
>;
export function defaultDeliverySettings(): DeliverySettings {
  return {
    standard: {
      fee: DELIVERY_OPTIONS.standard.fee,
      freeFrom: DELIVERY_OPTIONS.standard.freeFrom,
    },
    express: {
      fee: DELIVERY_OPTIONS.express.fee,
      freeFrom: DELIVERY_OPTIONS.express.freeFrom,
    },
    promotion: {
      enabled: false,
      startsOn: "",
      endsOn: "",
      methods: ["standard", "express"],
    },
  };
}
export function moldovaDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Chisinau",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  return ["year", "month", "day"]
    .map((key) => parts.find((part) => part.type === key)!.value)
    .join("-");
}
export function promotionActive(settings: DeliverySettings, now = new Date()) {
  const { promotion } = settings;
  const today = moldovaDate(now);
  return (
    promotion.enabled &&
    !!promotion.startsOn &&
    !!promotion.endsOn &&
    today >= promotion.startsOn &&
    today <= promotion.endsOn
  );
}
export function resolveDeliveryOptions(
  settings: DeliverySettings,
  now = new Date(),
): DeliveryOptions {
  const active = promotionActive(settings, now);
  return Object.fromEntries(
    deliveryMethods.map((method) => [
      method,
      {
        ...DELIVERY_OPTIONS[method],
        ...settings[method],
        ...(active && settings.promotion.methods.includes(method)
          ? { fee: 0, freeFrom: 0 }
          : {}),
      },
    ]),
  ) as DeliveryOptions;
}
export function standardDeliveryMessage(
  options: DeliveryOptions,
  price: (amount: number) => string,
) {
  const { fee, freeFrom } = options.standard;
  return fee === 0 || freeFrom === 0
    ? "Free standard delivery"
    : freeFrom === null
      ? `Standard delivery: ${price(fee)}`
      : `Free standard delivery from ${price(freeFrom)}`;
}
