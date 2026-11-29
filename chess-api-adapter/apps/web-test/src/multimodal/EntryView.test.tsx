import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { EntryView } from './EntryView';
import { LabApi, type Entry } from './api';

const entry: Entry = { id: 'entry', label: 'Synthetic observation', createdAt: '2026-01-01T00:00:00Z', assets: [], events: [] };
const render = (value: Entry) => renderToStaticMarkup(<EntryView api={new LabApi()} entry={value} transcript={null} transcribe={() => {}} />);

describe('retained analysis view', () => {
  it('recovers the transcript summary from retained events after a page reload', () => {
    const html = render({ ...entry, events: [{ source: 'transcript', kind: 'transcription', occurredAt: null,
      clockDomain: 'unknown-import', details: { text: 'Synthetic retained transcript', assetId: 'audio', segments: [{ startMs: 0, endMs: 1000, text: 'Synthetic retained transcript' }] } }] });
    expect(html).toContain('<h3>Backend transcript (annotation, not move proof)</h3>');
    expect(html).toContain('<p>Synthetic retained transcript</p>');
    expect(html).toContain('Source occurrence: unknown');
  });

  it('labels a parsed recording import without calling its original an undecoded raw HCI log', () => {
    const html = render({ ...entry, assets: [{ id: 'log', kind: 'phone-log', parser: 'chess-board-recording-v1', mimeType: 'application/json',
      size: 100, capturedAt: null, receivedAt: entry.createdAt, clockDomain: 'recording:synthetic' }] });
    expect(html).toContain('Recording v1 observations retained; original timestamps and bytes preserved. Not a radio/HCI decoder.');
    expect(html).not.toContain('Opaque original phone/HCI log;');
  });

  it('continues to label unsupported original logs as opaque', () => {
    const html = render({ ...entry, assets: [{ id: 'log', kind: 'phone-log', mimeType: 'application/octet-stream',
      size: 100, capturedAt: null, receivedAt: entry.createdAt, clockDomain: 'unknown' }] });
    expect(html).toContain('Opaque original phone/HCI log; no decoder or successful command inference claimed.');
    expect(html).not.toContain('Recording v1 observations retained;');
  });
});
