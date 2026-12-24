/**
 * Opens a browser build where its first screen should be the sign-in page:
 *   bun scripts/web-smoke.ts [folder]
 * A build can bundle and still stop on a phone-only call before it draws.
 */
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(process.argv[2] ?? join(import.meta.dir, "../dist/web"));
const BASE = "/adafin/web/app";
const CHROME = process.env.CHROME_PATH ?? "google-chrome";

// The page and, at the same address, as much of Jellyfin as signing in asks for.
const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/System/Info/Public") {
      return Response.json({
        ServerName: "Smoke test",
        ProductName: "Jellyfin Server",
        Version: "12.4.0",
        Id: "0".repeat(32),
      });
    }
    if (!pathname.startsWith(BASE)) return new Response(null, { status: 404 });
    const file = join(root, pathname.slice(BASE.length));
    const isFile = file.startsWith(root) && /\.\w+$/.test(file);
    if (isFile && !existsSync(file)) return new Response(null, { status: 404 });
    return new Response(Bun.file(isFile ? file : join(root, "index.html")));
  },
});

const chrome = Bun.spawn(
  [
    CHROME,
    "--headless",
    "--no-sandbox",
    "--disable-gpu",
    "--virtual-time-budget=20000",
    "--dump-dom",
    `http://localhost:${server.port}${BASE}/`,
  ],
  { stdout: "pipe", stderr: "ignore", timeout: 60_000 },
);
const dom = await new Response(chrome.stdout).text();
await chrome.exited;
await server.stop(true);

for (const expected of ["Smoke test", 'data-testid="login-submit"']) {
  if (!dom.includes(expected)) {
    console.error(dom.slice(-3000));
    throw new Error(`The page did not draw the sign-in screen: no ${expected}`);
  }
}
console.log("The sign-in screen draws.");
