import { describe, expect, it, vi } from 'vitest';
import { CaptureSession, type PendingArtifact } from './capture';
import { recordAudio, startSampling, type RecorderLike } from './media';

const time = (relativeMs: number) => ({ occurredAt: `2026-01-01T00:00:0${relativeMs}.000Z`, relativeMs, clockDomain: 'fake-browser' });
async function fakeSession() {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
  const session = new CaptureSession(async () => stream);
  await session.start('original-entry', { audio: true });
  return { session, stream, stop };
}
const settle = async () => { await Promise.resolve(); await Promise.resolve(); };

describe('FAKE camera sampling and audio recorder (no browser devices)', () => {
  it('retains baseline/change, skips unchanged frame, pins entry and cancels future timers', async () => {
    const { session } = await fakeSession();
    const artifacts: PendingArtifact[] = [];
    const callbacks: (() => void)[] = [];
    const cancel = vi.fn();
    let level = 0;
    const frame = vi.fn(async () => ({ pixels: new Uint8ClampedArray([level, level, level, 255]), blob: new Blob(['fake pixels']), width: 1, height: 1 }));
    const schedule = vi.fn((callback: () => void) => { callbacks.push(callback); return 42 as unknown as ReturnType<typeof setTimeout>; });
    startSampling(session, { intervalMs: 100, threshold: 0.1, frame, now: () => time(1), retain: item => artifacts.push(item), fail: vi.fn(), schedule, cancel });
    await settle();
    expect(artifacts[0].event?.kind).toBe('baseline');
    callbacks.shift()!(); await settle();
    expect(artifacts).toHaveLength(1);
    level = 255; callbacks.shift()!(); await settle();
    expect(artifacts).toHaveLength(2);
    expect(artifacts[1].event?.kind).toBe('change');
    expect(artifacts[1].entryId).toBe('original-entry');
    expect(artifacts[1].event?.details.coverage).toBe('sampled-only');
    session.stop();
    expect(cancel).toHaveBeenCalledWith(42);
  });
  it('does not retain a late encoded frame after stop and exposes frame errors', async () => {
    const { session } = await fakeSession();
    const retain = vi.fn();
    let resolve!: (value: { pixels: Uint8ClampedArray; blob: Blob; width: number; height: number }) => void;
    startSampling(session, { intervalMs: 100, threshold: 0.1, frame: () => new Promise(r => { resolve = r; }), now: () => time(1), retain, fail: vi.fn() });
    session.stop(); resolve({ pixels: new Uint8ClampedArray(4), blob: new Blob(), width: 1, height: 1 }); await settle();
    expect(retain).not.toHaveBeenCalled();
    const second = await fakeSession();
    const fail = vi.fn();
    startSampling(second.session, { intervalMs: 100, threshold: 0.1, frame: async () => { throw new Error('Preview unavailable'); }, now: () => time(1), retain, fail });
    await settle();
    expect(fail.mock.calls[0][0].message).toBe('Preview unavailable');
    second.session.stop();
  });
  it('stops a fake recorder on cleanup and retains start/finish on its original entry', async () => {
    const { session, stream, stop } = await fakeSession();
    const retained: PendingArtifact[] = [];
    let tick = 1;
    const recorder: RecorderLike = {
      state: 'inactive', mimeType: 'audio/webm', ondataavailable: null, onstop: null, onerror: null,
      start() { this.state = 'recording'; },
      stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['fake audio']) }); this.onstop?.(); },
    };
    recordAudio(session, stream, { now: () => time(tick++), retain: item => retained.push(item), fail: vi.fn(), create: () => recorder });
    expect(recorder.state).toBe('recording');
    session.stop();
    expect(stop).toHaveBeenCalledOnce();
    expect(recorder.state).toBe('inactive');
    expect(retained[0].entryId).toBe('original-entry');
    expect(retained[0].time.relativeMs).toBe(1);
    expect(retained[0].event?.details.finished).toEqual(time(2));
  });
  it('late recorder completion does not stop a newer entry session or retarget its audio', async () => {
    const first = { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream;
    const stopSecond = vi.fn();
    const second = { getTracks: () => [{ stop: stopSecond }] } as unknown as MediaStream;
    const acquire = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const session = new CaptureSession(acquire);
    await session.start('first-entry', { audio: true });
    const retain = vi.fn();
    const recorder: RecorderLike = { state: 'recording', mimeType: 'audio/webm', ondataavailable: null, onstop: null, onerror: null, start() {}, stop() { this.state = 'inactive'; } };
    recordAudio(session, first, { now: () => time(1), retain, fail: vi.fn(), create: () => recorder });
    session.stop();
    await session.start('second-entry', { audio: true });
    recorder.ondataavailable?.({ data: new Blob(['late fake bytes']) });
    recorder.onstop?.();
    expect(session.entryId).toBe('second-entry');
    expect(session.active).toBe(true);
    expect(stopSecond).not.toHaveBeenCalled();
    expect(retain.mock.calls[0][0].entryId).toBe('first-entry');
    session.stop();
  });
  it('reports empty recorder output instead of saving a success-shaped empty asset', async () => {
    const { session, stream } = await fakeSession();
    const fail = vi.fn();
    const retain = vi.fn();
    const recorder: RecorderLike = { state: 'recording', mimeType: '', ondataavailable: null, onstop: null, onerror: null, start() {}, stop() { this.state = 'inactive'; this.onstop?.(); } };
    recordAudio(session, stream, { now: () => time(1), retain, fail, create: () => recorder });
    session.stop();
    expect(fail).toHaveBeenCalled();
    expect(retain).not.toHaveBeenCalled();
  });
});
