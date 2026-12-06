export type FefoBatch = {
  id: string;
  expiryDate: string | null;
  receivedAt?: string | null;
};

/**
 * First-expiry-first-out ordering: expiry ASC NULLS LAST, then received_at ASC,
 * then batch id. Used to present the batch that should be picked first.
 */
export function sortBatchesFefo<T extends FefoBatch>(batches: T[]): T[] {
  return [...batches].sort((a, b) => {
    if (a.expiryDate && b.expiryDate) {
      const byExpiry = a.expiryDate.localeCompare(b.expiryDate);
      if (byExpiry !== 0) return byExpiry;
    } else if (a.expiryDate) {
      return -1;
    } else if (b.expiryDate) {
      return 1;
    }

    const aReceived = a.receivedAt ?? "";
    const bReceived = b.receivedAt ?? "";
    if (aReceived !== bReceived) return aReceived.localeCompare(bReceived);

    return a.id.localeCompare(b.id);
  });
}
