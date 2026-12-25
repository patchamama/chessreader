import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PhysicalControls } from './PhysicalControls.js';
import { LedControls } from './LedControls.js';

const noop = () => {};
const props = {
  status: 'disconnected' as const, transportType: 'bluetooth' as const,
  hasKnownDevice: true, supportsLeds: true, canHighlight: true,
  onConnect: noop, onReconnect: noop, onDisconnect: noop,
  onHighlightLast: noop, onClearLeds: noop, onComparePositions: noop, onShowPhysicalState: noop,
};
const button = (html: string, label: string) => html.match(new RegExp(`<button([^>]*)>${label}</button>`))?.[1];

it('blocks duplicate connecting requests and offers reconnect only for available paired BLE hardware', () => {
  const connecting = renderToStaticMarkup(<PhysicalControls {...props} status="connecting" />);
  expect(button(connecting, 'Connect \\(Bluetooth\\)')).toContain('disabled');
  expect(button(connecting, 'Reconnect')).toContain('disabled');
  const unsupported = renderToStaticMarkup(<PhysicalControls {...props} connectionAvailable={false} />);
  expect(button(unsupported, 'Connect \\(Bluetooth\\)')).toContain('disabled');
  expect(button(unsupported, 'Reconnect')).toContain('disabled');
  expect(renderToStaticMarkup(<PhysicalControls {...props} transportType="serial" />)).not.toContain('Reconnect');
  expect(renderToStaticMarkup(<PhysicalControls {...props} isMock />)).not.toContain('Reconnect');
});

it('preserves connect, disconnect and LED capability controls and never claims to infer full game state', () => {
  const ready = renderToStaticMarkup(<PhysicalControls {...props} />);
  expect(button(ready, 'Connect \\(Bluetooth\\)')).not.toContain('disabled');
  expect(button(ready, 'Reconnect')).not.toContain('disabled');
  const connected = renderToStaticMarkup(<PhysicalControls {...props} status="connected" />);
  expect(button(connected, 'Disconnect')).not.toContain('disabled');
  expect(button(connected, 'Highlight last move')).not.toContain('disabled');
  expect(button(connected, 'Clear LEDs')).not.toContain('disabled');
  expect(connected).toContain('Compare with game');
  expect(connected).not.toContain('Sync from board');
  const noLeds = renderToStaticMarkup(<PhysicalControls {...props} status="connected" supportsLeds={false} />);
  expect(button(noLeds, 'Clear LEDs')).toContain('disabled');
  const ledDisabled = renderToStaticMarkup(<LedControls enabled={false} onIlluminate={noop} />);
  expect(ledDisabled).toContain('<fieldset disabled="">');
  expect(ledDisabled).toContain('Connect a board with LED support');
  const ledEnabled = renderToStaticMarkup(<LedControls enabled onIlluminate={noop} />);
  expect(ledEnabled).not.toContain('<fieldset disabled');
  expect(ledEnabled).toContain('aria-label="LED squares"');
  expect(ledEnabled).toContain('Replaces the whole LED selection');
});
