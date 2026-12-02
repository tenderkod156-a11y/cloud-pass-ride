'use strict';

// Capture the scene canvas at fixed simulation times, independent of render speed.
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { parseArgs } = require('node:util');

const cameraKeys = [
  // seconds, yaw (radians), pitch (radians), wide-angle control
  [0, -.34, .13, 0], [2.2, -.34, .13, 0], [4.4, -.47, .16, .18],
  [10.7, -2.74, .40, .10], [14.4, -2.74, .40, .10], [19.8, -.34, .14, .055],
  [21.8, -.34, .14, .055], [32.2, -.94, .245, 1], [36, -1.54, .16, .42],
  [37.7, -1.54, .16, .42], [43.3, -.94, .205, .74], [49.2, -.34, .14, .22],
  [52, -.34, .14, .22]
];
const chapters = [
  [0, 'spring', 'day'], [8.3, 'summer', 'day'], [21.8, 'autumn', 'sunset'],
  [32.5, 'winter', 'day'], [38.2, 'winter', 'mist'], [43.6, 'winter', 'night']
];

function smootherstep(x) {
  return x * x * x * (10 + x * (6 * x - 15));
}

function viewAt(seconds) {
  const end = cameraKeys.findIndex(key => key[0] >= seconds);
  const after = cameraKeys[end], before = cameraKeys[Math.max(0, end - 1)];
  const fraction = after === before ? 0 : (seconds - before[0]) / (after[0] - before[0]);
  const mix = smootherstep(fraction);
  const [yaw, pitch, lens] = [1, 2, 3].map(i => before[i] + (after[i] - before[i]) * mix);
  return { yaw, pitch, lens };
}

function sceneTime(seconds) {
  // Ease the ride slightly at the lake while the camera turns towards the bank.
  const u = Math.max(0, Math.min(1, (seconds - 7.5) / 14));
  return seconds - 3 * smootherstep(u);
}

async function main() {
  const { values } = parseArgs({ options: {
    scene: { type: 'string', default: path.join(__dirname, '../assets/scene/index.html') },
    out: { type: 'string' }, width: { type: 'string', default: '1920' },
    height: { type: 'string', default: '1080' }, fps: { type: 'string', default: '30' },
    seconds: { type: 'string', default: '52' }, browser: { type: 'string' },
    software: { type: 'boolean', default: false }
  } });
  const width = Number(values.width), height = Number(values.height);
  const fps = Number(values.fps), seconds = Number(values.seconds);
  if (!values.out || ![width, height].every(n => Number.isSafeInteger(n) && n >= 2 && n % 2 === 0)
      || !Number.isSafeInteger(fps) || fps < 1 || !Number.isFinite(seconds) || seconds <= 0 || seconds > 52) {
    throw Error('Supply --out NEW_DIRECTORY, even positive dimensions, integer fps, and 0 < seconds <= 52.');
  }
  const scene = path.resolve(values.scene);
  await fs.access(scene);
  const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), __dirname] }));
  const browser = await chromium.launch({ executablePath: values.browser, headless: true,
    args: values.software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [] });
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    let pageError;
    page.on('pageerror', error => { pageError = error; });
    const url = pathToFileURL(scene);
    url.searchParams.set('capture', '1');
    await page.goto(url.href);
    await page.waitForFunction(() => typeof window.setCaptureView === 'function' ||
      /未能启动/.test(document.querySelector('#status')?.textContent || ''), undefined, { timeout: 60000 });
    const ready = await page.evaluate(() => {
      const view = document.getElementById('view');
      return { size: [view.width, view.height], available: typeof window.advanceTime === 'function' &&
        typeof window.setCaptureView === 'function', status: document.getElementById('status').textContent };
    });
    if (!ready.available || ready.size[0] !== width || ready.size[1] !== height) {
      throw Error('Scene did not start at the requested native resolution: ' + JSON.stringify(ready));
    }
    const output = path.resolve(values.out);
    await fs.mkdir(path.dirname(output), { recursive: true });
    await fs.mkdir(output);
    const frameCount = Math.ceil(seconds * fps);
    let lastChapter = null, lastTime = 0;
    for (let i = 0; i < frameCount; i++) {
      const t = i / fps, simulation = sceneTime(t);
      const chapter = chapters.findLast(ch => ch[0] <= t);
      const frame = await page.evaluate(({ chapter, changed, camera, step, simulation }) => {
        if (changed) {
          document.querySelector('[data-season="' + chapter[1] + '"]').click();
          document.querySelector('[data-mode="' + chapter[2] + '"]').click();
        }
        window.setCaptureView(camera);
        window.advanceTime(step);
        const state = JSON.parse(window.render_game_to_text());
        if (state.paused || state.season !== chapter[1] || state.mode !== chapter[2] ||
            Math.abs(state.seconds - simulation) > .015) throw Error('Unexpected scene state: ' + JSON.stringify(state));
        return document.getElementById('view').toDataURL('image/jpeg', .975).split(',')[1];
      }, { chapter, changed: chapter !== lastChapter, camera: viewAt(t), step: 1000 * (simulation - lastTime), simulation });
      if (pageError) throw pageError;
      const name = 'ride-' + String(i).padStart(5, '0') + '.jpg';
      await fs.writeFile(path.join(output, name), Buffer.from(frame, 'base64'));
      lastChapter = chapter;
      lastTime = simulation;
    }
    console.log(frameCount + ' frames at ' + fps + ' fps, ' + width + '×' + height + ': ' + output);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
