import path from "node:path";
export const root = process.cwd();
export const appPort = Number(process.env.QA_PORT || 3100);
export const servicePort = Number(process.env.QA_SERVICE_PORT || 3911);
export const env = {
  ...process.env,
  NODE_ENV: "development",
  NEXT_TELEMETRY_DISABLED: "1",
  NEXT_DIST_DIR: ".qa/next",
  DATABASE_URL: `file:${path.join(root, ".qa/store.db")}`,
  APP_URL: `http://127.0.0.1:${appPort}`,
  TEST_BASE_URL: `http://127.0.0.1:${appPort}`,
  NEXT_PUBLIC_SUPABASE_URL: "",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
  STRIPE_SECRET_KEY: "",
  STRIPE_WEBHOOK_SECRET: "",
  RESEND_API_KEY: "",
  OPENAI_API_KEY: "",
  EMAIL_FROM: "",
  CLOUDINARY_CLOUD_NAME: "",
  CLOUDINARY_API_KEY: "",
  CLOUDINARY_API_SECRET: "",
  NEXT_PUBLIC_ANALYTICS_ID: "",
  ALLOW_COD: "true",
  EUR_TO_MDL: "19.4",
  GPM_PRODUCT_IMAGE_DIR: path.join(root, ".qa/product-images"),
  GPM_MAIL_OUTBOX: path.join(root, ".qa/mail.jsonl"),
};
