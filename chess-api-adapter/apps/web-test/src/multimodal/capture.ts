import type { SourceTime } from './api';

export const importedTime: SourceTime = { occurredAt: null, clockDomain: 'unknown-import' };
export function captureTime(clockDomain: string, relativeMs = performance.now(), occurredAt = new Date().toISOString()): SourceTime {
  return { occurredAt, clockDomain, relativeMs };
}

/** Permission is requested only by explicit start(). The owner is fixed until stop. */
export class CaptureSession {
  private stream?: MediaStream;
  private pending = false;
  private generation = 0;
  private cleanups: (() => void)[] = [];
  entryId: string | null = null;
  constructor(private readonly acquire: (constraints: MediaStreamConstraints) => Promise<MediaStream>) {}
  get active() { return this.pending || !!this.stream; }
  async start(entryId: string, constraints: MediaStreamConstraints) {
    if (this.active) throw new Error('Capture already active; stop before changing source or entry');
    const generation = ++this.generation;
    this.pending = true;
    this.entryId = entryId;
    try {
      const stream = await this.acquire(constraints);
      if (generation !== this.generation) {
        stream.getTracks().forEach(track => track.stop());
        throw new Error('Capture cancelled');
      }
      this.stream = stream;
      return stream;
    } catch (error) {
      if (generation === this.generation) this.entryId = null;
      throw error;
    } finally {
      if (generation === this.generation) this.pending = false;
    }
  }
  owns(stream: MediaStream) { return this.stream === stream; }
  addCleanup(cleanup: () => void) { this.cleanups.push(cleanup); }
  stop() {
    this.generation++;
    this.cleanups.splice(0).forEach(cleanup => cleanup());
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = undefined;
    this.pending = false;
    this.entryId = null;
  }
}

export function previewUrl(blob: Blob, urls: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'> = URL) {
  const url = urls.createObjectURL(blob);
  let released = false;
  return { url, dispose() { if (!released) urls.revokeObjectURL(url); released = true; } };
}

/** Holds a failed local artifact for an explicit retry; never retargets it. */
export interface PendingArtifact {
  entryId: string;
  blob: Blob;
  kind: 'audio' | 'motion' | 'phone-log';
  time: SourceTime;
  name?: string;
  event?: { source: string; kind: string; details: Record<string, unknown> };
  assetId?: string;
}
