import { PrismaClient } from "@prisma/client";
import { getWorkerDatabase } from "./worker-database";

const globalDb = globalThis as unknown as { prisma?: PrismaClient };
export const db: PrismaClient =
  process.env.GPM_DEPLOY_TARGET === "cloudflare"
    ? new Proxy({} as PrismaClient, {
        get(_target, property) {
          const client = getWorkerDatabase();
          const value = Reflect.get(client, property);
          return typeof value === "function" ? value.bind(client) : value;
        },
      })
    : (globalDb.prisma ?? new PrismaClient());
if (
  process.env.GPM_DEPLOY_TARGET !== "cloudflare" &&
  process.env.NODE_ENV !== "production"
)
  globalDb.prisma = db;
