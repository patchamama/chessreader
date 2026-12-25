import { useState } from 'react';

export function LedControls({ enabled, onIlluminate }: { enabled: boolean; onIlluminate: (text: string) => void }) {
  const [squares, setSquares] = useState('e2 e4');
  return (
    <form className="led-controls" onSubmit={event => { event.preventDefault(); onIlluminate(squares); }}>
      <fieldset disabled={!enabled}>
        <legend>Board LEDs</legend>
        <label>Squares <input value={squares} onChange={event => setSquares(event.target.value)}
          placeholder="e2 e4" aria-label="LED squares" /></label>
        <button type="submit">Illuminate squares</button>
        <p>Use a1–h8, separated by spaces or commas. Replaces the whole LED selection.</p>
      </fieldset>
      {!enabled && <p>Connect a board with LED support to enable illumination.</p>}
    </form>
  );
}
