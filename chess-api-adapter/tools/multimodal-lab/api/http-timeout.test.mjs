import test from 'node:test';
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { createLabServer } from './server.mjs';

test('stalled chunked upload returns exact 408 without changing entry', async t => {
  const root = await mkdtemp(new URL('./.test-data-', import.meta.url));
  const server = await createLabServer({ root });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/multimodal`;
  const entry = await fetch(base + '/entries', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ label: 'timeout' }) }).then(r => r.json());
  const path = `/entries/${entry.id}`;
  const before = await fetch(base + path).then(r => r.json());
  const result = await new Promise((resolve, reject) => {
    const req = httpRequest(base + path + '/assets?kind=phone-log', { method: 'POST',
      headers: { 'content-type': 'application/octet-stream', 'transfer-encoding': 'chunked' } }, res => {
      req.end();
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(Buffer.concat(chunks)) }));
    });
    req.on('error', reject);
    req.write('partial'); // Deliberately never finishes until the server returns its timeout.
  });
  assert.deepEqual(result, { status: 408, data: { error: 'Body timed out' } });
  assert.deepEqual(await fetch(base + path).then(r => r.json()), before);
});
