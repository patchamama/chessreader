import { expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { BaseBoardAdapter, fenToBoard, type BoardAdapterEvents } from 'chess-board-link';
import { illuminateSquares, mirrorMove, subscribeBoard, syncPosition } from './boardIntegration.js';

class TestBoard extends BaseBoardAdapter {
  readonly id = 'test';
  readonly name = 'Test';
  readonly transportType = 'bluetooth' as const;
  async connect() { this.setStatus('connecting'); this.setStatus('connected'); }
  async disconnect() { this.setStatus('disconnected'); }
  deliver<K extends keyof BoardAdapterEvents>(event: K, value: BoardAdapterEvents[K]) { this.emit(event, value); }
}

it('binds all API events once and unsubscribes when switching or removing a board', async () => {
  const a = new TestBoard();
  const b = new TestBoard();
  const events: string[] = [];
  const handlers = {
    status: () => events.push('status'), boardState: () => events.push('boardState'),
    move: () => events.push('move'), io: () => events.push('io'), error: () => events.push('error'),
  };
  const off = subscribeBoard(a, handlers);
  await a.connect();
  a.deliver('boardState', fenToBoard(new Chess().fen()));
  a.deliver('move', {from:'e2', to:'e4', uci:'e2e4'});
  a.deliver('io', {direction:'sent', bytes:new Uint8Array([0x21])});
  a.deliver('error', new Error('fixture'));
  expect(events).toEqual(['status', 'status', 'boardState', 'move', 'io', 'error']);
  off(); off();
  const offB = subscribeBoard(b, handlers);
  await a.disconnect();
  expect(events).toHaveLength(6);
  await b.connect();
  expect(events).toHaveLength(8);
  offB();
  const offAgain = subscribeBoard(a, handlers);
  await a.connect();
  expect(events).toHaveLength(10); // reconnect must not multiply callbacks
  offAgain();
  await a.disconnect();
  expect(events).toHaveLength(10);
});

it('sends a complete unique LED selection and rejects invalid/unsupported requests without effects', async () => {
  const board = new TestBoard();
  const writes: unknown[] = [];
  const ledBoard = Object.assign(board, { setLeds: async (leds: unknown[]) => { writes.push(leds); } });
  await expect(illuminateSquares(ledBoard, 'e2 e4')).rejects.toThrow('Connect the board first');
  expect(writes).toHaveLength(0);
  await board.connect();
  const before = [...board.getState()];
  await illuminateSquares(ledBoard, 'A1, h8 e2 e4 e2');
  expect(writes).toEqual([[{square:'a1', on:true}, {square:'h8', on:true}, {square:'e2', on:true}, {square:'e4', on:true}]]);
  for (const input of ['', 'e9', 'i1', 'e2 garbage']) {
    await expect(illuminateSquares(ledBoard, input)).rejects.toThrow('Use squares a1–h8 separated by spaces or commas');
  }
  expect(writes).toHaveLength(1);
  expect(board.getState()).toEqual(before);
  expect(board.status).toBe('connected');
  const unsupported = new TestBoard();
  await unsupported.connect();
  await expect(illuminateSquares(unsupported, 'e2')).rejects.toThrow('This board has no LED support');
});

class MoveBoard extends TestBoard {
  calls: string[] = [];
  showError?: Error;
  async showMove(uci: string) { this.calls.push(`show ${uci}`); if (this.showError) throw this.showError; }
  async setPosition(fen: string) { this.calls.push(`position ${fen}`); }
}

it('shows app moves through the board, which is resynced to the game if that fails', async () => {
  const board = new MoveBoard();
  const after = new Chess(); after.move('e4');
  await mirrorMove(board, 'e2e4', () => after.fen());
  expect(board.calls).toEqual([]); // not connected: nothing to mirror
  await board.connect();
  await mirrorMove(board, 'e2e4', () => after.fen());
  expect(board.calls).toEqual(['show e2e4']);
  board.showError = new Error('e7e5 is not legal in the board position');
  await expect(mirrorMove(board, 'e7e5', () => after.fen())).rejects.toThrow('is not legal in the board position');
  expect(board.calls.slice(1)).toEqual(['show e7e5', `position ${after.fen()}`]);
});

it('lights the move squares on boards that only expose LEDs', async () => {
  const leds: unknown[] = [];
  const board = Object.assign(new TestBoard(), { setLeds: async (l: unknown) => { leds.push(l); } });
  await board.connect();
  await mirrorMove(board, 'g1f3', () => new Chess().fen());
  expect(leds).toEqual([[{ square: 'g1', on: true }, { square: 'f3', on: true }]]);
});

it('syncs the position only on connected boards that support it', async () => {
  const board = new MoveBoard();
  await syncPosition(board, 'fen');
  await syncPosition(new TestBoard(), 'fen');
  expect(board.calls).toEqual([]);
  await board.connect();
  await syncPosition(board, 'fen');
  expect(board.calls).toEqual(['position fen']);
});

it('resyncs to the position current when the failure arrives, not when the move was made', async () => {
  const board = new MoveBoard(); await board.connect();
  let current = 'after the move';
  board.showMove = async () => { current = 'after undo'; throw new Error('no reply'); };
  await expect(mirrorMove(board, 'e2e4', () => current)).rejects.toThrow('no reply');
  expect(board.calls).toEqual(['position after undo']);
});
