import { constants } from 'node:fs';
import { filteredUART } from './filtered-uart.mjs';
import { mkdir, lstat, open, readdir } from 'node:fs/promises';
import { resolve, parse, join, relative, sep } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { HttpError, requireValue, id, text, eventInput, assetInput, recordingInput } from './validation.mjs';

/** Refuse symlinks in every existing component, including trusted root ancestors. */
export async function safePath(path, { createDirectory = false } = {}) {
  const absolute = resolve(path);
  let current = parse(absolute).root;
  const parts = absolute.slice(current.length).split(sep).filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    current = join(current, parts[i]);
    let stat;
    try { stat = await lstat(current); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      if (!createDirectory) throw error;
      try { await mkdir(current, { mode: 0o700 }); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
      stat = await lstat(current);
    }
    requireValue(!stat.isSymbolicLink(), 'Symlink storage paths are forbidden');
    requireValue(i === parts.length - 1 || stat.isDirectory(), 'Unsafe storage path');
  }
  return absolute;
}

export async function readSafe(path, max = 128 * 1024 * 1024) {
  try {
    await safePath(path);
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const stat = await handle.stat();
      requireValue(stat.isFile() && stat.nlink === 1, 'Unsafe storage path');
      requireValue(stat.size <= max, 'Stored output too large', 413);
      return await handle.readFile();
    } finally { await handle.close(); }
  } catch (error) {
    if (error.message.includes('Symlink') || error.code === 'ELOOP') throw new HttpError(400, 'Unsafe storage path');
    throw error;
  }
}

export class Store {
  constructor(root, maxUpload = 64 * 1024 * 1024) {
    this.root = resolve(root);
    this.maxUpload = maxUpload;
    this.tail = Promise.resolve();
  }
  async init() { await safePath(this.root, { createDirectory: true }); }
  serialize(operation) {
    const next = this.tail.then(operation);
    this.tail = next.catch(() => {});
    return next;
  }
  path(entryId) { return join(this.root, id(entryId) + '.jsonl'); }
  async records(entryId) {
    try {
      const data = await readSafe(this.path(entryId), Number.MAX_SAFE_INTEGER);
      // A torn last append is not silently discarded or repaired.
      requireValue(data.at(-1) === 10, 'Incomplete storage journal', 503);
      return data.toString('utf8').trimEnd().split('\n').map(line => JSON.parse(line));
    } catch (error) {
      if (error.code === 'ENOENT') throw new HttpError(404, 'Entry not found');
      throw error;
    }
  }
  async append(entryId, record, create = false) {
    const path = this.path(entryId);
    await safePath(this.root);
    if (!create) await readSafe(path, Number.MAX_SAFE_INTEGER);
    const handle = await open(path, constants.O_WRONLY | constants.O_APPEND | constants.O_NOFOLLOW |
      (create ? constants.O_CREAT | constants.O_EXCL : 0), 0o600);
    try {
      const stat = await handle.stat();
      requireValue(stat.isFile() && stat.nlink === 1, 'Unsafe storage path');
      await handle.writeFile(JSON.stringify(record) + '\n');
      await handle.sync();
    } finally { await handle.close(); }
    if (create) {
      const directory = await open(this.root, constants.O_RDONLY);
      try { await directory.sync(); } finally { await directory.close(); }
    }
  }
  create(label) {
    text(label, 'label');
    return this.serialize(async () => {
      const entry = { id: randomUUID(), label, createdAt: new Date().toISOString() };
      await this.append(entry.id, { entry }, true);
      return { ...entry, assets: [], events: [] };
    });
  }
  list() {
    return this.serialize(async () => {
      await safePath(this.root);
      const entries = [];
      for (const name of await readdir(this.root)) {
        if (!/^[0-9a-f-]{36}\.jsonl$/.test(name)) continue;
        const records = await this.records(name.slice(0, -6));
        entries.push(records[0].entry);
      }
      return { entries };
    });
  }
  get(entryId) {
    id(entryId);
    return this.serialize(async () => this.view(await this.records(entryId)));
  }
  view(records) {
    return { ...records[0].entry,
      assets: records.flatMap(r => (r.assets || []).map(a => a.metadata)),
      events: records.flatMap(r => r.events || []) };
  }
  original(entryId, assetId) {
    id(entryId); id(assetId, 'asset');
    return this.serialize(async () => {
      const asset = (await this.records(entryId)).flatMap(r => r.assets || []).find(a => a.metadata.id === assetId);
      requireValue(asset, 'Asset not found', 404);
      return { metadata: asset.metadata, bytes: Buffer.from(asset.base64, 'base64') };
    });
  }
  makeEvent(input) {
    return { ...eventInput(input), id: randomUUID(), receivedAt: new Date().toISOString() };
  }
  makeAsset(input, bytes, internal = false) {
    requireValue(bytes.length <= this.maxUpload, 'Body too large', 413);
    const metadata = { ...assetInput(input, bytes, { internal }), id: randomUUID(), size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'), receivedAt: new Date().toISOString() };
    return { metadata, base64: bytes.toString('base64') };
  }
  async commit(entryId, record) {
    id(entryId);
    return this.serialize(async () => {
      await this.records(entryId);
      await this.append(entryId, record);
    });
  }
  async addEvent(entryId, input) {
    id(entryId);
    const event = this.makeEvent(input);
    await this.commit(entryId, { events: [event] });
    return event;
  }
  async upload(entryId, input, bytes) {
    id(entryId);
    const asset = this.makeAsset(input, bytes);
    const event = this.makeEvent({ source: input.kind === 'phone-log' ? 'phone' : input.kind,
      kind: 'asset', occurredAt: asset.metadata.capturedAt, clockDomain: asset.metadata.clockDomain,
      details: { assetId: asset.metadata.id, ...(input.kind === 'phone-log' ? { parser: 'unsupported', meaning: 'Opaque original; not decoded' } : {}) } });
    await this.commit(entryId, { assets: [asset], events: [event] });
    return asset.metadata;
  }
  async importRecording(entryId, value, bytes) {
    id(entryId);
    if (Array.isArray(value)) {
      const frames = filteredUART(bytes);
      const clockDomain = `hci-uncorrected:${createHash('sha256').update(bytes).digest('hex')}`;
      const asset = this.makeAsset({ kind: 'phone-log', mimeType: 'application/json', capturedAt: null, clockDomain }, bytes);
      asset.metadata.parser = 'chessup-filtered-uart-v1';
      const events = frames.map(observation => this.makeEvent({ source: 'bluetooth', kind: 'filtered-uart',
        occurredAt: observation.occurredAt, clockDomain, details: { ...observation, assetId: asset.metadata.id } }));
      await this.commit(entryId, { assets: [asset], events });
      return { asset: asset.metadata, imported: events.length };
    }
    const recording = recordingInput(value);
    const asset = this.makeAsset({ kind: 'phone-log', mimeType: 'application/json', capturedAt: recording.startedAt,
      clockDomain: `recording:${recording.runId}` }, bytes);
    asset.metadata.parser = 'chess-board-recording-v1';
    const events = recording.events.map(observation => this.makeEvent({ source: 'bluetooth', kind: 'recording-observation',
      occurredAt: observation.timestamp, clockDomain: `recording:${recording.runId}`,
      details: { observation, coverage: recording.coverage, assetId: asset.metadata.id,
        meaning: 'API observations; no inferred clock alignment or firmware acceptance' } }));
    await this.commit(entryId, { assets: [asset], events });
    return { asset: asset.metadata, imported: events.length };
  }
  async saveTranscript(entryId, audio, normalized, original) {
    const asset = this.makeAsset({ kind: 'transcript', mimeType: 'application/json', capturedAt: audio.capturedAt,
      clockDomain: audio.clockDomain }, original, true);
    const transcript = { ...normalized, originalAssetId: asset.metadata.id };
    const event = this.makeEvent({ source: 'transcript', kind: 'transcription', occurredAt: audio.capturedAt,
      // Segment offsets remain audio-relative in details, not zero on the source clock.
      clockDomain: audio.clockDomain, details: { ...transcript, meaning: 'Speech annotation, not a completed move or BLE command' } });
    await this.commit(entryId, { assets: [asset], events: [event] });
    return transcript;
  }
  async job() {
    await safePath(join(this.root, 'jobs'), { createDirectory: true });
    const jobId = randomUUID();
    const directory = join(this.root, 'jobs', jobId);
    requireValue(!relative(this.root, directory).startsWith('..'), 'Unsafe storage path');
    await mkdir(directory, { mode: 0o700 });
    return { jobId, directory };
  }
}
