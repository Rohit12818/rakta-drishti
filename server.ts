import "dotenv/config";
import express from "express";
import path from "node:path";
import { createApi } from "./server/app.js";

async function startServer() {
  const app = createApi();
  const port = Number(process.env.PORT || 3000);
  if (process.env.NODE_ENV === "production" || process.argv.includes("--production")) {
    const dist = path.resolve("dist");
    app.use(express.static(dist));
    app.get("*", (_req, res) => res.sendFile(path.join(dist, "index.html")));
  } else {
    const { createServer } = await import("vite");
    const vite = await createServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  }
  app.listen(port, "0.0.0.0", () => console.log(`Rakta Drishti listening on port ${port}`));
}

startServer();
