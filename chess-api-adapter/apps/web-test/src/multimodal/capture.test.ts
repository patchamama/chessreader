import { describe, expect, it, vi } from 'vitest';
import { CaptureSession, captureTime, importedTime, previewUrl } from './capture';

function fakeMedia() {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
  const getUserMedia = vi.fn(async (_constraints: MediaStreamConstraints) => stream);
  return { stop, stream, getUserMedia };
}

describe('FAKE media lifecycle: no actual device calls', () => {
  it('does not request on construction; explicit start pins entry and stop releases tracks/timer', async () => {
    const media = fakeMedia();
    const cancel = vi.fn();
    const session = new CaptureSession(media.getUserMedia);
    expect(media.getUserMedia).not.toHaveBeenCalled();
    await session.start('entry-A', { video: { deviceId: { exact: 'fake-camera' } } });
    session.addCleanup(cancel);
    expect(session.entryId).toBe('entry-A');
    await expect(session.start('entry-B', { audio: true })).rejects.toThrow();
    session.stop();
    session.stop();
    expect(media.stop).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
  });
  it('reports permission denial and can retry without leaking a pending capture', async () => {
    const get = vi.fn().mockRejectedValueOnce(new Error('Permission denied')).mockResolvedValueOnce(fakeMedia().stream);
    const session = new CaptureSession(get);
    await expect(session.start('a', { audio: true })).rejects.toThrow('Permission denied');
    expect(session.active).toBe(false);
    await session.start('a', { audio: true });
    session.stop();
  });
  it('stops late permission resolution after unmount/cancel', async () => {
    const media = fakeMedia();
    let resolve!: (stream: MediaStream) => void;
    const session = new CaptureSession(() => new Promise(r => { resolve = r; }));
    const pending = session.start('a', { video: true });
    session.stop();
    resolve(media.stream);
    await expect(pending).rejects.toThrow('cancelled');
    expect(media.stop).toHaveBeenCalledOnce();
    expect(session.active).toBe(false);
  });
  it('releases local preview object URLs once on lifecycle cleanup', () => {
    const urls = { createObjectURL: vi.fn(() => 'blob:fake-preview'), revokeObjectURL: vi.fn() };
    const preview = previewUrl(new Blob(['fake']), urls);
    expect(preview.url).toBe('blob:fake-preview');
    preview.dispose(); preview.dispose();
    expect(urls.revokeObjectURL).toHaveBeenCalledOnce();
    expect(urls.revokeObjectURL).toHaveBeenCalledWith('blob:fake-preview');
  });
  it('keeps browser monotonic timing separate from unknown imported origin', () => {
    expect(captureTime('browser-test', 123, '2026-01-01T00:00:00.000Z')).toEqual({ occurredAt: '2026-01-01T00:00:00.000Z', clockDomain: 'browser-test', relativeMs: 123 });
    expect(importedTime).toEqual({ occurredAt: null, clockDomain: 'unknown-import' });
  });
});
