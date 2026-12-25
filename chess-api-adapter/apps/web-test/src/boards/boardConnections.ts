import type { BoardAdapter, ConnectOptions } from 'chess-board-link';

/** Retain connection ownership until removal can close all acquired resources. */
export class BoardConnections {
  private readonly pending = new Map<BoardAdapter, Promise<void>>();
  private readonly removing = new Map<BoardAdapter, Promise<void>>();

  async connect(adapter: BoardAdapter, options?: ConnectOptions): Promise<void> {
    if (this.removing.has(adapter)) throw new Error('Board removal is in progress');
    const existing = this.pending.get(adapter);
    if (existing) return existing;
    if (adapter.status === 'connected' || adapter.status === 'connecting') return;
    const connecting = adapter.connect(options);
    this.pending.set(adapter, connecting);
    try {
      await connecting;
    } finally {
      this.pending.delete(adapter);
    }
  }

  async remove(adapter: BoardAdapter): Promise<void> {
    const existing = this.removing.get(adapter);
    if (existing) return existing;
    const removal = (async () => {
      // disconnect() is not a cancellation barrier: a pending connect may still
      // acquire GATT/notifications or start polling after an early disconnect.
      try { await this.pending.get(adapter); } catch { /* Still close partial resources. */ }
      await adapter.disconnect();
    })();
    this.removing.set(adapter, removal);
    try {
      await removal;
    } finally {
      this.removing.delete(adapter);
    }
  }
}
