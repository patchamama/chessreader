// Real loopback API + native Whisper + rendered UI. Camera is explicitly synthetic.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright-core';
import { createLabServer } from './api/server.mjs';

const project = fileURLToPath(new URL('../../', import.meta.url));
const verification = join(project, 'temp/multimodal-lab/verification');
await mkdir(verification, { recursive: true });
const root = await mkdtemp(join(verification, 'real-api-'));
const audio = await readFile(join(verification, 'synthetic-en.wav'));
let server, vite, context;
const api = 'http://127.0.0.1:5190/api/multimodal';
const closeServer = async () => {
  if (!server) return;
  server.closeAllConnections();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  server = null;
};
const startServer = async () => {
  server = await createLabServer({ root: join(root, 'data') });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(5190, '127.0.0.1', resolve); });
};
const getEntry = async id => {
  const response = await fetch(`${api}/entries/${id}`);
  assert.equal(response.status, 200);
  return response.json();
};
try {
  await startServer();
  let output = '';
  vite = spawn('pnpm', ['--filter', '@chess-board-link/web-test', 'exec', 'vite', '--config', 'vite.multimodal.config.ts'], {
    cwd: project, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Vite readiness timed out: ${output}`)), 20000);
    const capture = data => {
      output = (output + data).slice(-4000);
      if (/http:\/\/127\.0\.0\.1:5180\//.test(output)) { clearTimeout(timer); resolve(); }
    };
    vite.stdout.on('data', capture); vite.stderr.on('data', capture);
    vite.once('error', error => { clearTimeout(timer); reject(error); });
    vite.once('exit', code => { clearTimeout(timer); reject(new Error(`Vite exited ${code}: ${output}`)); });
  });
  context = await chromium.launchPersistentContext(join(root, 'browser'), {
    channel: 'chrome', headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], permissions: ['camera'],
  });
  context.setDefaultTimeout(15000);
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:5180/multimodal.html');
  const healthResponse = page.waitForResponse(response => response.url().endsWith('/health') && response.status() === 200);
  await page.getByRole('button', { name: 'Check backend / FFmpeg / Whisper / model', exact: true }).click();
  await healthResponse;
  const health = await (await fetch(`${api}/health`)).json();
  assert.equal(health.backend, 'ready');
  assert.ok(health.ffmpeg.available && health.whisper.available && health.model.available, JSON.stringify(health));
  await page.getByLabel('Move / observation label').fill('Synthetic e2e4 / undo analysis');
  const created = page.waitForResponse(response => response.url().endsWith('/entries') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Create entry', exact: true }).click();
  const entry = await (await created).json();
  await page.getByRole('heading', { name: `Backend-retained entry: ${entry.label}`, exact: true }).waitFor();
  await page.getByRole('button', { name: 'List browser-offered devices', exact: true }).click();
  const camera = page.locator('label').filter({ hasText: /^Camera/ }).locator('select');
  await camera.locator('option').nth(1).waitFor({ state: 'attached' });
  assert.match(await camera.locator('option').nth(1).innerText(), /fake/i, 'refuse any non-synthetic camera');
  await camera.selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Start camera preview', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
  await page.getByLabel('Change threshold (0–1)').fill('0.001');
  await page.getByLabel('Minimum sampling gap (ms)').fill('100');
  await page.getByRole('button', { name: 'Start motion / retain baseline', exact: true }).click();
  await page.getByText('motion / baseline', { exact: true }).first().waitFor();
  await page.getByText('motion / change', { exact: true }).first().waitFor();
  await page.getByRole('button', { name: 'Stop camera', exact: true }).click();
  await page.getByRole('heading', { name: 'Local artifacts awaiting complete backend save', exact: true }).waitFor({ state: 'hidden' });
  const image = page.getByAltText('Retained motion snapshot').first();
  await image.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.querySelectorAll('img')].some(image => image.naturalWidth > 0));
  await page.locator('input[type="file"][accept="audio/*"]').setInputFiles({ name: 'synthetic-en.wav', mimeType: 'audio/wav', buffer: audio });
  const transcribe = page.getByRole('button', { name: 'Transcribe retained audio on backend', exact: true }).first();
  await transcribe.waitFor();
  await page.getByLabel('Transcription language').selectOption('en');
  const completed = page.waitForResponse(response => response.url().endsWith('/transcriptions'), { timeout: 150000 });
  await transcribe.click();
  const transcriptionResponse = await completed;
  const transcript = await transcriptionResponse.json();
  assert.equal(transcriptionResponse.status(), 201, JSON.stringify(transcript));
  assert.match(transcript.text, /move/i); assert.match(transcript.text, /return/i);
  assert.equal(transcript.timing.capturedAt, null);
  assert.ok(transcript.segments.length > 0);
  const originalAudio = await fetch(`${api}/entries/${entry.id}/assets/${transcript.assetId}`);
  assert.deepEqual(Buffer.from(await originalAudio.arrayBuffer()), audio);
  const recording = { format: 'chess-board-recording', version: 1, runId: 'synthetic-api', startedAt: '2026-01-01T00:00:00.000Z',
    coverage: ['Synthetic API observations, not physical radio capture'], events: ['sent', 'received'].map((direction, index) => ({
      source: 'adapter', runId: 'synthetic-api', sessionId: 'synthetic-board', realm: 'synthetic-test', seq: index + 1,
      timestamp: `2026-01-01T00:00:0${index + 1}.000Z`, kind: 'io', phase: direction === 'sent' ? 'attempt' : 'observed',
      operation: direction === 'sent' ? 'write' : 'notification', direction, bytes: [direction === 'sent' ? 33 : 34],
    })) };
  const recordingBytes = Buffer.from(JSON.stringify(recording, null, 2));
  const bluetoothInput = page.locator('input[type="file"][accept=".json,application/json"]');
  await bluetoothInput.setInputFiles({ name: 'synthetic-recording.json', mimeType: 'application/json', buffer: recordingBytes });
  await page.getByText('bluetooth / recording-observation', { exact: true }).first().waitFor();
  const hciTime = String(0x00dcddb30f2f8000n + 1700000000000001n);
  const filteredBytes = Buffer.from(JSON.stringify([{ handle: 7, epoch: 2, direction: 'host_to_board', snoop_timestamp: hciTime,
    record_index: 10, after_prior_file: true, ATT_opcode: 18, attribute_handle: 16, value: '990c1c' }], null, 2)
    .replace(/"snoop_timestamp": "(\d+)"/, '"snoop_timestamp": $1'));
  await bluetoothInput.setInputFiles({ name: 'synthetic-filtered-uart.json', mimeType: 'application/json', buffer: filteredBytes });
  await page.getByText('bluetooth / filtered-uart', { exact: true }).first().waitFor();
  const opaque = Buffer.from('Synthetic opaque phone log. No HCI decoding claimed.');
  await page.locator('input[type="file"]:not([accept])').setInputFiles({ name: 'synthetic-phone.log', mimeType: 'text/plain', buffer: opaque });
  await page.getByRole('heading', { name: 'Local artifacts awaiting complete backend save', exact: true }).waitFor({ state: 'hidden' });
  const saved = await getEntry(entry.id);
  const ble = saved.events.filter(event => event.kind === 'recording-observation');
  assert.deepEqual(ble.map(event => event.details.observation), recording.events);
  const filtered = saved.events.find(event => event.kind === 'filtered-uart');
  assert.equal(filtered.details.frame.snoop_timestamp, hciTime);
  assert.equal(filtered.details.clockCorrectionApplied, false);
  for (const [parser, original] of [['chess-board-recording-v1', recordingBytes], ['chessup-filtered-uart-v1', filteredBytes]]) {
    const asset = saved.assets.find(asset => asset.parser === parser);
    const response = await fetch(`${api}/entries/${entry.id}/assets/${asset.id}`);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), original, 'browser must not canonicalize original JSON');
  }
  const capturedAudio = saved.assets.find(asset => asset.id === transcript.assetId);
  assert.equal(capturedAudio.capturedAt, null); assert.equal(capturedAudio.clockDomain, 'unknown-import');
  const motion = saved.events.filter(event => event.source === 'motion' && ['baseline', 'change'].includes(event.kind));
  assert.ok(motion.length >= 2 && motion.every(event => event.occurredAt && event.receivedAt && event.relativeMs >= 0));
  const speech = saved.events.find(event => event.source === 'transcript');
  assert.equal(speech.occurredAt, null); assert.equal('relativeMs' in speech, false);
  const opaqueAsset = saved.assets.find(asset => asset.sha256 === createHash('sha256').update(opaque).digest('hex'));
  assert.ok(opaqueAsset); assert.equal(opaqueAsset.parser, 'unsupported');
  await page.reload();
  await page.getByRole('button', { name: 'Load entries', exact: true }).click();
  await page.getByLabel('Current entry').selectOption(entry.id);
  await page.getByRole('heading', { name: 'Backend transcript (annotation, not move proof)', exact: true }).waitFor();
  assert.ok((await page.locator('main').innerText()).includes(transcript.text));
  await page.screenshot({ path: join(root, 'synthetic-entry.png'), fullPage: true });
  await closeServer();
  await startServer();
  assert.deepEqual(await getEntry(entry.id), saved, 'durable reopening preserves originals, timestamps and events');
  const result = { status: 'passed', coverage: 'real UI + API + FFmpeg/Whisper + durable reopen; synthetic video/audio/log fixtures, no physical AV or phone probe',
    entryId: entry.id, assets: saved.assets.length, events: saved.events.length, motionObservations: motion.length,
    transcript: transcript.text, transcriptionDurationMs: transcript.durationMs, root };
  await writeFile(join(root, 'result.json'), JSON.stringify(result, null, 2), { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify(result));
} finally {
  await context?.close();
  if (vite?.pid) { try { process.kill(-vite.pid, 'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') throw error; } }
  await closeServer();
}
