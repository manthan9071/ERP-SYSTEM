import fs from "fs";
import path from "path";
import { INITIAL_SEED_DATA } from "./seed";
import { isSupabaseConfigured, getSupabaseAdmin } from "./supabase";
import type { ErpDatabase } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "erp-store.json");

function ensureLocalStore(): ErpDatabase {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      fs.writeFileSync(STORE_PATH, JSON.stringify(INITIAL_SEED_DATA, null, 2), "utf-8");
      return structuredClone(INITIAL_SEED_DATA);
    }
    const raw = fs.readFileSync(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw) as ErpDatabase;
    return parsed;
  } catch {
    return structuredClone(INITIAL_SEED_DATA);
  }
}

export function readDb(): ErpDatabase {
  return ensureLocalStore();
}

export function writeDb(db: ErpDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(db, null, 2), "utf-8");
}

export function resetDb(): ErpDatabase {
  const fresh = structuredClone(INITIAL_SEED_DATA);
  writeDb(fresh);
  return fresh;
}

export function getStorageMode(): { mode: "supabase" | "local"; supabaseUrl?: string } {
  if (isSupabaseConfigured()) {
    return { mode: "supabase", supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL };
  }
  return { mode: "local" };
}

// Optional helper to mirror writes to Supabase when configured
export async function syncTableIfSupabase<T extends Record<string, unknown>>(
  table: string,
  row: T
): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) return;
  try {
    await sb.from(table).upsert(row);
  } catch {
    // Gracefully fall through so UI remains responsive during initial schema setup
  }
}

export async function deleteFromTableIfSupabase(table: string, id: string): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) return;
  try {
    await sb.from(table).delete().eq("id", id);
  } catch {
    // Gracefully fall through
  }
}
