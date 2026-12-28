import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const server = spawn("npm", ["run", "preview", "--", "--host", "127.0.0.1"], {
  stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, CI: "1" },
});
let serverOutput = "";
server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });

let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) throw new Error("Vite preview exited early:\n" + serverOutput);
    try {
      const response = await fetch("http://127.0.0.1:4173/Nightfall/");
      if (response.ok) { ready = true; break; }
    } catch {}
    await delay(500);
  }
  assert.ok(ready, "Production preview did not become ready:\n" + serverOutput);

  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("http://127.0.0.1:4173/Nightfall/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Prepare to survive/i }).click();
  await page.getByRole("button", { name: /Enter the Night/i }).click();

  await page.getByText("Objective", { exact: true }).waitFor({ state: "visible", timeout: 15000 });
  const canvas = await page.locator("canvas").boundingBox();
  assert.ok(canvas && canvas.width >= 300 && canvas.height >= 200, "The match canvas must have a visible, usable size");
  assert.equal(await page.getByText("Match could not start").count(), 0, "The match initialization error overlay must not appear");
  assert.deepEqual(pageErrors, [], "The browser must not throw uncaught runtime errors");

  console.log("Browser smoke test passed: production page loaded, Survivor menu opened, Enter the Night started a match, HUD rendered, canvas sized, and no uncaught browser errors occurred.");
} catch (error) {
  console.error("Browser smoke test failed:", error);
  if (serverOutput) console.error("Vite preview output:\n" + serverOutput);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
