import { execFile } from 'node:child_process';
import { lstat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { HttpError, requireValue, keys, id } from './validation.mjs';
import { safePath, readSafe } from './store.mjs';

const project = fileURLToPath(new URL('../../../', import.meta.url));
export function trustedConfig(env = process.env) {
  return {
    adb: env.ADB_BIN || 'adb', ffmpeg: env.FFMPEG_BIN || 'ffmpeg',
    whisper: env.WHISPER_BIN || join(project, 'temp/multimodal-lab/toolchain/whisper.cpp/build/bin/whisper-cli'),
    model: env.WHISPER_MODEL || join(project, 'temp/multimodal-lab/toolchain/ggml-base.bin'),
  };
}
/** No shell interpolation, bounded runtime/output; caller chooses from fixed operations. */
export async function runChild(binary, args, options) {
  const { input, ...limits } = options;
  return await new Promise((resolveOutput, reject) => {
    const child = execFile(binary, args, {
      ...limits, shell: false, windowsHide: true, encoding: 'utf8', killSignal: 'SIGKILL',
    }, (error, stdout) => error ? reject(error) : resolveOutput(stdout));
    // Do not inherit a terminal or let media resolve network/local-file references.
    child.stdin.on('error', () => {}); // Early child failure may close stdin (EPIPE).
    child.stdin.end(input);
  });
}
const probeOptions = { timeout: 5000, maxBuffer: 1048576 };
const describeFailure = error => error.code === 'ENOENT' ? 'Executable unavailable' :
  error.killed || error.code === 'ETIMEDOUT' ? 'Process timed out' : 'Process failed';

export class Native {
  constructor(store, { runner = runChild, config = {} } = {}) {
    this.store = store;
    this.runner = runner;
    this.config = { ...trustedConfig(), ...config };
    this.busy = false;
    this.phoneBusy = false;
  }
  async modelStatus() {
    try {
      await safePath(resolve(this.config.model));
      const stat = await lstat(this.config.model);
      return { available: stat.isFile() && stat.size > 0, size: stat.size };
    } catch { return { available: false, error: 'Model unavailable' }; }
  }
  async toolStatus(binary, args) {
    try {
      await this.runner(binary, args, probeOptions);
      return { available: true };
    } catch (error) { return { available: false, error: describeFailure(error) }; }
  }
  async health() {
    const [ffmpeg, whisper, model] = await Promise.all([
      this.toolStatus(this.config.ffmpeg, ['-version']),
      this.toolStatus(this.config.whisper, ['--help']), this.modelStatus(),
    ]);
    return { backend: 'ready', ffmpeg, whisper, model };
  }
  async phone(input) {
    keys(input, ['entryId']);
    if (input.entryId !== undefined) { id(input.entryId); await this.store.get(input.entryId); }
    requireValue(!this.phoneBusy, 'Phone diagnostics busy', 429);
    this.phoneBusy = true;
    const result = { available: false, devices: [], checkedAt: new Date().toISOString() };
    try {
      const output = await this.runner(this.config.adb, ['devices'], probeOptions);
      for (const line of output.split(/\r?\n/).slice(1)) {
        if (!line.trim()) continue;
        const [serial, state] = line.trim().split(/\s+/);
        // Device serials come from a process boundary, not a trusted argv source.
        requireValue(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(serial) &&
          ['device', 'unauthorized', 'offline', 'recovery', 'sideload', 'bootloader'].includes(state), 'Invalid ADB device response', 502);
        result.devices.push({ serial, state });
      }
      requireValue(result.devices.length <= 8, 'Too many ADB devices', 502);
      for (const device of result.devices) {
        if (device.state !== 'device') continue;
        for (const [field, args] of [
          ['model', ['getprop', 'ro.product.model']],
          ['androidApi', ['getprop', 'ro.build.version.sdk']],
          ['clock', ['date', '+%Y-%m-%dT%H:%M:%S%z']],
        ]) {
          device[field] = (await this.runner(this.config.adb, ['-s', device.serial, 'shell', ...args], probeOptions)).trim().slice(0, 512);
        }
      }
      result.available = result.devices.some(device => device.state === 'device');
      if (!result.available) result.error = result.devices.length ? 'No authorized device' : 'No devices';
    } catch (error) { result.error = error instanceof HttpError ? error.message : describeFailure(error); }
    finally { this.phoneBusy = false; }
    if (input.entryId) await this.store.addEvent(input.entryId, { source: 'phone', kind: 'diagnostics',
      occurredAt: null, clockDomain: 'unknown', details: result });
    return result;
  }
  async transcribe(entryId, input) {
    id(entryId);
    keys(input, ['assetId', 'language']);
    id(input.assetId, 'asset');
    requireValue(['es', 'en', 'auto'].includes(input.language), 'Invalid language');
    const audio = await this.store.original(entryId, input.assetId);
    requireValue(audio.metadata.kind === 'audio', 'Asset is not audio');
    requireValue(!this.busy, 'Transcription busy', 429);
    this.busy = true;
    try {
      const health = await this.health();
      requireValue(health.ffmpeg.available && health.whisper.available && health.model.available, 'Native transcription unavailable', 503);
      const { jobId, directory } = await this.store.job();
      const wav = join(directory, 'audio.wav');
      const output = join(directory, 'transcript');
      const formats = { 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/webm': 'matroska',
        'audio/ogg': 'ogg', 'audio/mp4': 'mov', 'audio/mpeg': 'mp3', 'audio/flac': 'flac' };
      const started = performance.now();
      await this.runner(this.config.ffmpeg, ['-nostdin', '-v', 'error', '-protocol_whitelist', 'pipe',
        '-f', formats[audio.metadata.mimeType], '-i', 'pipe:0', '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', '-fs', '20971520', wav],
      { timeout: 60000, maxBuffer: 1048576, input: audio.bytes });
      await safePath(wav);
      const converted = await lstat(wav);
      requireValue(converted.isFile() && converted.nlink === 1, 'Unsafe native output', 502);
      // FFmpeg may stop successfully at -fs. Reject, rather than label a truncated result complete.
      requireValue(converted.size < 20971520, 'Decoded audio too large', 413);
      await this.runner(this.config.whisper, ['-m', this.config.model, '-f', wav, '-l', input.language, '-oj', '-of', output], { timeout: 120000, maxBuffer: 4 * 1048576 });
      const bytes = await readSafe(output + '.json', 8 * 1048576);
      let native;
      try { native = JSON.parse(bytes.toString('utf8')); } catch { throw new HttpError(502, 'Invalid native transcript'); }
      requireValue(Array.isArray(native.transcription), 'Invalid native transcript', 502);
      const segments = native.transcription.map(segment => {
        requireValue(typeof segment.text === 'string' && Number.isFinite(segment.offsets?.from) &&
          Number.isFinite(segment.offsets?.to) && segment.offsets.from >= 0 && segment.offsets.to >= segment.offsets.from,
        'Invalid native transcript', 502);
        return { startMs: segment.offsets.from, endMs: segment.offsets.to, text: segment.text.trim() };
      });
      return await this.store.saveTranscript(entryId, audio.metadata, {
        id: randomUUID(), assetId: input.assetId, jobId, language: input.language,
        text: segments.map(segment => segment.text).join(' ').trim(), segments,
        createdAt: new Date().toISOString(), durationMs: Math.round(performance.now() - started),
        timing: { origin: 'audio-relative', capturedAt: audio.metadata.capturedAt, clockDomain: audio.metadata.clockDomain },
      }, bytes);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(502, describeFailure(error));
    } finally { this.busy = false; }
  }
}
