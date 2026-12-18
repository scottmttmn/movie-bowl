import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const API_DIRECTORY = resolve(process.cwd(), "api");

function findFunctionFiles(directory = API_DIRECTORY) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith("_")) return [];
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return findFunctionFiles(path);
    return /\.js$/.test(entry.name) ? [path] : [];
  });
}

// Vercel runs these as native Node ESM, which wants a file extension on every
// relative import; Vitest resolves one without it, so a shared util imported
// from src/ can pass every test here and still fail to load in production.
// Loading each function in plain Node is the only check that sees it.
describe("serverless functions under native Node", () => {
  it("load without Vite's module resolution", () => {
    const urls = findFunctionFiles().map((path) => pathToFileURL(path).href);
    const script = `for (const url of ${JSON.stringify(urls)}) await import(url);`;
    expect(() => execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      stdio: "pipe", env: { PATH: process.env.PATH },
    })).not.toThrow();
  });
});
