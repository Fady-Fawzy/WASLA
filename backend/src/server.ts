import { createApp } from "./app.js";
import { disconnectDatabase } from "./config/database.js";
import { parseEnv } from "./config/env.js";
import { createLogger } from "./config/logger.js";

const env = parseEnv();
const logger = createLogger(env.LOG_LEVEL);
const app = createApp({ env, logger });

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, nodeEnv: env.NODE_ENV },
    "WASLA PERN backend foundation listening",
  );
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "Shutting down WASLA PERN backend server");
  server.close(async (closeErr) => {
    if (closeErr) {
      logger.error({ err: closeErr.message }, "Error while closing HTTP server");
      process.exit(1);
    }
    try {
      await disconnectDatabase();
      process.exit(0);
    } catch (dbErr) {
      logger.error(
        { err: dbErr instanceof Error ? dbErr.message : String(dbErr) },
        "Error disconnecting database client",
      );
      process.exit(1);
    }
  });
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
