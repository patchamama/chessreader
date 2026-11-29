import { describe, expect, it, vi } from 'vitest';
import { LabApi } from './api';

describe('fixed HTTP contract with fake fetch only', () => {
  it('sends original Bluetooth file bytes without parsing or rounding large timestamps', async () => {
    const request = vi.fn<typeof fetch>(async () => new Response('{}'));
    const original = '[\n  {"snoop_timestamp": 63868256000000001}\n]\n';
    const file = new Blob([original], { type: 'application/json' });
    await new LabApi(request).bluetoothFile('entry A', file);
    expect(request.mock.calls[0]?.[0]).toBe('/api/multimodal/entries/entry%20A/bluetooth');
    const init = request.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
    expect(init.body).toBe(file);
    expect(await (init.body as Blob).text()).toBe(original);
  });
  it('retains imported unknown time and source clock, never invents capture date', async () => {
    const request = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ id: 'asset' })));
    const api = new LabApi(request);
    await api.upload('entry A', new Blob(['audio'], { type: 'audio/wav' }), 'audio', { occurredAt: null, clockDomain: 'unknown-import' }, 'sample.wav');
    expect(request.mock.calls[0]?.[0]).toBe('/api/multimodal/entries/entry%20A/assets?kind=audio&clockDomain=unknown-import');
    const init = request.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(init.headers).get('x-original-name')).toBe('sample.wav');
    expect(init.body).toBeInstanceOf(Blob);
  });
  it('surfaces HTTP failures including a non-JSON error instead of claiming save success', async () => {
    const api = new LabApi(async () => new Response('tool unavailable', { status: 503 }));
    await expect(api.health()).rejects.toThrow('503: tool unavailable');
  });
  it('preserves event timing and transcription language without rewriting timestamps', async () => {
    const request = vi.fn<typeof fetch>(async () => new Response('{}'));
    const api = new LabApi(request);
    const event = { source: 'motion', kind: 'baseline', occurredAt: '2026-01-01T00:00:00.000Z', clockDomain: 'browser-session-x', relativeMs: 12, details: { intervalMs: 500 } };
    await api.event('one', event);
    expect(JSON.parse(String((request.mock.calls[0]?.[1] as RequestInit).body))).toEqual(event);
    await api.transcribe('one', 'audio-id', 'es');
    expect(JSON.parse(String((request.mock.calls[1]?.[1] as RequestInit).body))).toEqual({ assetId: 'audio-id', language: 'es' });
  });
});
