import { afterEach, describe, expect, it, vi } from 'vitest';
import { EngineQueue, STOP_TIMEOUT_MS } from './engineQueue.js';

function setup() {
  const sent: string[] = [];
  const queue = new EngineQueue((cmd) => sent.push(cmd));
  const take = () => sent.splice(0);
  return { queue, take };
}

describe('EngineQueue', () => {
  it('does not take the answer of the interrupted analysis as the bot move', async () => {
    const { queue, take } = setup();
    queue.analyse('START', { maxDepth: 30, multipv: 10 });
    expect(take()).toEqual([
      'setoption name MultiPV value 10', 'position fen START', 'go depth 30',
    ]);

    // White plays e4: the app asks for a new analysis and for the bot's reply.
    queue.analyse('AFTER_E4', { maxDepth: 30, multipv: 10 });
    const reply = queue.bestMove('AFTER_E4', { skill: 5, movetime: 800 });
    expect(take()).toEqual(['stop']);

    queue.handleBestMove('g1f3'); // belongs to START
    expect(take()).toEqual([
      'setoption name MultiPV value 1', 'setoption name Skill Level value 5',
      'position fen AFTER_E4', 'go movetime 800',
    ]);
    queue.handleBestMove('e7e5');
    await expect(reply).resolves.toBe('e7e5');
    expect(take()).toEqual([
      'setoption name MultiPV value 10', 'position fen AFTER_E4', 'go depth 30',
    ]);
  });

  it('keeps only the newest analysis and never interrupts the bot for it', async () => {
    const { queue, take } = setup();
    const reply = queue.bestMove('A', { movetime: 800 });
    take();
    queue.analyse('A');
    queue.analyse('B');
    expect(take()).toEqual([]);
    queue.handleBestMove('e7e5');
    await expect(reply).resolves.toBe('e7e5');
    expect(take()).toContain('position fen B');
  });

  it('drops a bot request replaced by a newer one', async () => {
    const { queue, take } = setup();
    const old = queue.bestMove('A');
    const waiting = queue.bestMove('B');
    const latest = queue.bestMove('C');
    await expect(waiting).resolves.toBeNull();
    queue.handleBestMove('a7a6');
    await expect(old).resolves.toBeNull();
    expect(take().filter((c) => c.startsWith('position'))).toEqual(['position fen A', 'position fen C']);
    queue.handleBestMove('d7d5');
    await expect(latest).resolves.toBe('d7d5');
  });

  it('accepts evaluations only from the analysis in progress', () => {
    const { queue } = setup();
    expect(queue.analysing).toBe(false);
    queue.analyse('A');
    expect(queue.analysing).toBe(true);
    queue.analyse('B');
    expect(queue.analysing).toBe(false); // still answering for A
    queue.handleBestMove(null);
    expect(queue.analysing).toBe(true);
  });

  describe('when the engine is too deep in a search to stop', () => {
    afterEach(() => vi.useRealTimers());

    it('restarts it instead of keeping the bot waiting', async () => {
      vi.useFakeTimers();
      const log: string[] = [];
      const queue = new EngineQueue((cmd) => log.push(cmd), () => log.push('RESTART'));
      queue.analyse('A');
      const reply = queue.bestMove('B');
      log.length = 0;
      await vi.advanceTimersByTimeAsync(STOP_TIMEOUT_MS);
      expect(log[0]).toBe('RESTART');
      expect(log).toContain('position fen B');
      queue.handleBestMove('e7e5');
      await expect(reply).resolves.toBe('e7e5');
    });

    it('does not restart it when it stops in time', async () => {
      vi.useFakeTimers();
      const restart = vi.fn();
      const queue = new EngineQueue(() => {}, restart);
      queue.analyse('A');
      queue.analyse('B');
      queue.handleBestMove(null);
      await vi.advanceTimersByTimeAsync(STOP_TIMEOUT_MS * 2);
      expect(restart).not.toHaveBeenCalled();
    });
  });

  it('stops without starting what was waiting', () => {
    const { queue, take } = setup();
    queue.analyse('A');
    queue.analyse('B');
    queue.stop();
    take();
    queue.handleBestMove('e2e4');
    expect(take()).toEqual([]);
  });
});
