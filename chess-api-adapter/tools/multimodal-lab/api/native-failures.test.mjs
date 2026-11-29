import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, open } from 'node:fs/promises';
import { join } from 'node:path';
import { createLabServer } from './server.mjs';

async function setup(t, runner) {
  const root = await mkdtemp(new URL('./.test-data-', import.meta.url));
  const model = join(root, 'model');
  await writeFile(model, 'synthetic');
  const server = await createLabServer({ root, runner, config: { model, ffmpeg: 'fake-ffmpeg', whisper: 'fake-whisper', adb: 'fake-adb' } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/multimodal`;
  const request = async (path, value, headers = { 'content-type': 'application/json' }) => {
    const res = await fetch(base + path, { method: value === undefined ? 'GET' : 'POST', headers,
      body: value === undefined ? undefined : Buffer.isBuffer(value) ? value : JSON.stringify(value) });
    return { status: res.status, data: await res.json() };
  };
  const entry = (await request('/entries', { label: 'synthetic failures' })).data;
  return { request, path: `/entries/${entry.id}` };
}

for (const mode of ['timeout', 'failure', 'malformed', 'oversized']) {
  test(`native ${mode} does not mutate assets/events or fabricate text`, async t => {
    const calls = [];
    const runner = async (bin, args, options) => {
      calls.push({ bin, args, options });
      if (args.includes('-ar') && ['timeout', 'failure'].includes(mode)) {
        const error = new Error('private child stderr must not leak');
        if (mode === 'timeout') error.killed = true;
        throw error;
      }
      if (args.includes('-ar')) {
        await writeFile(args.at(-1), 'synthetic WAV');
        if (mode === 'oversized') {
          const file = await open(args.at(-1), 'r+');
          try { await file.truncate(20971520); } finally { await file.close(); }
        }
      }
      if (args.includes('-of')) await writeFile(args.at(-1) + '.json', '{bad');
      return 'available';
    };
    const { request, path } = await setup(t, runner);
    const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE')]);
    const asset = await request(path + '/assets?kind=audio', wav, { 'content-type': 'audio/wav' });
    const before = await request(path);
    const result = await request(path + '/transcriptions', { assetId: asset.data.id, language: 'auto' });
    assert.deepEqual(result, { status: mode === 'oversized' ? 413 : 502, data: { error: mode === 'timeout' ? 'Process timed out' : mode === 'malformed' ? 'Invalid native transcript' : mode === 'oversized' ? 'Decoded audio too large' : 'Process failed' } });
    assert.deepEqual(await request(path), before);
    assert.equal(calls.find(call => call.args.includes('-ar')).options.timeout, 60000);
    assert.equal(calls.find(call => call.args.includes('-ar')).options.maxBuffer, 1048576);
  });
}

test('untrusted ADB serials cannot become child argv; no implicit device selection', async t => {
  const calls = [];
  const { request } = await setup(t, async (bin, args) => {
    calls.push(args);
    return 'List of devices attached\n-s;evil\tdevice\n';
  });
  const result = await request('/diagnostics/phone', {});
  assert.equal(result.status, 200);
  assert.equal(result.data.available, false);
  assert.equal(result.data.error, 'Invalid ADB device response');
  assert.deepEqual(calls, [['devices']]);
});

test('concurrent transcription is explicitly bounded instead of racing state', async t => {
  let release;
  let started;
  const gate = new Promise(resolve => { release = resolve; });
  const observed = new Promise(resolve => { started = resolve; });
  const { request, path } = await setup(t, async (bin, args) => {
    if (args.includes('-ar')) { started(); await gate; throw new Error('synthetic failure'); }
    return 'available';
  });
  const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE')]);
  const asset = await request(path + '/assets?kind=audio', wav, { 'content-type': 'audio/wav' });
  const input = { assetId: asset.data.id, language: 'en' };
  const pending = request(path + '/transcriptions', input);
  await observed;
  assert.deepEqual(await request(path + '/transcriptions', input), { status: 429, data: { error: 'Transcription busy' } });
  release();
  assert.equal((await pending).status, 502);
  assert.equal((await request(path)).data.events.length, 1);
});
