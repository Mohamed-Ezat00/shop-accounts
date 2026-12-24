export type EntryType =
  | 'purchase'
  | 'sale'
  | 'supplierPay'
  | 'issued'
  | 'received'
  | 'collect'
  | 'clearIssued'
  | 'cashIn'
  | 'cashOut';

export type SyncStatus = 'pending' | 'synced';

export interface OpeningBalance {
  cash: number;
  stock: number;
  debt: number;
  recv: number;
  issued: number;
  updatedAt: string;
}

export interface ShopEntry {
  id: string;
  type: EntryType;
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
  syncStatus: SyncStatus;
}

export interface ShopDbState {
  opening: OpeningBalance;
  entries: ShopEntry[];
  pendingOpening: boolean;
  pendingReset: boolean;
  lastSyncedAt: string | null;
}
