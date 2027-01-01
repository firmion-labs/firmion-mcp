#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { serve, tools } from "./index.ts";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }, [flag, ...more] = process.argv.slice(2);
if (flag === "--help" || flag === "-h") console.log(`A read-only MCP server on standard input and output.

  firmion-mcp              Start the server. Your MCP client does this for you
  firmion-mcp --version    Show the version

Tools:
${tools.map((t) => `  ${t.name.padEnd(14)} ${t.title}`).join("\n")}`);
else if (flag === "--version") console.log(version);
else if (flag || more.length) { console.error("Use firmion-mcp without options. Use --help to see the tools."); process.exitCode = 2; }
else await serve(process.stdin, process.stdout, version);
