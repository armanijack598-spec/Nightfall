import { spawn } from "node:child_process";
import { readdir, readFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const inputDir = "reports/replays";
const outputDir = "reports/videos";
const WIDTH = 480;
const HEIGHT = 360;
const FPS = 4;
const TILE = 32;
const TILE_PX = 8;
const FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const mix = (a, b, p) => a + (b - a) * p;

function pixel(buf, x, y, color) {
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
  const i = (y * WIDTH + x) * 3;
  buf[i] = color[0]; buf[i + 1] = color[1]; buf[i + 2] = color[2];
}
function rect(buf, x, y, w, h, color) {
  const x0 = clamp(Math.floor(x), 0, WIDTH), y0 = clamp(Math.floor(y), 0, HEIGHT);
  const x1 = clamp(Math.ceil(x + w), 0, WIDTH), y1 = clamp(Math.ceil(y + h), 0, HEIGHT);
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) pixel(buf, px, py, color);
}
function circle(buf, cx, cy, radius, color) {
  const r = Math.max(1, Math.round(radius)), r2 = r * r;
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r2) pixel(buf, cx + x, cy + y, color);
}
function line(buf, x0, y0, x1, y1, color, thickness = 1) {
  const dx = x1 - x0, dy = y1 - y0, steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  for (let i = 0; i <= steps; i++) {
    const p = i / steps;
    circle(buf, mix(x0, x1, p), mix(y0, y1, p), thickness, color);
  }
}
function worldPoint(x, y) {
  return { x: Math.round((x / TILE) * TILE_PX), y: Math.round((y / TILE) * TILE_PX) };
}
function mapGeometry(replay) {
  const map = replay.map || {};
  const mapW = map.width || 56, mapH = map.height || 42;
  return { mapW, mapH, ox: Math.floor((WIDTH - mapW * TILE_PX) / 2), oy: 12 + Math.floor((HEIGHT - 24 - mapH * TILE_PX) / 2) };
}
function buildMapBackground(replay) {
  const buf = Buffer.alloc(WIDTH * HEIGHT * 3);
  for (let i = 0; i < buf.length; i += 3) { buf[i] = 10; buf[i + 1] = 14; buf[i + 2] = 23; }
  const { mapW, mapH, ox, oy } = mapGeometry(replay);
  const grid = replay.map?.grid || [];
  for (let y = 0; y < mapH; y++) for (let x = 0; x < mapW; x++) {
    const wall = grid[y * mapW + x] !== 0;
    rect(buf, ox + x * TILE_PX, oy + y * TILE_PX, TILE_PX - 1, TILE_PX - 1, wall ? [48, 58, 72] : [22, 31, 43]);
  }
  return buf;
}
function drawFrame(replay, frame, previous, progress, timestamp, background) {
  const buf = Buffer.from(background);
  const { ox, oy } = mapGeometry(replay);
  const layout = replay.map?.layout || {};
  for (let i = 0; i < (layout.generators || []).length; i++) {
    const p = layout.generators[i], state = frame.generators?.[i];
    const x = ox + p.x * TILE_PX + 4, y = oy + p.y * TILE_PX + 4;
    circle(buf, x, y, 3, state?.repaired ? [50, 220, 140] : [245, 190, 65]);
    if (state && !state.repaired) rect(buf, x - 3, y + 4, 6, 1, [110, 120, 135]);
  }
  for (const p of layout.pallets || []) {
    const x = ox + p.x * TILE_PX + 2, y = oy + p.y * TILE_PX + 2;
    rect(buf, x, y, 4, 4, [170, 125, 75]);
  }
  for (let i = 0; i < (layout.gates || []).length; i++) {
    const p = layout.gates[i];
    rect(buf, ox + p.x * TILE_PX, oy + p.y * TILE_PX, TILE_PX, Math.max(8, (p.h || 2) * TILE_PX), frame.gates?.[i]?.open ? [40, 210, 130] : [130, 70, 75]);
  }
  const oldSurvivors = previous?.survivors || [];
  for (const s of frame.survivors || []) {
    const old = oldSurvivors.find((v) => v.id === s.id) || s;
    const x = ox + worldPoint(mix(old.x, s.x, progress), mix(old.y, s.y, progress)).x;
    const y = oy + worldPoint(mix(old.x, s.x, progress), mix(old.y, s.y, progress)).y;
    const color = s.status === "escaped" ? [70, 220, 150] : s.status === "sacrificed" ? [115, 120, 135] : s.status === "downed" ? [235, 155, 70] : s.status === "carried" ? [230, 90, 90] : [85, 175, 245];
    circle(buf, x, y, 4, [5, 8, 14]); circle(buf, x, y, 3, color);
    if (s.infection > 0) circle(buf, x, y, 5, [130, 230, 125]);
  }
  if (frame.killer) {
    const old = previous?.killer || frame.killer;
    const x = ox + worldPoint(mix(old.x, frame.killer.x, progress), mix(old.y, frame.killer.y, progress)).x;
    const y = oy + worldPoint(mix(old.x, frame.killer.x, progress), mix(old.y, frame.killer.y, progress)).y;
    circle(buf, x, y, 6, [10, 5, 8]); circle(buf, x, y, 4, [245, 65, 75]);
    line(buf, x, y, x + Math.cos(frame.killer.facing || 0) * 9, y + Math.sin(frame.killer.facing || 0) * 9, [255, 220, 220], 1);
  }
  rect(buf, 0, 0, WIDTH, 10, [4, 7, 13]);
  rect(buf, 0, HEIGHT - 8, WIDTH, 8, [4, 7, 13]);
  rect(buf, 8, HEIGHT - 5, Math.round((WIDTH - 16) * clamp(progress, 0, 1)), 2, [245, 180, 65]);
  // A small live timer and match number are drawn with a compact 3x5 bitmap font.
  const glyphs = {
    "0":["111","101","101","101","111"],"1":["010","110","010","010","111"],"2":["111","001","111","100","111"],"3":["111","001","111","001","111"],"4":["101","101","111","001","001"],"5":["111","100","111","001","111"],"6":["111","100","111","101","111"],"7":["111","001","010","010","010"],"8":["111","101","111","101","111"],"9":["111","101","111","001","111"],"M":["101","111","111","101","101"],"A":["010","101","111","101","101"],"T":["111","010","010","010","010"],"C":["111","100","100","100","111"],"H":["101","101","111","101","101"]," ":["000","000","000","000","000"],"-":["000","000","111","000","000"],":":["000","010","000","010","000"]
  };
  const label = "MATCH " + String(replay.match).padStart(2, "0") + "  " + String(Math.floor(timestamp / 60)).padStart(2, "0") + ":" + String(Math.floor(timestamp % 60)).padStart(2, "0");
  let tx = 8;
  for (const ch of label) {
    const g = glyphs[ch] || glyphs[" "];
    for (let gy = 0; gy < 5; gy++) for (let gx = 0; gx < 3; gx++) if (g[gy][gx] === "1") rect(buf, tx + gx * 2, 2 + gy, 2, 1, [240, 225, 195]);
    tx += 7;
  }
  return buf;
}

async function renderOne(file) {
  const data = JSON.parse(await readFile(join(inputDir, file), "utf8"));
  const replay = data.match;
  if (!replay?.frames?.length || !replay.map?.grid) throw new Error("Invalid replay: " + file);
  const frames = replay.frames;
  const background = buildMapBackground(replay);
  const duration = Math.max(1, frames[frames.length - 1].t);
  const output = join(outputDir, file.replace(/\.json$/i, ".mp4"));
  const args = [
    "-y", "-loglevel", "error",
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", WIDTH + "x" + HEIGHT, "-r", String(FPS), "-i", "pipe:0",
    "-an", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "29", "-pix_fmt", "yuv420p",
    "-movflags", "+faststart", output
  ];
  const ff = spawn("ffmpeg", args, { stdio: ["pipe", "ignore", "pipe"] });
  let errorText = "";
  ff.stderr.on("data", (chunk) => { errorText += chunk.toString(); });
  let index = 0;
  const totalFrames = Math.ceil(duration * FPS) + 1;
  for (let n = 0; n < totalFrames; n++) {
    const t = Math.min(duration, n / FPS);
    while (index < frames.length - 2 && frames[index + 1].t < t) index++;
    const a = frames[index], b = frames[Math.min(index + 1, frames.length - 1)];
    const span = Math.max(0.001, b.t - a.t);
    const p = clamp((t - a.t) / span, 0, 1);
    const frame = drawFrame(replay, b, a, p, t, background);
    if (!ff.stdin.write(frame)) await new Promise((resolve) => ff.stdin.once("drain", resolve));
  }
  ff.stdin.end();
  const code = await new Promise((resolve) => ff.on("close", resolve));
  if (code !== 0) throw new Error("ffmpeg failed for " + file + ": " + errorText.slice(-1200));
  console.log("Rendered " + output + " (" + totalFrames + " frames, " + duration.toFixed(1) + "s)");
}

await mkdir(outputDir, { recursive: true });
const files = (await readdir(inputDir)).filter((name) => /^match-\d+\.json$/i.test(name)).sort();
if (!files.length) throw new Error("No individual replay JSON files found in " + inputDir);
for (const file of files) await renderOne(file);
