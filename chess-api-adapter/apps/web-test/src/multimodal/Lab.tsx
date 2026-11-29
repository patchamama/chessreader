import { useCallback, useEffect, useRef, useState } from 'react';
import { LabApi, type Entry, type EntrySummary, type LabEvent, type PhoneStatus, type Transcript } from './api';
import { captureTime, importedTime, type PendingArtifact } from './capture';
import { saveArtifact } from './artifacts';
import { CapturePanel } from './CapturePanel';
import { EntryView, LocalArtifact } from './EntryView';

interface LocalSave { pending: PendingArtifact; status: 'saving' | 'failed'; error?: string }
const defaultApi = new LabApi();
export function Lab({ api = defaultApi }: { api?: LabApi }) {
  const [entries, setEntries] = useState<EntrySummary[]>([]);
  const [entryId, setEntryId] = useState('');
  const selected = useRef('');
  const [entry, setEntry] = useState<Entry | null>(null);
  const [label, setLabel] = useState('');
  const [error, setError] = useState('');
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const [phone, setPhone] = useState<PhoneStatus | null>(null);
  const [active, setActive] = useState(false);
  const [working, setWorking] = useState(0);
  const [saves, setSaves] = useState<LocalSave[]>([]);
  const [failedEvents, setFailedEvents] = useState<{ entryId: string; event: LabEvent }[]>([]);
  const [transcript, setTranscript] = useState<Transcript | null>(null);
  const clock = useRef<string | null>(null);
  const now = useCallback(() => {
    clock.current ??= `browser-${crypto.randomUUID()}`;
    return captureTime(clock.current);
  }, []);
  const fail = useCallback((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)), []);
  const refresh = useCallback(async (id: string) => {
    const updated = await api.entry(id);
    if (selected.current === id) setEntry(updated);
  }, [api]);
  const run = async (action: () => Promise<void>) => {
    setWorking(value => value + 1);
    try { await action(); } catch (reason) { fail(reason); }
    finally { setWorking(value => value - 1); }
  };
  const list = async () => { setEntries((await api.list()).entries); };
  const choose = (id: string) => {
    if (active || working) return;
    selected.current = id;
    setEntryId(id);
    setEntry(null);
    setTranscript(null);
    if (id) void run(() => refresh(id));
  };
  const attemptSave = async (pending: PendingArtifact) => {
    setSaves(items => items.map(item => item.pending === pending ? { pending, status: 'saving' } : item));
    try {
      await saveArtifact(api, pending);
      setSaves(items => items.filter(item => item.pending !== pending));
      // A receipt is authoritative even if a later view refresh fails.
      try { await refresh(pending.entryId); } catch (reason) { fail(reason); }
    } catch (reason) {
      fail(reason);
      setSaves(items => items.map(item => item.pending === pending ? { pending, status: 'failed', error: String(reason) } : item));
    }
  };
  const retain = (pending: PendingArtifact) => {
    setSaves(items => [...items, { pending, status: 'saving' }]);
    void attemptSave(pending);
  };
  const persistEvent = (id: string, event: LabEvent) => {
    // Pending source timestamps need the same navigation guard as other saves.
    void run(async () => {
      try { await api.event(id, event); }
      catch (reason) {
        setFailedEvents(items => [...items, { entryId: id, event }]);
        throw reason;
      }
      await refresh(id);
    });
  };
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (active || saves.length || failedEvents.length || working) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [active, saves.length, failedEvents.length, working]);
  const importFile = (file: File | undefined, kind: 'audio' | 'phone-log') => {
    if (!file || !entryId) return;
    if (file.size > 64 * 1024 * 1024) { fail(new Error('Upload exceeds 64 MiB; original has not been saved')); return; }
    retain({ entryId, blob: file, kind, time: importedTime, name: file.name,
      event: { source: kind === 'audio' ? 'audio' : 'phone', kind: 'file-import', details: { sourceTime: 'unknown; file modification time is not capture time', originalName: file.name, opaque: kind === 'phone-log' } },
    });
  };
  const importBluetooth = async (file: File | undefined) => {
    if (!file || !entryId) return;
    if (file.size > 64 * 1024 * 1024) throw new Error('Bluetooth JSON exceeds 64 MiB');
    const id = entryId;
    // Preserve original bytes: parsing here can round 64-bit HCI timestamps.
    await api.bluetoothFile(id, file);
    await refresh(id);
  };
  return <main>
    <h1>Local multimodal board laboratory</h1>
    <p>Private local diagnostics. Readiness comes from actual backend probes, not this page or its fake tests. No browser speech model is downloaded.</p>
    {error && <div role="alert"><strong>Operation failed / attention required:</strong> {error} <button onClick={() => setError('')}>Dismiss message</button></div>}
    <section><h2>Readiness (explicit probes)</h2>
      <button disabled={!!working} onClick={() => void run(async () => setHealth(await api.health()))}>Check backend / FFmpeg / Whisper / model</button>
      {health && <pre>{JSON.stringify(health, null, 2)}</pre>}
      <button disabled={!!working} onClick={() => void run(async () => { setPhone(await api.phone(entryId || undefined)); if (entryId) await refresh(entryId); })}>Probe local Galaxy / ADB status</button>
      <p>Only allowlisted device/model/API/clock probes; no bugreport collection, no second BLE connection, no guessed writes. Unauthorized or missing devices are not ready.</p>
      {phone && <pre>{JSON.stringify(phone, null, 2)}</pre>}
    </section>
    <section><h2>Analysis entry</h2>
      <button disabled={active || !!working} onClick={() => void run(list)}>Load entries</button>
      <label>Current entry <select disabled={active || !!working} value={entryId} onChange={e => choose(e.target.value)}>
        <option value="">Select entry</option>{entries.map(item => <option key={item.id} value={item.id}>{item.label} · {item.createdAt}</option>)}
      </select></label>
      <label>Move / observation label <input value={label} disabled={active || !!working} onChange={e => setLabel(e.target.value)} /></label>
      <button disabled={active || !!working || !label.trim()} onClick={() => void run(async () => {
        const created = await api.create(label.trim());
        await list(); selected.current = created.id; setEntryId(created.id); setTranscript(null); await refresh(created.id);
      })}>Create entry</button>
      <p>Entry/source selection is locked during capture, permission requests and foreground operations. In-flight artifacts always retain their original entry.</p>
    </section>
    <CapturePanel entryId={entryId} now={now} retain={retain} event={persistEvent} fail={fail} lock={setActive} />
    <section><h2>Explicit private file imports</h2>
      <label>Audio file (original capture time unknown) <input type="file" accept="audio/*" disabled={!entryId || !!working} onChange={e => { importFile(e.target.files?.[0], 'audio'); e.target.value = ''; }} /></label>
      <label>Recording v1 / filtered ChessUp UART JSON <input type="file" accept=".json,application/json" disabled={!entryId || !!working} onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; void run(() => importBluetooth(file)); }} /></label>
      <label>Opaque phone / raw HCI log (no decoding) <input type="file" disabled={!entryId || !!working} onChange={e => { importFile(e.target.files?.[0], 'phone-log'); e.target.value = ''; }} /></label>
      <p>Supports recording v1 and the previously extracted filtered UART array, not arbitrary raw HCI. Big timestamps stay exact decimal strings; HCI clocks remain uncorrected. Unsupported formats can be retained through opaque phone-log import.</p>
    </section>
    {!!saves.length && <section><h2>Local artifacts awaiting complete backend save</h2>
      <p>Do not close this page before save succeeds. Failed items remain here for download/retry; local memory is not durable storage.</p>
      {saves.map(item => <article key={saves.indexOf(item)}><LocalArtifact pending={item.pending} /><p>{item.status} {item.error}</p>
        {item.pending.assetId && <p>Original bytes saved as {item.pending.assetId}; timing event may still need retry.</p>}
        <button disabled={item.status === 'saving'} onClick={() => void attemptSave(item.pending)}>Retry original entry save</button>
      </article>)}
    </section>}
    {!!failedEvents.length && <section><h2>Unsaved timing events</h2>{failedEvents.map((item, i) => <article key={i}><pre>{JSON.stringify(item, null, 2)}</pre>
      <button disabled={!!working} onClick={() => void run(async () => {
        await api.event(item.entryId, item.event); setFailedEvents(items => items.filter(candidate => candidate !== item)); await refresh(item.entryId);
      })}>Retry event on original entry</button>
    </article>)}</section>}
    {entry && <><button disabled={!!working} onClick={() => void run(() => refresh(entry.id))}>Refresh retained entry</button>
      <EntryView api={api} entry={entry} transcript={transcript} transcribe={(assetId, language) => {
        const id = entry.id;
        void run(async () => { const result = await api.transcribe(id, assetId, language); if (selected.current === id) setTranscript(result); await refresh(id); });
      }} /></>}
  </main>;
}
