export interface AnalysisOptions {
  maxDepth?: number;
  multipv?: number;
}

export interface BestMoveOptions {
  skill?: number;
  movetime?: number;
}

/** The single-thread engine reads `stop` only between iterations, which can take a minute when deep. */
export const STOP_TIMEOUT_MS = 300;

interface Search {
  commands: string[];
  /** Set for bot moves; analysis has nobody waiting for its answer. */
  resolve?: (uci: string | null) => void;
}

/**
 * Runs one search at a time on a UCI engine shared by the analysis and the bot.
 *
 * The engine answers every search with a `bestmove`, also one interrupted with
 * `stop`, and does not say which position it is for. The next search therefore
 * starts only after that answer; otherwise the bot would receive a move for the
 * previous position.
 */
export class EngineQueue {
  private active: Search | null = null;
  private stopping = false;
  private stopTimer: ReturnType<typeof setTimeout> | undefined;
  private nextMove: Search | null = null;
  private nextAnalysis: Search | null = null;

  /** `restart` must replace the engine with an idle one that never reports the old search. */
  constructor(
    private readonly send: (cmd: string) => void,
    private readonly restart?: () => void,
  ) {}

  /** Whether evaluations arriving now belong to the latest analysis. */
  get analysing(): boolean {
    return this.active !== null && !this.active.resolve && !this.stopping;
  }

  /** Analyse a position. Replaces an earlier analysis and waits for a bot move. */
  analyse(fen: string, { maxDepth = 30, multipv = 1 }: AnalysisOptions = {}): void {
    this.nextAnalysis = {
      commands: [
        `setoption name MultiPV value ${multipv}`, `position fen ${fen}`, `go depth ${maxDepth}`,
      ],
    };
    if (!this.active?.resolve) this.interrupt();
    this.startNext();
  }

  /** Find a move, interrupting any search. Resolves with null if it is replaced. */
  bestMove(fen: string, { skill, movetime = 1000 }: BestMoveOptions = {}): Promise<string | null> {
    return new Promise((resolve) => {
      this.nextMove?.resolve?.(null);
      this.nextMove = {
        commands: [
          'setoption name MultiPV value 1',
          ...(skill === undefined ? [] : [`setoption name Skill Level value ${skill}`]),
          `position fen ${fen}`,
          `go movetime ${movetime}`,
        ],
        resolve,
      };
      this.interrupt();
      this.startNext();
    });
  }

  /** Call for every `bestmove` line: it always ends the active search. */
  handleBestMove(uci: string | null): void {
    clearTimeout(this.stopTimer);
    const finished = this.active;
    const interrupted = this.stopping;
    this.active = null;
    this.stopping = false;
    finished?.resolve?.(interrupted ? null : uci);
    this.startNext();
  }

  /** Stop searching and forget what was waiting. */
  stop(): void {
    this.nextMove?.resolve?.(null);
    this.nextMove = null;
    this.nextAnalysis = null;
    this.interrupt();
  }

  /** Stop for good: resolves whatever is pending and never restarts the engine. */
  dispose(): void {
    this.stop();
    clearTimeout(this.stopTimer);
    this.active?.resolve?.(null);
    this.active = null;
  }

  private interrupt(): void {
    if (!this.active || this.stopping) return;
    this.stopping = true;
    this.send('stop');
    if (!this.restart) return;
    this.stopTimer = setTimeout(() => {
      this.restart?.();
      this.handleBestMove(null);
    }, STOP_TIMEOUT_MS);
  }

  private startNext(): void {
    if (this.active) return;
    if (this.nextMove) {
      this.active = this.nextMove;
      this.nextMove = null;
    } else {
      this.active = this.nextAnalysis;
      this.nextAnalysis = null;
    }
    this.active?.commands.forEach((cmd) => this.send(cmd));
  }
}
