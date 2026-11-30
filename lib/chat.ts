import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
  increment,
  serverTimestamp,
} from "@/lib/data-client";
import { db } from "@/lib/firebase";

export type SupportThreadStatus = "Open" | "Pending IT" | "Waiting User" | "Resolved";
export type ChatSenderRole = "user" | "it";
export type ChatMessageType = "text" | "image" | "mixed";

export interface SupportThreadRecord {
  id: string;
  ownerKey: string;
  ownerUid?: string;
  ownerEmail: string;
  ownerName: string;
  ownerUsername?: string;
  department?: string;
  sisterConcern?: string;
  employeeId?: string;
  status: SupportThreadStatus;
  lastMessageText?: string;
  lastSenderRole?: ChatSenderRole;
  lastSenderName?: string;
  lastMessageAt?: any;
  unreadByIT?: number;
  unreadByUser?: number;
  assignedTo?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface SupportMessageRecord {
  id: string;
  threadId: string;
  ownerEmail?: string;
  senderUid?: string;
  senderName: string;
  senderEmail?: string;
  senderRole: ChatSenderRole;
  messageType: ChatMessageType;
  text?: string;
  attachmentDataUrl?: string;
  attachmentName?: string;
  createdAt?: any;
}

export interface CompressedScreenshotResult {
  dataUrl: string;
  name: string;
  width: number;
  height: number;
  sizeBytes: number;
}

const IT_DEPARTMENT_ROLES = new Set([
  "admin",
  "super admin",
  "it support",
  "technician",
  "support",
]);

/**
 * Only Admin / IT Support roles receive the multi-user IT Support Inbox.
 * Standard Users, Managers, and Viewers only ever access their own private 1:1 thread with IT.
 */
export function isItDepartmentRole(role?: string | null, isAdmin = false): boolean {
  if (isAdmin) return true;
  const normalized = String(role || "").trim().toLowerCase();
  return IT_DEPARTMENT_ROLES.has(normalized);
}

export function getSupportOwnerKey(email?: string | null, uid?: string | null): string {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (cleanEmail && cleanEmail.includes("@")) return cleanEmail;
  const cleanUid = String(uid || "").trim().toLowerCase();
  return cleanUid || "anonymous";
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * Produces a deterministic, Firestore & SQL safe document ID (`^[a-zA-Z0-9_-]+$`, <= 120 chars).
 * Keyed primarily by normalized email so Google Sign-In and Admin-created credential login
 * for the same email always share one continuous private IT thread.
 */
export function getSupportThreadId(email?: string | null, uid?: string | null): string {
  const key = getSupportOwnerKey(email, uid);
  const slug = key
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || "user";
  const hash = fnv1aHex(key);
  return `thr_${slug}_${hash}`;
}

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function isSafeImageDataUrl(url?: string | null): boolean {
  if (!url || typeof url !== "string") return false;
  if (url.length > 650000) return false;
  return SAFE_IMAGE_DATA_URL_RE.test(url.trim());
}

/**
 * Compresses an uploaded or clipboard-pasted error screenshot to a crisp JPEG/WebP data URL
 * strictly under ~400 KB so it transmits fast and persists reliably in both Firestore and MS SQL.
 */
export function compressChatScreenshot(file: File): Promise<CompressedScreenshotResult> {
  return new Promise((resolve, reject) => {
    const allowed = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"];
    const mime = String(file.type || "").toLowerCase();
    if (!allowed.includes(mime)) {
      reject(new Error("Only PNG, JPG, WebP, or GIF screenshots are allowed."));
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      reject(new Error("Screenshot file is too large (max 15 MB)."));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read screenshot file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Could not decode screenshot image."));
      img.onload = () => {
        try {
          const maxDimSteps = [1280, 1024, 800];
          const qualitySteps = [0.8, 0.68, 0.55];

          let finalUrl = "";
          let finalW = img.width;
          let finalH = img.height;

          for (const maxDim of maxDimSteps) {
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              reject(new Error("Canvas is unavailable in this browser."));
              return;
            }
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);

            for (const q of qualitySteps) {
              const candidate = canvas.toDataURL("image/jpeg", q);
              finalUrl = candidate;
              finalW = w;
              finalH = h;
              if (candidate.length <= 420000) {
                break;
              }
            }
            if (finalUrl.length <= 420000) {
              break;
            }
          }

          if (!isSafeImageDataUrl(finalUrl)) {
            reject(new Error("Screenshot remained too large after compression. Try cropping the error area."));
            return;
          }

          const approxBytes = Math.round((finalUrl.length * 3) / 4);
          resolve({
            dataUrl: finalUrl,
            name: file.name || `screenshot_${Date.now()}.jpg`,
            width: finalW,
            height: finalH,
            sizeBytes: approxBytes,
          });
        } catch (err: any) {
          reject(new Error(err?.message || "Screenshot compression failed."));
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export function toChatMillis(val: any): number {
  if (!val) return 0;
  if (typeof val === "number") return val;
  if (val instanceof Date) return val.getTime();
  if (typeof val?.toDate === "function") {
    try {
      return val.toDate().getTime();
    } catch {
      return 0;
    }
  }
  if (typeof val?.seconds === "number") {
    return val.seconds * 1000;
  }
  const parsed = new Date(val);
  return isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

export function formatChatTime(val: any): string {
  const ms = toChatMillis(val);
  if (!ms) return "";
  const d = new Date(ms);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatChatListTime(val: any): string {
  const ms = toChatMillis(val);
  if (!ms) return "";
  const d = new Date(ms);
  const now = new Date();
  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isSameDay) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  const diffDays = Math.floor((now.getTime() - ms) / (1000 * 60 * 60 * 24));
  if (diffDays < 7) {
    return d.toLocaleDateString([], { weekday: "short" });
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function formatChatDayLabel(val: any): string {
  const ms = toChatMillis(val);
  if (!ms) return "Today";
  const d = new Date(ms);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  const same = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (same(d, now)) return "Today";
  if (same(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

export interface SendChatMessageParams {
  threadId: string;
  ownerUid?: string;
  ownerEmail: string;
  ownerName: string;
  ownerUsername?: string;
  department?: string;
  sisterConcern?: string;
  employeeId?: string;
  senderUid?: string;
  senderName: string;
  senderEmail: string;
  senderRole: ChatSenderRole;
  text: string;
  attachment?: CompressedScreenshotResult | null;
}

export async function sendSupportChatMessage(params: SendChatMessageParams): Promise<void> {
  const cleanText = params.text.trim().slice(0, 4800);
  const hasImage = Boolean(params.attachment && isSafeImageDataUrl(params.attachment.dataUrl));

  if (!cleanText && !hasImage) {
    throw new Error("Please enter a message or attach an error screenshot.");
  }

  const messageType: ChatMessageType =
    cleanText && hasImage ? "mixed" : hasImage ? "image" : "text";

  const cleanOwnerEmail = getSupportOwnerKey(params.ownerEmail, params.ownerUid);
  const previewText = cleanText
    ? hasImage
      ? `[Screenshot] ${cleanText}`
      : cleanText
    : "[Error Screenshot]";

  const messagePayload: Record<string, any> = {
    threadId: params.threadId,
    ownerEmail: cleanOwnerEmail,
    senderUid: params.senderUid || "",
    senderName: (params.senderName || "Portal User").slice(0, 180),
    senderEmail: (params.senderEmail || cleanOwnerEmail).toLowerCase().slice(0, 180),
    senderRole: params.senderRole,
    messageType,
    text: cleanText,
    createdAt: serverTimestamp(),
  };

  if (hasImage && params.attachment) {
    messagePayload.attachmentDataUrl = params.attachment.dataUrl;
    messagePayload.attachmentName = params.attachment.name.slice(0, 200);
  }

  // 1. Ensure parent thread exists FIRST to satisfy SQL foreign key constraints
  const threadRef = doc(db, "support_threads", params.threadId);
  const existingThreadSnap = await getDoc(threadRef);
  const nextStatus: SupportThreadStatus =
    params.senderRole === "user" ? "Pending IT" : "Waiting User";

  if (existingThreadSnap.exists()) {
    const updatePayload: Record<string, any> = {
      status: nextStatus,
      lastMessageText: previewText.slice(0, 1800),
      lastSenderRole: params.senderRole,
      lastSenderName: (params.senderName || "User").slice(0, 180),
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.senderRole === "user") {
      updatePayload.unreadByIT = increment(1);
      updatePayload.unreadByUser = 0;
      if (params.ownerName) updatePayload.ownerName = params.ownerName.slice(0, 180);
      if (params.department) updatePayload.department = params.department.slice(0, 110);
      if (params.sisterConcern) updatePayload.sisterConcern = params.sisterConcern.slice(0, 180);
      if (params.employeeId) updatePayload.employeeId = params.employeeId.slice(0, 120);
    } else {
      updatePayload.unreadByUser = increment(1);
      updatePayload.unreadByIT = 0;
      updatePayload.assignedTo = (params.senderName || "IT Support").slice(0, 180);
    }
    await updateDoc(threadRef, updatePayload);
  } else {
    const newThreadPayload: Record<string, any> = {
      ownerKey: cleanOwnerEmail,
      ownerUid: params.ownerUid || "",
      ownerEmail: cleanOwnerEmail,
      ownerName: (params.ownerName || cleanOwnerEmail).slice(0, 180),
      ownerUsername: (params.ownerUsername || "").slice(0, 110),
      department: (params.department || "").slice(0, 110),
      sisterConcern: (params.sisterConcern || "").slice(0, 180),
      employeeId: (params.employeeId || "").slice(0, 120),
      status: nextStatus,
      lastMessageText: previewText.slice(0, 1800),
      lastSenderRole: params.senderRole,
      lastSenderName: (params.senderName || "User").slice(0, 180),
      lastMessageAt: serverTimestamp(),
      unreadByIT: params.senderRole === "user" ? 1 : 0,
      unreadByUser: params.senderRole === "it" ? 1 : 0,
      assignedTo: params.senderRole === "it" ? (params.senderName || "IT Support").slice(0, 180) : "",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(threadRef, newThreadPayload);
  }

  // 2. Parent thread is guaranteed to exist in database; safely insert the child message
  await addDoc(collection(db, "support_messages"), messagePayload);
}

export async function markSupportThreadRead(
  threadId: string,
  readerRole: ChatSenderRole
): Promise<void> {
  if (!threadId) return;
  try {
    const threadRef = doc(db, "support_threads", threadId);
    const snap = await getDoc(threadRef);
    if (!snap.exists()) return;
    const data = snap.data() as any;
    if (readerRole === "it" && Number(data?.unreadByIT || 0) > 0) {
      await updateDoc(threadRef, { unreadByIT: 0 });
    } else if (readerRole === "user" && Number(data?.unreadByUser || 0) > 0) {
      await updateDoc(threadRef, { unreadByUser: 0 });
    }
  } catch (err) {
    console.warn("Notice marking thread read:", err);
  }
}
