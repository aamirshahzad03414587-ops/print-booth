import { startServer } from "./app.js";

const major = Number(process.versions.node.split(".")[0]);
if (!Number.isFinite(major) || major < 18) {
  console.error("Please install Node.js 18 or newer from https://nodejs.org");
  process.exit(1);
}

const running = await startServer({
  openBrowser: process.env.OPEN_BROWSER !== "0",
  autoConnect: process.env.AUTO_CONNECT !== "0",
});

async function shutdown() {
  await running.close();
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown();
});
process.on("SIGTERM", () => {
  void shutdown();
});
