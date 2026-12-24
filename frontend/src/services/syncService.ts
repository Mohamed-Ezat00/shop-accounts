import type { OpeningBalance, ShopDbState, ShopEntry } from '../types';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

interface ServerEntryDto {
  id: string;
  type: ShopEntry['type'];
  date: string;
  amount: number;
  paid: number;
  cost: number;
  saleCash: number | null;
  reduceDebt: boolean;
  memo: string;
  supplier: string;
  checkNo: string;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

interface ServerSyncResponse {
  opening: OpeningBalance;
  entries: ServerEntryDto[];
  serverTime: string;
}

export async function syncWithServer(current: ShopDbState): Promise<ShopDbState> {
  const pendingEntries = current.entries.filter((e) => e.syncStatus === 'pending');

  const payload = {
    opening: current.pendingOpening ? current.opening : null,
    entries: pendingEntries.map((e) => ({
      id: e.id,
      type: e.type,
      date: e.date,
      amount: e.amount,
      paid: e.paid,
      cost: e.cost,
      saleCash: e.saleCash,
      reduceDebt: e.reduceDebt,
      memo: e.memo,
      supplier: e.supplier,
      checkNo: e.checkNo,
      isDeleted: e.isDeleted,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
    })),
    resetAll: current.pendingReset,
  };

  const res = await fetch(`${API_BASE}/api/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`Sync failed with status ${res.status}`);
  }

  const data = (await res.json()) as ServerSyncResponse;
  const syncedIds = new Set(pendingEntries.map((e) => e.id));

  const serverEntries: ShopEntry[] = data.entries.map((e) => ({
    ...e,
    syncStatus: 'synced',
  }));

  // Preserve any local entries created/modified while the request was in flight
  const localUnsynced = current.entries.filter(
    (e) => e.syncStatus === 'pending' && !syncedIds.has(e.id)
  );
  const serverIds = new Set(serverEntries.map((e) => e.id));
  const mergedEntries = [
    ...serverEntries.filter((e) => !localUnsynced.some((u) => u.id === e.id)),
    ...localUnsynced.filter((u) => !u.isDeleted || serverIds.has(u.id)),
  ];

  return {
    opening: data.opening,
    entries: mergedEntries,
    pendingOpening: false,
    pendingReset: false,
    lastSyncedAt: data.serverTime,
  };
}
