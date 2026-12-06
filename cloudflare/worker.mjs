import handler from "../.open-next/worker.js";
import { workerDatabaseContext } from "../src/lib/worker-context.ts";

export default {
  async fetch(request, env, context) {
    const incoming = new URL(request.url);
    if (
      incoming.hostname === "gpm-store.nessagvozdova.workers.dev" &&
      env.APP_URL === "https://gpmbags.online"
    ) {
      incoming.protocol = "https:";
      incoming.host = "gpmbags.online";
      return Response.redirect(incoming.toString(), 308);
    }
    return workerDatabaseContext.run(
      {
        connectionString:
          env.HYPERDRIVE?.connectionString || env.DATABASE_URL || "",
      },
      async () => {
        const state = workerDatabaseContext.getStore();
        const close = async () => {
          if (state.close) await state.close();
        };
        try {
          const response = await handler.fetch(request, env, context);
          if (!response.body) {
            context.waitUntil(close());
            return response;
          }
          // RSC/SSR can query after fetch returns. Release the pool after streaming.
          const stream = new TransformStream();
          context.waitUntil(
            response.body.pipeTo(stream.writable).finally(close),
          );
          return new Response(stream.readable, response);
        } catch (error) {
          context.waitUntil(close());
          throw error;
        }
      },
    );
  },
};
