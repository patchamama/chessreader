import { LabApi } from './api';
import type { PendingArtifact } from './capture';

/** Mutates only the local retry receipt: an event retry must not re-upload bytes. */
export async function saveArtifact(api: LabApi, pending: PendingArtifact) {
  if (!pending.assetId) {
    const asset = await api.upload(pending.entryId, pending.blob, pending.kind, pending.time, pending.name);
    pending.assetId = asset.id;
  }
  if (pending.event) {
    await api.event(pending.entryId, {
      ...pending.time,
      ...pending.event,
      details: { ...pending.event.details, assetId: pending.assetId },
    });
  }
}
