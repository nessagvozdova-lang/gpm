import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { isSupabasePostgres } from "./postgres-tls";
import { workerDatabaseContext } from "./worker-context";

export function getWorkerDatabase(): PrismaClient {
  const request = workerDatabaseContext.getStore();
  if (!request) throw new Error("Database request context is unavailable.");
  if (!request.client) {
    if (!/^postgres(?:ql)?:\/\//.test(request.connectionString))
      throw new Error("The Worker PostgreSQL connection is not configured.");
    if (isSupabasePostgres(new URL(request.connectionString)))
      throw new Error(
        "Configure the HYPERDRIVE binding for Supabase in Workers.",
      );
    const adapter = new PrismaPg({
      connectionString: request.connectionString,
      max: 1,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 1000,
    });
    const client = new PrismaClient({ adapter });
    request.client = client;
    request.close = () => client.$disconnect();
  }
  return request.client as PrismaClient;
}
