import { env, servicePort } from "./environment.mjs";
export const applicationEnv = {
  ...env,
  RESEND_API_KEY: "re_qa_local_only",
  EMAIL_FROM: "GPM QA <qa@example.test>",
  RESEND_API_BASE_URL: `http://127.0.0.1:${servicePort}`,
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${servicePort}`,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "qa-publishable-key",
  STRIPE_SECRET_KEY: "sk_test_qa_local_only",
  STRIPE_WEBHOOK_SECRET: "whsec_qa_local_only",
  STRIPE_API_BASE_URL: `http://127.0.0.1:${servicePort}`,
  CLOUDINARY_CLOUD_NAME: process.env.QA_LOCAL_PHOTOS === "1" ? "" : "qa",
  CLOUDINARY_API_KEY: "qa-public",
  CLOUDINARY_API_SECRET: "qa-private",
  CLOUDINARY_API_BASE_URL: `http://127.0.0.1:${servicePort}`,
};
