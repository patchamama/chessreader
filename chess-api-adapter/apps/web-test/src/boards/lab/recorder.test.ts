import { expect, it } from 'vitest';
import { BaseBoardAdapter, MockAdapter, type BoardAdapterEvents } from 'chess-board-link';
import { BoardConnections } from '../boardConnections.js';
import { LabRecorder } from './recorder.js';
import { inspectSquare, runLabCommand } from './commands.js';

class Board extends BaseBoardAdapter {
  readonly id = 'chessup'; readonly name = 'Fixture'; readonly transportType = 'bluetooth' as const;
  writes: unknown[] = [];
  failRemoval = false;
  async connect() { this.setStatus('connecting'); this.reportIo('sent', new Uint8Array([100])); this.setStatus('connected'); }
  async disconnect() { if (this.failRemoval) throw new Error('busy'); this.reportIo('sent', new Uint8Array([33])); this.setStatus('disconnected'); }
  async setLeds(leds: unknown[]) { this.writes.push(leds); }
  deliver<K extends keyof BoardAdapterEvents>(kind: K, value: BoardAdapterEvents[K]) { this.emit(kind, value); }
}

it('records once before connect, clones complete payloads/state, keeps inactive and removed lifetimes', async () => {
  const recorder = new LabRecorder(); const board = new Board(); const connections = new BoardConnections();
  const session = recorder.attach(board);
  expect(recorder.attach(board)).toBe(session);
  await connections.connect(board);
  const other = new Board(); recorder.attach(other); // another tab does not unsubscribe the first
  const bytes = new Uint8Array(256).map((_, i) => i);
  board.deliver('io', { direction: 'received', bytes }); bytes.fill(0);
  const state = board.getState(); state[0] = 'K';
  board.deliver('boardState', state); state[0] = null;
  for (let i = 0; i < 150; i++) board.deliver('io', { direction: 'sent', bytes: new Uint8Array([33]), operationId: `write-${i}` });
  board.deliver('writeOutcome', { operationId: 'write-149', phase: 'rejected', error: new Error('poll failed') });
  board.failRemoval = true;
  await expect(connections.remove(board)).rejects.toThrow('busy');
  board.deliver('error', new Error('still attached'));
  board.failRemoval = false;
  await connections.remove(board); recorder.detach(board);
  const count = recorder.snapshot().events.length;
  board.deliver('io', { direction: 'received', bytes: new Uint8Array([99]) });
  expect(recorder.snapshot().events).toHaveLength(count);
  const exported = JSON.parse(recorder.export());
  expect(exported.events.find((event: { bytes?: number[] }) => event.bytes?.length === 256).bytes).toEqual(Array.from({ length: 256 }, (_, i) => i));
  expect(exported.events.find((event: { operation: string }) => event.operation === 'boardState').details.state[0]).toBe('K');
  expect(exported.events.filter((event: { operation: string }) => event.operation === 'write')).toHaveLength(153);
  expect(exported.events.some((event: { details?: { message?: string } }) => event.details?.message === 'still attached')).toBe(true);
  const outcome = exported.events.find((event: { phase: string }) => event.phase === 'rejected');
  expect(outcome.operationId).toBe(`${session}:write-149`);
  expect(exported.events.map((event: { seq: number }) => event.seq)).toEqual(exported.events.map((_: unknown, i: number) => i + 1));
  expect(recorder.attach(new Board())).not.toBe(session);
});

it('archives runs explicitly without loss, exports confirmations and declares outcome gaps', () => {
  const recorder = new LabRecorder(); const board = new Board();
  const session = recorder.attach(board);
  recorder.confirm(session, 'e4 lights', 'e4 dark', 'incorrect');
  const original = recorder.snapshot();
  recorder.newRun();
  expect(recorder.runs()).toHaveLength(2);
  expect(JSON.parse(recorder.export(original.runId))).toEqual(original);
  expect(original.events.at(-1)).toMatchObject({ source: 'human', kind: 'confirmation', details: { expected: 'e4 lights', observed: 'e4 dark', verdict: 'incorrect' } });
  expect(recorder.snapshot().runId).not.toBe(original.runId);
  expect(recorder.snapshot().events[0]).toMatchObject({ sessionId: session, kind: 'snapshot' });
  const generic = Object.assign(new Board(), { id: 'other' }); recorder.attach(generic);
  expect(recorder.snapshot().coverage.join(' ')).toContain('other');
  expect(recorder.snapshot().coverage.join(' ')).toContain('no write outcome telemetry');
});

it('validates all lab parameters before writes, state changes or recording counters', async () => {
  const recorder = new LabRecorder(); const board = new Board(); recorder.attach(board);
  await board.connect(); const before = [...board.getState()];
  const count = recorder.snapshot().events.length;
  for (const command of [{ type: 'leds', value: '' }, { type: 'leds', value: 'a1 z9' }, { type: 'highlight', value: 'e2e9' }, { type: 'highlight', value: 'e2e4xx' }, { type: 'raw', value: '21' }]) {
    await expect(runLabCommand(recorder, board, command)).rejects.toThrow();
  }
  for (const square of ['a0', 'x1', '', 'a1 a2']) expect(() => inspectSquare(recorder, board, square)).toThrow();
  for (const verdict of ['wrong', '']) expect(() => recorder.confirm(recorder.attach(board), 'a', 'b', verdict)).toThrow();
  expect(() => recorder.confirm(recorder.attach(board), '', 'b', 'correct')).toThrow();
  expect(() => recorder.confirm('missing', 'a', 'b', 'correct')).toThrow();
  expect(recorder.snapshot().events).toHaveLength(count);
  expect(board.writes).toEqual([]); expect(board.getState()).toEqual(before); expect(board.status).toBe('connected');
  expect(inspectSquare(recorder, board, 'A8')).toBe(null);
  await runLabCommand(recorder, board, { type: 'leds', value: 'A1, e4 a1' });
  await runLabCommand(recorder, board, { type: 'highlight', value: 'e2e4' });
  await runLabCommand(recorder, board, { type: 'clear' });
  expect(board.writes).toHaveLength(3);
  expect(recorder.snapshot().events.find(event => event.operation === 'setLeds' && event.phase === 'attempt')).toMatchObject({ details: { parameters: { squares: 'a1, e4 a1' } } });
  expect(board.writes[0]).toEqual([{ square: 'a1', on: true }, { square: 'e4', on: true }]);
  await board.disconnect(); const disconnectedCount = recorder.snapshot().events.length;
  await expect(runLabCommand(recorder, board, { type: 'clear' })).rejects.toThrow('Connect');
  expect(recorder.snapshot().events).toHaveLength(disconnectedCount);
  expect(board.writes).toHaveLength(3);
  expect(board.getState()).toEqual(before);
});

it('rejects unsupported LED capability without writes, state or counter changes', async () => {
  const recorder = new LabRecorder(); const board = new MockAdapter(); await board.connect(); recorder.attach(board);
  const count = recorder.snapshot().events.length; const state = [...board.getState()];
  for (const type of ['leds', 'highlight', 'clear']) {
    await expect(runLabCommand(recorder, board, { type, value: type === 'leds' ? 'a1' : 'e2e4' })).rejects.toThrow('no LED support');
  }
  expect(recorder.snapshot().events).toHaveLength(count); expect(board.getState()).toEqual(state);
  expect(board.status).toBe('connected'); await board.disconnect();
});

it('records API rejections without claiming firmware acceptance or changing game state', async () => {
  const recorder = new LabRecorder(); const board = new Board(); recorder.attach(board); await board.connect();
  board.setLeds = async () => { throw new Error('write unavailable'); };
  await expect(runLabCommand(recorder, board, { type: 'clear' })).rejects.toThrow('write unavailable');
  expect(recorder.snapshot().events.slice(-2).map(event => event.phase)).toEqual(['attempt', 'rejected']);
});
