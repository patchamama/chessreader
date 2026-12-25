export type LogKind =
  | 'you'
  | 'bot'
  | 'received' // move/data from the physical board
  | 'sent' // bytes sent to the physical board
  | 'status'
  | 'error'
  | 'info';

export interface LogEntry {
  ts: string;
  text: string;
  kind: LogKind;
  count?: number;
}

/** Collapse consecutive identical events before applying the row limit. */
export function appendLogEntry(log: LogEntry[], entry: LogEntry): LogEntry[] {
  const latest = log[0];
  if (latest?.text === entry.text && latest.kind === entry.kind) {
    return [{ ...entry, count: (latest.count ?? 1) + 1 }, ...log.slice(1)];
  }
  return [entry, ...log].slice(0, 120);
}

export function EventLog({ log }: { log: LogEntry[] }) {
  return (
    <aside className="log">
      <h3>Event log</h3>
      <ul>
        {log.map((e, i) => (
          <li key={i} className={`log-${e.kind}`}>
            <span className="ts">{e.ts}</span>
            <span className="log-tag">{e.kind}</span>
            {e.text}{e.count && e.count > 1 ? ` (${e.count})` : ''}
          </li>
        ))}
      </ul>
    </aside>
  );
}
