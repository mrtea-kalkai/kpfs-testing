/**
 * Client-side cache for the computed Kostenübersicht payload.
 *
 * The computation is expensive (it rebuilds the whole data-dump). To avoid
 * re-fetching on every mount / tab switch we cache the last result per
 * filter-combination in localStorage. "Daten aktualisieren" bypasses the
 * cache and forces a fresh fetch.
 */

import { KostenuebersichtData } from "@/lib/kostenuebersicht-types";

const CACHE_KEY = "kostenuebersicht_data_cache";
// Entries older than this are ignored (a soft freshness bound; the nightly
// job / manual refresh is the source of truth).
const MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24h

interface CacheEntry {
  key: string;
  data: KostenuebersichtData;
  refreshedAt: string; // ISO timestamp of when the data was fetched
  storedAt: number;
}

export function readKostenCache(key: string): { data: KostenuebersichtData; refreshedAt: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const entry: CacheEntry = JSON.parse(raw);
    if (entry.key !== key) return null;
    if (Date.now() - entry.storedAt > MAX_AGE_MS) return null;
    return { data: entry.data, refreshedAt: entry.refreshedAt };
  } catch {
    return null;
  }
}

export function writeKostenCache(
  key: string,
  data: KostenuebersichtData,
  refreshedAt: string,
): void {
  if (typeof window === "undefined") return;
  try {
    const entry: CacheEntry = {
      key,
      data,
      refreshedAt,
      storedAt: Date.now(),
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {
    /* ignore quota / serialization errors */
  }
}
