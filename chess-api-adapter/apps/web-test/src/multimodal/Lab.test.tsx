import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Lab } from './Lab';
import { LabApi } from './api';
import { EntryView } from './EntryView';

describe('UI static contract — fake API; SSR is not physical/browser proof', () => {
  it('renders explicit source controls and makes no startup HTTP/media requests', () => {
    const request = vi.fn<typeof fetch>();
    const html = renderToStaticMarkup(<Lab api={new LabApi(request)} />);
    expect(request).not.toHaveBeenCalled();
    expect(html).toContain('List browser-offered devices');
    expect(html).toContain('Start camera preview');
    expect(html).toContain('Start microphone recording');
    expect(html).toContain('Live camera preview');
    expect(html).toContain('No browser speech model is downloaded');
    expect(html).not.toContain('RECORDING / permission requested');
  });
  it('shows source dates, raw BLE bytes/direction, separate receipts and unknown clocks without inventing alignment', () => {
    const html = renderToStaticMarkup(<EntryView api={new LabApi()} transcribe={() => {}} transcript={null} entry={{ id: 'entry', label: 'test', createdAt: 'receipt-created', assets: [{ id: 'log', kind: 'phone-log', mimeType: 'application/octet-stream', size: 4, receivedAt: 'server-receipt', capturedAt: null, clockDomain: 'unknown-import' }], events: [{ source: 'bluetooth', kind: 'observation', clockDomain: 'phone-unknown', occurredAt: null, receivedAt: 'receipt-only', details: { direction: 'sent', bytes: [1, 2], sourceDate: 'original-date' } }] }} />);
    expect(html).toContain('Original capture: unknown');
    expect(html).toContain('phone-unknown (not aligned');
    expect(html).toContain('receipt-only');
    expect(html).toContain('original-date');
    expect(html).toContain('sent');
    expect(html).toContain('bytes');
    expect(html).toContain('Opaque original');
  });
});
