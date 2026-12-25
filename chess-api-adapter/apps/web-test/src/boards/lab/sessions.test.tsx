import { afterEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MockAdapter } from 'chess-board-link';
import { useBoardSessions } from '../useBoardSessions.js';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

class SessionFixture extends MockAdapter {
  deliverIo(direction: 'sent' | 'received', bytes: Uint8Array) { this.emit('io', { direction, bytes }); }
}

it('hooks the owned adapter before connect and detaches only after pending-connect removal completes', async () => {
  vi.stubGlobal('localStorage', { getItem: () => null });
  let api!: ReturnType<typeof useBoardSessions>;
  function Harness() { api = useBoardSessions(); return null; }
  renderToStaticMarkup(<Harness />);
  vi.spyOn(api.registry, 'create').mockImplementation(() => new SessionFixture());
  const board = api.getAdapter('mock') as SessionFixture;
  expect(api.getAdapter('mock')).toBe(board);
  const session = api.recorder.attach(board);
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  const originalConnect = board.connect.bind(board);
  const connect = vi.spyOn(board, 'connect').mockImplementation(async () => {
    board.deliverIo('sent', new Uint8Array([100]));
    await ready; await originalConnect();
  });
  const disconnect = vi.spyOn(board, 'disconnect');
  const connecting = api.connectBoard('mock');
  const duplicate = api.connectBoard('mock');
  const removal = api.removeSession('mock');
  await expect(api.connectBoard('mock')).rejects.toThrow('removal');
  expect(disconnect).not.toHaveBeenCalled();
  expect(connect).toHaveBeenCalledTimes(1);
  expect(api.recorder.snapshot().events.filter(event => event.operation === 'write')).toHaveLength(1);
  release(); await connecting; await duplicate; await removal;
  expect(disconnect).toHaveBeenCalledTimes(1);
  expect(api.recorder.snapshot().events.some(event => event.operation === 'status' && JSON.stringify(event.details).includes('disconnected'))).toBe(true);
  const count = api.recorder.snapshot().events.length;
  board.deliverIo('received', new Uint8Array([99]));
  expect(api.recorder.snapshot().events).toHaveLength(count);
  const recreated = api.getAdapter('mock');
  expect(recreated).not.toBe(board);
  expect(api.recorder.attach(recreated)).not.toBe(session);
});

it('keeps failed-removal observation and adapter identity, then reconnects without duplicate subscriptions', async () => {
  vi.stubGlobal('localStorage', { getItem: () => null });
  let api!: ReturnType<typeof useBoardSessions>;
  function Harness() { api = useBoardSessions(); return null; }
  renderToStaticMarkup(<Harness />);
  vi.spyOn(api.registry, 'create').mockImplementation(() => new SessionFixture());
  const board = api.getAdapter('mock') as SessionFixture;
  await api.connectBoard('mock');
  vi.spyOn(board, 'disconnect').mockRejectedValueOnce(new Error('teardown failed'));
  await expect(api.removeSession('mock')).rejects.toThrow('teardown failed');
  expect(api.getAdapter('mock')).toBe(board);
  const count = api.recorder.snapshot().events.length;
  board.deliverIo('received', new Uint8Array([1]));
  expect(api.recorder.snapshot().events).toHaveLength(count + 1);
  await board.disconnect(); await api.connectBoard('mock');
  const before = api.recorder.snapshot().events.length;
  board.deliverIo('received', new Uint8Array([2]));
  expect(api.recorder.snapshot().events).toHaveLength(before + 1);
  await api.removeSession('mock');
});
