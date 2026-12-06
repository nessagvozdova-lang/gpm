import { AsyncLocalStorage } from "node:async_hooks";

export type WorkerDatabaseRequest = {
  connectionString: string;
  client?: unknown;
  close?: () => Promise<void>;
};
// The custom Worker and Next's server bundle share this request context.
const key = Symbol.for("gpm.worker.database.context");
const globals = globalThis as typeof globalThis & {
  [key]?: AsyncLocalStorage<WorkerDatabaseRequest>;
};
export const workerDatabaseContext = (globals[key] ??=
  new AsyncLocalStorage<WorkerDatabaseRequest>());
