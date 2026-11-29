import { CaptureSession, type PendingArtifact } from './capture';
import type { SourceTime } from './api';
import { MotionSampler } from './motion';

interface Frame { pixels: Uint8ClampedArray; blob: Blob; width: number; height: number }
export interface SamplingOptions {
  intervalMs: number;
  threshold: number;
  frame: () => Promise<Frame>;
  now: () => SourceTime;
  retain: (artifact: PendingArtifact) => void;
  fail: (error: unknown) => void;
  schedule?: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
  cancel?: typeof clearTimeout;
}
/** Serial sampling: no overlapping encodes; advertised interval is a minimum gap. */
export function startSampling(session: CaptureSession, options: SamplingOptions) {
  const entryId = session.entryId;
  if (!entryId || !session.active) throw new Error('Start camera before motion');
  if (!Number.isFinite(options.intervalMs) || options.intervalMs < 100) throw new Error('Sampling interval must be at least 100ms');
  const sampler = new MotionSampler();
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    cancelled = true;
    if (timer !== undefined) (options.cancel ?? clearTimeout)(timer);
  };
  session.addCleanup(cancel);
  const sample = async () => {
    if (cancelled) return;
    const time = options.now();
    try {
      const frame = await options.frame();
      if (cancelled) return;
      const result = sampler.sample(frame.pixels, options.threshold);
      if (result) options.retain({ entryId, kind: 'motion', blob: frame.blob, time,
        event: { source: 'motion', kind: result.kind, details: {
          ...result, width: frame.width, height: frame.height, intervalMs: options.intervalMs,
          threshold: options.threshold, comparison: 'last-retained-frame', coverage: 'sampled-only',
        } },
      });
      timer = (options.schedule ?? setTimeout)(() => { void sample(); }, options.intervalMs);
    } catch (error) {
      cancel();
      options.fail(error);
    }
  };
  void sample();
  return cancel;
}

export function browserFrame(video: HTMLVideoElement): Promise<Frame> {
  if (!video.videoWidth || video.readyState < 2) return Promise.reject(new Error('Preview not ready; wait for live video before starting motion'));
  const canvas = document.createElement('canvas');
  // Fixed analysis resolution reduces CPU cost; never implies full-resolution coverage.
  canvas.width = 320;
  canvas.height = Math.max(1, Math.round(320 * video.videoHeight / video.videoWidth));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return Promise.reject(new Error('Canvas unavailable'));
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve({ pixels, blob, width: canvas.width, height: canvas.height });
    else reject(new Error('Snapshot encoding failed'));
  }, 'image/png'));
}

export interface RecorderLike {
  state: string;
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: ((event: unknown) => void) | null;
  start(): void;
  stop(): void;
}
function nativeRecorder(stream: MediaStream): RecorderLike {
  const native = new MediaRecorder(stream);
  const adapter: RecorderLike = {
    get state() { return native.state; },
    get mimeType() { return native.mimeType; },
    ondataavailable: null,
    onstop: null,
    onerror: null,
    start: () => native.start(),
    stop: () => native.stop(),
  };
  native.ondataavailable = event => adapter.ondataavailable?.({ data: event.data });
  native.onstop = () => adapter.onstop?.();
  native.onerror = () => adapter.onerror?.(new Error('Audio recorder failed; any retained bytes may be incomplete'));
  return adapter;
}

/** Start/finish source times survive stop, even if the selected entry later changes. */
export function recordAudio(session: CaptureSession, stream: MediaStream, options: {
  now: () => SourceTime;
  retain: (artifact: PendingArtifact) => void;
  fail: (error: unknown) => void;
  create?: (stream: MediaStream) => RecorderLike;
  stopped?: () => void;
}) {
  const entryId = session.entryId;
  if (!entryId) throw new Error('Microphone session not started');
  const recorder = (options.create ?? nativeRecorder)(stream);
  const started = options.now();
  const chunks: Blob[] = [];
  let finished: SourceTime | undefined;
  recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
  recorder.onerror = error => { options.fail(error); if (session.owns(stream)) session.stop(); };
  recorder.onstop = () => {
    finished ??= options.now();
    // A late stop from an earlier recorder cannot release a newer session.
    if (session.owns(stream)) session.stop();
    options.stopped?.();
    const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || 'application/octet-stream' });
    if (!blob.size) { options.fail(new Error('Recording produced no audio bytes')); return; }
    options.retain({ entryId, kind: 'audio', blob, time: started,
      event: { source: 'audio', kind: 'recording', details: { started, finished, coverage: 'explicit-microphone-recording' } },
    });
  };
  session.addCleanup(() => {
    if (recorder.state !== 'inactive') {
      finished = options.now();
      try { recorder.stop(); } catch (error) { options.fail(error); }
    }
  });
  recorder.start();
  return recorder;
}
