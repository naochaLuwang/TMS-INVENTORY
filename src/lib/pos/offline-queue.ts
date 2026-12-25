export type QueuedOfflineSale = {
  id: string;
  createdAt: string;
  locationId: string;
  total: number;
  itemCount: number;
  formEntries: Record<string, string>;
  lastError?: string;
};

function queueKey(locationId: string) {
  return `tms_pos_offline_queue:${locationId}`;
}

function cacheKey(locationId: string) {
  return `tms_pos_products_cache:${locationId}`;
}

export function readOfflineQueue(locationId: string): QueuedOfflineSale[] {
  try {
    const raw = localStorage.getItem(queueKey(locationId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedOfflineSale[]) : [];
  } catch {
    return [];
  }
}

export function writeOfflineQueue(
  locationId: string,
  items: QueuedOfflineSale[],
): void {
  try {
    localStorage.setItem(queueKey(locationId), JSON.stringify(items));
  } catch {
    // Storage full or unavailable.
  }
}

export function cachePosProducts(
  locationId: string,
  products: unknown[],
): void {
  try {
    localStorage.setItem(
      cacheKey(locationId),
      JSON.stringify({ savedAt: Date.now(), products }),
    );
  } catch {
    // Ignore storage quota errors.
  }
}
