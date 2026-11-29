import AsyncStorage from '@react-native-async-storage/async-storage';
import { SITE } from './theme';

export type PricePoint = { price: number | string; timestamp: number; admin?: string };

export type Item = {
  id: number;
  name: string;
  category: string;
  img: string | null;
  svg: string | null;
  price: string;
  from: string | null;
  price_code_rarity: string | null;
  tradable: boolean;
  new: boolean;
  retired: boolean;
  premium: boolean;
  removed: boolean;
  unstable: boolean;
  demand: number;
  credits: string | null;
  lore: string | null;
  alias: string | null;
  priceHistory?: PricePoint[];
  flikes?: number;
};

export type TradeItem = {
  type: string;
  item_name?: string;
  item_image?: string;
  category?: string;
  amount?: number;
  robux_amount?: number;
};

export type Listing = {
  id: number;
  user_id: string;
  title: string;
  description: string | null;
  status: string;
  created_at: number;
  offering_items: TradeItem[];
  seeking_items: TradeItem[];
  user?: { username?: string; display_name?: string; avatar_url?: string };
  username?: string;
  display_name?: string;
  avatar_url?: string;
};

export type Scammer = {
  user_id: string;
  robloxDisplay: string;
  robloxUser: string;
  avatar: string | null;
  discordDisplay: string | null;
  victims: string | null;
  itemsScammed: string | null;
  robloxAlts: unknown[];
};

/** Small copy of an item picture for grids; other URLs come back unchanged. */
export function thumbOf(url: string): string {
  const m = /^(https?:\/\/[^/]+\/imgs\/items\/)([A-Za-z0-9-]+\.webp)$/.exec(url);
  return m ? `${m[1]}t/${m[2]}` : url;
}

const ITEMS_KEY = 'items:v1';
const ITEMS_MAX_AGE = 30 * 60 * 1000;

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${SITE}${path}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return (await res.json()) as T;
}

/**
 * The whole catalog, cached on the device so it opens instantly and works
 * offline. `onFresh` fires when a newer copy arrives after a cached one was
 * returned.
 */
export async function loadItems(onFresh?: (items: Item[]) => void): Promise<{ items: Item[]; cachedAt: number | null }> {
  let cached: { at: number; items: Item[] } | null = null;
  try {
    const raw = await AsyncStorage.getItem(ITEMS_KEY);
    if (raw) cached = JSON.parse(raw);
  } catch {
    cached = null;
  }

  const refresh = async () => {
    const data = await getJson<{ items: Item[] }>('/api/items?limit=2000');
    const items = data.items || [];
    AsyncStorage.setItem(ITEMS_KEY, JSON.stringify({ at: Date.now(), items })).catch(() => {});
    return items;
  };

  if (cached?.items?.length) {
    if (Date.now() - cached.at > ITEMS_MAX_AGE) {
      refresh().then((items) => onFresh?.(items)).catch(() => {});
    }
    return { items: cached.items, cachedAt: cached.at };
  }
  return { items: await refresh(), cachedAt: null };
}

export async function refreshItems(): Promise<Item[]> {
  const data = await getJson<{ items: Item[] }>('/api/items?limit=2000');
  const items = data.items || [];
  AsyncStorage.setItem(ITEMS_KEY, JSON.stringify({ at: Date.now(), items })).catch(() => {});
  return items;
}

export async function loadListings(offset = 0, limit = 20, userId?: string): Promise<Listing[]> {
  const who = userId ? `&user_id=${encodeURIComponent(userId)}` : '';
  const data = await getJson<{ listings: Listing[] }>(`/api/trades/listings?limit=${limit}&offset=${offset}${who}`);
  return data.listings || [];
}

export async function loadScammers(): Promise<Scammer[]> {
  const data = await getJson<{ scammers: Scammer[] }>('/api/roblox-proxy?mode=discord-scammers');
  return data.scammers || [];
}

/** "20000" → "20k", keeps text values like "O/C" as they are. */
export function formatPrice(price: string | number | null | undefined): string {
  const raw = String(price ?? '').trim();
  if (!raw) return '—';
  if (!/^\d+(\.\d+)?$/.test(raw)) return raw;
  const n = Number(raw);
  if (n >= 1e6) return `${+(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${+(n / 1e3).toFixed(1)}k`;
  return String(n);
}

export function timeAgo(ms: number): string {
  const s = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 2592000) return `${Math.floor(s / 86400)}d ago`;
  return `${Math.floor(s / 2592000)}mo ago`;
}
