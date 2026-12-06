import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { transaction } from "./commerce";
import { sendEmail } from "./email";
export const POLICY_VERSION = "2026-11-10.1";
export const legalTypes = ["privacy", "terms", "returns", "cookies"] as const;
export const rightsTypes = [
  "DELETION",
  "ACCESS",
  "CORRECTION",
  "RESTRICTION",
  "OBJECTION",
  "WITHDRAWAL",
] as const;
export const requestStatuses = [
  "RECEIVED",
  "IDENTITY_VERIFICATION_REQUIRED",
  "UNDER_REVIEW",
  "IN_PROGRESS",
  "COMPLETED",
  "REJECTED",
] as const;
export const returnStatuses = [
  "RECEIVED",
  "APPROVED",
  "REJECTED",
  "IN_TRANSIT",
  "RECEIVED_BY_STORE",
  "REFUNDED",
  "CLOSED",
] as const;
export type Actor = {
  id: string;
  email: string;
  role: string;
  supabaseId?: string | null;
};
export class ComplianceError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export const json = (v: unknown) =>
  JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
export const stamp = () => new Date().toISOString();
export const hash = (v: string) => createHash("sha256").update(v).digest("hex");
export async function getRecord<T = any>(key: string): Promise<T | null> {
  return (
    ((await db.storeSetting.findUnique({ where: { key } }))?.value as T) ?? null
  );
}
export async function records<T = any>(prefix: string): Promise<T[]> {
  return (
    await db.storeSetting.findMany({
      where: { key: { startsWith: prefix } },
      orderBy: { key: "desc" },
    })
  ).map((r) => r.value as T);
}
export async function saveRecord(key: string, value: unknown) {
  return db.storeSetting.upsert({
    where: { key },
    create: { key, value: json(value) },
    update: { value: json(value) },
  });
}
export async function audit(
  actor: Actor,
  action: string,
  target: string,
  notes = "",
) {
  await db.storeSetting.create({
    data: {
      key: `audit:${stamp()}:${randomUUID()}`,
      value: json({ at: stamp(), actor: actor.id, action, target, notes }),
    },
  });
}
export async function publishDocument(
  actor: Actor,
  data: {
    type: string;
    content: { en: string; ro: string; ru: string };
    reviewed: boolean;
  },
) {
  const company = await getRecord("company");
  if (
    !data.reviewed ||
    !company?.verified ||
    !company.legalName ||
    !company.idno ||
    !company.address ||
    !company.email
  )
    throw new ComplianceError(
      "Complete verified company details and legal review before publishing.",
    );
  const id = randomUUID();
  const doc = {
    ...data,
    id,
    at: stamp(),
    author: actor.id,
    policyVersion: POLICY_VERSION,
  };
  await transaction(async (tx) => {
    await tx.storeSetting.create({
      data: { key: `legal-revision:${data.type}:${id}`, value: json(doc) },
    });
    await tx.storeSetting.upsert({
      where: { key: `legal-published:${data.type}` },
      create: { key: `legal-published:${data.type}`, value: json(doc) },
      update: { value: json(doc) },
    });
    await tx.storeSetting.create({
      data: {
        key: `audit:${stamp()}:${id}`,
        value: json({
          actor: actor.id,
          action: "DOCUMENT_PUBLISHED",
          target: id,
          at: stamp(),
        }),
      },
    });
  });
  return doc;
}
export async function subscribeNewsletter(email: string) {
  const key = `subscription:${hash(email)}`;
  const token = randomBytes(32).toString("hex");
  const unsubscribe = randomBytes(32).toString("hex");
  const previous = await getRecord(key);
  // Confirmation is always required, including after a withdrawal; an email alone never activates a subscription.
  await saveRecord(key, {
    email,
    status: previous?.status === "ACTIVE" ? "ACTIVE" : "PENDING",
    confirmHash: hash(token),
    unsubscribeHash: hash(unsubscribe),
    createdAt: previous?.createdAt || stamp(),
    requestedAt: stamp(),
    expiresAt: Date.now() + 172800000,
    policyVersion: POLICY_VERSION,
  });
  await saveRecord(`newsletter-token:${hash(token)}`, key);
  await saveRecord(`newsletter-token:${hash(unsubscribe)}`, key);
  const base = process.env.APP_URL || "http://localhost:3000";
  try {
    await sendEmail(
      email,
      "GPM — confirm your email subscription",
      `Confirm your subscription within 48 hours: ${base}/newsletter/manage?token=${token}&action=confirm\nIf you did not request this, ignore this email.\nCancel this request or unsubscribe: ${base}/newsletter/manage?token=${unsubscribe}&action=unsubscribe`,
    );
  } catch {
    throw new ComplianceError(
      "Confirmation email could not be sent. Subscription is not confirmed.",
      503,
    );
  }
  return { message: "Check your email to confirm your subscription." };
}
export async function newsletterAction(token: string, action: string) {
  const digest = hash(token);
  const key = await getRecord<string>(`newsletter-token:${digest}`);
  const rowValue = key ? await getRecord(key) : null;
  let row = rowValue;
  if (!row) throw new ComplianceError("This email link is invalid or expired.");
  if (!row.email) {
    if (action === "unsubscribe" && row.status === "SUPPRESSED")
      return { message: "You have been unsubscribed." };
    throw new ComplianceError("This email link is invalid or expired.");
  }
  const recordKey = `subscription:${hash(row.email)}`;
  if (action === "confirm") {
    if (row.confirmHash !== digest || row.expiresAt < Date.now())
      throw new ComplianceError("This email link is invalid or expired.");
    const unsubscribe = randomBytes(32).toString("hex");
    row = {
      ...row,
      status: "ACTIVE",
      confirmedAt: stamp(),
      confirmHash: null,
      unsubscribeHash: hash(unsubscribe),
      unsubscribeHashes: [
        ...(row?.unsubscribeHashes || []),
        row?.unsubscribeHash,
        hash(unsubscribe),
      ].filter(Boolean),
    };
    await saveRecord(recordKey, row);
    await saveRecord(`newsletter-token:${hash(unsubscribe)}`, recordKey);
    await db.newsletter.upsert({
      where: { email: row.email },
      create: { email: row.email },
      update: {},
    });
    try {
      await sendEmail(
        row.email,
        "GPM — subscription confirmed",
        `Your GPM subscription is active. Unsubscribe at any time: ${process.env.APP_URL || "http://localhost:3000"}/newsletter/manage?token=${unsubscribe}&action=unsubscribe`,
      );
    } catch {
      /* subscription state is recorded; email failure is not delivery success */
    }
  } else {
    if (
      row.unsubscribeHash !== digest &&
      !row.unsubscribeHashes?.includes(digest)
    )
      throw new ComplianceError("This email link is invalid or expired.");
    await saveRecord(recordKey, {
      ...row,
      status: "SUPPRESSED",
      withdrawnAt: stamp(),
      confirmHash: null,
    });
    await db.newsletter.deleteMany({ where: { email: row.email } });
  }
  return {
    message:
      action === "confirm"
        ? "Subscription confirmed."
        : "You have been unsubscribed.",
  };
}
export async function exportAccount(actor: Actor) {
  const [profile, orders, messages, subscription, requests] = await Promise.all(
    [
      db.user.findUnique({
        where: { id: actor.id },
        select: {
          id: true,
          name: true,
          email: true,
          createdAt: true,
          addresses: true,
          wishlist: { include: { product: { select: { name: true } } } },
          reviews: true,
        },
      }),
      db.order.findMany({
        where: { userId: actor.id },
        include: {
          items: true,
          payment: { select: { provider: true, status: true, amount: true } },
        },
      }),
      db.contactMessage.findMany({ where: { email: actor.email } }),
      getRecord(`subscription:${hash(actor.email)}`),
      records("privacy-request:"),
    ],
  );
  return {
    exportedAt: stamp(),
    profile,
    orders,
    messages,
    subscription: subscription
      ? {
          status: subscription.status,
          confirmedAt: subscription.confirmedAt,
          withdrawnAt: subscription.withdrawnAt,
        }
      : null,
    requests: requests
      .filter((r) => r.userId === actor.id)
      .map(({ internalNotes: _, ...r }) => r),
  };
}
export async function eraseLocalAccount(subject: Actor) {
  if (subject.role === "ADMIN")
    throw new ComplianceError(
      "Administrator accounts require a separate reviewed removal procedure.",
    );
  const outcome = {
    localErasedAt: stamp(),
    retained:
      "Orders and payments retained pending verified accounting retention schedule.",
    thirdParties: [
      {
        provider: "Supabase Auth",
        status: "PENDING",
        action:
          "Revoke sessions, remove profile and delete authentication account using an authorized server administrator.",
      },
      {
        provider: "Email provider / backups",
        status: "PENDING",
        action:
          "Verify provider deletion or documented lawful retention; expire backup copies under an approved schedule.",
      },
    ],
  };
  await transaction(async (tx) => {
    await tx.address.deleteMany({ where: { userId: subject.id } });
    await tx.wishlist.deleteMany({ where: { userId: subject.id } });
    await tx.review.deleteMany({ where: { userId: subject.id } });
    await tx.contactMessage.deleteMany({ where: { email: subject.email } });
    await tx.newsletter.deleteMany({ where: { email: subject.email } });
    await tx.user.update({
      where: { id: subject.id },
      data: {
        name: "Deleted account",
        email: `deleted-${subject.id}@invalid.example`,
      },
    });
    await tx.storeSetting.upsert({
      where: { key: `account-disabled:${subject.supabaseId || subject.id}` },
      create: {
        key: `account-disabled:${subject.supabaseId || subject.id}`,
        value: true,
      },
      update: { value: true },
    });
    await tx.storeSetting.upsert({
      where: { key: `subscription:${hash(subject.email)}` },
      create: {
        key: `subscription:${hash(subject.email)}`,
        value: json({ status: "SUPPRESSED", withdrawnAt: stamp() }),
      },
      update: { value: json({ status: "SUPPRESSED", withdrawnAt: stamp() }) },
    });
    await tx.storeSetting.upsert({
      where: { key: `erasure-evidence:${subject.id}` },
      create: { key: `erasure-evidence:${subject.id}`, value: json(outcome) },
      update: { value: json(outcome) },
    });
  });
  return outcome;
}

export async function sendMarketingEmail(
  email: string,
  subject: string,
  text: string,
) {
  const key = `subscription:${hash(email.toLowerCase().trim())}`;
  const row = await getRecord(key);
  if (row?.status !== "ACTIVE" || !row.confirmedAt)
    throw new ComplianceError("Marketing consent is not active.");
  const token = randomBytes(32).toString("hex");
  const digest = hash(token);
  await saveRecord(key, {
    ...row,
    unsubscribeHashes: [
      ...(row.unsubscribeHashes || []),
      row.unsubscribeHash,
      digest,
    ].filter(Boolean),
  });
  await saveRecord(`newsletter-token:${digest}`, key);
  // Every marketing message sent through this function carries a working unsubscribe link.
  await sendEmail(
    email,
    subject,
    `${text}\n\nUnsubscribe: ${process.env.APP_URL || "http://localhost:3000"}/newsletter/manage?token=${token}&action=unsubscribe`,
  );
}
export async function notifyRequest(id: string, email: string, status: string) {
  let delivery = "FAILED";
  try {
    await sendEmail(
      email,
      "GPM — request update",
      `Your request ${id} has status ${status}. You can view the decision in your GPM account or contact support. A status update does not confirm a payment refund.`,
    );
    delivery = process.env.RESEND_API_KEY
      ? "PROVIDER_ACCEPTED"
      : "DEVELOPMENT_OUTBOX";
  } catch {
    /* never represent an unsent email as delivered */
  }
  await saveRecord(`notification:${randomUUID()}`, {
    requestId: id,
    status,
    delivery,
    at: stamp(),
  });
}
