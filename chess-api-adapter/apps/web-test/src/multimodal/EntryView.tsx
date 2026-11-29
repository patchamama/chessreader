import { useEffect, useState } from 'react';
import { LabApi, type Entry, type LabEvent, type Transcript } from './api';
import { previewUrl, type PendingArtifact } from './capture';

export function LocalArtifact({ pending }: { pending: PendingArtifact }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const preview = previewUrl(pending.blob);
    setUrl(preview.url);
    return () => preview.dispose();
  }, [pending.blob]);
  return <div>
    <p>Entry {pending.entryId} · {pending.kind} · {pending.blob.size} bytes · local source {pending.time.occurredAt ?? 'unknown'} ({pending.time.clockDomain}, monotonic {pending.time.relativeMs ?? 'unknown'} ms)</p>
    {pending.kind === 'motion' && <img src={url} alt={`Local ${pending.event?.kind ?? 'motion'} snapshot`} />}
    {pending.kind === 'audio' && <audio controls src={url} />}
    <a href={url} download={pending.name || `${pending.kind}-unsaved`}>Download local copy</a>
  </div>;
}

function EventGroup({ domain, events }: { domain: string; events: LabEvent[] }) {
  // Keep append order; unknown or different clocks must never become a fabricated common timeline.
  return <section><h4>Source clock: {domain} (not aligned with other domains)</h4>
    {events.map((event, index) => <article key={event.id || index}>
      <strong>{event.source} / {event.kind}</strong>
      <p>Source occurrence: {event.occurredAt ?? 'unknown'} · browser/source relative: {event.relativeMs ?? 'unknown'} ms · uncertainty: {event.uncertaintyMs ?? 'unknown'} ms</p>
      <p>Separate server receipt: {event.receivedAt ?? 'not returned'}</p>
      <pre>{JSON.stringify(event.details, null, 2)}</pre>
    </article>)}
  </section>;
}
export function EntryView({ api, entry, transcribe, transcript }: {
  api: LabApi;
  entry: Entry;
  transcribe: (assetId: string, language: 'auto' | 'es' | 'en') => void;
  transcript: Transcript | null;
}) {
  const [language, setLanguage] = useState<'auto' | 'es' | 'en'>('auto');
  const [filter, setFilter] = useState('all');
  const [observationFilter, setObservationFilter] = useState('');
  const retainedTranscript = entry.events.filter(event => event.source === 'transcript' && event.kind === 'transcription').at(-1)?.details;
  const displayedTranscript = transcript ?? retainedTranscript;
  const transcriptText = typeof displayedTranscript?.text === 'string' ? displayedTranscript.text : null;
  const groups = new Map<string, LabEvent[]>();
  for (const event of entry.events) {
    if (filter !== 'all' && event.source !== filter) continue;
    if (observationFilter && !JSON.stringify(event).toLowerCase().includes(observationFilter.toLowerCase())) continue;
    const domain = event.clockDomain || 'unknown';
    groups.set(domain, [...(groups.get(domain) || []), event]);
  }
  return <section>
    <h2>Backend-retained entry: {entry.label}</h2>
    <p>ID {entry.id} · created {entry.createdAt}</p>
    <h3>Original artifacts</h3>
    <label>Transcription language <select value={language} onChange={e => setLanguage(e.target.value as typeof language)}>
      <option value="auto">auto</option><option value="es">es</option><option value="en">en</option>
    </select></label>
    {entry.assets.map(asset => {
      const url = api.assetUrl(entry.id, asset.id);
      return <article key={asset.id}>
        <p>{asset.kind} · {asset.mimeType} · {asset.size} bytes · SHA256 {asset.sha256 ?? 'not returned'}</p>
        <p>Original capture: {asset.capturedAt ?? 'unknown'} ({asset.clockDomain || 'unknown'}). Separate receipt: {asset.receivedAt}</p>
        {asset.kind === 'motion' && <img loading="lazy" src={url} alt="Retained motion snapshot" />}
        {asset.kind === 'audio' && <><audio controls src={url} /><button onClick={() => transcribe(asset.id, language)}>Transcribe retained audio on backend</button></>}
        {asset.kind === 'phone-log' && <p>{asset.parser === 'chess-board-recording-v1'
          ? 'Recording v1 observations retained; original timestamps and bytes preserved. Not a radio/HCI decoder.'
          : asset.parser === 'chessup-filtered-uart-v1'
            ? 'Filtered ChessUp UART observations retained; exact microsecond timestamps, uncorrected HCI clock. Not a raw HCI decoder.'
            : 'Opaque original phone/HCI log; no decoder or successful command inference claimed.'}</p>}
        <a href={url} download>Download original {asset.id}</a>
      </article>;
    })}
    {transcriptText !== null && <section><h3>Backend transcript (annotation, not move proof)</h3><p>{transcriptText}</p><pre>{JSON.stringify(displayedTranscript, null, 2)}</pre></section>}
    <h3>Source observations and separate receipts</h3>
    <p>Append order within groups only. Unknown clocks, phone dates and server receipts are not causally aligned. Bluetooth details retain original sent/received direction, bytes and dates; transport settlement is not firmware success.</p>
    <label>Filter source <select value={filter} onChange={e => setFilter(e.target.value)}>
      {['all', 'human', 'motion', 'audio', 'bluetooth', 'phone', 'transcript'].map(source => <option key={source}>{source}</option>)}
    </select></label>
    <label>Filter original observation text (direction, bytes or dates; no decoding) <input value={observationFilter} onChange={e => setObservationFilter(e.target.value)} /></label>
    {[...groups].map(([domain, events]) => <EventGroup key={domain} domain={domain} events={events} />)}
  </section>;
}
