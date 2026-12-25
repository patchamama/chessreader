import type { ConnectionStatus } from 'chess-board-link';

interface PhysicalControlsProps {
  status: ConnectionStatus;
  isMock?: boolean;
  connectionAvailable?: boolean;
  transportType: 'bluetooth' | 'serial';
  hasKnownDevice: boolean;
  supportsLeds: boolean;
  /** The board lights app moves by itself, so there is nothing to highlight manually. */
  lightsMoves?: boolean;
  /** Offered only on boards whose position can be replaced. */
  onSyncPosition?: () => void;
  canHighlight: boolean;
  onConnect: () => void;
  onReconnect: () => void;
  onDisconnect: () => void;
  onHighlightLast: () => void;
  onClearLeds: () => void;
  onComparePositions: () => void;
  onShowPhysicalState: () => void;
}

/** Buttons to interact with the physical board, enabled per capability. */
export function PhysicalControls(p: PhysicalControlsProps) {
  const connected = p.status === 'connected';
  const busy = connected || p.status === 'connecting';
  const available = p.connectionAvailable !== false;
  const label = p.isMock ? '(Mock)' : p.transportType === 'serial' ? '(USB)' : '(Bluetooth)';
  return (
    <div className="physical-controls">
      <button type="button" onClick={p.onConnect} disabled={busy || !available}>
        Connect {label}
      </button>
      {!p.isMock && p.transportType === 'bluetooth' && <button
        type="button"
        onClick={p.onReconnect}
        disabled={busy || !available || !p.hasKnownDevice}
        title={p.hasKnownDevice ? 'Reconnect to the last paired device' : 'No saved device'}
      >
        Reconnect
      </button>}
      <button type="button" onClick={p.onDisconnect} disabled={!connected}>
        Disconnect
      </button>
      <button
        type="button"
        onClick={p.onHighlightLast}
        disabled={!connected || !p.supportsLeds || !p.canHighlight}
        title={p.supportsLeds ? 'Light the last move on the board'
          : p.lightsMoves ? 'This board lights moves when they are played' : 'This board has no LEDs'}
      >
        Highlight last move
      </button>
      <button
        type="button"
        onClick={p.onClearLeds}
        disabled={!connected || !p.supportsLeds}
      >
        Clear LEDs
      </button>
      {p.onSyncPosition && <button type="button" onClick={p.onSyncPosition} disabled={!connected}
        title="Make the board continue from the position on screen">
        Send position to board
      </button>}
      <button type="button" onClick={p.onComparePositions} disabled={!connected}>
        Compare with game
      </button>
      <button type="button" onClick={p.onShowPhysicalState} disabled={!connected}>
        Show physical state
      </button>
      <span className={`status status-${p.status}`}>{p.status}</span>
    </div>
  );
}
