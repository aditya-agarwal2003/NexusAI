import { setSearchProvider } from "./service/webSearchService.js";
import { tavilySearchProvider } from "./service/tavilySearchProvider.js";
import "dotenv/config";
import connectDB, { disconnectDB } from "./config/database.js";
import { createApp } from "./app.js";

const PORT = Number(process.env.PORT) || 3000;

let server = null;

const startServer = async () => {
  try {
    await connectDB();

    if (process.env.TAVILY_API_KEY?.trim()) {
      setSearchProvider(tavilySearchProvider);
      console.log("Web Search: Tavily configured");
    } else {
      console.log("Web Search: Disabled (missing API key)");
    }

    const app = createApp();

    server = app.listen(PORT, () => {
      console.log(`NexusAI server listening on port ${PORT}`);
    });
  } catch (err) {
    console.error("Failed to start server:", err?.message || err);
    process.exit(1);
  }
};

const shutdown = async (signal) => {
  console.log(`Received ${signal}. Shutting down gracefully...`);
  try {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error("Error during shutdown:", err?.message || err);
    process.exit(1);
  }
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

startServer();
