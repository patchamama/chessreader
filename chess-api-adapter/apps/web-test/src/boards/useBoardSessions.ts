import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createDefaultRegistry, type BoardAdapter, type ConnectOptions } from 'chess-board-link';
import { BoardConnections } from './boardConnections.js';
import { LabRecorder } from './lab/recorder.js';
import {
  type BoardConfig,
  type BoardSession,
  type BoardSessionsState,
  withoutSession,
  loadActiveBoardId,
  loadSessions,
  newSession,
  saveActiveBoardId,
  saveSessions,
} from './boardStorage.js';

/**
 * Manages several board sessions at once: persistence to localStorage, the
 * active board, live adapter instances (kept across tab switches), and
 * per-board config/FEN. The game engine lives in the App and reads/writes the
 * active session's fen/pgn through here.
 */
export function useBoardSessions() {
  const registry = useMemo(() => createDefaultRegistry(), []);
  const [{ sessions, activeId }, setState] = useState<BoardSessionsState>(() => ({
    sessions: loadSessions(), activeId: loadActiveBoardId() ?? 'chessnut',
  }));
  const setSessions = useCallback((update: (prev: Record<string, BoardSession>) => Record<string, BoardSession>) =>
    setState(prev => ({ ...prev, sessions: update(prev.sessions) })), []);
  const setActiveId = useCallback((id: string) => setState(prev => ({ ...prev, activeId: id })), []);
  // Live adapters by boardId — not serialisable, kept outside React state.
  const adapters = useRef<Record<string, BoardAdapter>>({});
  const connections = useMemo(() => new BoardConnections(), []);
  const recorder = useMemo(() => new LabRecorder(), []);
  const [, forceRender] = useState(0);

  // Persist whenever sessions or active board change.
  useEffect(() => saveSessions(sessions), [sessions]);
  useEffect(() => saveActiveBoardId(activeId), [activeId]);

  const ensureSession = useCallback((boardId: string): BoardSession => {
    let created: BoardSession | undefined;
    setSessions((prev) => {
      if (prev[boardId]) return prev;
      created = newSession(boardId);
      return { ...prev, [boardId]: created };
    });
    return created ?? sessions[boardId] ?? newSession(boardId);
  }, [sessions]);

  const updateSession = useCallback(
    (boardId: string, patch: Partial<BoardSession>) => {
      setSessions((prev) => ({
        ...prev,
        [boardId]: { ...(prev[boardId] ?? newSession(boardId)), ...patch },
      }));
    },
    [],
  );

  const updateConfig = useCallback(
    (boardId: string, patch: Partial<BoardConfig>) => {
      setSessions((prev) => {
        const s = prev[boardId] ?? newSession(boardId);
        return { ...prev, [boardId]: { ...s, config: { ...s.config, ...patch } } };
      });
    },
    [],
  );

  const getAdapter = useCallback((boardId: string): BoardAdapter => {
    let a = adapters.current[boardId];
    if (!a) {
      a = registry.create(boardId);
      // Subscribe before any connect/handshake, not when the tab UI mounts.
      recorder.attach(a);
      adapters.current[boardId] = a;
    }
    return a;
  }, [registry, recorder]);

  const connectBoard = useCallback((boardId: string, options?: ConnectOptions) =>
    connections.connect(getAdapter(boardId), options), [connections, getAdapter]);

  const removeSession = useCallback(
    async (boardId: string) => {
      const adapter = adapters.current[boardId];
      if (adapter) {
        await connections.remove(adapter);
        recorder.detach(adapter);
      }
      delete adapters.current[boardId];
      const fallback = registry.list().find(board => board.id !== boardId)!.id;
      setState(prev => withoutSession(prev, boardId, fallback));
    },
    [registry, connections, recorder],
  );

  return {
    registry,
    recorder,
    sessions,
    activeId,
    setActiveId,
    ensureSession,
    updateSession,
    updateConfig,
    getAdapter,
    connectBoard,
    removeSession,
    forceRender: () => forceRender((n) => n + 1),
  };
}
