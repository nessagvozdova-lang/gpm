import { db } from "./db";
import {
  DELIVERY_SETTINGS_KEY,
  defaultDeliverySettings,
  deliverySettingsSchema,
} from "./delivery-settings";

export async function getDeliverySettings(
  client: Pick<typeof db, "storeSetting"> = db,
) {
  const row = await client.storeSetting.findUnique({
    where: { key: DELIVERY_SETTINGS_KEY },
  });
  if (!row) return defaultDeliverySettings();
  // Invalid stored tariffs must fail visibly rather than charge a fallback price.
  return deliverySettingsSchema.parse(row.value);
}

export async function getDeliverySnapshot() {
  return { settings: await getDeliverySettings(), now: Date.now() };
}
