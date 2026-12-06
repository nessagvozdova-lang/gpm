import { baselineFlags } from "@/lib/compliance-assets";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { currentUser, limit } from "@/lib/auth";
import { db } from "@/lib/db";
import { transaction } from "@/lib/commerce";
import {
  ComplianceError,
  getRecord,
  records,
  saveRecord,
  publishDocument,
  audit,
  stamp,
  json,
  hash,
  rightsTypes,
  requestStatuses,
  returnStatuses,
  legalTypes,
  POLICY_VERSION,
  newsletterAction,
  exportAccount,
  eraseLocalAccount,
  notifyRequest,
} from "@/lib/compliance";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const companySchema = z.object({
  legalName: z.string().max(200),
  idno: z.string().max(40),
  address: z.string().max(500),
  email: z.union([z.literal(""), z.string().email()]),
  phone: z.string().max(50),
  hours: z.string().max(200),
  tax: z.string().max(200),
  retention: z.string().max(3000),
  verified: z.boolean(),
});
const response = (value: unknown, status = 200) =>
  NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
async function handler(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  try {
    const path = (await context.params).path;
    const route = path.join("/");
    const method = req.method;
    if (method !== "GET") {
      const origin = req.headers.get("origin");
      const expected = new URL(process.env.APP_URL || req.url).origin;
      if (
        (origin &&
          origin !== expected &&
          !(
            process.env.NODE_ENV !== "production" &&
            /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
          )) ||
        (!origin && req.headers.get("sec-fetch-site") === "cross-site")
      )
        throw new ComplianceError("Request origin rejected", 403);
      if (Number(req.headers.get("content-length") || 0) > 120000)
        throw new ComplianceError("Request too large", 413);
    }
    const body = async () => {
      const text = await req.text();
      if (Buffer.byteLength(text) > 120000)
        throw new ComplianceError("Request too large", 413);
      return JSON.parse(text);
    };
    if (route === "public" && method === "GET") {
      const company = await getRecord("company");
      const docs = await Promise.all(
        legalTypes.map((t) => getRecord(`legal-published:${t}`)),
      );
      return response({
        company: company?.verified ? company : null,
        documents: Object.fromEntries(legalTypes.map((t, i) => [t, docs[i]])),
        policyVersion: POLICY_VERSION,
      });
    }
    if (route === "consent" && method === "POST") {
      const data = z
        .object({
          preferences: z.boolean(),
          analytics: z.boolean(),
          marketing: z.boolean(),
        })
        .strict()
        .parse(await body());
      // No IP address, email or fingerprint is persisted with anonymous consent evidence.
      const id = randomUUID();
      await saveRecord(`consent:${stamp()}:${id}`, {
        id,
        at: stamp(),
        policyVersion: POLICY_VERSION,
        ...data,
      });
      return response({ id, policyVersion: POLICY_VERSION });
    }
    if (route === "newsletter" && method === "POST") {
      const data = z
        .object({
          token: z.string().regex(/^[a-f0-9]{64}$/),
          action: z.enum(["confirm", "unsubscribe"]),
        })
        .parse(await body());
      await limit(`newsletter-link:${hash(data.token)}`, 20, 3600000);
      return response(await newsletterAction(data.token, data.action));
    }
    if (route === "review-report" && method === "POST") {
      const data = z
        .object({
          reviewId: z.string().min(1).max(100),
          reason: z.string().trim().min(5).max(1000),
        })
        .parse(await body());
      const review = await db.review.findFirst({
        where: { id: data.reviewId, moderation: "APPROVED" },
      });
      if (!review) throw new ComplianceError("Review not found.", 404);
      await limit(`review-report:${data.reviewId}`, 10, 3600000);
      await saveRecord(`review-report:${randomUUID()}`, {
        ...data,
        at: stamp(),
      });
      return response({ message: "Report received for moderation." }, 201);
    }
    const user = await currentUser();
    if (!user) throw new ComplianceError("Please sign in to continue.", 401);
    if (method !== "GET") await limit(`compliance:${user.id}`, 60, 60000);
    if (route === "account" && method === "GET") {
      const [requests, returns, orders, subscription] = await Promise.all([
        records("privacy-request:"),
        records("return-request:"),
        db.order.findMany({
          where: { userId: user.id, status: "DELIVERED" },
          include: { items: true },
        }),
        getRecord(`subscription:${hash(user.email)}`),
      ]);
      return response({
        requests: requests
          .filter((r) => r.userId === user.id)
          .map(({ internalNotes: _, ...r }) => r),
        returns: returns.filter((r) => r.userId === user.id),
        orders,
        subscription: subscription?.status || "NONE",
      });
    }
    if (route === "export" && method === "GET")
      return response(await exportAccount(user));
    if (route === "withdraw" && method === "POST") {
      await saveRecord(`subscription:${hash(user.email)}`, {
        status: "SUPPRESSED",
        withdrawnAt: stamp(),
      });
      await db.newsletter.deleteMany({ where: { email: user.email } });
      await audit(user, "MARKETING_WITHDRAWN", user.id);
      return response({ message: "You have been unsubscribed." });
    }
    if (route === "requests" && method === "POST") {
      const data = z
        .object({
          type: z.enum(rightsTypes),
          details: z.string().trim().min(5).max(3000),
        })
        .parse(await body());
      const id = `privacy-request:${randomUUID()}`;
      const request = {
        id,
        userId: user.id,
        email: user.email,
        ...data,
        status: "RECEIVED",
        identity:
          "Signed-in account; sensitive actions require administrator verification.",
        at: stamp(),
        history: [{ at: stamp(), status: "RECEIVED" }],
      };
      await saveRecord(id, request);
      await audit(user, "PRIVACY_REQUEST_RECEIVED", id);
      await notifyRequest(id, user.email, "RECEIVED");
      return response(request, 201);
    }
    if (route === "returns" && method === "POST") {
      const data = z
        .object({
          orderId: z.string(),
          items: z
            .array(
              z.object({ id: z.string(), quantity: z.number().int().min(1) }),
            )
            .min(1)
            .max(50),
          reason: z.enum(["WITHDRAWAL", "DAMAGED", "INCORRECT", "OTHER"]),
          details: z.string().trim().min(5).max(3000),
        })
        .parse(await body());
      const value = await transaction(async (tx) => {
        const order = await tx.order.findFirst({
          where: { id: data.orderId, userId: user.id, status: "DELIVERED" },
          include: { items: true },
        });
        if (!order)
          throw new ComplianceError(
            "Select a delivered order belonging to your account.",
          );
        const previous = (
          await tx.storeSetting.findMany({
            where: { key: { startsWith: "return-request:" } },
          })
        )
          .map((r) => r.value as any)
          .filter((r) => r.orderId === order.id && r.status !== "REJECTED");
        if (new Set(data.items.map((i) => i.id)).size !== data.items.length)
          throw new ComplianceError("Invalid return quantities.");
        for (const item of data.items) {
          const original = order.items.find((i) => i.id === item.id);
          const used = previous.reduce(
            (sum, r) =>
              sum + (r.items.find((i: any) => i.id === item.id)?.quantity || 0),
            0,
          );
          if (!original || item.quantity + used > original.quantity)
            throw new ComplianceError("Invalid return quantities.");
        }
        const id = `return-request:${randomUUID()}`;
        const request = {
          ...data,
          id,
          userId: user.id,
          email: user.email,
          status: "RECEIVED",
          at: stamp(),
          history: [{ at: stamp(), status: "RECEIVED" }],
        };
        await tx.storeSetting.create({
          data: { key: id, value: json(request) },
        });
        return request;
      });
      await notifyRequest(value.id, user.email, value.status);
      return response(value, 201);
    }
    if (!route.startsWith("admin"))
      throw new ComplianceError("Not found.", 404);
    if (user.role !== "ADMIN")
      throw new ComplianceError("Administrator access required.", 403);
    if (route === "admin" && method === "GET") {
      const [company, revisions, requests, returns, logs, consents, flags] =
        await Promise.all([
          getRecord("company"),
          records("legal-revision:"),
          records("privacy-request:"),
          records("return-request:"),
          records("audit:"),
          records("consent:"),
          records("content-flag:"),
        ]);
      return response({
        company,
        revisions,
        requests,
        returns,
        logs,
        consentCount: consents.length,
        flags: [...baselineFlags, ...flags],
        reviewReports: await records("review-report:"),
        integrations: [
          {
            provider: "Analytics / marketing",
            status: "DISABLED_PENDING_PROVIDER_REVIEW",
          },
        ],
        checklist: [
          "Verified company identity and contact details",
          "Jurisdiction and retention review",
          "Provider DPAs and international transfers",
          "Actual product photos and material evidence",
          "Publish reviewed legal documents",
        ],
      });
    }
    if (route === "admin/company" && method === "PUT") {
      const data = companySchema.parse(await body());
      if (
        data.verified &&
        (!data.legalName ||
          !data.idno ||
          !data.address ||
          !data.email ||
          !data.phone ||
          !data.retention)
      )
        throw new ComplianceError(
          "Complete company and retention information before verification.",
        );
      await saveRecord("company", { ...data, at: stamp(), author: user.id });
      await audit(user, "COMPANY_UPDATED", "company");
      return response({ success: true });
    }
    if (route === "admin/documents" && method === "POST") {
      const data = z
        .object({
          type: z.enum(legalTypes),
          content: z.object({
            en: z.string().max(25000),
            ro: z.string().max(25000),
            ru: z.string().max(25000),
          }),
          reviewed: z.boolean(),
          publish: z.boolean(),
        })
        .parse(await body());
      if (
        data.publish &&
        Object.values(data.content).some((text) => text.trim().length < 100)
      )
        throw new ComplianceError(
          "Provide complete content in all three languages before publication.",
        );
      if (data.publish) return response(await publishDocument(user, data), 201);
      const id = randomUUID();
      const revision = { ...data, id, at: stamp(), author: user.id };
      await saveRecord(`legal-revision:${data.type}:${id}`, revision);
      await audit(user, "DOCUMENT_DRAFT_SAVED", id);
      return response(revision, 201);
    }
    if (route === "admin/request" && method === "PATCH") {
      const data = z
        .object({
          id: z.string().startsWith("privacy-request:"),
          status: z.enum(requestStatuses),
          notes: z.string().trim().min(5).max(3000),
          identityVerified: z.boolean(),
          executeLocalDeletion: z.boolean().default(false),
          thirdPartyConfirmed: z.boolean().default(false),
        })
        .parse(await body());
      const request = await getRecord(data.id);
      if (!request) throw new ComplianceError("Request not found.", 404);
      if (["COMPLETED", "REJECTED"].includes(request.status))
        throw new ComplianceError("This request is already closed.");
      if (
        (data.executeLocalDeletion || data.status === "COMPLETED") &&
        !data.identityVerified
      )
        throw new ComplianceError(
          "Verify the requester identity before completing this action.",
        );
      let deletion = request.deletion;
      if (data.executeLocalDeletion && !deletion?.localErasedAt) {
        if (request.type !== "DELETION")
          throw new ComplianceError("This is not a deletion request.");
        const subject = await db.user.findUnique({
          where: { id: request.userId },
        });
        if (!subject) throw new ComplianceError("Request not found.", 404);
        deletion = await eraseLocalAccount(subject);
      }
      if (
        data.status === "COMPLETED" &&
        request.type === "DELETION" &&
        (!deletion?.localErasedAt || !data.thirdPartyConfirmed)
      )
        throw new ComplianceError(
          "Finish local deletion and record verified third-party outcomes before completion.",
        );
      const value = {
        ...request,
        status: data.status,
        notes: data.notes,
        identityVerified: data.identityVerified,
        deletion: deletion
          ? {
              ...deletion,
              thirdPartyConfirmed: data.thirdPartyConfirmed,
              thirdParties: deletion.thirdParties.map((task: any) =>
                data.thirdPartyConfirmed
                  ? {
                      ...task,
                      status: "CONFIRMED_BY_ADMIN",
                      at: stamp(),
                      evidence: data.notes,
                    }
                  : task,
              ),
            }
          : undefined,
        history: [
          ...request.history,
          {
            at: stamp(),
            actor: user.id,
            status: data.status,
            notes: data.notes,
          },
        ],
      };
      await saveRecord(data.id, value);
      await audit(user, "PRIVACY_REQUEST_UPDATED", data.id, data.notes);
      await notifyRequest(data.id, request.email, data.status);
      return response(value);
    }
    if (route === "admin/return" && method === "PATCH") {
      const data = z
        .object({
          id: z.string().startsWith("return-request:"),
          status: z.enum(returnStatuses),
          notes: z.string().trim().min(5).max(3000),
        })
        .parse(await body());
      const request = await getRecord(data.id);
      if (!request) throw new ComplianceError("Request not found.", 404);
      const transitions: Record<string, string[]> = {
        RECEIVED: ["APPROVED", "REJECTED"],
        APPROVED: ["IN_TRANSIT", "RECEIVED_BY_STORE"],
        IN_TRANSIT: ["RECEIVED_BY_STORE"],
        RECEIVED_BY_STORE: ["REFUNDED", "CLOSED"],
      };
      if (!transitions[request.status]?.includes(data.status))
        throw new ComplianceError("Invalid return status transition.");
      if (data.status === "REFUNDED") {
        const payment = await db.payment.findUnique({
          where: { orderId: request.orderId },
        });
        if (payment?.status !== "REFUNDED")
          throw new ComplianceError(
            "Refund must be confirmed in the order payment before this status can be recorded.",
          );
      }
      const value = {
        ...request,
        status: data.status,
        notes: data.notes,
        history: [
          ...request.history,
          {
            at: stamp(),
            actor: user.id,
            status: data.status,
            notes: data.notes,
          },
        ],
      };
      await saveRecord(data.id, value);
      await audit(user, "RETURN_UPDATED", data.id, data.notes);
      await notifyRequest(data.id, request.email, data.status);
      return response(value);
    }
    if (route === "admin/flags" && method === "POST") {
      const data = z
        .object({
          kind: z.enum(["CLAIM", "IMAGE", "FONT", "SDK"]),
          location: z.string().min(1).max(1000),
          evidence: z.string().max(5000),
          status: z.enum(["UNVERIFIED", "VERIFIED", "REMOVED"]),
        })
        .parse(await body());
      const id = randomUUID();
      await saveRecord(`content-flag:${id}`, {
        id,
        ...data,
        at: stamp(),
        author: user.id,
      });
      await audit(user, "CONTENT_REVIEW_RECORDED", id);
      return response({ id }, 201);
    }
    if (route === "admin/reviews" && method === "GET")
      return response(
        await db.review.findMany({
          include: {
            user: { select: { name: true } },
            product: { select: { name: true } },
          },
          take: 200,
          orderBy: { createdAt: "desc" },
        }),
      );
    if (route === "admin/reviews" && method === "PATCH") {
      const data = z
        .object({
          id: z.string(),
          moderation: z.enum(["APPROVED", "REJECTED", "PENDING"]),
          reason: z.string().trim().min(5).max(1000),
        })
        .parse(await body());
      const review = await db.review.findUniqueOrThrow({
        where: { id: data.id },
      });
      if (
        data.moderation === "APPROVED" &&
        !(await db.orderItem.findFirst({
          where: {
            variant: { productId: review.productId },
            order: { userId: review.userId, status: "DELIVERED" },
          },
        }))
      )
        throw new ComplianceError(
          "A genuine delivered purchase is required before approval.",
        );
      await db.review.update({
        where: { id: data.id },
        data: { moderation: data.moderation },
      });
      await audit(user, "REVIEW_MODERATED", data.id, data.reason);
      return response({ success: true });
    }
    if (route === "admin/audit" && method === "GET")
      return response(await records("audit:"));
    throw new ComplianceError("Not found.", 404);
  } catch (error) {
    if (error instanceof z.ZodError)
      return response({ error: "Check the form fields." }, 400);
    if (error instanceof SyntaxError)
      return response({ error: "Invalid request." }, 400);
    if (error instanceof ComplianceError)
      return response({ error: error.message }, error.status);
    console.error(
      "Compliance operation failed",
      error instanceof Error ? error.name : "Unknown error",
    );
    return response(
      { error: "Unable to save changes. Please try again." },
      500,
    );
  }
}
export { handler as GET, handler as POST, handler as PUT, handler as PATCH };
