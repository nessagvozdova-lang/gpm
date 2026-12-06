import net from "node:net";
import tls from "node:tls";
import { spawn } from "node:child_process";
import {
  postgresConnectionOptions,
  isSupabasePostgres,
} from "../../src/lib/postgres-tls.ts";

// Prisma's native macOS TLS backend rejects Supabase's private CA chain.
// Only the loopback hop is plaintext. All remote bytes use hostname-verified TLS.
export async function runPrismaCommand(args) {
  const original = process.env.MIGRATION_DATABASE_URL;
  const url = new URL(original);
  let server;
  const sockets = new Set();
  let databaseUrl = original;
  try {
    if (isSupabasePostgres(url)) {
      const options = postgresConnectionOptions(original);
      server = net.createServer((local) => {
        sockets.add(local);
        local.pause();
        const remote = net.connect({
          host: url.hostname,
          port: Number(url.port || 5432),
        });
        sockets.add(remote);
        let secure;
        const close = () => {
          local.destroy();
          remote.destroy();
          secure?.destroy();
        };
        local.on("error", close);
        local.once("close", () => {
          sockets.delete(local);
          remote.destroy();
          secure?.destroy();
        });
        remote.on("error", close);
        remote.once("close", () => sockets.delete(remote));
        remote.setTimeout(15000, close);
        remote.once("connect", () => {
          const request = Buffer.alloc(8);
          request.writeInt32BE(8, 0);
          request.writeInt32BE(80877103, 4);
          remote.write(request);
        });
        remote.once("data", (data) => {
          if (data.length !== 1 || data[0] !== 83) {
            close();
            return;
          }
          secure = tls.connect({
            socket: remote,
            servername: url.hostname,
            ...options.ssl,
          });
          sockets.add(secure);
          secure.on("error", close);
          secure.once("close", () => sockets.delete(secure));
          secure.once("secureConnect", () => {
            if (!secure.authorized) {
              close();
              return;
            }
            remote.setTimeout(0);
            secure.setTimeout(60000, close);
            local.pipe(secure);
            secure.pipe(local);
            local.resume();
          });
        });
      });
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const localUrl = new URL(original);
      localUrl.hostname = "127.0.0.1";
      localUrl.port = String(server.address().port);
      for (const name of [
        "sslmode",
        "sslrootcert",
        "sslcert",
        "sslkey",
        "sslaccept",
        "sslpassword",
        "sslidentity",
      ])
        localUrl.searchParams.delete(name);
      localUrl.searchParams.set("sslmode", "disable");
      databaseUrl = localUrl.toString();
    }
    return await new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        ["node_modules/prisma/build/index.js", ...args],
        {
          stdio: "inherit",
          env: { ...process.env, DATABASE_URL: databaseUrl },
        },
      );
      child.once("error", reject);
      child.once("exit", (code) => resolve(code ?? 1));
    });
  } finally {
    for (const socket of sockets) socket.destroy();
    if (server) await new Promise((resolve) => server.close(resolve));
  }
}
