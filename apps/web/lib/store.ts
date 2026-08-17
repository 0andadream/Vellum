import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import type { StoredVerification } from "./types";

const memory = new Map<string, StoredVerification>();
const dir = path.join(process.cwd(), ".data", "verifications");

async function ensure() {
  await mkdir(dir, { recursive: true });
}

export async function saveVerification(v: StoredVerification) {
  memory.set(v.id, v);
  try {
    await ensure();
    await writeFile(path.join(dir, `${v.id}.json`), JSON.stringify(v), "utf8");
  } catch (err) {
    console.warn("disk persist failed", err);
  }
}

export async function loadVerification(id: string): Promise<StoredVerification | null> {
  const hit = memory.get(id);
  if (hit) return hit;
  try {
    const raw = await readFile(path.join(dir, `${id}.json`), "utf8");
    const parsed = JSON.parse(raw) as StoredVerification;
    memory.set(id, parsed);
    return parsed;
  } catch {
    return null;
  }
}
