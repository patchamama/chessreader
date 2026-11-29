import { describe, expect, it, vi } from 'vitest';
import { LabApi } from './api';
import { saveArtifact } from './artifacts';
import type { PendingArtifact } from './capture';

describe('artifact save receipts with fake HTTP', () => {
  it('retains failed timing event for retry on original entry without uploading bytes twice', async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{"id":"saved-asset"}'))
      .mockResolvedValueOnce(new Response('disk full', { status: 500 }))
      .mockResolvedValueOnce(new Response('{"id":"event"}'));
    const pending: PendingArtifact = { entryId: 'original', blob: new Blob(['audio']), kind: 'audio', time: { occurredAt: null, clockDomain: 'unknown-import' }, event: { source: 'audio', kind: 'file-import', details: {} } };
    const api = new LabApi(request);
    await expect(saveArtifact(api, pending)).rejects.toThrow('disk full');
    expect(pending.assetId).toBe('saved-asset');
    await saveArtifact(api, pending);
    expect(request).toHaveBeenCalledTimes(3);
    expect(request.mock.calls[2][0]).toBe('/api/multimodal/entries/original/events');
    expect(JSON.parse(String(request.mock.calls[2][1]?.body))).toMatchObject({ occurredAt: null, clockDomain: 'unknown-import', details: { assetId: 'saved-asset' } });
  });
});
