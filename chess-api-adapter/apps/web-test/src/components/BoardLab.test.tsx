import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MockAdapter } from 'chess-board-link';
import { LabRecorder } from '../boards/lab/recorder.js';
import { BoardLab } from './BoardLab.js';

it('shows tracked-state and export boundaries, safe controls and separately labeled human evidence', () => {
  const board = new MockAdapter(); const recorder = new LabRecorder(); const sessionId = recorder.attach(board);
  const html = renderToStaticMarkup(<BoardLab board={board} recorder={recorder} sessionId={sessionId} />);
  for (const text of ['cached/tracked', 'not a fresh sensor query', 'Expected result', 'Observed result', 'Correct', 'Incorrect', 'Uncertain', 'Export recording', 'New recording', 'before reload', 'archived', 'Inspect square', 'Highlight UCI', 'Illuminate squares', 'Clear lab LEDs']) expect(html).toContain(text);
  expect(html).toContain('<fieldset disabled="">');
  expect(html).not.toContain('Raw command');
  expect(html).not.toContain('firmware accepted');
});

it('enables supported public LED controls and exposes retained archive choices', async () => {
  const board = Object.assign(new MockAdapter(), { setLeds: async () => {} }); await board.connect();
  const recorder = new LabRecorder(); const sessionId = recorder.attach(board); recorder.newRun();
  const html = renderToStaticMarkup(<BoardLab board={board} recorder={recorder} sessionId={sessionId} />);
  expect(html).not.toContain('<fieldset disabled');
  for (const run of recorder.runs()) expect(html).toContain(run.runId);
  await board.disconnect();
});
