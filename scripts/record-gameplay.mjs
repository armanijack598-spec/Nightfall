import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { mkdir, rename } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const MATCHES = 5;
const WIDTH = 960;
const HEIGHT = 540;
const BASE_URL = "http://127.0.0.1:4173/";
const outputDir = "reports/gameplay";
await mkdir(outputDir, { recursive: true });

const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--base", "/", "--host", "127.0.0.1", "--port", "4173", "--strictPort"], { stdio: ["ignore", "pipe", "pipe"] });
let browser;
try {
  let serverOutput = "";
  server.stdout.on("data", chunk => { serverOutput += chunk.toString(); });
  server.stderr.on("data", chunk => { serverOutput += chunk.toString(); });
  let ready = false;
  for (let i = 0; i < 120; i++) {
    try { const response = await fetch(BASE_URL); if (response.ok) { ready = true; break; } } catch {}
    await delay(500);
  }
  if (!ready) throw new Error("Vite server did not become ready. Server output: " + serverOutput.slice(-5000));
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });

  for (let index = 1; index <= MATCHES; index++) {
    const context = await browser.newContext({
      viewport: { width: WIDTH, height: HEIGHT },
      deviceScaleFactor: 1,
      recordVideo: { dir: outputDir, size: { width: WIDTH, height: HEIGHT } },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", error => console.error("Match " + index + " browser error:", error.message));
    const started = Date.now();
    await page.goto(BASE_URL + "?ciMatch=1&index=" + index, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.__NIGHTFALL_READY__ === true, null, { timeout: 30000 });
    let completed = false;
    try {
      await page.waitForFunction(() => window.__NIGHTFALL_DONE__ === true, null, { timeout: 180000 });
      completed = true;
    } catch {
      console.warn("Match " + index + " reached the recording time limit; preserving the footage.");
      await page.evaluate(() => {
        if (window.__NIGHTFALL_GAME__) window.__NIGHTFALL_GAME__.destroy();
        window.__NIGHTFALL_DONE__ = true;
      });
    }
    await delay(300);
    const result = await page.evaluate(() => window.__NIGHTFALL_RESULT__ || window.__NIGHTFALL_GAME__?.result || null);
    const video = page.video();
    await context.close();
    const recordedPath = await video.path();
    const number = String(index).padStart(2, "0");
    const webm = outputDir + "/match-" + number + ".webm";
    await rename(recordedPath, webm);
    console.log(JSON.stringify({ match: index, completed, seconds: Number(((Date.now() - started) / 1000).toFixed(1)), outcome: result?.playerOutcome || result?.winner || "recording-time-limit", video: webm }));
  }
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
