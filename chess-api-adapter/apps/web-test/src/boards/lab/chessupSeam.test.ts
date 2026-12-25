import { afterEach, expect, it, vi } from 'vitest';
import type { ChessUpAdapter as PublicChessUpAdapter, WebBluetoothTransport as PublicTransport } from 'chess-board-link';
import { LabRecorder } from './recorder.js';
import { runLabCommand } from './commands.js';
import { BoardConnections } from '../boardConnections.js';
// Exercise current source through public signatures, without rebuilding dist or
// pulling the library's ambient Web Bluetooth type environment into this app.
const { ChessUpAdapter } = await vi.importActual<{ ChessUpAdapter: typeof PublicChessUpAdapter }>(
  '../../../../../packages/chess-board-link/src/adapters/chessup/ChessUpAdapter.js');
const { WebBluetoothTransport } = await vi.importActual<{ WebBluetoothTransport: typeof PublicTransport }>(
  '../../../../../packages/chess-board-link/src/transports/WebBluetoothTransport.js');

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

it('exports handshake and ACK settlements from the real ChessUp adapter with complete correlated bytes', async () => {
  vi.useFakeTimers();
  let receive!: (data: DataView) => void;
  vi.spyOn(WebBluetoothTransport.prototype, 'setDataHandler').mockImplementation(handler => { receive = handler; });
  vi.spyOn(WebBluetoothTransport.prototype, 'connect').mockResolvedValue();
  vi.spyOn(WebBluetoothTransport.prototype, 'disconnect').mockResolvedValue();
  const write = vi.spyOn(WebBluetoothTransport.prototype, 'write').mockResolvedValue();
  const board = new ChessUpAdapter(); const recorder = new LabRecorder(); recorder.attach(board);
  const connect = board.connect(); await vi.advanceTimersByTimeAsync(400); await connect;
  await expect(runLabCommand(recorder, board, { type: 'leds', value: 'a1 h8' })).rejects.toThrow('This board has no LED support');
  await board.sendMove('e2e4');
  const before = [...board.getState()];
  write.mockRejectedValueOnce(new Error('LED failure'));
  await expect(runLabCommand(recorder, board, { type: 'highlight', value: 'e2e4' })).rejects.toThrow('LED failure');
  expect(board.getState()).toEqual(before);
  write.mockRejectedValueOnce(new Error('ACK failure'));
  receive(new DataView(Uint8Array.from([163, 53, 4, 1, 4, 3]).buffer));
  await Promise.resolve(); await Promise.resolve();
  const run = JSON.parse(recorder.export());
  const attempts = run.events.filter((event: { kind: string; phase: string }) => event.kind === 'io' && event.phase === 'attempt');
  expect(attempts.map((event: { bytes: number[] }) => event.bytes)).toEqual(write.mock.calls.map(([bytes]) => Array.from(bytes)));
  expect(attempts[1].bytes.length).toBeGreaterThan(16);
  const outcomes = run.events.filter((event: { kind: string; phase: string }) => event.kind === 'io' && ['fulfilled', 'rejected'].includes(event.phase));
  expect(outcomes.map((event: { operationId: string }) => event.operationId)).toEqual(attempts.map((event: { operationId: string }) => event.operationId));
  expect(outcomes.map((event: { phase: string }) => event.phase)).toEqual(['fulfilled', 'fulfilled', 'fulfilled', 'fulfilled', 'rejected', 'rejected']);
  expect(outcomes.slice(-2).map((event: { details: { message: string } }) => event.details.message)).toEqual(['LED failure', 'ACK failure']);
  await board.disconnect(); recorder.detach(board);
});

it.each(['LED', 'ACK'].flatMap(kind => ['fulfilled', 'rejected'].map(phase => ({ kind, phase }))))(
  'retains a delayed $kind $phase outcome across removal and a new run', async ({ kind, phase }) => {
    vi.useFakeTimers();
    let receive!: (data: DataView) => void;
    vi.spyOn(WebBluetoothTransport.prototype, 'setDataHandler').mockImplementation(handler => { receive = handler; });
    vi.spyOn(WebBluetoothTransport.prototype, 'connect').mockResolvedValue();
    vi.spyOn(WebBluetoothTransport.prototype, 'disconnect').mockResolvedValue();
    const write = vi.spyOn(WebBluetoothTransport.prototype, 'write').mockResolvedValue();
    const board = new ChessUpAdapter();
    const recorder = new LabRecorder();
    const connections = new BoardConnections();
    recorder.attach(board);
    const connecting = connections.connect(board);
    await vi.advanceTimersByTimeAsync(400); await connecting;
    let release!: () => void;
    let reject!: (error: Error) => void;
    write.mockImplementationOnce(() => new Promise<void>((resolve, fail) => { release = resolve; reject = fail; }));
    let ledSettlement: Promise<unknown> | undefined;
    if (kind === 'LED') ledSettlement = board.sendMove('e2e4').catch(error => error.message);
    else receive(new DataView(Uint8Array.from([163, 53, 4, 1, 4, 3]).buffer));
    const attempt = recorder.snapshot().events.filter(event => event.kind === 'io' && event.phase === 'attempt').at(-1)!;
    const state = [...board.getState()];
    await connections.remove(board); recorder.detach(board);
    expect(board.status).toBe('disconnected');
    const archived = recorder.snapshot(); recorder.newRun();
    if (phase === 'fulfilled') release(); else reject(new Error('late write failure'));
    await vi.advanceTimersByTimeAsync(0); await ledSettlement;
    const outcomes = recorder.snapshot().events.filter(event => event.operationId === attempt.operationId);
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]).toMatchObject({ kind: 'io', phase, sessionId: attempt.sessionId, direction: 'sent' });
    if (phase === 'rejected') expect(outcomes[0]!.details).toMatchObject({ message: 'late write failure' });
    expect(JSON.parse(recorder.export(archived.runId))).toEqual(archived);
    expect(board.getState()).toEqual(state);
    expect(write).toHaveBeenCalledTimes(4);
    const count = recorder.snapshot().events.length;
    receive(new DataView(Uint8Array.from([0]).buffer));
    expect(recorder.snapshot().events).toHaveLength(count);
  },
);

it('keeps in-flight attempts in archived runs when the user starts a new run', async () => {
  const recorder = new LabRecorder(); const board = new ChessUpAdapter(); recorder.attach(board);
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const command = recorder.command(board, 'boundary-test', () => pending, {});
  const prior = recorder.snapshot(); recorder.newRun(); release(); await command;
  const completion = recorder.snapshot().events.at(-1)!;
  expect(completion.phase).toBe('fulfilled');
  expect(prior.events.at(-1)!.operationId).toBe(completion.operationId);
  expect(JSON.parse(recorder.export(prior.runId))).toEqual(prior);
});
