// scripts/import-backup-mssql.mjs
// Usage: node scripts/import-backup-mssql.mjs path/to/mainetti_backup_YYYY-MM-DD.json
import fs from "fs";
import path from "path";

const fileArg = process.argv[2];
if (!fileArg) {
  console.error("Usage: node scripts/import-backup-mssql.mjs <backup-json-file>");
  process.exit(1);
}

const resolved = path.resolve(process.cwd(), fileArg);
if (!fs.existsSync(resolved)) {
  console.error("Backup file not found:", resolved);
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(resolved, "utf-8"));
const backupData = raw.data || raw;

const endpoint = process.env.IMPORT_URL || "http://127.0.0.1:3000/api/database/import";
const requesterEmail = process.env.ADMIN_EMAIL || "ronjuahamed24@gmail.com";

console.log(`Uploading backup from ${resolved} to ${endpoint}...`);
const res = await fetch(endpoint, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    backup: backupData,
    requesterEmail,
  }),
});

const json = await res.json();
if (!res.ok) {
  console.error("Import failed:", json);
  process.exit(1);
}

console.log("Import complete:", json);
