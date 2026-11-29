import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, symlink, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { request as httpRequest } from 'node:http';
import { createLabServer } from './server.mjs';

const prefix = '/api/multimodal';
async function fixture(t, options = {}) {
  // All generated test data stays under the authorized API surface.
  const root = await mkdtemp(new URL('./.test-data-', import.meta.url));
  options.config = { model: join(root, 'missing-model.bin'), ...options.config };
  if (options.config.model === 'MODEL_PLACEHOLDER') options.config.model = join(root, 'model.bin');
  const server = await createLabServer({ root, ...options });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(path, body, method = body === undefined ? 'GET' : 'POST', headers = {}) {
    if (headers.host) {
      return await new Promise((resolve, reject) => {
        const req = httpRequest(base + prefix + path, { method, headers }, res => {
          const chunks = [];
          res.on('data', chunk => chunks.push(chunk));
          res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(Buffer.concat(chunks)) }));
        });
        req.on('error', reject);
        req.end(JSON.stringify(body));
      });
    }
    const response = await fetch(base + prefix + path, {
      method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      ...(body === undefined ? {} : { body: typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body) }),
    });
    const data = !response.headers.has('content-disposition') && response.headers.get('content-type')?.startsWith('application/json')
      ? await response.json() : Buffer.from(await response.arrayBuffer());
    return { status: response.status, data };
  }
  const created = await request('/entries', { label: 'e4 / observation' });
  assert.equal(created.status, 201);
  return { root, server, request, entry: created.data };
}
const event = (n = 0) => ({ source: 'motion', kind: 'change', occurredAt: null,
  clockDomain: 'camera-monotonic', relativeMs: n, uncertaintyMs: null, details: { difference: n } });
const recording = () => ({ format: 'chess-board-recording', version: 1, runId: 'run',
  startedAt: '2026-01-01T00:00:00.000Z', coverage: ['API only; not firmware acceptance'],
  events: [{ source: 'adapter', runId: 'run', sessionId: 'session', realm: 'app', seq: 1,
    timestamp: '2026-01-01T00:00:01.000Z', kind: 'io', phase: 'attempt', operation: 'write',
    direction: 'sent', bytes: [33] }] });

test('HTTP durable entries, concurrent events and exact immutable originals', async t => {
  const { root, request, entry, server } = await fixture(t);
  assert.match(entry.id, /^[0-9a-f-]{36}$/);
  assert.deepEqual((await request('/entries')).data.entries, [{ id: entry.id, label: entry.label, createdAt: entry.createdAt }]);
  const path = `/entries/${entry.id}`;
  const results = await Promise.all(Array.from({ length: 20 }, async (_, i) => {
    const [write, read] = await Promise.all([request(path + '/events', event(i)), request(path)]);
    assert.equal(read.status, 200);
    assert.ok(read.data.events.every(e => e.id && e.receivedAt));
    return write;
  }));
  assert.ok(results.every(r => r.status === 201));
  assert.equal(new Set(results.map(r => r.data.id)).size, 20);
  const bytes = Buffer.from('private log\0original');
  const upload = await request(path + '/assets?kind=phone-log', bytes, 'POST', { 'content-type': 'application/octet-stream', 'x-original-name': '../../not-a-path' });
  assert.equal(upload.status, 201);
  assert.equal(upload.data.capturedAt, null);
  assert.equal(upload.data.clockDomain, 'unknown');
  assert.equal(upload.data.parser, 'unsupported');
  assert.equal(upload.data.originalName, '../../not-a-path');
  assert.deepEqual((await request(path + '/assets/' + upload.data.id)).data, bytes);
  const before = (await request(path)).data;
  assert.equal(before.events.length, 21);
  assert.equal(before.events[0].occurredAt, null);
  assert.ok(before.events.every(e => e.receivedAt));
  const reopened = await createLabServer({ root });
  await new Promise(resolve => reopened.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => reopened.close(resolve)));
  const restored = await fetch(`http://127.0.0.1:${reopened.address().port}${prefix}${path}`).then(r => r.json());
  assert.deepEqual(restored, before);
});

test('public rejected inputs leave entry, artifacts and events unchanged', async t => {
  const { request, entry } = await fixture(t, { maxUpload: 1024 });
  const path = `/entries/${entry.id}`;
  const before = await request(path);
  const rejects = [
    [path + '/events', { ...event(), source: 'shell' }, {}, 400, 'Invalid event source'],
    [path + '/events', { ...event(), occurredAt: 'yesterday' }, {}, 400, 'Invalid occurredAt'],
    [path + '/events', { ...event(), occurredAt: '2026-02-31T00:00:00Z' }, {}, 400, 'Invalid occurredAt'],
    [path + '/events', { ...event(), occurredAt: '2026-01-01T24:00:00Z' }, {}, 400, 'Invalid occurredAt'],
    [path + '/events', { ...event(), relativeMs: -1 }, {}, 400, 'Invalid relativeMs'],
    [path + '/events', { ...event(), details: [] }, {}, 400, 'Invalid details'],
    [path + '/assets?kind=audio', 'bad', { 'content-type': 'text/html' }, 415, 'Unsupported media type'],
    [path + '/assets?kind=phone-log', Buffer.alloc(1025), { 'content-type': 'application/octet-stream' }, 413, 'Body too large'],
    [path + '/assets?kind=motion&capturedAt=no', 'x', { 'content-type': 'image/jpeg' }, 400, 'Invalid capturedAt'],
    [path + '/assets?kind=motion', 'not an image', { 'content-type': 'image/jpeg' }, 400, 'Media signature does not match MIME'],
    [path + '/events', event(), { origin: 'https://attacker.example' }, 403, 'Origin not allowed'],
    [path + '/events', event(), { host: 'attacker.example' }, 403, 'Host not allowed'],
    [path + '/events', event(), { 'sec-fetch-site': 'cross-site' }, 403, 'Cross-site request denied'],
    [path + '/events', '{}', { 'content-type': 'text/plain' }, 415, 'Expected application/json'],
    [path + '/bluetooth', { ...recording(), events: [{ ...recording().events[0], bytes: [256] }] }, {}, 400, 'Invalid recording event'],
    [path + '/transcriptions', { assetId: '../bad', language: 'es' }, {}, 400, 'Invalid asset ID'],
    [path + '/transcriptions', { assetId: entry.id, language: 'sh' }, {}, 400, 'Invalid language'],
    [path + '/transcriptions', { assetId: entry.id, language: 'es', executable: 'evil' }, {}, 400, 'Unexpected input fields'],
    [path + '/assets?kind=phone-log&path=bad', 'x', { 'content-type': 'text/plain' }, 400, 'Unexpected query parameters'],
    [path + '/assets?kind=phone-log&kind=audio', 'x', { 'content-type': 'text/plain' }, 400, 'Unexpected query parameters'],
    [path + '/events', '{bad json', {}, 400, 'Invalid JSON'],
  ];
  for (const [route, body, headers, status, error] of rejects) {
    assert.deepEqual(await request(route, body, 'POST', headers), { status, data: { error } }, route);
    assert.deepEqual(await request(path), before, route + ' mutated entry');
  }
  assert.deepEqual(await request('/entries/not-id'), { status: 400, data: { error: 'Invalid entry ID' } });
  assert.deepEqual(await request('/entries/00000000-0000-4000-8000-000000000000'), { status: 404, data: { error: 'Entry not found' } });
});

test('recording v1 preserves complete import, dates, direction, bytes and coverage', async t => {
  const { request, entry } = await fixture(t);
  const original = recording();
  const path = `/entries/${entry.id}`;
  const originalBytes = JSON.stringify(original, null, 2) + '\n';
  const result = await request(path + '/bluetooth', originalBytes);
  assert.equal(result.status, 201);
  assert.equal(result.data.imported, 1);
  const importedBytes = (await request(path + '/assets/' + result.data.asset.id)).data;
  assert.equal(importedBytes.toString(), originalBytes);
  assert.deepEqual(JSON.parse(importedBytes.toString()), original);
  const saved = (await request(path)).data;
  assert.equal(saved.events.length, 1);
  assert.equal(saved.events[0].occurredAt, original.events[0].timestamp);
  assert.equal(saved.events[0].clockDomain, 'recording:run');
  assert.deepEqual(saved.events[0].details.observation, original.events[0]);
  assert.deepEqual(saved.events[0].details.coverage, original.coverage);
});

test('symlinked data roots and entry journals are refused', async t => {
  const base = await mkdtemp(new URL('./.test-data-', import.meta.url));
  await mkdir(join(base, 'real'));
  await symlink(join(base, 'real'), join(base, 'linked'));
  await assert.rejects(createLabServer({ root: join(base, 'linked') }), /Symlink/);
  const { root, request, entry } = await fixture(t);
  const target = join(root, 'untouched');
  await writeFile(target, 'private');
  // A forged ID with a symlink must not be read or appended.
  const id = '00000000-0000-4000-8000-000000000000';
  await symlink(target, join(root, id + '.jsonl'));
  assert.deepEqual(await request('/entries/' + id), { status: 400, data: { error: 'Unsafe storage path' } });
  assert.equal(await readFile(target, 'utf8'), 'private');
});

test('phone diagnostics use only allowlisted argv and retain explicit observations', async t => {
  const calls = [];
  const runner = async (bin, args, options) => {
    calls.push({ bin, args, options });
    if (args[0] === 'devices') return 'List of devices attached\ngalaxy-1\tdevice\nlocked\tunauthorized\n';
    if (args.at(-1) === 'ro.product.model') return 'Galaxy A70\n';
    if (args.at(-1) === 'ro.build.version.sdk') return '30\n';
    return '2026-01-01T12:00:00+0000\n';
  };
  const { request, entry } = await fixture(t, { runner, config: { adb: '/trusted/adb' } });
  const result = await request('/diagnostics/phone', { entryId: entry.id });
  assert.equal(result.status, 200);
  assert.equal(result.data.available, true);
  assert.deepEqual(result.data.devices, [{ serial: 'galaxy-1', state: 'device', model: 'Galaxy A70', androidApi: '30', clock: '2026-01-01T12:00:00+0000' }, { serial: 'locked', state: 'unauthorized' }]);
  assert.deepEqual(calls.map(c => [c.bin, c.args]), [
    ['/trusted/adb', ['devices']],
    ['/trusted/adb', ['-s', 'galaxy-1', 'shell', 'getprop', 'ro.product.model']],
    ['/trusted/adb', ['-s', 'galaxy-1', 'shell', 'getprop', 'ro.build.version.sdk']],
    ['/trusted/adb', ['-s', 'galaxy-1', 'shell', 'date', '+%Y-%m-%dT%H:%M:%S%z']],
  ]);
  assert.ok(calls.every(c => c.options.timeout === 5000 && c.options.maxBuffer === 1048576));
  assert.equal((await request(`/entries/${entry.id}`)).data.events.length, 1);
  assert.equal((await request('/diagnostics/phone', { command: 'logcat' })).status, 400);
});

test('native transcription converts audio and persists native JSON plus normalized offsets', async t => {
  const calls = [];
  const runner = async (bin, args, options) => {
    calls.push({ bin, args, options });
    if (args.includes('-ar')) await writeFile(args.at(-1), 'synthetic WAV');
    if (args.includes('-of')) {
      await writeFile(args[args.indexOf('-of') + 1] + '.json', JSON.stringify({ transcription: [
        { offsets: { from: 0, to: 1200 }, text: ' Hola mundo ' },
      ] }));
    }
    return 'version';
  };
  const { root, request, entry } = await fixture(t, { runner, config: { ffmpeg: '/trusted/ffmpeg', whisper: '/trusted/whisper', model: 'MODEL_PLACEHOLDER' } });
  await writeFile(join(root, 'model.bin'), 'model');
  // Server config is trusted and may be injected as a function of the test root.
  const path = `/entries/${entry.id}`;
  const audio = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE'), Buffer.alloc(32)]);
  const asset = await request(path + '/assets?kind=audio&capturedAt=2026-01-01T00%3A00%3A00.000Z&clockDomain=owner', audio, 'POST', { 'content-type': 'audio/wav' });
  assert.equal(asset.status, 201);
  const result = await request(path + '/transcriptions', { assetId: asset.data.id, language: 'es' });
  assert.equal(result.status, 201);
  assert.equal(result.data.text, 'Hola mundo');
  assert.deepEqual(result.data.segments, [{ startMs: 0, endMs: 1200, text: 'Hola mundo' }]);
  const conversion = calls.find(c => c.args.includes('-ar'));
  assert.equal(conversion.bin, '/trusted/ffmpeg');
  assert.deepEqual(conversion.args, ['-nostdin', '-v', 'error', '-protocol_whitelist', 'pipe', '-f', 'wav', '-i', 'pipe:0', '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', '-fs', '20971520', join(root, 'jobs', result.data.jobId, 'audio.wav')]);
  assert.deepEqual(conversion.options.input, audio);
  const whisper = calls.find(c => c.args.includes('-of'));
  assert.deepEqual(whisper.args, ['-m', join(root, 'model.bin'), '-f', join(root, 'jobs', result.data.jobId, 'audio.wav'), '-l', 'es', '-oj', '-of', join(root, 'jobs', result.data.jobId, 'transcript')]);
  assert.equal(whisper.options.timeout, 120000);
  const saved = (await request(path)).data;
  assert.equal(saved.assets.length, 2);
  const transcriptEvent = saved.events.at(-1);
  assert.equal(transcriptEvent.source, 'transcript');
  assert.equal(transcriptEvent.occurredAt, asset.data.capturedAt);
  assert.equal(transcriptEvent.clockDomain, 'owner');
  assert.equal('relativeMs' in transcriptEvent, false, 'audio-relative zero must not masquerade as owner-clock time');
  assert.equal(transcriptEvent.details.segments[0].startMs, 0);
  assert.deepEqual(JSON.parse((await request(path + '/assets/' + result.data.originalAssetId)).data.toString()).transcription[0].offsets, { from: 0, to: 1200 });
});

test('missing native tools and child failure are explicit and never invent transcripts', async t => {
  const runner = async () => { const error = new Error('unavailable'); error.code = 'ENOENT'; throw error; };
  const { request, entry } = await fixture(t, { runner });
  const health = await request('/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.backend, 'ready');
  assert.equal(health.data.ffmpeg.available, false);
  assert.equal(health.data.whisper.available, false);
  assert.equal(health.data.model.available, false);
  const phone = await request('/diagnostics/phone', {});
  assert.equal(phone.data.available, false);
  assert.deepEqual(phone.data.devices, []);
  const path = `/entries/${entry.id}`;
  const audio = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE')]);
  const asset = (await request(path + '/assets?kind=audio', audio, 'POST', { 'content-type': 'audio/wav' })).data;
  const before = await request(path);
  const result = await request(path + '/transcriptions', { assetId: asset.id, language: 'auto' });
  assert.deepEqual(result, { status: 503, data: { error: 'Native transcription unavailable' } });
  assert.deepEqual(await request(path), before);
});
