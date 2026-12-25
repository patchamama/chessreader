import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { appendLogEntry, EventLog, type LogEntry } from './EventLog.js';

const sent = (ts: string): LogEntry => ({ ts, text: '→ board: 21', kind: 'sent' });

describe('Event log repetition grouping', () => {
  it('renders consecutive repeats once with the total count and latest timestamp', () => {
    let log: LogEntry[] = [];
    for (const ts of ['23:14:57', '23:14:57', '23:14:58', '23:14:58', '23:14:59', '23:14:59', '23:15:00', '23:15:00']) {
      log = appendLogEntry(log, sent(ts));
    }
    expect(log).toEqual([{ ...sent('23:15:00'), count: 8 }]);
    const html = renderToStaticMarkup(<EventLog log={log} />);
    expect(html.match(/<li /g)).toHaveLength(1);
    expect(html).toContain('→ board: 21 (8)');
    expect(html).toContain('23:15:00');
    expect(html).not.toContain('23:14:57');
  });

  it('preserves distinct events, newest-first order, categories and the 120-row limit', () => {
    const original = [sent('23:14:57')];
    const repeated = appendLogEntry(original, sent('23:14:58'));
    expect(original).toEqual([sent('23:14:57')]); // do not mutate React state
    const differentKind: LogEntry = { ...sent('23:14:59'), kind: 'info' };
    const withOtherEvent = appendLogEntry(repeated, differentKind);
    const log = appendLogEntry(withOtherEvent, sent('23:15:00'));
    expect(log).toEqual([sent('23:15:00'), differentKind, { ...sent('23:14:58'), count: 2 }]);
    const html = renderToStaticMarkup(<EventLog log={[sent('23:15:00')]} />);
    expect(html).toContain('class="log-sent"');
    expect(html).toContain('→ board: 21');
    expect(html).not.toContain('(1)');
    const full = Array.from({ length: 120 }, (_, i) => ({ ts: '', text: String(i), kind: 'info' as const }));
    expect(appendLogEntry(full, sent('23:15:00'))).toEqual([sent('23:15:00'), ...full.slice(0, 119)]);
    const fullRepeated = appendLogEntry(full, full[0]!);
    expect(fullRepeated).toHaveLength(120);
    expect(fullRepeated[0]).toEqual({ ...full[0], count: 2 });
    expect(fullRepeated[119]).toEqual(full[119]);
  });
});
