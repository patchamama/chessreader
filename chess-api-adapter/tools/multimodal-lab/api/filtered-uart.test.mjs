import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { createLabServer } from './server.mjs';

const epoch = 0x00dcddb30f2f8000n;
const timestamp = epoch + 1700000000000001n; // Synthetic; not copied from a private capture.
const frames = () => [
  { handle: 7, epoch: 2, direction: 'host_to_board', snoop_timestamp: String(timestamp), record_index: 10, after_prior_file: true, ATT_opcode: 18, attribute_handle: 16, value: '990c1c' },
  { handle: 7, epoch: 2, direction: 'board_to_host', snoop_timestamp: String(timestamp + 1005n), record_index: 11, after_prior_file: true, ATT_opcode: 27, attribute_handle: 18, value: '22' },
];
const raw = value => JSON.stringify(value, null, 2).replace(/"snoop_timestamp": "(\d+)"/g, '"snoop_timestamp": $1');

test('filtered UART imports preserve exact big timestamps, original bytes, directions and uncorrected clock', async t => {
  const root = await mkdtemp(new URL('./.test-data-filtered-', import.meta.url));
  const server = await createLabServer({ root });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/multimodal`;
  const post = (path, text) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: text });
  const created = await post('/entries', JSON.stringify({ label: 'Synthetic filtered UART observation' }));
  assert.equal(created.status, 201);
  const entry = await created.json();
  const path = `/entries/${entry.id}`;
  const original = raw(frames());
  const imported = await post(path + '/bluetooth', original);
  assert.equal(imported.status, 201);
  const receipt = await imported.json();
  assert.equal(receipt.imported, 2);
  assert.equal(receipt.asset.parser, 'chessup-filtered-uart-v1');
  const download = await fetch(base + path + '/assets/' + receipt.asset.id);
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), Buffer.from(original));
  const saved = await (await fetch(base + path)).json();
  assert.equal(saved.assets.length, 1); assert.equal(saved.events.length, 2);
  assert.deepEqual(saved.events.map(event => event.details.direction), ['sent', 'received']);
  assert.deepEqual(saved.events.map(event => event.details.bytes), [[153, 12, 28], [34]]);
  assert.equal(saved.events[0].details.frame.snoop_timestamp, String(timestamp));
  assert.equal(saved.events[1].details.frame.snoop_timestamp, String(timestamp + 1005n));
  assert.equal(saved.events[0].occurredAt, '2023-11-14T22:13:20.000Z');
  assert.equal(saved.events[1].occurredAt, '2023-11-14T22:13:20.001Z');
  assert.ok(saved.events.every(event => event.clockDomain.startsWith('hci-uncorrected:') && event.details.clockCorrectionApplied === false && event.receivedAt));
  for (const [invalid, error] of [
    [[{ ...frames()[0], value: '9' }], 'Invalid filtered UART frame'],
    [[{ ...frames()[0], direction: 'guessed' }], 'Invalid filtered UART frame'],
    [[{ ...frames()[0], snoop_timestamp: '18446744073709551616' }], 'Invalid filtered UART timestamp'],
    [[frames()[0], { ...frames()[1], record_index: 10 }], 'Invalid filtered UART frame'],
  ]) {
    const response = await post(path + '/bluetooth', raw(invalid));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error });
    assert.deepEqual(await (await fetch(base + path)).json(), saved, 'rejected filtered log must leave assets/events unchanged');
  }
});
