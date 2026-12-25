import { afterEach, expect, it, vi } from 'vitest';
import { ChessUpAdapter } from './ChessUpAdapter.js';
import { WebBluetoothTransport } from '../../transports/WebBluetoothTransport.js';
import type { IoEvent, WriteOutcomeEvent } from '../../core/types.js';

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

it('preserves handshake/ACK io attempts and reports fulfilled or rejected API writes separately', async () => {
  vi.useFakeTimers();
  let receive!: (data: DataView) => void;
  vi.spyOn(WebBluetoothTransport.prototype, 'setDataHandler').mockImplementation(handler => { receive = handler; });
  vi.spyOn(WebBluetoothTransport.prototype, 'connect').mockResolvedValue();
  vi.spyOn(WebBluetoothTransport.prototype, 'disconnect').mockResolvedValue();
  const write = vi.spyOn(WebBluetoothTransport.prototype, 'write').mockResolvedValue();
  const board = new ChessUpAdapter();
  const io: IoEvent[] = [];
  const outcomes: WriteOutcomeEvent[] = [];
  const order: string[] = [];
  board.on('io', event => { io.push(event); order.push(`io:${event.direction}`); });
  board.on('writeOutcome', event => { outcomes.push(event); order.push(event.phase); });
  const connecting = board.connect();
  await vi.advanceTimersByTimeAsync(400);
  await connecting;
  expect(io.map(event => event.bytes[0])).toEqual([100, 102, 185]);
  expect(outcomes.map(event => event.phase)).toEqual(['fulfilled', 'fulfilled', 'fulfilled']);
  expect(order).toEqual(['io:sent', 'fulfilled', 'io:sent', 'fulfilled', 'io:sent', 'fulfilled']);
  write.mockRejectedValueOnce(new Error('ACK failed'));
  receive(new DataView(Uint8Array.from([163, 53, 4, 1, 4, 3]).buffer));
  await Promise.resolve(); await Promise.resolve();
  expect(outcomes.slice(-1).map(event => [event.phase, event.error?.message])).toEqual([
    ['rejected', 'ACK failed'],
  ]);
  expect(io.map(event => event.direction)).toEqual(['sent', 'sent', 'sent', 'received', 'sent']);
  const attempts = io.filter(event => event.direction === 'sent');
  expect(outcomes.map(event => event.operationId)).toEqual(attempts.map(event => event.operationId));
  expect(new Set(attempts.map(event => event.operationId)).size).toBe(4);
  await board.disconnect();
  await vi.advanceTimersByTimeAsync(1000);
  expect(outcomes).toHaveLength(4);
  const reconnect = board.connect();
  await vi.advanceTimersByTimeAsync(400); await reconnect;
  expect(new Set(outcomes.map(event => event.operationId)).size).toBe(7);
  await board.disconnect();
});

it('reports a rejected handshake and preserves the caller rejection and error status', async () => {
  vi.spyOn(WebBluetoothTransport.prototype, 'connect').mockResolvedValue();
  vi.spyOn(WebBluetoothTransport.prototype, 'write').mockRejectedValue(new Error('handshake failed'));
  const board = new ChessUpAdapter();
  const events: WriteOutcomeEvent[] = [];
  board.on('writeOutcome', event => events.push(event));
  await expect(board.connect()).rejects.toThrow('handshake failed');
  expect(board.status).toBe('error');
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ phase: 'rejected', error: { message: 'handshake failed' } });
});
