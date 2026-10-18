import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChessUpAdapter, ChessUpProtocol, WebBluetoothTransport } from '../../index.js';

const { encodeChessUpMove, frameChessUpLiveLights } = ChessUpProtocol;
afterEach(() => vi.restoreAllMocks());

describe('Android 3.1.21 packet constructors', () => {
  it('encodes move guidance with a1=0 and h8=63, matching the recovered constructor', () => {
    expect([...encodeChessUpMove('e7e5')]).toEqual([0x99, 52, 36]);
    expect([...encodeChessUpMove('e2e4')]).toEqual([0x99, 12, 28]);
    expect([...encodeChessUpMove('a1h8')]).toEqual([0x99, 0, 63]);
    expect([...encodeChessUpMove('h8a1')]).toEqual([0x99, 63, 0]);
  });

  it.each(['', 'e2', 'i2e4', 'e0e4', 'e2e9', 'e2e4q', 'E2E4', 'e2e2'])('rejects unsupported move input %j', move => {
    expect(() => encodeChessUpMove(move)).toThrow('Expected distinct lowercase source and target squares (for example e2e4)');
  });

  it('frames opaque lesson light bytes without parity, reordering or claiming RGB semantics', () => {
    const input = Uint8Array.from([0, 1, 128, 255]);
    const framed = frameChessUpLiveLights(input);
    expect([...framed]).toEqual([0x8d, 0, 1, 128, 255]);
    expect([...input]).toEqual([0, 1, 128, 255]);
    framed[1] = 99;
    expect(input[0]).toBe(0);
    // The recovered builder simply prefixes the array; no fixed length is inferred.
    expect([...frameChessUpLiveLights(new Uint8Array())]).toEqual([0x8d]);
    expect(frameChessUpLiveLights(new Uint8Array(64))).toHaveLength(65);
  });
});

it('sends guidance through the public adapter without advancing its game or changing the legacy LED path', async () => {
  const write = vi.spyOn(WebBluetoothTransport.prototype, 'write').mockResolvedValue();
  const board = new ChessUpAdapter();
  const before = board.getState().slice();
  const sent: number[][] = [];
  const moves: unknown[] = [];
  const states: unknown[] = [];
  board.on('io', event => sent.push([...event.bytes]));
  board.on('move', event => moves.push(event));
  board.on('boardState', event => states.push(event));
  await board.sendMove('e7e5');
  expect(write).toHaveBeenCalledTimes(1);
  expect([...write.mock.calls[0]![0]]).toEqual([0x99, 52, 36]);
  expect(sent).toEqual([[0x99, 52, 36]]);
  expect(board.getState()).toEqual(before);
  expect(moves).toEqual([]);
  expect(states).toEqual([]);

  for (const move of ['e2e4q', 'i1a1', 'e2e2']) {
    await expect(board.sendMove(move)).rejects.toThrow('Expected distinct lowercase source and target squares (for example e2e4)');
  }
  expect(write).toHaveBeenCalledTimes(1);
  expect(sent).toHaveLength(1);
  expect(board.getState()).toEqual(before);
  expect(moves).toEqual([]);
  expect(states).toEqual([]);

  await board.setLeds([{ square: 'e2', on: true }]);
  expect([...write.mock.calls[1]![0]]).toEqual([0, 0, 0, 0, 0, 0, 16, 0]);
  expect(sent[1]).toEqual([0, 0, 0, 0, 0, 0, 16, 0]);
});

it('preserves transport rejection and never treats guidance as a completed physical move', async () => {
  const failure = new Error('guidance write failed');
  const write = vi.spyOn(WebBluetoothTransport.prototype, 'write').mockRejectedValue(failure);
  const board = new ChessUpAdapter();
  const before = board.getState().slice();
  const moves: unknown[] = [];
  const states: unknown[] = [];
  board.on('move', event => moves.push(event));
  board.on('boardState', event => states.push(event));
  await expect(board.sendMove('e2e4')).rejects.toBe(failure);
  expect(write).toHaveBeenCalledTimes(1);
  expect([...write.mock.calls[0]![0]]).toEqual([0x99, 12, 28]);
  expect(board.getState()).toEqual(before);
  expect(moves).toEqual([]);
  expect(states).toEqual([]);
});
