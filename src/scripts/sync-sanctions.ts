import path from "node:path";
import { fileURLToPath } from "node:url";
import { syncOfficialSanctions } from "../miners/sanctions.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DATA_DIR = process.env.MINERS_DATA_DIR ? path.resolve(process.env.MINERS_DATA_DIR) : path.join(ROOT, "data");
const OUT = path.join(DATA_DIR, "sanctions-index.json");

console.log(`Syncing official sanctions lists into ${OUT} ...`);
const data = await syncOfficialSanctions(OUT);
console.log(`Done at ${data.generated_at}. Total entries: ${data.entries.length}`);
for (const l of data.lists_loaded) {
  console.log(`  - ${l.list.padEnd(10)} : ${String(l.record_count).padStart(6)} records${l.error ? ` (WARN: ${l.error})` : ""}`);
}
