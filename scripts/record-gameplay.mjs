import { spawn, spawnSync } from "node:child_process";
import { chromium } from "playwright";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const MATCHES = Number(process.env.NIGHTFALL_RECORD_MATCHES || 5);
const MODE_ARG = process.argv.find((arg) => arg.startsWith("--mode="))?.split("=")[1]
  || (process.argv.includes("--quality") ? "quality" : "efficient");
if (!["efficient", "quality"].includes(MODE_ARG)) throw new Error("Use --mode=efficient or --mode=quality.");
const MODE = MODE_ARG;
const SETTINGS = MODE === "efficient"
  ? { width: 720, height: 405, fps: 20, videoBitsPerSecond: 950_000, audioBitsPerSecond: 96_000, crf: 29 }
  : { width: 960, height: 540, fps: 30, videoBitsPerSecond: 2_200_000, audioBitsPerSecond: 160_000, crf: 23 };
const MAX_RECORDING_MS = Number(process.env.NIGHTFALL_MAX_RECORDING_MS || 300_000);
const BASE_URL = "http://127.0.0.1:4173/";
const outputDir = "reports/gameplay";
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
  if (!ready) throw new Error("Vite server did not become ready: " + serverOutput.slice(-4000));
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required"] });

  const matchSummaries = [];
  for (let index = 1; index <= MATCHES; index++) {
    const context = await browser.newContext({
      viewport: { width: SETTINGS.width, height: SETTINGS.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.setDefaultNavigationTimeout(30000);
    page.on("pageerror", error => console.error("Match " + index + " browser error:", error.message));
    const started = Date.now();
    const matchIndex = ((index - 1) % 5) + 1;
    await page.goto(BASE_URL + "?ciMatch=1&index=" + matchIndex, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForFunction(() => window.__NIGHTFALL_READY__ === true, null, { timeout: 30000 });

    // Explicitly resume WebAudio in headless Chromium before attaching its output track.
    const audioState = await page.evaluate(async () => {
      const resume = window.__NIGHTFALL_AUDIO_RESUME__;
      if (typeof resume === "function") await resume();
      const stream = window.__NIGHTFALL_AUDIO_STREAM__;
      const tracks = stream?.getAudioTracks?.() || [];
      return {
        contextState: window.__NIGHTFALL_AUDIO_CONTEXT_STATE__ || "unknown",
        trackCount: tracks.length,
        trackStates: tracks.map(track => track.readyState),
      };
    });
    if (audioState.contextState !== "running" || audioState.trackCount < 1 || audioState.trackStates.some(state => state !== "live")) {
      throw new Error("Game audio output is unavailable: " + JSON.stringify(audioState));
    }

    await page.evaluate(async (settings) => {
      const canvas = document.querySelector("canvas");
      const audioStream = window.__NIGHTFALL_AUDIO_STREAM__;
      if (!canvas?.captureStream || !window.MediaRecorder) throw new Error("Canvas/WebM capture is unavailable.");
      const videoStream = canvas.captureStream(settings.fps);
      const stream = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...audioStream.getAudioTracks(),
      ]);
      const candidates = ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp8"];
      const mimeType = candidates.find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error("This browser does not support a compatible WebM recording format.");
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: settings.videoBitsPerSecond,
        audioBitsPerSecond: settings.audioBitsPerSecond,
      });
      const chunks = [];
      recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
      window.__NIGHTFALL_MEDIA_RECORDER__ = recorder;
      window.__NIGHTFALL_MEDIA_CHUNKS__ = chunks;
      recorder.start(1000);
    }, SETTINGS);

    // No outcome targets, minimum event counts, retries, or forced match resolutions.
    const resultState = await page.waitForFunction(
      () => window.__NIGHTFALL_DONE__ === true,
      null,
      { timeout: MAX_RECORDING_MS },
    ).then(() => "completed").catch(() => "time_limit");
    const media = await page.evaluate(() => new Promise((resolve, reject) => {
      const recorder = window.__NIGHTFALL_MEDIA_RECORDER__;
      if (!recorder) return reject(new Error("MediaRecorder was not created."));
      const finish = () => {
        const blob = new Blob(window.__NIGHTFALL_MEDIA_CHUNKS__, { type: recorder.mimeType || "video/webm" });
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Could not read the finalized recording."));
        reader.onload = () => resolve({
          data: String(reader.result).split(",")[1] || "",
          type: blob.type,
          bytes: blob.size,
          chunks: window.__NIGHTFALL_MEDIA_CHUNKS__.length,
        });
        reader.readAsDataURL(blob);
      };
      if (recorder.state === "inactive") return finish();
      recorder.addEventListener("stop", finish, { once: true });
      recorder.stop();
    }));
    if (!media?.data || media.bytes < 100_000 || media.chunks < 2) {
      throw new Error("Recording was too small or did not finalize correctly: " + JSON.stringify({ bytes: media?.bytes, chunks: media?.chunks }));
    }

    const number = String(index).padStart(2, "0");
    const temporaryWebm = outputDir + "/match-" + number + ".webm";
    const mp4 = outputDir + "/match-" + number + ".mp4";
    await writeFile(temporaryWebm, Buffer.from(media.data, "base64"));

    const ffmpeg = spawnSync("ffmpeg", [
      "-y", "-v", "error", "-i", temporaryWebm,
      "-map", "0:v:0", "-map", "0:a:0",
      "-c:v", "libx264", "-preset", "ultrafast", "-crf", String(SETTINGS.crf),
      "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", String(SETTINGS.audioBitsPerSecond),
      "-movflags", "+faststart", mp4,
    ], { encoding: "utf8" });
    if (ffmpeg.status !== 0) {
      throw new Error("FFmpeg could not finalize match " + number + ": " + (ffmpeg.stderr || ffmpeg.error || "unknown error"));
    }
    const probe = spawnSync("ffprobe", [
      "-v", "error", "-show_entries", "stream=codec_type,codec_name",
      "-of", "json", mp4,
    ], { encoding: "utf8" });
    if (probe.status !== 0) throw new Error("ffprobe could not validate match " + number + ".");
    const streams = JSON.parse(probe.stdout).streams || [];
    if (!streams.some(stream => stream.codec_type === "video") || !streams.some(stream => stream.codec_type === "audio")) {
      throw new Error("Final MP4 must contain both video and audio streams: " + JSON.stringify(streams));
    }
    const decode = spawnSync("ffmpeg", ["-v", "error", "-i", mp4, "-f", "null", "-"], { encoding: "utf8" });
    if (decode.status !== 0) throw new Error("Final MP4 failed a full decode check: " + (decode.stderr || "unknown error"));
    await rm(temporaryWebm, { force: true });

    const summary = {
      match: index,
      mode: MODE,
      status: resultState,
      seconds: Number(((Date.now() - started) / 1000).toFixed(1)),
      bytes: media.bytes,
      chunks: media.chunks,
      codecs: streams.map(stream => stream.codec_name),
      audio: true,
      video: mp4,
    };
    matchSummaries.push(summary);
    console.log(JSON.stringify(summary));
    await context.close();
  }
  console.log("Gameplay recordings complete: " + JSON.stringify(matchSummaries));
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
