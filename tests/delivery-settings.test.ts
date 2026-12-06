import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultDeliverySettings,
  deliverySettingsSchema,
  moldovaDate,
  resolveDeliveryOptions,
} from "../src/lib/delivery-settings";
import { calculateTotals, deliveryFee } from "../src/lib/pricing";

test("saved tariffs use exact bani and pre-discount threshold boundaries", () => {
  const settings = defaultDeliverySettings();
  settings.standard = { fee: 7550, freeFrom: 50000 };
  settings.express = { fee: 12000, freeFrom: 125000 };
  const options = resolveDeliveryOptions(settings);
  assert.equal(deliveryFee(49999, "standard", options), 7550);
  assert.equal(deliveryFee(50000, "standard", options), 0);
  assert.equal(deliveryFee(124999, "express", options), 12000);
  assert.equal(deliveryFee(125000, "express", options), 0);
  assert.deepEqual(
    calculateTotals(
      [{ price: 25000, quantity: 2 }],
      "standard",
      10,
      1,
      options,
    ),
    { subtotal: 50000, shipping: 0, discount: 5000, total: 45000 },
  );
});

test("threshold can be disabled and zero price or zero threshold means always free", () => {
  const settings = defaultDeliverySettings();
  settings.standard.freeFrom = null;
  assert.equal(
    deliveryFee(500000, "standard", resolveDeliveryOptions(settings)),
    10000,
  );
  settings.standard.fee = 0;
  assert.equal(deliveryFee(1, "standard", resolveDeliveryOptions(settings)), 0);
  settings.standard = { fee: 10000, freeFrom: 0 };
  assert.equal(deliveryFee(1, "standard", resolveDeliveryOptions(settings)), 0);
});

test("promotion includes whole Moldova calendar days and selected methods, then restores tariffs", () => {
  const settings = defaultDeliverySettings();
  settings.promotion = {
    enabled: true,
    startsOn: "2026-12-04",
    endsOn: "2026-12-05",
    methods: ["standard"],
  };
  const fee = (iso: string, method = "standard") =>
    deliveryFee(100, method, resolveDeliveryOptions(settings, new Date(iso)));
  assert.equal(fee("2026-12-03T21:59:59Z"), 10000);
  assert.equal(fee("2026-12-03T22:00:00Z"), 0);
  assert.equal(fee("2026-12-05T21:59:59Z"), 0);
  assert.equal(fee("2026-12-05T22:00:00Z"), 10000);
  assert.equal(fee("2026-12-04T12:00:00Z", "express"), 10000);
  settings.promotion.enabled = false;
  assert.equal(fee("2026-12-04T12:00:00Z"), 10000);
  assert.equal(moldovaDate(new Date("2026-07-03T21:00:00Z")), "2026-07-04");
});

test("admin settings reject negative and fractional bani, impossible dates and incomplete promotions", () => {
  const valid = defaultDeliverySettings();
  assert.ok(deliverySettingsSchema.safeParse(valid).success);
  for (const fee of [-1, 0.1, Infinity, 100000001])
    assert.equal(
      deliverySettingsSchema.safeParse({
        ...valid,
        standard: { fee, freeFrom: null },
      }).success,
      false,
    );
  for (const promotion of [
    { enabled: true, startsOn: "", endsOn: "" },
    { enabled: true, startsOn: "2026-12-05", endsOn: "2026-12-04" },
    { enabled: true, startsOn: "2026-02-30", endsOn: "2026-03-04" },
    {
      enabled: true,
      startsOn: "2026-12-04",
      endsOn: "2026-12-05",
      methods: [],
    },
  ])
    assert.equal(
      deliverySettingsSchema.safeParse({
        ...valid,
        promotion: { ...valid.promotion, ...promotion },
      }).success,
      false,
    );
});
