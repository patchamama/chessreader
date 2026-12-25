import { expect, it } from 'vitest';
import { BaseBoardAdapter, type ConnectOptions } from 'chess-board-link';
import { BoardConnections } from './boardConnections.js';

class DeferredBoard extends BaseBoardAdapter {
  readonly id = 'fixture';
  readonly name = 'Deferred board';
  readonly transportType = 'bluetooth' as const;
  notifications = false;
  disconnects = 0;
  attempts: (ConnectOptions | undefined)[] = [];
  failDisconnect = false;
  finish!: () => void;
  fail!: (reason: Error) => void;
  async connect(options?: ConnectOptions) {
    this.attempts.push(options);
    this.setStatus('connecting');
    await new Promise<void>((resolve, reject) => { this.finish = resolve; this.fail = reject; });
    this.notifications = true;
    this.setStatus('connected');
  }
  async disconnect() {
    this.disconnects++;
    if (this.failDisconnect) throw new Error('fixture disconnect failed');
    this.notifications = false;
    this.setStatus('disconnected');
  }
}

it('waits for a pending successful connection before completing removal and closing notifications', async () => {
  const owner = new BoardConnections();
  const board = new DeferredBoard();
  const connecting = owner.connect(board, { deviceId: 'paired-board' });
  const removing = owner.remove(board);
  expect(board.disconnects).toBe(0);
  expect(board.status).toBe('connecting');
  board.finish();
  await Promise.all([connecting, removing]);
  expect(board.attempts).toEqual([{ deviceId: 'paired-board' }]);
  expect(board.notifications).toBe(false);
  expect(board.status).toBe('disconnected');
  expect(board.disconnects).toBe(1);
});

it('deduplicates pending work and rejects reconnect during removal without starting another connection', async () => {
  const owner = new BoardConnections();
  const board = new DeferredBoard();
  const connecting = owner.connect(board);
  const duplicateConnect = owner.connect(board, { deviceId: 'ignored-duplicate' });
  const removing = owner.remove(board);
  const duplicateRemove = owner.remove(board);
  await expect(owner.connect(board)).rejects.toThrow('Board removal is in progress');
  expect(board.attempts).toEqual([undefined]);
  expect(board.disconnects).toBe(0);
  expect(board.status).toBe('connecting');
  board.finish();
  await Promise.all([connecting, duplicateConnect, removing, duplicateRemove]);
  expect(board.attempts).toEqual([undefined]);
  expect(board.disconnects).toBe(1);
  expect(board.notifications).toBe(false);
  expect(board.status).toBe('disconnected');
});

it('keeps teardown failures visible and permits removal to be retried', async () => {
  const owner = new BoardConnections();
  const board = new DeferredBoard();
  const connecting = owner.connect(board);
  board.finish();
  await connecting;
  board.failDisconnect = true;
  await expect(owner.remove(board)).rejects.toThrow('fixture disconnect failed');
  expect(board.notifications).toBe(true);
  expect(board.status).toBe('connected');
  board.failDisconnect = false;
  await owner.remove(board);
  expect(board.disconnects).toBe(2);
  expect(board.notifications).toBe(false);
  expect(board.status).toBe('disconnected');
});

it('cleans up after a pending connection rejects without swallowing its connection error', async () => {
  const owner = new BoardConnections();
  const board = new DeferredBoard();
  const connecting = owner.connect(board);
  const failed = expect(connecting).rejects.toThrow('fixture connect failed');
  const removing = owner.remove(board);
  board.fail(new Error('fixture connect failed'));
  await failed;
  await removing;
  expect(board.notifications).toBe(false);
  expect(board.status).toBe('disconnected');
  expect(board.disconnects).toBe(1);
});

it('preserves completed connect, known-device options and ordinary removal', async () => {
  const owner = new BoardConnections();
  const board = new DeferredBoard();
  const connecting = owner.connect(board, { deviceId: 'saved-device' });
  board.finish();
  await connecting;
  expect(board.status).toBe('connected');
  expect(board.notifications).toBe(true);
  await owner.remove(board);
  expect(board.attempts).toEqual([{ deviceId: 'saved-device' }]);
  expect(board.notifications).toBe(false);
  expect(board.status).toBe('disconnected');
  expect(board.disconnects).toBe(1);
});
