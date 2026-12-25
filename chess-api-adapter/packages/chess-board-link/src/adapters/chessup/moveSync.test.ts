import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChessUpAdapter } from './ChessUpAdapter.js';
import { encodeChessUpFen, encodeChessUpSettings } from './protocol.js';
import { boardToFen } from '../../core/boardState.js';
import { WebBluetoothTransport } from '../../transports/WebBluetoothTransport.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const POLL = 0x21;

/** Report bytes for a move, in the order observed over HCI: a3 35 fromCol fromRow toCol toRow. */
function report(uci: string): number[] {
  const n = (i: number) => (i % 2 === 0 ? uci.charCodeAt(i) - 97 : Number(uci[i]) - 1);
  return [0xa3, 0x35, n(0), n(1), n(2), n(3)];
}

/** Fake firmware: answers like the captured board unless a reply is overridden. */
function setup() {
  let receive!: (data: DataView) => void;
  const replies: Record<number, number[] | null> = { 0x66: [0xb1], 0xb9: [0x24], 0x99: [0x22], 0x97: [0x23] };
  const sent: number[][] = [];
  vi.spyOn(WebBluetoothTransport.prototype, 'setDataHandler').mockImplementation((h) => { receive = h; });
  vi.spyOn(WebBluetoothTransport.prototype, 'connect').mockResolvedValue();
  vi.spyOn(WebBluetoothTransport.prototype, 'disconnect').mockResolvedValue();
  const push = (...bytes: number[]) => receive(new DataView(Uint8Array.from(bytes).buffer));
  vi.spyOn(WebBluetoothTransport.prototype, 'write').mockImplementation(async (bytes) => {
    sent.push([...bytes]);
    const reply = replies[bytes[0]!];
    if (reply) queueMicrotask(() => push(...reply));
  });
  const board = new ChessUpAdapter();
  const moves: string[] = [];
  const completed: string[] = [];
  const errors: string[] = [];
  board.on('move', (m) => moves.push(m.uci));
  board.on('moveCompleted', (m) => completed.push(m.uci));
  board.on('error', (e) => errors.push(e.message));
  const commands = () => sent.filter((b) => b[0] !== POLL);
  const connect = async (opts = {}) => {
    const connecting = board.connect(opts);
    await vi.advanceTimersByTimeAsync(400);
    await connecting;
    sent.length = 0;
  };
  return { board, push, replies, sent, commands, moves, completed, errors, connect };
}

const placement = (board: ChessUpAdapter) => boardToFen(board.getState());

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('settings', () => {
  it('marks only the remote side, and neither side for free analysis', () => {
    expect(encodeChessUpSettings('b')).toEqual([2, 0, 1, 1, 0, 1, 1, 0, 0, 1, 0]);
    expect(encodeChessUpSettings('w')).toEqual([2, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1]);
    expect(encodeChessUpSettings('none')).toEqual([5, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0]);
  });
});

describe('connecting', () => {
  it('starts the board from the analysis position with both sides playable', async () => {
    const t = setup();
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const connecting = t.board.connect({ fen, remoteSide: 'none' });
    await vi.advanceTimersByTimeAsync(400);
    await connecting;
    expect(t.commands()).toEqual([
      [0x64], [0x66, ...encodeChessUpFen(fen)], [0xb9, ...encodeChessUpSettings('none')],
    ]);
    expect(placement(t.board)).toBe(fen.split(' ')[0]);
    t.push(...report('f1b5'));
    expect(t.moves).toEqual(['f1b5']);
  });

  it('keeps the start position and app-plays-black settings when no options are given', async () => {
    const t = setup();
    const connecting = t.board.connect();
    await vi.advanceTimersByTimeAsync(400);
    await connecting;
    expect(t.commands()).toEqual([
      [0x64], [0x66, ...encodeChessUpFen(START)], [0xb9, ...encodeChessUpSettings('b')],
    ]);
  });
});

describe('showing an app move on the board', () => {
  it('lights the move, then confirms physical completion without reporting a new move', async () => {
    const t = setup();
    await t.connect();
    t.push(...report('e2e4'));
    await t.board.showMove('e7e6');
    expect(t.commands()).toEqual([[0x99, 0x34, 0x2c]]);
    expect(t.completed).toEqual([]);
    t.push(...report('e7e6'));
    expect(t.moves).toEqual(['e2e4']);
    expect(t.completed).toEqual(['e7e6']);
    expect(placement(t.board)).toBe('rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR');
    t.push(...report('d2d4'));
    expect(t.moves).toEqual(['e2e4', 'd2d4']);
  });

  it.each([['an error', [0x26, 0, 2, 0x99, 3, 0x34, 0x24, 0]], ['silence', null]])(
    'syncs the position once when the board answers a move with %s', async (_name, reply) => {
      const t = setup();
      await t.connect();
      t.replies[0x99] = reply;
      const shown = t.board.showMove('e2e4');
      await vi.advanceTimersByTimeAsync(3000);
      await shown;
      expect(t.commands().map((b) => b[0])).toEqual([0x99, 0x66, 0xb9]);
      expect(placement(t.board)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
    });

  it('sends the promotion piece after the move', async () => {
    const t = setup();
    await t.connect({ fen: '8/P6k/8/8/8/8/8/K7 w - - 0 1' });
    await t.board.showMove('a7a8n');
    expect(t.commands()).toEqual([[0x99, 48, 56], [0x97, 2]]);
    t.push(...report('a7a8'));
    expect(t.completed).toEqual(['a7a8n']);
    expect(placement(t.board)).toBe('N7/7k/8/8/8/8/8/K7');
  });

  it('keeps an accepted promotion lit when only the piece goes unconfirmed', async () => {
    const t = setup();
    await t.connect({ fen: '8/P6k/8/8/8/8/8/K7 w - - 0 1' });
    t.replies[0x97] = null;
    const shown = t.board.showMove('a7a8q');
    shown.catch(() => {});
    await vi.advanceTimersByTimeAsync(3000);
    await expect(shown).resolves.toBeUndefined();
    expect(t.commands()).toEqual([[0x99, 48, 56], [0x97, 4]]);
  });

  it('sends the final position when a second move is shown before the first is played', async () => {
    const t = setup();
    await t.connect();
    // The board cannot accept another move until its pieces match, but it lights what is misplaced.
    await Promise.all([t.board.showMove('e2e4'), t.board.showMove('e7e5')]);
    expect(t.commands().slice(0, 2)).toEqual([
      [0x99, 12, 28],
      [0x66, ...encodeChessUpFen('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2')],
    ]);
  });

  it('rejects illegal moves and disconnected boards without writing', async () => {
    const t = setup();
    await expect(t.board.showMove('e2e4')).rejects.toThrow('ChessUp is not connected');
    await t.connect();
    await expect(t.board.showMove('e2e5')).rejects.toThrow('e2e5 is not legal in the board position');
    expect(t.commands()).toEqual([]);
  });

  it('treats a legal reply as proof that the shown move was played', async () => {
    const t = setup();
    await t.connect();
    await t.board.showMove('e2e4');
    t.push(...report('e7e5'));
    expect(t.completed).toEqual(['e2e4']);
    expect(t.moves).toEqual(['e7e5']);
  });

  it('does not play a different move than the one shown', async () => {
    const t = setup();
    await t.connect();
    await t.board.showMove('e2e4');
    t.push(...report('d2d4'));
    expect(t.moves).toEqual([]);
    expect(t.errors).toEqual(['Board reported d2d4 while waiting for e2e4']);
    t.push(...report('e2e4'));
    expect(t.completed).toEqual(['e2e4']);
  });
});

describe('moves reported by the board', () => {
  it('writes nothing while idle and only acknowledges a report', async () => {
    const t = setup();
    await t.connect();
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.sent).toEqual([]);
    t.push(...report('e2e4'));
    await vi.advanceTimersByTimeAsync(0);
    expect(t.sent).toEqual([[0x21]]);
  });

  it('acknowledges and ignores a resent report', async () => {
    const t = setup();
    await t.connect();
    t.push(...report('e2e4'));
    t.push(...report('e2e4'));
    await vi.advanceTimersByTimeAsync(0);
    expect(t.moves).toEqual(['e2e4']);
    expect(t.sent).toEqual([[0x21], [0x21]]);
  });

  it.each([[1, 'r'], [2, 'n'], [3, 'b'], [4, 'q']])('waits for promotion choice %i (%s)', async (code, piece) => {
    const t = setup();
    await t.connect({ fen: '8/P6k/8/8/8/8/8/K7 w - - 0 1' });
    t.push(...report('a7a8'));
    expect(t.moves).toEqual([]);
    t.push(0x97, code);
    await vi.advanceTimersByTimeAsync(0);
    expect(t.moves).toEqual([`a7a8${piece}`]);
    expect(t.sent).toEqual([[0x21], [0x23]]);
  });

  it('reports castling as the king move', async () => {
    const t = setup();
    await t.connect({ fen: '4k3/8/8/8/8/8/8/4K2R w K - 0 1' });
    t.push(...report('e1g1'));
    expect(t.moves).toEqual(['e1g1']);
  });

  it('does not mistake a queen or rook going from e1 to h1 for castling', async () => {
    const t = setup();
    await t.connect({ fen: '4k3/8/8/8/8/8/8/K3Q3 w - - 0 1' });
    t.push(...report('e1h1'));
    expect(t.moves).toEqual(['e1h1']);
  });
});

describe('position and players', () => {
  it('replaces the board position and forgets the shown move', async () => {
    const t = setup();
    await t.connect();
    await t.board.showMove('e2e4');
    await t.board.setPosition(START);
    expect(t.commands().slice(1)).toEqual([
      [0x66, ...encodeChessUpFen(START)], [0xb9, ...encodeChessUpSettings('b')],
    ]);
    t.push(...report('d2d4'));
    expect(t.moves).toEqual(['d2d4']);
    expect(t.completed).toEqual([]);
  });

  it('rejects an invalid FEN without writing', async () => {
    const t = setup();
    await t.connect();
    await expect(t.board.setPosition('nonsense')).rejects.toThrow();
    expect(t.commands()).toEqual([]);
  });

  it('changes the remote side while connected', async () => {
    const t = setup();
    await t.connect();
    await t.board.setRemoteSide('w');
    expect(t.commands()).toEqual([[0xb9, ...encodeChessUpSettings('w')]]);
  });

  it('has no arbitrary LED command: ChessUp firmware only lights moves', () => {
    expect('setLeds' in setup().board).toBe(false);
  });
});

describe('arranging the pieces (bytes captured from a ChessUp 2)', () => {
  const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  async function undoKnight() {
    const t = setup();
    await t.connect({ fen: AFTER_E5, remoteSide: 'none' });
    t.push(...report('g1f3'));
    const events: unknown[] = [];
    t.board.on('placement', (e) => events.push(e));
    t.replies[0x66] = [0x6c, 1, 0xff, 0xef, 0, 0x10, 0x10, 0x20, 0xef, 0xbf]; // knight still on f3
    await t.board.setPosition(AFTER_E5);
    return { ...t, events };
  }

  it('resumes play with the settings only once the pieces are back', async () => {
    const t = await undoKnight();
    expect(t.commands().map((b) => b[0])).toEqual([0x66]);
    expect(t.events).toEqual([{ arranged: false, misplaced: ['f3', 'g1'] }]);
    t.push(0x6c, 1, 0xff, 0xef, 0, 0x10, 0x10, 0, 0xef, 0xbf); // knight lifted
    expect(t.events.at(-1)).toEqual({ arranged: false, misplaced: ['g1'] });
    t.push(0xb1);
    await vi.advanceTimersByTimeAsync(0);
    expect(t.commands().slice(1)).toEqual([[0xb9, ...encodeChessUpSettings('none')]]);
    expect(t.events.at(-1)).toEqual({ arranged: true, misplaced: [] });
    t.push(...report('b1c3'));
    expect(t.moves).toEqual(['g1f3', 'b1c3']);
  });

  it('updates the target instead of showing a move while pieces are misplaced', async () => {
    const t = await undoKnight();
    await t.board.showMove('b1c3');
    expect(t.commands().map((b) => b[0])).toEqual([0x66, 0x66]);
    expect(placement(t.board)).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR');
  });

  it('asks for the pieces when connecting to a position they do not match', async () => {
    const t = setup();
    const events: unknown[] = [];
    t.board.on('placement', (e) => events.push(e));
    t.replies[0x66] = null;
    await t.connect({ fen: AFTER_E5 });
    expect(events).toEqual([{ arranged: false, misplaced: [] }]);
    t.push(0xb1);
    await vi.advanceTimersByTimeAsync(0);
    expect(t.commands().map((b) => b[0])).toEqual([0xb9]);
    expect(events.at(-1)).toEqual({ arranged: true, misplaced: [] });
  });
});
