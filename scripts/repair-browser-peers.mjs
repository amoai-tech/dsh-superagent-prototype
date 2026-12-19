import { existsSync, lstatSync, readFileSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The browser providers must share Cordis and DSH service singletons with the CLI.
// pnpm's hoisted peer copies would otherwise register tool:read/bash/jobs twice.
const dir = dirname(fileURLToPath(import.meta.url));
const modules = join(dir, "node_modules", "@deepseek-ai");
// Align peers with the actual pinned CLI that launches the MDE profile.
const cli = process.env.DSH_CLI_MODULES_ROOT ||
  join(process.env.HOME, ".local/opt/dsh-0.3.0-rc.4/node_modules/@deepseek-ai");
const peers = [
  "cordis", "cosmokit", "schemastery",
  "dsh-agent", "dsh-brand", "dsh-mcp-client", "dsh-scope",
  "dsh-system-prompt", "dsh-tools", "dsh-working-directory", "dsh-util-values",
];
const readVersion = (path) => JSON.parse(readFileSync(join(path, "package.json"), "utf8")).version;
const expected = "0.3.0-rc.4";
if (readVersion(join(cli, "dsh")) !== expected) throw new Error("Unexpected CLI version");
const plugins = ["dsh-browser-use", "dsh-experimental-browser-use-chrome-devtools-mcp"];
if (existsSync(join(modules, "dsh-experimental-browser-use-playwright-mcp"))) plugins.push("dsh-experimental-browser-use-playwright-mcp");
for (const plugin of plugins) {
  if (!existsSync(join(modules, plugin))) throw new Error("Browser plugin missing: " + plugin);
  const version = readVersion(join(modules, plugin));
  if (version !== expected) throw new Error("Review DSH/browser version before updating: " + version);
}
for (const name of peers) {
  const target = join(cli, name), path = join(modules, name);
  if (!existsSync(target)) throw new Error("CLI peer package missing: " + target);
  const hasEntry = existsSync(path) || (() => { try { lstatSync(path); return true; } catch { return false; } })();
  if (hasEntry) {
    try { if (realpathSync(path) === realpathSync(target)) continue; } catch {}
    if (!existsSync(path) || readVersion(path) !== readVersion(target)) {
      throw new Error("Conflicting installed version; refusing replacement: " + name);
    }
    rmSync(path, { recursive: true, force: true });
  }
  symlinkSync(target, path, "dir");
}
console.log("Shared DSH core peers linked to CLI successfully");
