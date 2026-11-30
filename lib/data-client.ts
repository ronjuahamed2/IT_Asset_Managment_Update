import {
  collection as fsCollection,
  doc as fsDoc,
  query as fsQuery,
  where as fsWhere,
  orderBy as fsOrderBy,
  limit as fsLimit,
  onSnapshot as fsOnSnapshot,
  getDocs as fsGetDocs,
  getDoc as fsGetDoc,
  addDoc as fsAddDoc,
  setDoc as fsSetDoc,
  updateDoc as fsUpdateDoc,
  deleteDoc as fsDeleteDoc,
  writeBatch as fsWriteBatch,
  serverTimestamp as fsServerTimestamp,
  arrayUnion as fsArrayUnion,
  arrayRemove as fsArrayRemove,
  increment as fsIncrement,
  Timestamp,
} from "firebase/firestore";
import { db as firestoreDb } from "@/lib/firebase";

export { Timestamp };

export type DbMode = "mssql" | "firestore";

export interface CompatDocSnapshot {
  id: string;
  exists: () => boolean;
  data: () => Record<string, any>;
}

export interface CompatQuerySnapshot {
  empty: boolean;
  size: number;
  docs: CompatDocSnapshot[];
  forEach: (cb: (doc: CompatDocSnapshot) => void) => void;
}

export interface CollectionRef {
  __kind: "collection";
  path: string;
}

export interface DocRef {
  __kind: "doc";
  collection: string;
  id: string;
}

export interface QueryConstraint {
  __constraint: "where" | "orderBy" | "limit";
  field?: string;
  op?: any;
  value?: any;
  direction?: "asc" | "desc";
  limitCount?: number;
}

export interface QueryRef {
  __kind: "query";
  path: string;
  constraints: QueryConstraint[];
}

let cachedModePromise: Promise<DbMode> | null = null;
let cachedModeValue: DbMode | null = null;

export async function getActiveDbMode(): Promise<DbMode> {
  if (cachedModeValue) return cachedModeValue;
  if (typeof window === "undefined") return "firestore";
  if (!cachedModePromise) {
    cachedModePromise = fetch("/api/db", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`DB mode check failed (${res.status})`);
        }
        return res.json();
      })
      .then((json) => {
        cachedModeValue = json?.mode === "mssql" ? "mssql" : "firestore";
        return cachedModeValue;
      })
      .catch(() => {
        cachedModePromise = null;
        return "firestore" as DbMode;
      });
  }
  return cachedModePromise;
}

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

const localBus = typeof window !== "undefined" ? new EventTarget() : null;
const broadcastChannel =
  typeof window !== "undefined" && typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("mainetti_mssql_sync")
    : null;

if (broadcastChannel && localBus) {
  broadcastChannel.onmessage = (ev) => {
    const col = ev?.data?.collection;
    if (col) {
      localBus.dispatchEvent(new CustomEvent("db-change", { detail: { collection: col } }));
    }
  };
}

function notifyCollectionChanged(colPath: string) {
  const baseCol = colPath.split("/")[0];
  if (localBus) {
    localBus.dispatchEvent(new CustomEvent("db-change", { detail: { collection: colPath } }));
    if (baseCol !== colPath) {
      localBus.dispatchEvent(new CustomEvent("db-change", { detail: { collection: baseCol } }));
    }
  }
  if (broadcastChannel) {
    try {
      broadcastChannel.postMessage({ collection: colPath });
    } catch {
      // ignore
    }
  }
}

export function serverTimestamp() {
  return { __op: "serverTimestamp" } as any;
}

export function arrayUnion(...values: any[]) {
  return { __op: "arrayUnion", values } as any;
}

export function arrayRemove(...values: any[]) {
  return { __op: "arrayRemove", values } as any;
}

export function increment(delta: number) {
  return { __op: "increment", delta } as any;
}

function convertMarkersForFirestore(val: any): any {
  if (val === null || val === undefined) return val;
  if (typeof val !== "object") return val;
  if (val.__op === "serverTimestamp") return fsServerTimestamp();
  if (val.__op === "arrayUnion") return fsArrayUnion(...(val.values || []));
  if (val.__op === "arrayRemove") return fsArrayRemove(...(val.values || []));
  if (val.__op === "increment") return fsIncrement(Number(val.delta || 0));
  if (Array.isArray(val)) return val.map(convertMarkersForFirestore);
  if (val instanceof Date) return val;

  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(val)) {
    out[k] = convertMarkersForFirestore(v);
  }
  return out;
}

export function collection(_db: any, ...pathSegments: string[]): CollectionRef {
  return {
    __kind: "collection",
    path: pathSegments.join("/"),
  };
}

export function doc(dbOrCollectionRef: any, ...pathSegments: string[]): DocRef {
  if (dbOrCollectionRef && dbOrCollectionRef.__kind === "collection") {
    return {
      __kind: "doc",
      collection: dbOrCollectionRef.path,
      id: pathSegments[0] || generateId(),
    };
  }

  if (pathSegments.length === 1) {
    return {
      __kind: "doc",
      collection: pathSegments[0],
      id: generateId(),
    };
  }

  const id = pathSegments[pathSegments.length - 1];
  const col = pathSegments.slice(0, -1).join("/");
  return {
    __kind: "doc",
    collection: col,
    id,
  };
}

export function where(field: string, op: any, value: any): QueryConstraint {
  return { __constraint: "where", field, op, value };
}

export function orderBy(field: string, direction: "asc" | "desc" = "asc"): QueryConstraint {
  return { __constraint: "orderBy", field, direction };
}

export function limit(limitCount: number): QueryConstraint {
  return { __constraint: "limit", limitCount };
}

export function query(colOrQuery: CollectionRef | QueryRef, ...constraints: QueryConstraint[]): QueryRef {
  const existing = colOrQuery.__kind === "query" ? colOrQuery.constraints : [];
  return {
    __kind: "query",
    path: colOrQuery.path,
    constraints: [...existing, ...constraints],
  };
}

function toFirestoreCollection(path: string) {
  if (path === "support_threads") {
    return (fsCollection as any)(firestoreDb, "software_licenses");
  }
  if (path === "support_messages") {
    return (fsCollection as any)(firestoreDb, "tickets", "chat_inbox", "comments");
  }
  const parts = path.split("/");
  return (fsCollection as any)(firestoreDb, ...parts);
}

function toFirestoreDoc(ref: DocRef) {
  if (ref.collection === "support_threads") {
    return (fsDoc as any)(firestoreDb, "software_licenses", ref.id);
  }
  if (ref.collection === "support_messages") {
    return (fsDoc as any)(firestoreDb, "tickets", "chat_inbox", "comments", ref.id);
  }
  const parts = [...ref.collection.split("/"), ref.id];
  return (fsDoc as any)(firestoreDb, ...parts);
}

function toFirestoreQuery(target: CollectionRef | QueryRef) {
  const col = toFirestoreCollection(target.path);
  if (target.__kind === "collection" || !target.constraints.length) return col;
  const fsConstraints = target.constraints.map((c) => {
    if (c.__constraint === "where") return fsWhere(c.field!, c.op, c.value);
    if (c.__constraint === "orderBy") return fsOrderBy(c.field!, c.direction);
    return fsLimit(c.limitCount!);
  });
  return fsQuery(col, ...fsConstraints);
}

function buildMssqlQueryBody(target: CollectionRef | QueryRef) {
  const filters: any[] = [];
  const orderByList: any[] = [];
  let limitVal: number | undefined;

  if (target.__kind === "query") {
    for (const c of target.constraints) {
      if (c.__constraint === "where") {
        filters.push({ field: c.field, op: c.op, value: c.value });
      } else if (c.__constraint === "orderBy") {
        orderByList.push({ field: c.field, direction: c.direction || "asc" });
      } else if (c.__constraint === "limit") {
        limitVal = c.limitCount;
      }
    }
  }

  return {
    action: "query",
    collection: target.path,
    filters,
    orderBy: orderByList,
    limit: limitVal,
  };
}

async function callMssqlApi(payload: Record<string, any>) {
  const res = await fetch("/api/db", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json?.error || "Database request failed");
  }
  return json;
}

function makeQuerySnapshot(docs: Record<string, any>[]): CompatQuerySnapshot {
  const wrapped: CompatDocSnapshot[] = docs.map((d) => ({
    id: d.id,
    exists: () => true,
    data: () => d,
  }));
  return {
    empty: wrapped.length === 0,
    size: wrapped.length,
    docs: wrapped,
    forEach: (cb: (doc: CompatDocSnapshot) => void) => wrapped.forEach(cb),
  };
}

function makeDocSnapshot(id: string, docData: Record<string, any> | null): CompatDocSnapshot {
  return {
    id,
    exists: () => Boolean(docData),
    data: () => (docData ? docData : ({} as Record<string, any>)),
  };
}

export async function getDocs(target: CollectionRef | QueryRef): Promise<CompatQuerySnapshot> {
  const mode = await getActiveDbMode();
  if (mode === "mssql") {
    const res = await callMssqlApi(buildMssqlQueryBody(target));
    return makeQuerySnapshot(res.docs || []);
  }
  return (await fsGetDocs(toFirestoreQuery(target))) as unknown as CompatQuerySnapshot;
}

export async function getDoc(ref: DocRef): Promise<CompatDocSnapshot> {
  const mode = await getActiveDbMode();
  if (mode === "mssql") {
    const res = await callMssqlApi({
      action: "getDoc",
      collection: ref.collection,
      id: ref.id,
    });
    return makeDocSnapshot(ref.id, res.exists ? res.doc : null);
  }
  return (await fsGetDoc(toFirestoreDoc(ref))) as unknown as CompatDocSnapshot;
}

export async function addDoc(colRef: CollectionRef, data: Record<string, any>): Promise<{ id: string }> {
  const mode = await getActiveDbMode();
  if (mode === "mssql") {
    const res = await callMssqlApi({
      action: "addDoc",
      collection: colRef.path,
      data,
    });
    notifyCollectionChanged(colRef.path);
    return { id: res.id };
  }
  return fsAddDoc(toFirestoreCollection(colRef.path), convertMarkersForFirestore(data));
}

export async function setDoc(
  ref: DocRef,
  data: Record<string, any>,
  options?: { merge?: boolean }
): Promise<void> {
  const mode = await getActiveDbMode();
  if (mode === "mssql") {
    await callMssqlApi({
      action: "setDoc",
      collection: ref.collection,
      id: ref.id,
      data,
      merge: Boolean(options?.merge),
    });
    notifyCollectionChanged(ref.collection);
    return;
  }
  await fsSetDoc(
    toFirestoreDoc(ref),
    convertMarkersForFirestore(data),
    options ? options : {}
  );
}

export async function updateDoc(ref: DocRef, data: Record<string, any>): Promise<void> {
  const mode = await getActiveDbMode();
  if (mode === "mssql") {
    await callMssqlApi({
      action: "updateDoc",
      collection: ref.collection,
      id: ref.id,
      data,
    });
    notifyCollectionChanged(ref.collection);
    return;
  }
  await fsUpdateDoc(toFirestoreDoc(ref), convertMarkersForFirestore(data));
}

export async function deleteDoc(ref: DocRef): Promise<void> {
  const mode = await getActiveDbMode();
  if (mode === "mssql") {
    await callMssqlApi({
      action: "deleteDoc",
      collection: ref.collection,
      id: ref.id,
    });
    notifyCollectionChanged(ref.collection);
    return;
  }
  await fsDeleteDoc(toFirestoreDoc(ref));
}

export function writeBatch(_db: any) {
  const ops: Array<{
    type: "set" | "update" | "delete";
    ref: DocRef;
    data?: Record<string, any>;
    merge?: boolean;
  }> = [];

  return {
    set(ref: DocRef, data: Record<string, any>, options?: { merge?: boolean }) {
      ops.push({ type: "set", ref, data, merge: Boolean(options?.merge) });
    },
    update(ref: DocRef, data: Record<string, any>) {
      ops.push({ type: "update", ref, data });
    },
    delete(ref: DocRef) {
      ops.push({ type: "delete", ref });
    },
    async commit() {
      const mode = await getActiveDbMode();
      if (mode === "mssql") {
        await callMssqlApi({
          action: "batch",
          ops: ops.map((o) => ({
            type: o.type,
            collection: o.ref.collection,
            id: o.ref.id,
            data: o.data,
            merge: o.merge,
          })),
        });
        const touchedCols = Array.from(new Set(ops.map((o) => o.ref.collection)));
        touchedCols.forEach(notifyCollectionChanged);
        return;
      }

      const batch = fsWriteBatch(firestoreDb);
      for (const op of ops) {
        const fsRef = toFirestoreDoc(op.ref);
        if (op.type === "set") {
          batch.set(fsRef, convertMarkersForFirestore(op.data), op.merge ? { merge: true } : {});
        } else if (op.type === "update") {
          batch.update(fsRef, convertMarkersForFirestore(op.data));
        } else if (op.type === "delete") {
          batch.delete(fsRef);
        }
      }
      await batch.commit();
    },
  };
}

export function onSnapshot(
  target: DocRef,
  onNext: (snapshot: CompatDocSnapshot) => void,
  onError?: (error: any) => void
): () => void;
export function onSnapshot(
  target: CollectionRef | QueryRef,
  onNext: (snapshot: CompatQuerySnapshot) => void,
  onError?: (error: any) => void
): () => void;
export function onSnapshot(
  target: CollectionRef | QueryRef | DocRef,
  onNext: (snapshot: any) => void,
  onError?: (error: any) => void
): () => void {
  let cancelled = false;
  let fsUnsub: (() => void) | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let eventListener: ((ev: Event) => void) | null = null;
  let visibilityListener: (() => void) | null = null;
  let lastSignature: string | null = null;

  const targetCol = target.__kind === "doc" ? target.collection : target.path;
  const isChatCollection =
    targetCol === "support_threads" || targetCol === "support_messages";
  const pollIntervalMs = isChatCollection ? 2500 : 5000;

  const computeSignature = (snap: any): string => {
    if (target.__kind === "doc") {
      if (!snap.exists()) return "__missing__";
      try {
        return JSON.stringify(snap.data());
      } catch {
        return String(Date.now());
      }
    }
    const docs = Array.isArray(snap?.docs) ? snap.docs : [];
    return docs
      .map((d: any) => {
        const data = typeof d.data === "function" ? d.data() : {};
        return `${d.id}:${String(data?.updatedAt || data?.lastMessageAt || data?.createdAt || "")}:${String(data?.unreadByIT ?? "")}:${String(data?.unreadByUser ?? "")}:${String(data?.status ?? "")}`;
      })
      .join("|");
  };

  const fetchMssqlSnapshot = async (forceEmit = false) => {
    if (cancelled) return;
    try {
      const snap =
        target.__kind === "doc" ? await getDoc(target) : await getDocs(target);
      if (cancelled) return;
      const nextSignature = computeSignature(snap);
      if (forceEmit || lastSignature === null || nextSignature !== lastSignature) {
        lastSignature = nextSignature;
        onNext(snap);
      }
    } catch (err) {
      if (!cancelled && onError) onError(err);
    }
  };

  getActiveDbMode().then((mode) => {
    if (cancelled) return;
    if (mode === "mssql") {
      fetchMssqlSnapshot(true);

      if (localBus) {
        eventListener = (ev: Event) => {
          const changedCol = (ev as CustomEvent)?.detail?.collection;
          if (!changedCol || changedCol === targetCol || targetCol.startsWith(changedCol)) {
            fetchMssqlSnapshot(true);
          }
        };
        localBus.addEventListener("db-change", eventListener);
      }

      if (typeof document !== "undefined") {
        visibilityListener = () => {
          if (document.visibilityState === "visible") {
            fetchMssqlSnapshot(false);
          }
        };
        document.addEventListener("visibilitychange", visibilityListener);
      }

      pollTimer = setInterval(() => {
        if (typeof document === "undefined" || document.visibilityState === "visible") {
          fetchMssqlSnapshot(false);
        }
      }, pollIntervalMs);
    } else {
      const safeOnError = (err: any) => {
        if (onError) {
          try {
            onError(err);
          } catch {
            // ignore
          }
        } else {
          console.warn(`[Firestore listener notice on ${targetCol}]:`, err?.message || err);
        }
      };

      if (target.__kind === "doc") {
        fsUnsub = fsOnSnapshot(toFirestoreDoc(target), onNext, safeOnError);
      } else {
        fsUnsub = fsOnSnapshot(toFirestoreQuery(target), onNext, safeOnError);
      }
    }
  });

  return () => {
    cancelled = true;
    if (fsUnsub) fsUnsub();
    if (pollTimer) clearInterval(pollTimer);
    if (localBus && eventListener) {
      localBus.removeEventListener("db-change", eventListener);
    }
    if (typeof document !== "undefined" && visibilityListener) {
      document.removeEventListener("visibilitychange", visibilityListener);
    }
  };
}
