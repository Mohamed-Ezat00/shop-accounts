import { get, put } from '@vercel/blob';

const STATE_PATH = 'shop-accounts/state.json';

interface OpeningDto {
  cash: number;
  stock: number;
  debt: number;
  recv: number;
  issued: number;
  updatedAt: string;
}

interface EntryDto {
  id: string;
  type: string;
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

interface StoredState {
  opening: OpeningDto;
  entries: EntryDto[];
}

function emptyState(): StoredState {
  return {
    opening: {
      cash: 0,
      stock: 0,
      debt: 0,
      recv: 0,
      issued: 0,
      updatedAt: new Date(0).toISOString(),
    },
    entries: [],
  };
}

async function readState(): Promise<StoredState> {
  try {
    const result = await get(STATE_PATH, { access: 'private' });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return emptyState();
    }
    const text = await new Response(result.stream).text();
    if (!text) return emptyState();
    return JSON.parse(text) as StoredState;
  } catch {
    return emptyState();
  }
}

async function writeState(state: StoredState): Promise<void> {
  await put(STATE_PATH, JSON.stringify(state), {
    access: 'private',
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

export async function GET() {
  const state = await readState();
  return Response.json({
    opening: state.opening,
    entries: state.entries.filter((e) => !e.isDeleted),
    serverTime: new Date().toISOString(),
  });
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    opening?: OpeningDto | null;
    entries?: EntryDto[] | null;
    resetAll?: boolean;
  };

  let state = body.resetAll ? emptyState() : await readState();

  if (body.opening) {
    const incomingTime = Date.parse(body.opening.updatedAt || '') || 0;
    const existingTime = Date.parse(state.opening.updatedAt || '') || 0;
    if (incomingTime >= existingTime) {
      state.opening = body.opening;
    }
  }

  if (Array.isArray(body.entries) && body.entries.length > 0) {
    const map = new Map<string, EntryDto>();
    for (const e of state.entries) {
      map.set(e.id, e);
    }
    for (const incoming of body.entries) {
      const existing = map.get(incoming.id);
      if (!existing) {
        map.set(incoming.id, incoming);
      } else {
        const inTime = Date.parse(incoming.updatedAt || '') || 0;
        const exTime = Date.parse(existing.updatedAt || '') || 0;
        if (inTime >= exTime) {
          map.set(incoming.id, incoming);
        }
      }
    }
    state.entries = Array.from(map.values());
  }

  await writeState(state);

  const activeEntries = state.entries
    .filter((e) => !e.isDeleted)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  return Response.json({
    opening: state.opening,
    entries: activeEntries,
    serverTime: new Date().toISOString(),
  });
}
