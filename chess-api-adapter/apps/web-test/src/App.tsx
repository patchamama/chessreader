import { useCallback, useEffect, useRef, useState } from 'react';
import {
  boardsEqual,
  boardToFen,
  fenToBoard,
  clearLeds,
  MockAdapter,
  WebBluetoothTransport,
  WebSerialTransport,
  type BoardState,
  type ConnectionStatus,
  type PlacementEvent,
  type RemoteSide,
} from 'chess-board-link';
import { ChessBoard, PIECE_SET_OPTIONS } from './components/ChessBoard.js';
import { EvalBar } from './components/EvalBar.js';
import { FenPanel } from './components/FenPanel.js';
import { BoardTabs } from './components/BoardTabs.js';
import { PhysicalControls } from './components/PhysicalControls.js';
import { appendLogEntry, EventLog, type LogEntry, type LogKind } from './components/EventLog.js';
import { MovesPanel } from './components/MovesPanel.js';
import { AnalysisPanel } from './components/AnalysisPanel.js';
import { useChessGame } from './game/useChessGame.js';
import { useStockfish } from './game/useStockfish.js';
import { buildCandidates } from './game/candidates.js';
import { useBoardSessions } from './boards/useBoardSessions.js';
import { START_FEN } from './boards/boardStorage.js';
import { runMockDemo } from './boards/mockDemo.js';
import { illuminateSquares, mirrorMove, subscribeBoard, syncPosition } from './boards/boardIntegration.js';
import { LedControls } from './components/LedControls.js';
import { BoardLab } from './components/BoardLab.js';
import { useTheme } from './useTheme.js';
import { PlayIcon, PauseIcon, SunIcon, MoonIcon } from './components/Icons.js';
import { APP_VERSION } from './version.js';

const BOARD_THEMES = ['brown', 'blue', 'green', 'grey'] as const;

export function App() {
  const sessionsApi = useBoardSessions();
  const { registry, sessions, activeId, setActiveId, ensureSession, updateSession, updateConfig, getAdapter, connectBoard, removeSession } = sessionsApi;

  const active = sessions[activeId];
  const game = useChessGame(active?.fen ?? START_FEN);
  const sf = useStockfish();
  const { theme, toggle: toggleTheme } = useTheme();

  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [knownDevices, setKnownDevices] = useState<string[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [hoverHl, setHoverHl] = useState<{ from: string; to: string } | null>(null);
  const adapter = getAdapter(activeId);
  // Only the bot's moves come from the app; without it, both sides are free to play on the board.
  const remoteSide: RemoteSide = !active?.config.botEnabled ? 'none' : active.config.botPlaysWhite ? 'w' : 'b';
  const [physicalState, setPhysicalState] = useState<BoardState>(() => [...adapter.getState()]);
  const [placement, setPlacement] = useState<PlacementEvent | null>(null);
  const [gameOwner, setGameOwner] = useState(activeId);
  const currentAdapter = useRef(adapter);
  currentAdapter.current = adapter;
  const currentFen = useRef(game.fen);
  currentFen.current = game.fen;

  const append = useCallback((text: string, kind: LogKind = 'info') => {
    setLog((l) => appendLogEntry(l, { ts: new Date().toLocaleTimeString(), text, kind }));
  }, []);

  // Make sure the active board has a session.
  useEffect(() => {
    if (!sessions[activeId]) ensureSession(activeId);
  }, [activeId, sessions, ensureSession]);

  // List paired BLE devices (for one-click reconnect after refresh).
  useEffect(() => {
    WebBluetoothTransport.getKnownDevices()
      .then((d) => setKnownDevices(d.map((x) => x.id)))
      .catch(() => {});
  }, []);

  // When switching tabs, load that board's saved position into the game.
  useEffect(() => {
    game.loadFen(active?.fen ?? START_FEN);
    setGameOwner(activeId);
    setStatus(adapter.status);
    setPlacement(null);
    setPhysicalState([...adapter.getState()]);
    if (adapter.deviceId) updateSession(activeId, { deviceId: adapter.deviceId, deviceName: adapter.deviceName });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  // Analyse the current position whenever it changes and the engine is ready.
  useEffect(() => {
    // Against the bot a quick evaluation is enough, and the engine is free for its next move.
    if (sf.ready) sf.analyse(game.fen, active?.config.botEnabled ? { maxDepth: 12, multipv: 3 } : { maxDepth: 30, multipv: 10 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.fen, sf.ready, active?.config.botEnabled]);

  // Persist the active board's game on every move.
  useEffect(() => {
    if (gameOwner === activeId) updateSession(activeId, { fen: game.fen, pgn: game.pgn });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.fen, game.pgn, gameOwner, activeId]);

  // Bot: when it's the bot's turn, ask Stockfish and apply its move.
  useEffect(() => {
    const cfg = active?.config;
    if (gameOwner !== activeId || !cfg?.botEnabled || game.result !== 'in_progress') return;
    const botColor = cfg.botPlaysWhite ? 'w' : 'b';
    if (game.turn !== botColor) return;
    let cancelled = false;
    sf.bestMove(game.fen, { skill: cfg.botSkill, movetime: 800 }).then((uci) => {
      if (cancelled) return;
      if (!uci) append('bot: the engine gave no move', 'error');
      else {
        const m = game.move(uci);
        if (m) {
          append(`bot: ${m.san}`, 'bot');
          mirrorOnPhysical(uci);
        } else {
          append(`bot: the engine answered ${uci}, which is not legal here`, 'error');
        }
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.fen, active?.config, activeId, gameOwner]);

  // Tell a connected board when the bot starts, stops or changes color.
  useEffect(() => {
    if (adapter.status !== 'connected') return;
    adapter.setRemoteSide?.(remoteSide).catch((e: Error) => append(`players: ${e.message}`, 'error'));
  }, [adapter, remoteSide, append]);

  useEffect(() => subscribeBoard(adapter, {
    status: (s) => {
      setStatus(s);
      if (s !== 'connected') setPlacement(null);
      append(`[${adapter.id}] status: ${s}`, 'status');
      if (s === 'connected' && adapter.deviceId) {
        updateSession(adapter.id, { deviceId: adapter.deviceId, deviceName: adapter.deviceName });
      }
    },
    boardState: (state) => setPhysicalState([...state]),
    move: (m) => {
      // A move made on the physical board — apply it to the game if legal.
      const applied = game.move(m.uci);
      append(
        `board move: ${m.uci}${applied ? ` (${applied.san})` : ' (ignored — illegal here)'}`,
        'received',
      );
    },
    placement: setPlacement,
    moveCompleted: (m) => append(`board completed: ${m.san ?? m.uci}`, 'received'),
    io: ({ direction, bytes }) => {
      const hex = Array.from(bytes.slice(0, 16))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join(' ');
      append(`${direction === 'sent' ? '→ board' : '← board'}: ${hex}`, direction);
    },
    error: (e) => append(`[${adapter.id}] ${e.message}`, 'error'),
  }), [adapter, game.move, append, updateSession]);

  async function connect(useKnownDevice: boolean) {
    if (adapter.status === 'connected' || adapter.status === 'connecting') return;
    try {
      setStatus('connecting');
      const deviceId = useKnownDevice ? active?.deviceId : undefined;
      await connectBoard(activeId, { deviceId, fen: game.fen, remoteSide });
      setKnownDevices((await WebBluetoothTransport.getKnownDevices()).map(device => device.id));
    } catch (e) {
      if (currentAdapter.current === adapter) setStatus('error');
      append(`connect failed: ${(e as Error).message}`, 'error');
    }
  }

  async function disconnect() {
    try { await adapter.disconnect(); }
    catch (e) { append(`disconnect failed: ${(e as Error).message}`, 'error'); }
  }

  async function removeBoard(id: string) {
    try {
      await removeSession(id);
    } catch (e) { append(`remove failed: ${(e as Error).message}`, 'error'); }
  }

  function mirrorOnPhysical(uci: string) {
    void mirrorMove(adapter, uci, () => currentFen.current).catch((e: Error) => append(`board: ${e.message}`, 'error'));
  }

  function syncPhysical(fen: string) {
    void syncPosition(adapter, fen).catch((e: Error) => append(`board: ${e.message}`, 'error'));
  }

  // User moves on the on-screen board: validated by chess.js, then mirrored to
  // the physical board, which lights the move to play.
  function onUserMove(uci: string) {
    const m = game.move(uci);
    if (!m) return;
    append(`you: ${m.san}`, 'you');
    mirrorOnPhysical(m.lan);
  }

  const reg = registry.get(activeId);
  const supportsLeds = !!adapter.setLeds;
  const connectionAvailable = activeId === 'mock' || (reg?.transportType === 'serial'
    ? WebSerialTransport.isSupported() : WebBluetoothTransport.isSupported());
  const cfg = active?.config;
  const pieceSet = cfg?.pieceSet ?? 'cburnett';
  const boardTheme = cfg?.boardTheme ?? 'brown';
  // Build clickable candidate moves from the engine's MultiPV lines.
  const candidates = buildCandidates(game.fen, sf.lines);

  return (
    <div className="app">
      <header className="banner">
        <strong>chess-board-link</strong> · web test
        <span className="version">v{APP_VERSION}</span>
        <button
          type="button"
          className="theme-toggle"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </button>
      </header>

      <BoardTabs
        boards={registry.list()}
        sessions={sessions}
        activeId={activeId}
        onSelect={setActiveId}
        onAdd={(id) => {
          ensureSession(id);
          setActiveId(id);
        }}
        onRemove={(id) => void removeBoard(id)}
      />

      <PhysicalControls
        status={status}
        isMock={activeId === 'mock'}
        connectionAvailable={connectionAvailable}
        transportType={reg?.transportType ?? 'bluetooth'}
        hasKnownDevice={reg?.transportType === 'bluetooth' && activeId !== 'mock'
          && !!active?.deviceId && knownDevices.includes(active.deviceId)}
        supportsLeds={supportsLeds}
        lightsMoves={!!adapter.showMove}
        onSyncPosition={adapter.setPosition ? () => syncPhysical(game.fen) : undefined}
        canHighlight={!!game.lastMove}
        onConnect={() => void connect(false)}
        onReconnect={() => void connect(true)}
        onDisconnect={() => void disconnect()}
        onHighlightLast={() => game.lastMove && mirrorOnPhysical(game.lastMove.uci)}
        onClearLeds={() => void clearLeds(adapter).catch((e: Error) => append(`led: ${e.message}`, 'error'))}
        onComparePositions={() => append(boardsEqual(adapter.getState(), fenToBoard(game.fen))
          ? 'Physical position matches the game' : 'Physical position differs from the game')}
        onShowPhysicalState={() => setPhysicalState([...adapter.getState()])}
      />

      <aside className="physical-state" aria-label="Physical board state">
        <h3>Physical board</h3>
        <p>{active?.deviceName ?? adapter.name} · {status}</p>
        <input aria-label="Physical placement" readOnly value={boardToFen(physicalState)} />
        {placement && !placement.arranged && <p role="alert" className="arrange-pieces">
          Arrange the pieces to match the screen{placement.misplaced.length > 0 && `. Check: ${placement.misplaced.join(', ')}`}
        </p>}
        <p>Placement only — turn, castling rights and history belong to the game.</p>
        {!connectionAvailable && <p role="alert">This browser does not support this board transport. Use Chromium on HTTPS or localhost.</p>}
      </aside>

      {adapter.showMove && !supportsLeds
        ? <p className="note">{adapter.name} lights each move you play on screen. It cannot light other squares.</p>
        : <LedControls key={`leds-${activeId}`} enabled={status === 'connected' && supportsLeds}
            onIlluminate={text => void illuminateSquares(adapter, text).catch((e: Error) => append(`led: ${e.message}`, 'error'))} />}

      <BoardLab key={`lab-${activeId}`} board={adapter} recorder={sessionsApi.recorder}
        sessionId={sessionsApi.recorder.attach(adapter)} />

      <section className="controls">
        {activeId === 'mock' && (
          <button
            type="button"
            disabled={status !== 'connected'}
            title="Reset the Mock game and play 1.e4 e5 2.Nf3 without hardware"
            onClick={() => {
              if (!(adapter instanceof MockAdapter)) return;
              updateConfig(activeId, { botEnabled: false });
              void runMockDemo(adapter, () => { game.reset(); }).catch((e: Error) =>
                append(`demo: ${e.message}`, 'error'),
              );
            }}
          >
            Run demo
          </button>
        )}
        <label>
          <input
            type="checkbox"
            checked={cfg?.flipped ?? false}
            onChange={(e) => updateConfig(activeId, { flipped: e.target.checked })}
          />
          Flip
        </label>
        <button
          type="button"
          className={`play-btn ${cfg?.botEnabled ? 'playing' : ''}`}
          disabled={!sf.ready}
          onClick={() => updateConfig(activeId, { botEnabled: !cfg?.botEnabled })}
          title={cfg?.botEnabled ? 'Stop playing vs bot' : 'Play vs bot'}
        >
          {cfg?.botEnabled ? <PauseIcon /> : <PlayIcon />}
          {cfg?.botEnabled ? 'Stop bot' : sf.ready ? 'Play vs bot' : 'Bot loading…'}
        </button>
        <label>
          Bot plays&nbsp;
          <select
            value={cfg?.botPlaysWhite ? 'w' : 'b'}
            onChange={(e) => updateConfig(activeId, { botPlaysWhite: e.target.value === 'w' })}
          >
            <option value="b">Black</option>
            <option value="w">White</option>
          </select>
        </label>
        <label>
          Skill&nbsp;
          <input
            type="range"
            min={0}
            max={20}
            value={cfg?.botSkill ?? 5}
            onChange={(e) => updateConfig(activeId, { botSkill: Number(e.target.value) })}
          />
          {cfg?.botSkill ?? 5}
        </label>
        <button type="button" onClick={() => { syncPhysical(game.reset()); updateSession(activeId, { fen: START_FEN, pgn: '' }); }}>
          New game
        </button>
        <button type="button" onClick={() => syncPhysical(game.undo())}>Undo</button>
        <label>
          Pieces&nbsp;
          <select
            value={pieceSet}
            onChange={(e) => updateConfig(activeId, { pieceSet: e.target.value })}
          >
            {PIECE_SET_OPTIONS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Board&nbsp;
          <select
            value={boardTheme}
            onChange={(e) => updateConfig(activeId, { boardTheme: e.target.value })}
          >
            {BOARD_THEMES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </label>
      </section>

      <div className="layout">
        <EvalBar evaluation={sf.evaluation} sideToMove={game.turn} />
        <div className="board-col">
          <ChessBoard
            fen={game.fen}
            legalTargets={game.legalTargets}
            onMove={onUserMove}
            lastMove={game.lastMove}
            highlight={hoverHl}
            flipped={cfg?.flipped}
            pieceSet={pieceSet}
            boardTheme={boardTheme}
          />
          <AnalysisPanel
            depth={sf.evaluation?.depth}
            candidates={candidates}
            sideToMove={game.turn}
            pieceSet={pieceSet}
            onPlay={(uci) => onUserMove(uci)}
            onHover={(uci) =>
              setHoverHl(uci ? { from: uci.slice(0, 2), to: uci.slice(2, 4) } : null)
            }
          />
        </div>
        <div className="side">
          <FenPanel fen={game.fen} turn={game.turn} result={game.result} evaluation={sf.evaluation} />
          <MovesPanel history={game.history} />
          <EventLog log={log} />
        </div>
      </div>

      <footer className="note">
        Web Bluetooth / Web Serial need a Chromium browser over https or localhost.
        Moving on screen lights the move on the physical board (boards with LEDs).
        Physical moves are applied to the game when legal. Sessions persist across
        refreshes; click Reconnect to re-link a paired board.
      </footer>
    </div>
  );
}
