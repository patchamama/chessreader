/// <reference types="vite/client" />
import { useCallback, useEffect, useRef, useState } from 'react';
import { EngineQueue, type AnalysisOptions, type BestMoveOptions } from './engineQueue.js';
import { parseBestMove, parseInfoLine, type UciEval } from './uci.js';

import engineUrl from 'stockfish/bin/stockfish-19-lite-single.js?url';
import wasmUrl from 'stockfish/bin/stockfish-19-lite-single.wasm?url';

export interface StockfishApi {
  ready: boolean;
  /** Latest streamed evaluation (best line) for the analysed position. */
  evaluation: UciEval | null;
  /** Top candidate lines (MultiPV), ranked best-first. */
  lines: UciEval[];
  /** Analyse a FEN progressively; `multipv` controls how many lines to return. */
  analyse: (fen: string, opts?: AnalysisOptions) => void;
  /** Ask for the best move at a skill level; resolves with a UCI move. */
  bestMove: (fen: string, opts?: BestMoveOptions) => Promise<string | null>;
  stop: () => void;
}

/**
 * Stockfish 19 lite, bundled with the app so it starts fast and works offline.
 * It is single-threaded, so it does not need COOP/COEP headers. The script runs
 * as the worker itself and reads the URL of its WASM file from the hash.
 */
function createWorker(): Worker {
  return new Worker(`${engineUrl}#${encodeURIComponent(new URL(wasmUrl, location.href).href)}`);
}

/**
 * Exposes a small UCI driver: set a position, get a streamed eval, and request
 * the best move.
 */
export function useStockfish(): StockfishApi {
  const queueRef = useRef<EngineQueue | null>(null);
  const [ready, setReady] = useState(false);
  const [evaluation, setEvaluation] = useState<UciEval | null>(null);
  const [lines, setLines] = useState<UciEval[]>([]);
  const linesRef = useRef<Record<number, UciEval>>({});

  useEffect(() => {
    let worker: Worker;
    const queue = new EngineQueue((cmd) => worker.postMessage(cmd), () => {
      worker.terminate();
      start();
    });

    const handleMessage = (ev: MessageEvent) => {
      const line = String(ev.data);
      if (line.includes('uciok') || line.includes('readyok')) setReady(true);
      const info = queue.analysing ? parseInfoLine(line) : null;
      if (info) {
        const rank = info.multipv ?? 1;
        linesRef.current[rank] = info;
        if (rank === 1) setEvaluation(info);
        // Rebuild the ranked list (1..N) from what we've collected.
        const ranked = Object.keys(linesRef.current)
          .map(Number)
          .sort((a, b) => a - b)
          .map((r) => linesRef.current[r]!);
        setLines(ranked);
      }
      if (line.startsWith('bestmove')) queue.handleBestMove(parseBestMove(line));
    };

    const start = () => {
      worker = createWorker();
      worker.onmessage = handleMessage;
      worker.onerror = (error) => {
        console.error('Stockfish failed:', error.message);
        setReady(false);
        queue.dispose(); // the bot must not wait for an answer that never comes
      };
      worker.postMessage('uci');
      worker.postMessage('isready');
    };
    try {
      start();
    } catch {
      return;
    }
    queueRef.current = queue;

    return () => {
      queue.dispose();
      worker.terminate();
      queueRef.current = null;
    };
  }, []);

  /**
   * Analyse a position, refining progressively. Stockfish streams an
   * `info depth N score …` line for every depth from 1 up to `maxDepth`, so the
   * eval bar starts moving almost immediately (≈depth 10) and keeps sharpening
   * up to `maxDepth` (30). We keep the previous eval visible while it deepens
   * instead of blanking it, for a smooth refinement.
   */
  const analyse = useCallback((fen: string, opts?: AnalysisOptions) => {
    linesRef.current = {};
    queueRef.current?.analyse(fen, opts);
  }, []);

  const bestMove = useCallback(
    (fen: string, opts?: BestMoveOptions): Promise<string | null> =>
      queueRef.current?.bestMove(fen, opts) ?? Promise.resolve(null),
    [],
  );

  const stop = useCallback(() => queueRef.current?.stop(), []);

  return { ready, evaluation, lines, analyse, bestMove, stop };
}
