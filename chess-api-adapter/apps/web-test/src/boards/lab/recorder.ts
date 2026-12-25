import type { BoardAdapter } from 'chess-board-link';
import { subscribeBoard } from '../boardIntegration.js';

export interface RecordingEvent {
  source: 'adapter' | 'human';
  runId: string;
  sessionId: string;
  realm: 'app';
  seq: number;
  timestamp: string;
  kind: 'io' | 'connection' | 'snapshot' | 'confirmation' | 'error';
  phase: 'attempt' | 'fulfilled' | 'rejected' | 'observed';
  operation: string;
  operationId?: string;
  direction?: 'sent' | 'received';
  bytes?: number[];
  details?: unknown;
}
export interface Recording {
  format: 'chess-board-recording';
  version: 1;
  runId: string;
  startedAt: string;
  coverage: string[];
  events: RecordingEvent[];
}
type Entry = Omit<RecordingEvent, 'runId' | 'realm' | 'seq' | 'timestamp'>;
type Attachment = { sessionId: string; off: () => void; pending: Set<string>; retiring: boolean };
let identity = 0;
const newId = (prefix: string) => `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${++identity}`}`;
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const baseCoverage = [
  'Adapter API events only, not radio traffic or complete firmware coverage.',
  'ChessUp squares are cached/tracked legal-game state, not fresh sensor queries or LED readback.',
  'ChessUp write fulfillment means transport API fulfillment, never firmware acceptance.',
  'Events are retained in memory only; export before reload or closing this page. EventLog is a separate truncated display.',
  'After removal, already-observed writes retain outcome observation until settlement; unresolved writes remain attempts and retain memory.',
];

/** One observer per existing adapter lifetime, independent of the active tab. */
export class LabRecorder {
  private readonly attached = new Map<BoardAdapter, Attachment>();
  private readonly sessions = new Map<string, string>();
  private readonly recordings: Recording[] = [];
  private readonly listeners = new Set<() => void>();
  private revision = 0;
  private commandSequence = 0;

  constructor() { this.newRun(); }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getVersion = (): number => this.revision;
  private changed() { this.revision++; this.listeners.forEach(listener => listener()); }
  private get current(): Recording { return this.recordings[this.recordings.length - 1]!; }

  /** New runs archive, never clear, previous events. Live subscriptions remain in place. */
  newRun(): void {
    this.recordings.push({ format: 'chess-board-recording', version: 1,
      runId: newId('run'), startedAt: new Date().toISOString(), coverage: [...baseCoverage], events: [] });
    for (const [board, { sessionId }] of this.attached) {
      this.cover(board);
      this.observe({ source: 'adapter', sessionId, kind: 'snapshot', phase: 'observed', operation: 'runBoundary',
        details: { boardId: board.id, status: board.status, state: board.getState() } });
    }
    this.changed();
  }

  private cover(board: BoardAdapter) {
    const coverage = board.id === 'chessup'
      ? 'chessup: sent attempts and separate write outcomes include handshake and ACKs.'
      : `${board.id}: no write outcome telemetry; sent events are attempts only, no fabricated success.`;
    if (!this.current.coverage.includes(coverage)) this.current.coverage.push(coverage);
  }

  attach(board: BoardAdapter): string {
    const existing = this.attached.get(board);
    if (existing) return existing.sessionId;
    const sessionId = newId(board.id);
    this.sessions.set(sessionId, board.id);
    this.cover(board);
    const attachment: Attachment = { sessionId, off: () => {}, pending: new Set(), retiring: false };
    const observed = (entry: Omit<Entry, 'source' | 'sessionId'>) => {
      if (!attachment.retiring) this.observe({ ...entry, source: 'adapter', sessionId });
    };
    attachment.off = subscribeBoard(board, {
      status: status => observed({ kind: 'connection', phase: 'observed', operation: 'status',
        details: { status, deviceId: board.deviceId, deviceName: board.deviceName } }),
      boardState: state => observed({ kind: 'snapshot', phase: 'observed', operation: 'boardState', details: { state } }),
      move: move => observed({ kind: 'snapshot', phase: 'observed', operation: 'move', details: move }),
      error: error => observed({ kind: 'error', phase: 'observed', operation: 'error', details: { name: error.name, message: error.message } }),
      io: ({ direction, bytes, operationId }) => {
        if (attachment.retiring) return;
        if (direction === 'sent' && operationId) attachment.pending.add(operationId);
        observed({ kind: 'io', phase: direction === 'sent' ? 'attempt' : 'observed',
          operation: direction === 'sent' ? 'write' : 'notification', direction, bytes: Array.from(bytes),
          ...(operationId ? { operationId: `${sessionId}:${operationId}` } : {}) });
      },
      writeOutcome: ({ operationId, phase, error }) => {
        const pending = attachment.pending.delete(operationId);
        if (!attachment.retiring || pending) {
          this.observe({ source: 'adapter', sessionId, kind: 'io', phase, operation: 'write', direction: 'sent',
            operationId: `${sessionId}:${operationId}`,
            details: error ? { name: error.name, message: error.message } : { meaning: 'Transport API fulfilled; firmware acceptance unknown' } });
        }
        if (attachment.retiring && attachment.pending.size === 0) this.finishDetach(board, attachment);
      },
    });
    this.attached.set(board, attachment);
    observed({ kind: 'snapshot', phase: 'observed', operation: 'attach', details: { boardId: board.id, status: board.status, state: board.getState() } });
    return sessionId;
  }

  private finishDetach(board: BoardAdapter, attachment: Attachment): void {
    attachment.off();
    if (this.attached.get(board) === attachment) this.attached.delete(board);
  }

  /** After successful removal, retain only already-observed writes until settlement. */
  detach(board: BoardAdapter): void {
    const attachment = this.attached.get(board);
    if (!attachment) return;
    attachment.retiring = true;
    if (attachment.pending.size === 0) this.finishDetach(board, attachment);
  }

  private observe(entry: Entry): void {
    this.current.events.push(copy({ ...entry, realm: 'app', runId: this.current.runId,
      seq: this.current.events.length + 1, timestamp: new Date().toISOString() }));
    this.changed();
  }

  snapshot(runId = this.current.runId): Recording {
    const run = this.recordings.find(recording => recording.runId === runId);
    if (!run) throw new Error('Unknown recording');
    return copy(run);
  }
  runs(): { runId: string; startedAt: string; count: number }[] {
    return this.recordings.map(({ runId, startedAt, events }) => ({ runId, startedAt, count: events.length }));
  }
  export(runId?: string): string { return JSON.stringify(this.snapshot(runId), null, 2); }

  inspect(board: BoardAdapter, square: string, piece: unknown): void {
    const sessionId = this.attach(board);
    this.observe({ source: 'adapter', sessionId, kind: 'snapshot', phase: 'observed', operation: 'getState',
      details: { square, piece, state: board.getState(), meaning: 'Cached/tracked state, not a sensor query' } });
  }

  /** Parameters/capabilities must be validated before entering this method. */
  async command(board: BoardAdapter, operation: string, invoke: () => Promise<void>, parameters: unknown): Promise<void> {
    const sessionId = this.attach(board);
    const operationId = `${sessionId}:command-${++this.commandSequence}`;
    const event = { source: 'adapter' as const, sessionId, kind: 'connection' as const, operation, operationId };
    this.observe({ ...event, phase: 'attempt', details: { parameters } });
    try { await invoke(); }
    catch (error) {
      this.observe({ ...event, phase: 'rejected', details: { message: error instanceof Error ? error.message : String(error) } });
      throw error;
    }
    this.observe({ ...event, phase: 'fulfilled', details: { meaning: 'Public API fulfilled; firmware acceptance unknown' } });
  }

  confirm(sessionId: string, expected: string, observed: string, verdict: string): void {
    if (!this.sessions.has(sessionId)) throw new Error('Select a recorded adapter lifetime');
    if (!expected.trim() || !observed.trim()) throw new Error('Provide expected and observed results');
    if (!['correct', 'incorrect', 'uncertain'].includes(verdict)) throw new Error('Choose a valid verdict');
    this.observe({ source: 'human', sessionId, kind: 'confirmation', phase: 'observed', operation: 'verify',
      details: { expected: expected.trim(), observed: observed.trim(), verdict } });
  }
}
