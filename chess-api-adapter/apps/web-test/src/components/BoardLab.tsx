import { useState, useSyncExternalStore } from 'react';
import type { BoardAdapter } from 'chess-board-link';
import { inspectSquare, runLabCommand } from '../boards/lab/commands.js';
import type { LabRecorder } from '../boards/lab/recorder.js';

/** Observes the session-owned adapter; connection controls remain in PhysicalControls. */
export function BoardLab({ board, recorder, sessionId }: {
  board: BoardAdapter; recorder: LabRecorder; sessionId: string;
}) {
  useSyncExternalStore(recorder.subscribe, recorder.getVersion, recorder.getVersion);
  const runs = recorder.runs();
  const [selectedRun, setSelectedRun] = useState('');
  const [square, setSquare] = useState('e4');
  const [squares, setSquares] = useState('e2 e4');
  const [uci, setUci] = useState('e2e4');
  const [expected, setExpected] = useState('');
  const [observed, setObserved] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const runId = selectedRun || runs[runs.length - 1]!.runId;
  const connected = board.status === 'connected';
  const canLight = connected && !!board.setLeds;
  const canShowMove = canLight || (connected && !!board.showMove);

  async function execute(type: string, value?: string) {
    if (busy) return;
    setBusy(true);
    try {
      await runLabCommand(recorder, board, { type, value });
      setMessage('Public API fulfilled. Check the physical board; this is not firmware acceptance.');
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }

  function confirm(verdict: string) {
    try { recorder.confirm(sessionId, expected, observed, verdict); setMessage('Human confirmation saved to the current recording.'); }
    catch (error) { setMessage((error as Error).message); }
  }

  function download() {
    // Explicit local download only; no storage, network or automatic export.
    const url = URL.createObjectURL(new Blob([recorder.export(runId)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `${runId}.json`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return <section className="board-lab" aria-label="Board laboratory">
    <h3>Board laboratory · {board.name}</h3>
    <p>Use the connection controls above for Connect, Reconnect and Disconnect. No second connection is opened.</p>
    <p><strong>Square inspection is cached/tracked state, not a fresh sensor query.</strong> ChessUp infers it from the tracked game; it is not LED readback. Game FEN and history are not changed here.</p>
    <p>Adapter lifetime: <code>{sessionId}</code></p>
    <div className="lab-controls">
      <label>Square <input aria-label="Lab square" value={square} onChange={event => setSquare(event.target.value)} /></label>
      <button type="button" onClick={() => {
        try { const piece = inspectSquare(recorder, board, square); setMessage(`${square.trim().toLowerCase()}: ${piece ?? 'empty'} (cached/tracked)`); }
        catch (error) { setMessage((error as Error).message); }
      }}>Inspect square</button>
    </div>
    <fieldset disabled={!canShowMove || busy}>
      <legend>Public LED commands only</legend>
      <label>LED squares <input value={squares} onChange={event => setSquares(event.target.value)} /></label>
      <button type="button" disabled={!canLight} onClick={() => void execute('leds', squares)}>Illuminate squares</button>
      <label>UCI move <input value={uci} onChange={event => setUci(event.target.value)} /></label>
      <button type="button" onClick={() => void execute('highlight', uci)}>Highlight UCI</button>
      <button type="button" disabled={!canLight} onClick={() => void execute('clear')}>Clear lab LEDs</button>
      <p>Squares a1–h8, separated by spaces or commas. Replaces the full LED selection; highlighting lights the two UCI squares, not a game move. ChessUp only lights legal moves, which it then expects to be played.</p>
    </fieldset>
    {!canShowMove && <p>Connect a board with LED support to enable LED commands.</p>}
    <fieldset>
      <legend>Human verification (not an automated assertion)</legend>
      <label>Expected result <textarea value={expected} onChange={event => setExpected(event.target.value)} /></label>
      <label>Observed result <textarea value={observed} onChange={event => setObserved(event.target.value)} /></label>
      <button type="button" onClick={() => confirm('correct')}>Correct</button>
      <button type="button" onClick={() => confirm('incorrect')}>Incorrect</button>
      <button type="button" onClick={() => confirm('uncertain')}>Uncertain</button>
    </fieldset>
    <p role="status">{message}</p>
    <h4>Full recording</h4>
    <p>Records all observed events and full bytes, including inactive tabs, handshake and ACKs. Sent means a pre-write attempt. ChessUp outcomes report transport API fulfillment/rejection, never firmware acceptance. Other adapters have no write outcome telemetry.</p>
    <p>Recordings live in memory only: export before reload or closing this page. Tab removal retains events. New recording starts a boundary now; prior runs are archived, not erased. Export selects one whole run across all adapter lifetimes, independently of the grouped EventLog. In-flight attempts and outcomes can span a new-run boundary; export both runs to investigate them. Human confirmations always enter the current run.</p>
    <label>Recording to export <select value={runId} onChange={event => setSelectedRun(event.target.value)}>
      {runs.map(run => <option key={run.runId} value={run.runId}>{run.runId} · {run.count} events</option>)}
    </select></label>
    <button type="button" onClick={download}>Export recording</button>
    <button type="button" onClick={() => { recorder.newRun(); setSelectedRun(''); setMessage('New recording started; previous runs remain available for export.'); }}>New recording</button>
    <p>Exports can contain device identity and game data. Keep them local.</p>
  </section>;
}
