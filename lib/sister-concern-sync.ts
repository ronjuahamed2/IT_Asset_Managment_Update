import { db } from "@/lib/firebase";
import { collection, doc, getDocs, writeBatch } from "@/lib/data-client";
import { normalizeCompanyKey } from "@/lib/utils";

export interface SisterConcernCollectionSpec {
  key: string;
  label: string;
  field: string;
}

/**
 * Every collection in Firestore / MS SQL that stores a `sisterConcern` field.
 * Keep in sync with `firestore.rules` and `lib/mssql-store.ts`.
 */
export const SISTER_CONCERN_COLLECTIONS: SisterConcernCollectionSpec[] = [
  { key: "assets", label: "Assets", field: "sisterConcern" },
  { key: "employees", label: "Employees", field: "sisterConcern" },
  { key: "licenses", label: "Software Licenses", field: "sisterConcern" },
  { key: "maintenance", label: "Maintenance", field: "sisterConcern" },
  { key: "support_logs", label: "Help Desk", field: "sisterConcern" },
  { key: "tickets", label: "Tickets", field: "sisterConcern" },
  { key: "asset_history", label: "Asset History", field: "sisterConcern" },
  { key: "asset_audits", label: "Physical Audits", field: "sisterConcern" },
  { key: "handover_slips", label: "Handover Slips", field: "sisterConcern" },
  { key: "email_accounts", label: "Email & Security", field: "sisterConcern" },
  { key: "accessories", label: "Accessories", field: "sisterConcern" },
  { key: "accessory_logs", label: "Accessory Logs", field: "sisterConcern" },
  { key: "isp_connections", label: "ISP Connections", field: "sisterConcern" },
  { key: "isp_downtime_logs", label: "ISP Downtime", field: "sisterConcern" },
  { key: "sim_cards", label: "SIM Cards", field: "sisterConcern" },
  { key: "sim_bills", label: "SIM Bills", field: "sisterConcern" },
  { key: "users", label: "Users", field: "sisterConcern" },
];

export interface CollectionSyncStat {
  key: string;
  label: string;
  count: number;
}

export interface SisterConcernSyncResult {
  totalUpdated: number;
  perCollection: CollectionSyncStat[];
  errors: string[];
}

export interface UnmatchedConcernSummary {
  rawName: string;
  normalizedKey: string;
  totalRecords: number;
  collections: CollectionSyncStat[];
  suggestedTargetName?: string;
}

const BATCH_CHUNK_SIZE = 400;

/**
 * Cascades a Sister Concern rename across ALL application collections
 * (works transparently on both Firestore and MS SQL Server via data-client).
 */
export async function cascadeRenameSisterConcern(
  oldNames: string | string[],
  newName: string
): Promise<SisterConcernSyncResult> {
  const cleanNewName = (newName || "").trim();
  const rawList = Array.isArray(oldNames) ? oldNames : [oldNames];
  const targetKeys = new Set(
    rawList
      .map((n) => normalizeCompanyKey(n))
      .filter((k) => Boolean(k))
  );
  const exactTargets = new Set(
    rawList
      .map((n) => (n || "").trim().toLowerCase())
      .filter((k) => Boolean(k))
  );

  if (!cleanNewName || targetKeys.size === 0) {
    return { totalUpdated: 0, perCollection: [], errors: [] };
  }

  const perCollection: CollectionSyncStat[] = [];
  const errors: string[] = [];
  const updates: Array<{ colKey: string; docId: string; field: string }> = [];

  // Read all collections in parallel
  const readResults = await Promise.allSettled(
    SISTER_CONCERN_COLLECTIONS.map(async (spec) => {
      const snap = await getDocs(collection(db, spec.key));
      const matchedIds: string[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data();
        const rawVal = data?.[spec.field];
        if (typeof rawVal !== "string") return;
        const trimmedVal = rawVal.trim();
        if (!trimmedVal || trimmedVal === cleanNewName) return;

        const normVal = normalizeCompanyKey(trimmedVal);
        if (targetKeys.has(normVal) || exactTargets.has(trimmedVal.toLowerCase())) {
          matchedIds.push(docSnap.id);
        }
      });
      return { spec, matchedIds };
    })
  );

  for (let i = 0; i < readResults.length; i++) {
    const res = readResults[i];
    const spec = SISTER_CONCERN_COLLECTIONS[i];
    if (res.status === "fulfilled") {
      const { matchedIds } = res.value;
      if (matchedIds.length > 0) {
        perCollection.push({
          key: spec.key,
          label: spec.label,
          count: matchedIds.length,
        });
        for (const id of matchedIds) {
          updates.push({ colKey: spec.key, docId: id, field: spec.field });
        }
      }
    } else {
      // Non-fatal: e.g. optional/uninitialized collection
      errors.push(`${spec.label}: ${res.reason?.message || "read skipped"}`);
    }
  }

  // Also sync the standalone `sister_concerns` collection if any matching docs exist
  try {
    const scSnap = await getDocs(collection(db, "sister_concerns"));
    scSnap.forEach((docSnap) => {
      const data = docSnap.data();
      const rawVal = typeof data?.name === "string" ? data.name.trim() : "";
      if (!rawVal || rawVal === cleanNewName) return;
      if (targetKeys.has(normalizeCompanyKey(rawVal)) || exactTargets.has(rawVal.toLowerCase())) {
        updates.push({ colKey: "sister_concerns", docId: docSnap.id, field: "name" });
      }
    });
  } catch {
    // Optional collection; ignore if unused
  }

  if (updates.length === 0) {
    return { totalUpdated: 0, perCollection: [], errors };
  }

  // Commit in chunked batches (max 400 per batch to stay safely below Firestore's 500-op limit)
  const nowIso = new Date().toISOString();
  let totalUpdated = 0;

  for (let start = 0; start < updates.length; start += BATCH_CHUNK_SIZE) {
    const chunk = updates.slice(start, start + BATCH_CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const u of chunk) {
      batch.update(doc(db, u.colKey, u.docId), {
        [u.field]: cleanNewName,
        updatedAt: nowIso,
      });
    }
    try {
      await batch.commit();
      totalUpdated += chunk.length;
    } catch (err: any) {
      errors.push(`Batch commit failed: ${err?.message || "unknown error"}`);
    }
  }

  return { totalUpdated, perCollection, errors };
}

/**
 * Scans all collections for records whose `sisterConcern` value does not match
 * any currently configured Sister Concern name (e.g. legacy records left behind
 * after an earlier rename).
 */
export async function scanUnmatchedSisterConcerns(
  currentConcerns: Array<{
    id?: string;
    name: string;
    code?: string;
    isDefault?: boolean;
    previousNames?: string[];
  }>
): Promise<UnmatchedConcernSummary[]> {
  const validExactNames = new Set(currentConcerns.map((sc) => sc.name.trim()));
  const validNormalizedKeys = new Set(
    currentConcerns.map((sc) => normalizeCompanyKey(sc.name)).filter(Boolean)
  );
  const defaultConcern =
    currentConcerns.find((sc) => sc.isDefault)?.name || currentConcerns[0]?.name || "";

  // Map normalized rawName -> summary accumulator
  const grouped = new Map<
    string,
    {
      rawName: string;
      normalizedKey: string;
      totalRecords: number;
      collectionCounts: Map<string, { label: string; count: number }>;
    }
  >();

  const readResults = await Promise.allSettled(
    SISTER_CONCERN_COLLECTIONS.map(async (spec) => {
      const snap = await getDocs(collection(db, spec.key));
      const values: string[] = [];
      snap.forEach((docSnap) => {
        const rawVal = docSnap.data()?.[spec.field];
        if (typeof rawVal === "string" && rawVal.trim()) {
          values.push(rawVal.trim());
        }
      });
      return { spec, values };
    })
  );

  for (const res of readResults) {
    if (res.status !== "fulfilled") continue;
    const { spec, values } = res.value;
    for (const rawVal of values) {
      // Skip if exact match with an active sister concern
      if (validExactNames.has(rawVal)) continue;

      const normKey = normalizeCompanyKey(rawVal);
      if (!normKey) continue;

      // Also flag spelling/punctuation variants (even if normalizedKey matches, raw text differs)
      const groupKey = validNormalizedKeys.has(normKey)
        ? `variant::${rawVal.toLowerCase()}`
        : normKey;

      let entry = grouped.get(groupKey);
      if (!entry) {
        entry = {
          rawName: rawVal,
          normalizedKey: normKey,
          totalRecords: 0,
          collectionCounts: new Map(),
        };
        grouped.set(groupKey, entry);
      }
      entry.totalRecords += 1;
      const existingCol = entry.collectionCounts.get(spec.key);
      if (existingCol) {
        existingCol.count += 1;
      } else {
        entry.collectionCounts.set(spec.key, { label: spec.label, count: 1 });
      }
    }
  }

  const summaries: UnmatchedConcernSummary[] = [];

  for (const entry of grouped.values()) {
    // Pick best target suggestion
    let suggestedTargetName = defaultConcern;

    // 1. Exact normalized match (spelling/punctuation variant of an active concern)
    const normMatch = currentConcerns.find(
      (sc) => normalizeCompanyKey(sc.name) === entry.normalizedKey
    );
    if (normMatch) {
      suggestedTargetName = normMatch.name;
    } else {
      // 2. Match in previousNames history
      const aliasMatch = currentConcerns.find((sc) =>
        (sc.previousNames || []).some(
          (prev) => normalizeCompanyKey(prev) === entry.normalizedKey
        )
      );
      if (aliasMatch) {
        suggestedTargetName = aliasMatch.name;
      } else {
        // 3. Shared word heuristic (e.g. "Packaging", "Logistics", "Bangladesh")
        const rawTokens = entry.normalizedKey
          .split(" ")
          .filter((t) => t.length > 2 && !["ltd", "pvt", "inc", "corp"].includes(t));
        let bestScore = 0;
        for (const sc of currentConcerns) {
          const scTokens = new Set(
            normalizeCompanyKey(sc.name)
              .split(" ")
              .filter((t) => t.length > 2)
          );
          const overlap = rawTokens.filter((t) => scTokens.has(t)).length;
          if (overlap > bestScore) {
            bestScore = overlap;
            suggestedTargetName = sc.name;
          }
        }
      }
    }

    const collections: CollectionSyncStat[] = Array.from(
      entry.collectionCounts.entries()
    )
      .map(([key, info]) => ({ key, label: info.label, count: info.count }))
      .sort((a, b) => b.count - a.count);

    summaries.push({
      rawName: entry.rawName,
      normalizedKey: entry.normalizedKey,
      totalRecords: entry.totalRecords,
      collections,
      suggestedTargetName,
    });
  }

  return summaries.sort((a, b) => b.totalRecords - a.totalRecords);
}
