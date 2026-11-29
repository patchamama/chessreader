export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function requireValue(ok, message, status = 400) {
  if (!ok) throw new HttpError(status, message);
}
export const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export function keys(value, allowed) {
  requireValue(object(value) && Object.keys(value).every(key => allowed.includes(key)), 'Unexpected input fields');
}
export function text(value, name, max = 200) {
  requireValue(typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\x00-\x1f]/.test(value), `Invalid ${name}`);
  return value;
}
export function id(value, name = 'entry') {
  requireValue(typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value), `Invalid ${name} ID`);
  return value;
}
export function date(value, name) {
  if (value === null) return null;
  const match = typeof value === 'string' && /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d{1,3})?(Z|[+-](\d\d):(\d\d))$/.exec(value);
  requireValue(match, `Invalid ${name}`);
  const [, year, month, day, hour, minute, second, zone, zoneHour, zoneMinute] = match;
  const days = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  requireValue(Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= days &&
    Number(hour) < 24 && Number(minute) < 60 && Number(second) < 60 &&
    (zone === 'Z' || (Number(zoneHour) < 24 && Number(zoneMinute) < 60)) && Number.isFinite(Date.parse(value)), `Invalid ${name}`);
  return value;
}
export function eventInput(value) {
  keys(value, ['source', 'kind', 'occurredAt', 'clockDomain', 'relativeMs', 'uncertaintyMs', 'details']);
  requireValue(['human', 'motion', 'audio', 'bluetooth', 'phone', 'transcript'].includes(value.source), 'Invalid event source');
  text(value.kind, 'event kind');
  date(value.occurredAt, 'occurredAt');
  text(value.clockDomain, 'clockDomain');
  for (const key of ['relativeMs', 'uncertaintyMs']) {
    requireValue(value[key] === undefined || (key === 'uncertaintyMs' && value[key] === null) ||
      (Number.isFinite(value[key]) && value[key] >= 0), `Invalid ${key}`);
  }
  requireValue(object(value.details), 'Invalid details');
  requireValue(Buffer.byteLength(JSON.stringify(value)) <= 1024 * 1024, 'Event too large', 413);
  return structuredClone(value);
}
const media = {
  audio: ['audio/wav', 'audio/x-wav', 'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/flac'],
  motion: ['image/jpeg', 'image/png', 'image/webp'],
  'phone-log': ['text/plain', 'application/json', 'application/octet-stream'],
};
export function assetInput(input, bytes, { internal = false } = {}) {
  const { kind, mimeType, capturedAt = null, clockDomain = 'unknown', originalName } = input;
  requireValue((media[kind] || (internal && kind === 'transcript' ? ['application/json'] : [])).includes(mimeType), 'Unsupported media type', 415);
  date(capturedAt, 'capturedAt');
  text(clockDomain, 'clockDomain');
  if (originalName !== undefined) text(originalName, 'original name', 255);
  requireValue(Buffer.isBuffer(bytes) && bytes.length > 0, 'Empty asset');
  const ascii = (start, length) => bytes.subarray(start, start + length).toString('latin1');
  const signatures = {
    'audio/wav': ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE',
    'audio/x-wav': ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE',
    'audio/webm': bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])),
    'audio/ogg': ascii(0, 4) === 'OggS', 'audio/mp4': ascii(4, 4) === 'ftyp',
    'audio/mpeg': ascii(0, 3) === 'ID3' || (bytes[0] === 255 && (bytes[1] & 224) === 224),
    'audio/flac': ascii(0, 4) === 'fLaC',
    'image/jpeg': bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255,
    'image/png': bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    'image/webp': ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP',
  };
  requireValue(signatures[mimeType] !== false, 'Media signature does not match MIME');
  return { kind, mimeType, capturedAt, clockDomain, ...(originalName === undefined ? {} : { originalName }),
    ...(kind === 'phone-log' ? { parser: 'unsupported' } : {}) };
}

/** Mirrors the existing v1 recorder's kinds/phases/byte validation; never rewrites observations. */
export function recordingInput(value) {
  requireValue(object(value) && value.format === 'chess-board-recording' && value.version === 1, 'Unsupported recording format');
  text(value.runId, 'runId');
  date(value.startedAt, 'startedAt');
  requireValue(value.startedAt !== null && Array.isArray(value.coverage) && value.coverage.every(s => typeof s === 'string') && Array.isArray(value.events), 'Invalid recording');
  let seq = 0;
  for (const event of value.events) {
    requireValue(object(event) && ['adapter', 'chessconnect', 'human'].includes(event.source) &&
      event.runId === value.runId && Number.isSafeInteger(event.seq) && event.seq > seq &&
      ['sessionId', 'realm', 'operation'].every(k => typeof event[k] === 'string' && event[k].length > 0) &&
      ['io', 'connection', 'snapshot', 'confirmation', 'error'].includes(event.kind) &&
      ['attempt', 'fulfilled', 'rejected', 'observed'].includes(event.phase) &&
      (event.direction === undefined || ['sent', 'received'].includes(event.direction)) &&
      (event.bytes === undefined || (Array.isArray(event.bytes) && event.bytes.every(b => Number.isInteger(b) && b >= 0 && b <= 255))), 'Invalid recording event');
    date(event.timestamp, 'recording timestamp');
    requireValue(event.timestamp !== null, 'Invalid recording event');
    seq = event.seq;
  }
  return structuredClone(value);
}
