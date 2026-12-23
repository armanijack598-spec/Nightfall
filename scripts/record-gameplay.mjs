import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { mkdir, rename, rm } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const MATCHES = 5;
const WIDTH = 960;
const HEIGHT = 540;
// Hard wall-clock cap per clip; context closure finalizes the WebM even on timeout.
const MAX_RECORDING_MS = 180_000;
const BASE_URL = "http://127.0.0.1:4173/";
const outputDir = "reports/gameplay";
// Remove stale files so the uploaded artifact contains exactly this five-match set.
await rm(outputDir, { recursive: true, force: true });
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

  const expectedOutcomes = { 1: "escaped", 2: "sacrificed" };
  const MAX_ATTEMPTS = 3;
  const matchSummaries = [];
  for (let index = 1; index <= MATCHES; index++) {
    const expected = expectedOutcomes[index] || null;
    let saved = false;
    let lastSummary = null;
    for (let attempt = 1; attempt <= (expected ? MAX_ATTEMPTS : 1); attempt++) {
      const context = await browser.newContext({
        viewport: { width: WIDTH, height: HEIGHT },
        deviceScaleFactor: 1,
        recordVideo: { dir: outputDir, size: { width: WIDTH, height: HEIGHT } },
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      page.setDefaultNavigationTimeout(30000);
      page.on("pageerror", error => console.error("Match " + index + " browser error:", error.message));
      const started = Date.now();
      await page.goto(BASE_URL + "?ciMatch=1&index=" + index + "&attempt=" + attempt, { waitUntil: "networkidle", timeout: 30000 });
      await page.waitForFunction(() => window.__NIGHTFALL_READY__ === true, null, { timeout: 30000 });
      const completion = page.waitForFunction(() => window.__NIGHTFALL_DONE__ === true, null, { timeout: MAX_RECORDING_MS }).then(() => true).catch(() => false);
      const timeoutController = new AbortController();
      const hardLimit = delay(MAX_RECORDING_MS, false, { signal: timeoutController.signal }).catch(() => false);
      const completed = await Promise.race([completion, hardLimit]);
      timeoutController.abort();
      if (!completed) {
        console.warn("Match " + index + " attempt " + attempt + " hit the hard " + (MAX_RECORDING_MS / 1000) + " second recording limit; stopping the match and finalizing the clip.");
        await page.evaluate(() => {
          if (window.__NIGHTFALL_GAME__) window.__NIGHTFALL_GAME__.destroy();
          window.__NIGHTFALL_DONE__ = true;
        }).catch(() => {});
      }
      await delay(300);
      const result = await page.evaluate(() => window.__NIGHTFALL_RESULT__ || window.__NIGHTFALL_GAME__?.result || null);
      const video = page.video();
      await context.close();
      const recordedPath = await video.path();
      const outcome = result?.playerOutcome || result?.winner || (completed ? "unknown-result" : "recording-time-limit");
      const accepted = !expected || outcome === expected;
      const number = String(index).padStart(2, "0");
      const webm = outputDir + "/match-" + number + ".webm";
      lastSummary = {
        match: index, attempt, completed,
        mode: result?.mode || (index <= 2 ? "survivor" : "killer"),
        killer: result?.killerType || ["trapper","stalker","stalker","trapper","infector"][index-1],
        outcome, expectedOutcome: expected, seconds: Number(((Date.now()-started)/1000).toFixed(1)),
        video: accepted ? webm : null,
      };
      if (accepted) {
        await rename(recordedPath, webm);
        saved = true;
        console.log(JSON.stringify(lastSummary));
        break;
      }
      await rm(recordedPath, { force: true });
      console.warn("Match " + index + " produced " + outcome + "; retrying for " + expected + " (attempt " + attempt + "/" + MAX_ATTEMPTS + ").");
    }
    if (!saved) throw new Error("Could not record required " + expected + " result for match " + index + " after " + MAX_ATTEMPTS + " attempts. Last result: " + JSON.stringify(lastSummary));
    matchSummaries.push(lastSummary);
  }
  if (matchSummaries.length !== MATCHES) throw new Error("Expected exactly five recorded matches; got " + matchSummaries.length);
  console.log("Five-match recording set: " + JSON.stringify(matchSummaries));
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
