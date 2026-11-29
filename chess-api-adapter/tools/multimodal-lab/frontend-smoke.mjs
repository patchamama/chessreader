// Public UI regression probe: fake Chromium media and HTTP only, never hardware.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const project = fileURLToPath(new URL('../../', import.meta.url));
await mkdir(new URL('../../temp/multimodal-lab/verification/', import.meta.url), { recursive: true });
const profile = await mkdtemp(fileURLToPath(new URL('../../temp/multimodal-lab/verification/fake-ui-', import.meta.url)));
const vite = spawn('pnpm', ['--filter', '@chess-board-link/web-test', 'exec', 'vite', '--host', '127.0.0.1', '--port', '0', '--strictPort'], { cwd: project, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
let output = '';
let context;
let releaseEvents;
const eventsGate = new Promise(resolve => { releaseEvents = resolve; });
try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Vite readiness timed out: ${output}`)), 20000);
    const capture = data => {
      output = (output + data).slice(-4000);
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    };
    vite.stdout.on('data', capture);
    vite.stderr.on('data', capture);
    vite.once('error', error => { clearTimeout(timer); reject(error); });
    vite.once('exit', code => { clearTimeout(timer); reject(new Error(`Vite exited ${code}: ${output}`)); });
  });
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chrome', headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    permissions: ['camera', 'microphone'],
  });
  await context.addInitScript(() => {
    const state = window.__mediaProbe = { calls: 0, enumerations: 0, streams: [] };
    const acquire = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async constraints => {
      state.calls++;
      const stream = await acquire(constraints);
      state.streams.push(stream);
      return stream;
    };
    const enumerate = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
    navigator.mediaDevices.enumerateDevices = () => { state.enumerations++; return enumerate(); };
  });
  const entry = { id: '00000000-0000-4000-8000-000000000001', label: 'Synthetic UI timing test', createdAt: new Date().toISOString(), assets: [], events: [] };
  let pendingEvents = 0;
  const page = await context.newPage();
  await page.route('**/api/multimodal/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let body;
    if (path.endsWith('/events')) {
      pendingEvents++;
      await eventsGate;
      body = { ...route.request().postDataJSON(), id: String(entry.events.length + 1), receivedAt: new Date().toISOString() };
      entry.events.push(body);
    } else if (path.endsWith('/entries')) {
      body = route.request().method() === 'POST' ? entry : { entries: [entry] };
    } else if (path.endsWith(`/${entry.id}`)) body = entry;
    else throw new Error(`Unexpected API call: ${path}`);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto(`${url}multimodal.html`);
  await page.getByRole('heading', { name: 'Local multimodal board laboratory', exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => ({ calls: window.__mediaProbe.calls, enumerations: window.__mediaProbe.enumerations })), { calls: 0, enumerations: 0 });
  await page.getByLabel('Move / observation label').fill(entry.label);
  await page.getByRole('button', { name: 'Create entry', exact: true }).click();
  await page.getByRole('heading', { name: `Backend-retained entry: ${entry.label}`, exact: true }).waitFor();
  await page.getByRole('button', { name: 'List browser-offered devices', exact: true }).click();
  const camera = page.locator('label').filter({ hasText: /^Camera/ }).locator('select');
  await camera.locator('option').nth(1).waitFor({ state: 'attached' });
  await camera.selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Start camera preview', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
  await page.getByRole('button', { name: 'Stop camera', exact: true }).click();
  await page.waitForFunction(() => [...document.querySelectorAll('[role="status"]')].some(node => node.textContent.includes('Camera: off')));
  assert.ok(pendingEvents >= 1, 'source events must have reached the mock transport');
  assert.equal(await page.evaluate(() => window.__mediaProbe.streams.every(stream => stream.getTracks().every(track => track.readyState === 'ended'))), true, 'fake capture tracks released');
  // Let React commit parent capture-lock effects; a stale active flag is not a save guard.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const warns = await page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  assert.equal(warns, true, 'in-flight source timestamps must keep the navigation warning active after capture stops');
  releaseEvents();
  await page.waitForFunction(() => ![...document.querySelectorAll('button')].find(button => button.textContent === 'Load entries')?.disabled);
  assert.ok(entry.events.some(event => event.kind === 'camera-stop'));
  assert.equal(entry.assets.length, 0, 'preview-only must not retain camera images');
  console.log(JSON.stringify({ status: 'passed', coverage: 'real UI; fake Chromium camera and fake HTTP, not physical hardware/backend proof', events: entry.events.map(event => event.kind), profile }));
} finally {
  releaseEvents();
  await context?.close();
  try { process.kill(-vite.pid, 'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
}
