export interface SourceTime {
  occurredAt: string | null;
  clockDomain: string;
  relativeMs?: number;
}
export interface LabEvent extends SourceTime {
  id?: string;
  receivedAt?: string;
  source: string;
  kind: string;
  uncertaintyMs?: number | null;
  details: Record<string, unknown>;
}
export type UploadKind = 'audio' | 'motion' | 'phone-log';
export interface Asset {
  id: string;
  kind: UploadKind | 'transcript';
  parser?: string;
  mimeType: string;
  size: number;
  receivedAt: string;
  capturedAt: string | null;
  clockDomain: string;
  sha256?: string;
}
export interface EntrySummary { id: string; label: string; createdAt: string }
export interface Entry extends EntrySummary { assets: Asset[]; events: LabEvent[] }
export interface Transcript {
  text: string;
  segments: { startMs: number; endMs: number; text: string }[];
  assetId: string;
  createdAt: string;
  [key: string]: unknown;
}
export interface PhoneStatus {
  available: boolean;
  devices: { serial: string; state: string; model?: string; androidApi?: string }[];
  checkedAt: string;
  error?: string;
}
export class LabApi {
  constructor(private readonly request: typeof fetch = (...args) => fetch(...args)) {}
  private async call<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await this.request(`/api/multimodal${path}`, init);
    const text = await response.text();
    if (!response.ok) throw new Error(`${response.status}: ${text.slice(0, 2000)}`);
    try { return JSON.parse(text) as T; }
    catch { throw new Error('Backend returned invalid JSON; save status unknown. Refresh entry before retrying.'); }
  }
  private post<T>(path: string, body: unknown) {
    return this.call<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }
  health() { return this.call<Record<string, unknown>>('/health'); }
  list() { return this.call<{ entries: EntrySummary[] }>('/entries'); }
  create(label: string) { return this.post<EntrySummary>('/entries', { label }); }
  entry(id: string) { return this.call<Entry>(`/entries/${encodeURIComponent(id)}`); }
  event(id: string, event: LabEvent) { return this.post<LabEvent>(`/entries/${encodeURIComponent(id)}/events`, event); }
  phone(entryId?: string) { return this.post<PhoneStatus>('/diagnostics/phone', entryId ? { entryId } : {}); }
  bluetooth(id: string, observations: unknown) { return this.post<unknown>(`/entries/${encodeURIComponent(id)}/bluetooth`, observations); }
  bluetoothFile(id: string, file: Blob) {
    return this.call<unknown>(`/entries/${encodeURIComponent(id)}/bluetooth`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: file,
    });
  }
  transcribe(id: string, assetId: string, language: 'es' | 'en' | 'auto') {
    return this.post<Transcript>(`/entries/${encodeURIComponent(id)}/transcriptions`, { assetId, language });
  }
  upload(id: string, blob: Blob, kind: UploadKind, time: SourceTime, name?: string) {
    const query = new URLSearchParams({ kind, clockDomain: time.clockDomain });
    if (time.occurredAt) query.set('capturedAt', time.occurredAt);
    const headers: Record<string, string> = { 'Content-Type': blob.type || 'application/octet-stream' };
    if (name) headers['x-original-name'] = encodeURIComponent(name);
    return this.call<Asset>(`/entries/${encodeURIComponent(id)}/assets?${query}`, { method: 'POST', headers, body: blob });
  }
  assetUrl(entryId: string, assetId: string) {
    return `/api/multimodal/entries/${encodeURIComponent(entryId)}/assets/${encodeURIComponent(assetId)}`;
  }
}
