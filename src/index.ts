#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";

async function main() {
  const server = createServer();
  await server.connect(new StdioServerTransport());
  // stdout is the protocol channel; log to stderr only.
  console.error("startup-law-mcp running on stdio (read-only; general information, not legal advice)");
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
