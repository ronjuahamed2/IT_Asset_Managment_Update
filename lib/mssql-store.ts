import { getPrisma } from "@/lib/prisma";
import { isValidAssetSerialNumber } from "@/lib/utils";
import crypto from "crypto";

export interface QueryFilter {
  field: string;
  op: "==" | "!=" | "in" | "not-in" | ">=" | "<=" | ">" | "<";
  value: any;
}

export interface QueryOrder {
  field: string;
  direction: "asc" | "desc";
}

export interface QuerySpec {
  collection: string;
  filters?: QueryFilter[];
  orderBy?: QueryOrder[];
  limit?: number;
}

export interface BatchOp {
  type: "set" | "update" | "delete";
  collection: string;
  id?: string;
  data?: Record<string, any>;
  merge?: boolean;
}

function isOpMarker(val: any, opName: string): boolean {
  return Boolean(val && typeof val === "object" && val.__op === opName);
}

function resolveDate(val: any): Date | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === "") return null;
  if (isOpMarker(val, "serverTimestamp")) return new Date();
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === "object" && typeof val.seconds === "number") {
    return new Date(val.seconds * 1000);
  }
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

function toIsoString(val: any): string {
  if (!val) return "";
  if (val instanceof Date) return isNaN(val.getTime()) ? "" : val.toISOString();
  if (typeof val === "string") return val;
  return "";
}

function toNullableFk(val: any): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null) return null;
  const s = String(val).trim();
  return s.length > 0 ? s : null;
}

function toNullableStr(val: any): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null) return null;
  return String(val);
}

function toFloat(val: any, fallback = 0): number | undefined {
  if (val === undefined) return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function toInt(val: any, fallback = 0): number | undefined {
  if (val === undefined) return undefined;
  const n = parseInt(String(val), 10);
  return Number.isFinite(n) ? n : fallback;
}

function parseJsonSafe<T>(raw: any, fallback: T): T {
  if (raw === null || raw === undefined || raw === "") return fallback;
  if (typeof raw !== "string") return raw as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function stringifyJsonSafe(val: any): string | null {
  if (val === undefined || val === null) return null;
  if (typeof val === "string") return val;
  try {
    return JSON.stringify(val);
  } catch {
    return null;
  }
}

function resolveArrayOp(currentRaw: any, incoming: any): any[] {
  const current = Array.isArray(currentRaw)
    ? [...currentRaw]
    : parseJsonSafe<any[]>(currentRaw, []);

  if (isOpMarker(incoming, "arrayUnion")) {
    const toAdd = Array.isArray(incoming.values) ? incoming.values : [];
    for (const item of toAdd) {
      const exists = current.some((c) => JSON.stringify(c) === JSON.stringify(item));
      if (!exists) current.push(item);
    }
    return current;
  }
  if (isOpMarker(incoming, "arrayRemove")) {
    const toRemove = Array.isArray(incoming.values) ? incoming.values : [];
    const removeSet = new Set(toRemove.map((r: any) => JSON.stringify(r)));
    return current.filter((c) => !removeSet.has(JSON.stringify(c)));
  }
  if (Array.isArray(incoming)) return incoming;
  return parseJsonSafe<any[]>(incoming, current);
}

interface CollectionResolution {
  modelKey: string;
  parentTicketId?: string;
}

export function resolveCollectionPath(colPath: string): CollectionResolution {
  const clean = colPath.replace(/^\/+|\/+$/g, "");
  const parts = clean.split("/");

  if (parts.length === 3 && parts[0] === "tickets" && parts[2] === "comments") {
    return { modelKey: "ticket_comments", parentTicketId: parts[1] };
  }
  if (clean === "software_licenses" || clean === "licenses") {
    return { modelKey: "licenses" };
  }
  return { modelKey: clean };
}

function getDelegate(modelKey: string): any {
  const prisma = getPrisma() as any;
  switch (modelKey) {
    case "sister_concerns":
      return prisma.sisterConcern;
    case "categories":
      return prisma.category;
    case "departments":
      return prisma.department;
    case "locations":
      return prisma.location;
    case "vendors":
      return prisma.vendor;
    case "users":
      return prisma.user;
    case "employees":
      return prisma.employee;
    case "assets":
      return prisma.asset;
    case "licenses":
      return prisma.softwareLicense;
    case "maintenance":
      return prisma.maintenanceRecord;
    case "support_logs":
      return prisma.supportLog;
    case "tickets":
      return prisma.ticket;
    case "ticket_comments":
      return prisma.ticketComment;
    case "asset_history":
      return prisma.assetHistory;
    case "asset_audits":
      return prisma.assetAudit;
    case "handover_slips":
      return prisma.handoverSlip;
    case "email_accounts":
      return prisma.emailAccount;
    case "accessories":
      return prisma.accessory;
    case "accessory_logs":
      return prisma.accessoryLog;
    case "isp_connections":
      return prisma.ispConnection;
    case "isp_downtime_logs":
      return prisma.ispDowntimeLog;
    case "sim_cards":
      return prisma.simCard;
    case "sim_bills":
      return prisma.simBill;
    case "support_threads":
      return prisma.supportThread;
    case "support_messages":
      return prisma.supportMessage;
    case "settings":
      return prisma.systemSettings;
    default:
      throw new Error(`Unsupported MS SQL collection: ${modelKey}`);
  }
}

const KNOWN_COLUMNS: Record<string, Set<string>> = {
  sister_concerns: new Set(["id", "name", "code", "location", "industry", "isDefault", "createdAt", "updatedAt"]),
  categories: new Set(["id", "name", "code", "description", "createdAt", "updatedAt"]),
  departments: new Set(["id", "name", "code", "head", "budget", "createdAt", "updatedAt"]),
  locations: new Set(["id", "name", "code", "address", "city", "country", "createdAt", "updatedAt"]),
  vendors: new Set(["id", "name", "contactName", "contactPerson", "email", "phone", "address", "website", "notes", "createdAt", "updatedAt"]),
  users: new Set([
    "id", "name", "username", "email", "password", "passwordHash", "role",
    "permissions", "status", "twoFactorEnabled", "twoFactorMethod",
    "twoFactorSecret", "twoFactorBackupCodes", "twoFactorEnabledAt",
    "passwordUpdatedAt", "createdAt", "updatedAt",
  ]),
  employees: new Set([
    "id", "employeeId", "name", "email", "phone", "designation", "department",
    "location", "status", "sisterConcern", "assets", "licenses", "joiningDate",
    "inactiveDate", "offboardingNote", "lastHandoverSignedAt", "sisterConcernId",
    "nid", "passportNumber", "previousDesignation", "previousLineManager",
    "designationHistoryJson", "managerHistoryJson",
    "createdAt", "updatedAt",
  ]),
  assets: new Set([
    "id", "name", "serialNumber", "category", "status", "location", "sisterConcern",
    "vendor", "vendorName", "purchaseDate", "warrantyExpiry", "purchaseCost",
    "depreciationLife", "notes", "hostName", "ipAddress", "macAddress", "rackPort",
    "assignedAt", "lastAuditedAt", "auditedBy", "auditCondition", "auditNotes",
    "sisterConcernId", "vendorId", "employeeId", "createdAt", "updatedAt",
  ]),
  licenses: new Set([
    "id", "name", "licenseKey", "vendor", "complianceStatus", "seatsTotal",
    "seatsUsed", "maxInstallations", "installations", "assignedUsers", "cost",
    "purchaseDate", "expiryDate", "status", "sisterConcern", "notes",
    "sisterConcernId", "createdAt", "updatedAt",
  ]),
  maintenance: new Set([
    "id", "issue", "maintenanceType", "assetName", "sisterConcern",
    "scheduledDate", "completedDate", "cost", "technician", "performedBy",
    "status", "notes", "assetId", "createdAt", "updatedAt",
  ]),
  support_logs: new Set([
    "id", "employeeName", "assetName", "sisterConcern", "issue", "solution",
    "status", "assetId", "createdAt", "updatedAt",
  ]),
  tickets: new Set([
    "id", "ticketId", "ticketNumber", "title", "description", "category",
    "priority", "status", "requesterName", "requesterEmail", "requesterDepartment",
    "sisterConcern", "assignedTo", "assetName", "resolutionNotes",
    "sisterConcernId", "employeeId", "assetId", "createdAt", "updatedAt",
  ]),
  ticket_comments: new Set([
    "id", "authorName", "authorEmail", "authorRole", "content", "message",
    "isInternal", "ticketId", "createdAt",
  ]),
  asset_history: new Set([
    "id", "action", "notes", "performedBy", "employeeId", "employeeName",
    "assetName", "sisterConcern", "timestamp", "assetId", "createdAt",
  ]),
  asset_audits: new Set([
    "id", "assetName", "serialNumber", "auditedBy", "condition",
    "locationVerified", "notes", "sisterConcern", "auditedAt", "assetId",
  ]),
  handover_slips: new Set([
    "id", "employeeName", "employeeEmail", "department", "sisterConcern",
    "assetsCount", "licensesCount", "signatureDataUrl", "signerName", "notes",
    "signedAt", "employeeId",
  ]),
  email_accounts: new Set([
    "id", "email", "displayName", "accountType", "provider", "licensePlan",
    "monthlyCost", "quotaGB", "accountStatus", "sisterConcern", "employeeName",
    "employeeStatus", "department", "linkedAssetName", "duoStatus", "duoMethod",
    "duoDevice", "duoLastSync", "hardwareTokenType", "hardwareTokenSerial",
    "cynetStatus", "cynetPolicy", "cynetLastCheck", "vpnStatus", "vpnClient",
    "vpnProfile", "notes", "sisterConcernId", "employeeId", "linkedAssetId",
    "createdAt", "updatedAt",
  ]),
  accessories: new Set([
    "id", "name", "sku", "category", "sisterConcern", "location", "totalQty",
    "issuedQty", "minStockLevel", "unitCost", "vendor", "notes",
    "sisterConcernId", "createdAt", "updatedAt",
  ]),
  accessory_logs: new Set([
    "id", "accessoryName", "action", "quantity", "issuedTo", "employeeId",
    "notes", "performedBy", "accessoryId", "createdAt",
  ]),
  isp_connections: new Set([
    "id", "providerName", "connectionLabel", "sisterConcern", "location", "role",
    "connectionType", "bandwidth", "publicIp", "gatewayIp", "circuitId",
    "routerMac", "startDate", "contractExpiry", "monthlyCost", "slaTargetPercent",
    "nocPhone", "nocEmail", "accountManager", "status", "activeOutageId", "notes",
    "sisterConcernId", "vendorId", "createdAt", "updatedAt",
  ]),
  isp_downtime_logs: new Set([
    "id", "providerName", "connectionLabel", "sisterConcern", "location",
    "startedAt", "restoredAt", "durationMinutes", "status", "cause",
    "ispTicketNo", "notes", "loggedBy", "restoredBy", "connectionId",
    "createdAt", "updatedAt",
  ]),
  sim_cards: new Set([
    "id", "mobileNumber", "operator", "simSerial", "planType", "packageName",
    "creditLimit", "status", "sisterConcern", "employeeName", "employeeEmail",
    "department", "designation", "issuedDate", "returnedDate", "notes",
    "employeeId", "sisterConcernId", "createdAt", "updatedAt",
  ]),
  sim_bills: new Set([
    "id", "mobileNumber", "operator", "employeeId", "employeeName",
    "sisterConcern", "billingMonth", "creditLimit", "billedAmount",
    "excessAmount", "excessHandling", "paymentStatus", "invoiceNo",
    "notes", "simId", "createdAt", "updatedAt",
  ]),
  support_threads: new Set([
    "id", "ownerKey", "ownerUid", "ownerEmail", "ownerName", "ownerUsername",
    "department", "sisterConcern", "employeeId", "status", "lastMessageText",
    "lastSenderRole", "lastSenderName", "lastMessageAt", "unreadByIT",
    "unreadByUser", "assignedTo", "createdAt", "updatedAt",
  ]),
  support_messages: new Set([
    "id", "threadId", "ownerEmail", "senderUid", "senderName", "senderEmail",
    "senderRole", "messageType", "text", "attachmentDataUrl", "attachmentName",
    "createdAt",
  ]),
  settings: new Set([
    "id", "companyName", "portalSubtitle", "divisionName", "logoDataUrl",
    "sidebarTheme", "showDemoLoginHelper", "currency", "dateFormat", "timezone",
    "emailNotifications", "lowStockAlerts", "maintenanceMode", "autoBackup",
    "sisterConcerns", "categories", "updatedAt",
  ]),
};

function deserializeRow(modelKey: string, row: any): Record<string, any> {
  if (!row) return row;
  const extra = parseJsonSafe<Record<string, any>>(row.extraJson, {});
  const out: Record<string, any> = { ...extra };

  for (const [k, v] of Object.entries(row)) {
    if (k === "extraJson") continue;
    if (v instanceof Date) {
      out[k] = v.toISOString();
    } else {
      out[k] = v;
    }
  }

  // Model-specific deserializations
  if (modelKey === "users") {
    out.twoFactorBackupCodes = parseJsonSafe<string[]>(row.twoFactorBackupCodes, []);
  } else if (modelKey === "employees") {
    out.assets = parseJsonSafe<string[]>(row.assetsJson, []);
    out.licenses = parseJsonSafe<string[]>(row.licensesJson, []);
    delete out.assetsJson;
    delete out.licensesJson;
  } else if (modelKey === "assets") {
    out.serialNumber = row.serialNumber ?? "";
  } else if (modelKey === "licenses") {
    out.assignedUsers = parseJsonSafe<any[]>(row.assignedUsers, []);
  } else if (modelKey === "settings") {
    out.sisterConcerns = parseJsonSafe<any[]>(row.sisterConcernsJson, []);
    out.categories = parseJsonSafe<any[]>(row.categoriesJson, []);
    delete out.sisterConcernsJson;
    delete out.categoriesJson;
  }

  return out;
}

function serializePayload(
  modelKey: string,
  input: Record<string, any>,
  existingRow: any | null,
  parentTicketId?: string,
  isCreate = false
): Record<string, any> {
  const known = KNOWN_COLUMNS[modelKey] || new Set();
  const existingExtra = existingRow ? parseJsonSafe<Record<string, any>>(existingRow.extraJson, {}) : {};
  const nextExtra: Record<string, any> = { ...existingExtra };
  const data: Record<string, any> = {};

  for (const [key, rawVal] of Object.entries(input)) {
    if (key === "id") continue;
    if (!known.has(key)) {
      if (isOpMarker(rawVal, "serverTimestamp")) {
        nextExtra[key] = new Date().toISOString();
      } else if (isOpMarker(rawVal, "arrayUnion") || isOpMarker(rawVal, "arrayRemove")) {
        nextExtra[key] = resolveArrayOp(existingExtra[key], rawVal);
      } else {
        nextExtra[key] = rawVal;
      }
      continue;
    }
    if (isOpMarker(rawVal, "increment")) {
      const currentNum = Number(existingRow?.[key] ?? 0);
      data[key] = currentNum + Number(rawVal.delta || 0);
      continue;
    }
    data[key] = rawVal;
  }

  const pickDate = (k: string) => {
    if (k in data) data[k] = resolveDate(data[k]);
  };
  const pickFk = (k: string) => {
    if (k in data) data[k] = toNullableFk(data[k]);
  };
  const pickStr = (k: string) => {
    if (k in data) data[k] = toNullableStr(data[k]);
  };

  if (modelKey === "sister_concerns") {
    if (isCreate && !data.name) data.name = `Company-${Date.now()}`;
    pickDate("createdAt");
    pickDate("updatedAt");
  } else if (modelKey === "categories") {
    if (isCreate && !data.name) data.name = `Category-${Date.now()}`;
    pickStr("description");
    pickDate("createdAt");
    pickDate("updatedAt");
  } else if (modelKey === "departments") {
    if (isCreate && !data.name) data.name = `Department-${Date.now()}`;
    if ("budget" in data) data.budget = data.budget === null ? null : toFloat(data.budget, 0);
    pickDate("createdAt");
    pickDate("updatedAt");
  } else if (modelKey === "locations") {
    if (isCreate && !data.name) data.name = `Location-${Date.now()}`;
    pickDate("createdAt");
    pickDate("updatedAt");
  } else if (modelKey === "vendors") {
    if (isCreate && !data.name) data.name = `Vendor-${Date.now()}`;
    pickDate("createdAt");
    pickDate("updatedAt");
  } else if (modelKey === "users") {
    if ("permissions" in data) {
      data.permissions = typeof data.permissions === "string" ? data.permissions : stringifyJsonSafe(data.permissions);
    }
    if ("twoFactorBackupCodes" in data) {
      const arr = resolveArrayOp(existingRow?.twoFactorBackupCodes, data.twoFactorBackupCodes);
      data.twoFactorBackupCodes = JSON.stringify(arr);
    }
    if ("twoFactorEnabled" in data) data.twoFactorEnabled = Boolean(data.twoFactorEnabled);
    pickDate("twoFactorEnabledAt");
    pickDate("passwordUpdatedAt");
    pickDate("createdAt");
    pickDate("updatedAt");
    if (isCreate) {
      if (!data.name) data.name = data.username || "Portal User";
      if (!data.email) data.email = `${data.username || crypto.randomUUID()}@mainetti.local`;
    }
  } else if (modelKey === "employees") {
    if ("assets" in data) {
      const arr = resolveArrayOp(existingRow?.assetsJson, data.assets);
      data.assetsJson = JSON.stringify(arr);
      delete data.assets;
    }
    if ("licenses" in data) {
      const arr = resolveArrayOp(existingRow?.licensesJson, data.licenses);
      data.licensesJson = JSON.stringify(arr);
      delete data.licenses;
    }
    pickFk("sisterConcernId");
    pickDate("joiningDate");
    pickDate("inactiveDate");
    pickDate("lastHandoverSignedAt");
    pickDate("createdAt");
    pickDate("updatedAt");
    if (typeof data.email === "string") data.email = data.email.trim();
    if (isCreate) {
      if (!data.name) data.name = "Employee";
      if (!data.email) data.email = `emp-${crypto.randomUUID().slice(0, 8)}@mainetti.local`;
      if (!data.department) data.department = "General";
    }
  } else if (modelKey === "assets") {
    if ("purchaseCost" in data) data.purchaseCost = toFloat(data.purchaseCost, 0);
    if ("depreciationLife" in data) data.depreciationLife = toInt(data.depreciationLife, 5);
    pickFk("sisterConcernId");
    pickFk("vendorId");
    pickFk("employeeId");
    pickDate("purchaseDate");
    pickDate("warrantyExpiry");
    pickDate("assignedAt");
    pickDate("lastAuditedAt");
    pickDate("createdAt");
    pickDate("updatedAt");
    if ("serialNumber" in data) {
      const cleanedSn = String(data.serialNumber ?? "").trim();
      data.serialNumber = isValidAssetSerialNumber(cleanedSn) ? cleanedSn : null;
    }
    if (isCreate) {
      if (!data.name) data.name = "Unnamed Asset";
      if (!("serialNumber" in data)) data.serialNumber = null;
      if (!data.category) data.category = "Other";
    }
  } else if (modelKey === "licenses") {
    if ("assignedUsers" in data) {
      const arr = resolveArrayOp(existingRow?.assignedUsers, data.assignedUsers);
      data.assignedUsers = JSON.stringify(arr);
    }
    if ("cost" in data) data.cost = toFloat(data.cost, 0);
    if ("seatsTotal" in data) data.seatsTotal = toInt(data.seatsTotal, 1);
    if ("seatsUsed" in data) data.seatsUsed = toInt(data.seatsUsed, 0);
    if ("maxInstallations" in data) data.maxInstallations = toInt(data.maxInstallations, 1);
    if ("installations" in data) data.installations = toInt(data.installations, 0);
    pickFk("sisterConcernId");
    pickDate("purchaseDate");
    pickDate("expiryDate");
    pickDate("createdAt");
    pickDate("updatedAt");
    if (isCreate && !data.name) data.name = "Software License";
  } else if (modelKey === "maintenance") {
    if ("cost" in data) data.cost = toFloat(data.cost, 0);
    if (!data.assetName && nextExtra.asset?.name) data.assetName = String(nextExtra.asset.name);
    pickDate("scheduledDate");
    pickDate("completedDate");
    pickDate("createdAt");
    pickDate("updatedAt");
  } else if (modelKey === "support_logs") {
    pickFk("assetId");
    pickDate("createdAt");
    pickDate("updatedAt");
    if (isCreate) {
      if (!data.employeeName) data.employeeName = "Staff";
      if (!data.issue) data.issue = "Support Request";
    }
  } else if (modelKey === "tickets") {
    pickFk("sisterConcernId");
    pickFk("employeeId");
    pickFk("assetId");
    pickDate("createdAt");
    pickDate("updatedAt");
    if (isCreate) {
      if (!data.title) data.title = "Support Ticket";
      if (!data.description) data.description = data.title;
      if (!data.requesterName) data.requesterName = "Portal User";
    }
  } else if (modelKey === "ticket_comments") {
    if (parentTicketId) data.ticketId = parentTicketId;
    if ("isInternal" in data) data.isInternal = Boolean(data.isInternal);
    pickDate("createdAt");
    if (isCreate && !data.authorName) data.authorName = "IT Support";
  } else if (modelKey === "asset_history") {
    if (!data.assetName && nextExtra.asset?.name) data.assetName = String(nextExtra.asset.name);
    pickDate("timestamp");
    pickDate("createdAt");
    if (isCreate && !data.action) data.action = "Updated";
  } else if (modelKey === "asset_audits") {
    pickDate("auditedAt");
    if (isCreate && !data.serialNumber) data.serialNumber = "N/A";
  } else if (modelKey === "handover_slips") {
    if ("assetsCount" in data) data.assetsCount = toInt(data.assetsCount, 0);
    if ("licensesCount" in data) data.licensesCount = toInt(data.licensesCount, 0);
    pickDate("signedAt");
    if (isCreate) {
      if (!data.employeeName) data.employeeName = "Employee";
      if (!data.signatureDataUrl) data.signatureDataUrl = "";
    }
  } else if (modelKey === "email_accounts") {
    if ("monthlyCost" in data) data.monthlyCost = toFloat(data.monthlyCost, 0);
    if ("quotaGB" in data) data.quotaGB = toFloat(data.quotaGB, 50);
    pickFk("sisterConcernId");
    pickFk("employeeId");
    pickFk("linkedAssetId");
    pickDate("duoLastSync");
    pickDate("cynetLastCheck");
    pickDate("createdAt");
    pickDate("updatedAt");
  } else if (modelKey === "accessories") {
    if ("totalQty" in data) data.totalQty = toInt(data.totalQty, 0);
    if ("issuedQty" in data) data.issuedQty = toInt(data.issuedQty, 0);
    if ("minStockLevel" in data) data.minStockLevel = toInt(data.minStockLevel, 5);
    if ("unitCost" in data) data.unitCost = toFloat(data.unitCost, 0);
    pickFk("sisterConcernId");
    pickDate("createdAt");
    pickDate("updatedAt");
  } else if (modelKey === "accessory_logs") {
    if ("quantity" in data) data.quantity = toInt(data.quantity, 1);
    pickDate("createdAt");
  } else if (modelKey === "isp_connections") {
    if ("monthlyCost" in data) data.monthlyCost = toFloat(data.monthlyCost, 0);
    if ("slaTargetPercent" in data) data.slaTargetPercent = toFloat(data.slaTargetPercent, 99.5);
    pickFk("sisterConcernId");
    pickFk("vendorId");
    pickDate("startDate");
    pickDate("contractExpiry");
    pickDate("createdAt");
    pickDate("updatedAt");
    if (isCreate) {
      if (!data.providerName) data.providerName = "ISP";
      if (!data.location) data.location = "HQ";
    }
  } else if (modelKey === "isp_downtime_logs") {
    if ("durationMinutes" in data) data.durationMinutes = toFloat(data.durationMinutes, 0);
    pickDate("startedAt");
    pickDate("restoredAt");
    pickDate("createdAt");
    pickDate("updatedAt");
    if (isCreate && !data.providerName) data.providerName = "ISP";
  } else if (modelKey === "sim_cards") {
    if ("creditLimit" in data) data.creditLimit = toFloat(data.creditLimit, 0);
    pickFk("employeeId");
    pickFk("sisterConcernId");
    pickDate("issuedDate");
    pickDate("returnedDate");
    pickDate("createdAt");
    pickDate("updatedAt");
    if (isCreate && !data.mobileNumber) data.mobileNumber = `SIM-${Date.now()}`;
  } else if (modelKey === "sim_bills") {
    if ("creditLimit" in data) data.creditLimit = toFloat(data.creditLimit, 0);
    if ("billedAmount" in data) data.billedAmount = toFloat(data.billedAmount, 0);
    if ("excessAmount" in data) data.excessAmount = toFloat(data.excessAmount, 0);
    pickFk("employeeId");
    pickDate("createdAt");
    pickDate("updatedAt");
    if (isCreate) {
      if (!data.mobileNumber) data.mobileNumber = "Unknown";
      if (!data.billingMonth) data.billingMonth = new Date().toISOString().slice(0, 7);
    }
  } else if (modelKey === "support_threads") {
    if ("unreadByIT" in data) data.unreadByIT = Math.max(0, toInt(data.unreadByIT, 0) ?? 0);
    if ("unreadByUser" in data) data.unreadByUser = Math.max(0, toInt(data.unreadByUser, 0) ?? 0);
    pickDate("lastMessageAt");
    pickDate("createdAt");
    pickDate("updatedAt");
    if (isCreate) {
      if (!data.ownerEmail) data.ownerEmail = "user@mainetti.local";
      if (!data.ownerKey) data.ownerKey = String(data.ownerEmail).toLowerCase();
      if (!data.ownerName) data.ownerName = "Portal User";
      if (!data.status) data.status = "Open";
    }
  } else if (modelKey === "support_messages") {
    pickDate("createdAt");
    if (isCreate) {
      if (!data.senderName) data.senderName = "User";
      if (!data.senderRole) data.senderRole = "user";
      if (!data.messageType) data.messageType = "text";
    }
  } else if (modelKey === "settings") {
    if ("sisterConcerns" in data) {
      data.sisterConcernsJson = JSON.stringify(
        Array.isArray(data.sisterConcerns) ? data.sisterConcerns : []
      );
      delete data.sisterConcerns;
    }
    if ("categories" in data) {
      data.categoriesJson = JSON.stringify(
        Array.isArray(data.categories) ? data.categories : []
      );
      delete data.categories;
    }
    pickDate("updatedAt");
  }

  // Never send undefined values inside data
  for (const k of Object.keys(data)) {
    if (data[k] === undefined) delete data[k];
  }

  data.extraJson = Object.keys(nextExtra).length > 0 ? JSON.stringify(nextExtra) : null;
  return data;
}

function matchesFilter(docData: Record<string, any>, filter: QueryFilter): boolean {
  const val = docData[filter.field];
  switch (filter.op) {
    case "==":
      return val === filter.value;
    case "!=":
      return val !== filter.value;
    case "in":
      return Array.isArray(filter.value) && filter.value.includes(val);
    case "not-in":
      return Array.isArray(filter.value) && !filter.value.includes(val);
    case ">=":
      return val >= filter.value;
    case "<=":
      return val <= filter.value;
    case ">":
      return val > filter.value;
    case "<":
      return val < filter.value;
    default:
      return true;
  }
}

export async function mssqlQueryCollection(spec: QuerySpec): Promise<Record<string, any>[]> {
  const { modelKey, parentTicketId } = resolveCollectionPath(spec.collection);
  const delegate = getDelegate(modelKey);

  const findArgs: any = {};
  if (parentTicketId) {
    findArgs.where = { ticketId: parentTicketId };
  }

  // Safely push simple equality filters to SQL when column exists
  const known = KNOWN_COLUMNS[modelKey] || new Set();
  const postFilters: QueryFilter[] = [];
  if (spec.filters && spec.filters.length > 0) {
    const sqlWhere: Record<string, any> = findArgs.where || {};
    for (const f of spec.filters) {
      if (f.op === "==" && known.has(f.field) && f.field !== "assets" && f.field !== "licenses" && f.field !== "assignedUsers" && f.field !== "twoFactorBackupCodes" && f.field !== "sisterConcerns" && f.field !== "categories") {
        sqlWhere[f.field] = f.value;
      } else {
        postFilters.push(f);
      }
    }
    if (Object.keys(sqlWhere).length > 0) {
      findArgs.where = sqlWhere;
    }
  }

  const rows: any[] = await delegate.findMany(findArgs);
  let docs = rows.map((r) => deserializeRow(modelKey, r));

  if (postFilters.length > 0) {
    docs = docs.filter((d) => postFilters.every((f) => matchesFilter(d, f)));
  }

  if (spec.orderBy && spec.orderBy.length > 0) {
    docs.sort((a, b) => {
      for (const ord of spec.orderBy!) {
        const av = a[ord.field] ?? "";
        const bv = b[ord.field] ?? "";
        if (av < bv) return ord.direction === "asc" ? -1 : 1;
        if (av > bv) return ord.direction === "asc" ? 1 : -1;
      }
      return 0;
    });
  }

  if (spec.limit && spec.limit > 0) {
    docs = docs.slice(0, spec.limit);
  }

  return docs;
}

export async function mssqlGetDoc(colPath: string, id: string): Promise<Record<string, any> | null> {
  const { modelKey } = resolveCollectionPath(colPath);
  const delegate = getDelegate(modelKey);
  const row = await delegate.findUnique({ where: { id } });
  return row ? deserializeRow(modelKey, row) : null;
}

export async function mssqlAddDoc(
  colPath: string,
  payload: Record<string, any>,
  explicitId?: string
): Promise<Record<string, any>> {
  const { modelKey, parentTicketId } = resolveCollectionPath(colPath);
  const delegate = getDelegate(modelKey);
  const id = explicitId || crypto.randomUUID();
  const data = serializePayload(modelKey, payload, null, parentTicketId, true);
  data.id = id;

  if (modelKey === "support_messages" && data.threadId) {
    const prisma = getPrisma();
    try {
      const threadExists = await prisma.supportThread.findUnique({
        where: { id: data.threadId },
        select: { id: true },
      });
      if (!threadExists) {
        const ownerEmail = data.ownerEmail || data.senderEmail || "user@mainetti.local";
        await prisma.supportThread.create({
          data: {
            id: data.threadId,
            ownerKey: String(ownerEmail).toLowerCase(),
            ownerEmail: ownerEmail,
            ownerName: data.senderName || "Portal User",
            status: "Pending IT",
            lastMessageText: (data.text || "[Error Screenshot]").slice(0, 1800),
            lastSenderRole: data.senderRole || "user",
            lastSenderName: data.senderName || "User",
            lastMessageAt: new Date(),
            unreadByIT: data.senderRole === "user" ? 1 : 0,
            unreadByUser: data.senderRole === "it" ? 1 : 0,
          },
        });
      }
    } catch (err) {
      console.warn("Auto-create SupportThread notice:", err);
    }
  }

  const created = await delegate.create({ data });
  return deserializeRow(modelKey, created);
}

export async function mssqlSetDoc(
  colPath: string,
  id: string,
  payload: Record<string, any>,
  merge = false
): Promise<Record<string, any>> {
  const { modelKey, parentTicketId } = resolveCollectionPath(colPath);
  const delegate = getDelegate(modelKey);
  const existing = await delegate.findUnique({ where: { id } });

  if (existing && merge) {
    const data = serializePayload(modelKey, payload, existing, parentTicketId, false);
    const updated = await delegate.update({ where: { id }, data });
    return deserializeRow(modelKey, updated);
  }

  if (existing && !merge) {
    const data = serializePayload(modelKey, payload, null, parentTicketId, true);
    const updated = await delegate.update({ where: { id }, data });
    return deserializeRow(modelKey, updated);
  }

  const data = serializePayload(modelKey, payload, null, parentTicketId, true);
  data.id = id;
  const created = await delegate.create({ data });
  return deserializeRow(modelKey, created);
}

export async function mssqlUpdateDoc(
  colPath: string,
  id: string,
  payload: Record<string, any>
): Promise<Record<string, any>> {
  const { modelKey, parentTicketId } = resolveCollectionPath(colPath);
  const delegate = getDelegate(modelKey);
  const existing = await delegate.findUnique({ where: { id } });
  if (!existing) {
    // Graceful upsert for settings/users if missing
    return mssqlSetDoc(colPath, id, payload, true);
  }
  const data = serializePayload(modelKey, payload, existing, parentTicketId, false);
  const updated = await delegate.update({ where: { id }, data });
  return deserializeRow(modelKey, updated);
}

export async function mssqlDeleteDoc(colPath: string, id: string): Promise<void> {
  const prisma = getPrisma();
  const { modelKey } = resolveCollectionPath(colPath);
  const delegate = getDelegate(modelKey);

  // Clean nullable FKs first so MS SQL NoAction constraints never block intentional deletes
  if (modelKey === "employees") {
    await prisma.asset.updateMany({ where: { employeeId: id }, data: { employeeId: null } });
    await prisma.ticket.updateMany({ where: { employeeId: id }, data: { employeeId: null } });
    await prisma.emailAccount.updateMany({ where: { employeeId: id }, data: { employeeId: null } });
    await prisma.simCard.updateMany({ where: { employeeId: id }, data: { employeeId: null } });
  } else if (modelKey === "assets") {
    await prisma.ticket.updateMany({ where: { assetId: id }, data: { assetId: null } });
    await prisma.supportLog.updateMany({ where: { assetId: id }, data: { assetId: null } });
    await prisma.emailAccount.updateMany({ where: { linkedAssetId: id }, data: { linkedAssetId: null } });
  } else if (modelKey === "vendors") {
    await prisma.asset.updateMany({ where: { vendorId: id }, data: { vendorId: null } });
  } else if (modelKey === "sister_concerns") {
    await prisma.employee.updateMany({ where: { sisterConcernId: id }, data: { sisterConcernId: null } });
    await prisma.asset.updateMany({ where: { sisterConcernId: id }, data: { sisterConcernId: null } });
    await prisma.softwareLicense.updateMany({ where: { sisterConcernId: id }, data: { sisterConcernId: null } });
    await prisma.ticket.updateMany({ where: { sisterConcernId: id }, data: { sisterConcernId: null } });
    await prisma.emailAccount.updateMany({ where: { sisterConcernId: id }, data: { sisterConcernId: null } });
    await prisma.accessory.updateMany({ where: { sisterConcernId: id }, data: { sisterConcernId: null } });
    await prisma.ispConnection.updateMany({ where: { sisterConcernId: id }, data: { sisterConcernId: null } });
    await prisma.simCard.updateMany({ where: { sisterConcernId: id }, data: { sisterConcernId: null } });
  }

  await delegate.deleteMany({ where: { id } });
}

export async function mssqlCommitBatch(ops: BatchOp[]): Promise<void> {
  for (const op of ops) {
    if (op.type === "set") {
      if (op.id) {
        await mssqlSetDoc(op.collection, op.id, op.data || {}, Boolean(op.merge));
      } else {
        await mssqlAddDoc(op.collection, op.data || {});
      }
    } else if (op.type === "update" && op.id) {
      await mssqlUpdateDoc(op.collection, op.id, op.data || {});
    } else if (op.type === "delete" && op.id) {
      await mssqlDeleteDoc(op.collection, op.id);
    }
  }
}

export const ALL_EXPORT_COLLECTIONS = [
  "sister_concerns",
  "categories",
  "departments",
  "locations",
  "vendors",
  "users",
  "employees",
  "assets",
  "licenses",
  "maintenance",
  "support_logs",
  "tickets",
  "asset_history",
  "asset_audits",
  "handover_slips",
  "email_accounts",
  "accessories",
  "accessory_logs",
  "isp_connections",
  "isp_downtime_logs",
  "sim_cards",
  "sim_bills",
  "support_threads",
  "support_messages",
  "settings",
];

export async function mssqlExportAll(): Promise<Record<string, any[]>> {
  const backup: Record<string, any[]> = {};
  for (const col of ALL_EXPORT_COLLECTIONS) {
    try {
      backup[col] = await mssqlQueryCollection({ collection: col });
    } catch (err) {
      console.warn(`MS SQL export warning for ${col}:`, err);
      backup[col] = [];
    }
  }
  // Also include ticket comments cleanly so full backup preserves discussions
  try {
    const prisma = getPrisma();
    const comments = await prisma.ticketComment.findMany();
    backup["ticket_comments"] = comments.map((c) => deserializeRow("ticket_comments", c));
  } catch {
    backup["ticket_comments"] = [];
  }
  return backup;
}

export async function mssqlImportAll(
  rawData: Record<string, any[]>
): Promise<{ imported: Record<string, number>; errors: string[] }> {
  // Import in parent-first dependency order so foreign keys always resolve cleanly
  const importOrder = [
    "sister_concerns",
    "categories",
    "departments",
    "locations",
    "vendors",
    "users",
    "employees",
    "assets",
    "software_licenses",
    "licenses",
    "maintenance",
    "support_logs",
    "tickets",
    "ticket_comments",
    "asset_history",
    "asset_audits",
    "handover_slips",
    "email_accounts",
    "accessories",
    "accessory_logs",
    "isp_connections",
    "isp_downtime_logs",
    "sim_cards",
    "sim_bills",
    "support_threads",
    "support_messages",
    "settings",
  ];

  const imported: Record<string, number> = {};
  const errors: string[] = [];

  for (const colName of importOrder) {
    const items = rawData[colName];
    if (!Array.isArray(items) || items.length === 0) continue;
    let count = 0;

    for (const item of items) {
      try {
        const docId = item.id || crypto.randomUUID();
        if (colName === "ticket_comments") {
          const tId = item.ticketId;
          if (!tId) continue;
          await mssqlSetDoc(`tickets/${tId}/comments`, docId, item, true);
        } else {
          await mssqlSetDoc(colName, docId, item, true);
        }
        count++;
      } catch (err: any) {
        errors.push(`${colName}/${item?.id || "?"}: ${err?.message || "Import error"}`);
      }
    }
    imported[colName] = (imported[colName] || 0) + count;
  }

  return { imported, errors };
}

export async function mssqlClearOperationalData(): Promise<Record<string, number>> {
  const prisma = getPrisma() as any;
  const deleteOrder: Array<{ name: string; fn: () => Promise<{ count: number }> }> = [
    { name: "support_messages", fn: () => prisma.supportMessage.deleteMany() },
    { name: "support_threads", fn: () => prisma.supportThread.deleteMany() },
    { name: "sim_bills", fn: () => prisma.simBill.deleteMany() },
    { name: "sim_cards", fn: () => prisma.simCard.deleteMany() },
    { name: "isp_downtime_logs", fn: () => prisma.ispDowntimeLog.deleteMany() },
    { name: "isp_connections", fn: () => prisma.ispConnection.deleteMany() },
    { name: "accessory_logs", fn: () => prisma.accessoryLog.deleteMany() },
    { name: "accessories", fn: () => prisma.accessory.deleteMany() },
    { name: "email_accounts", fn: () => prisma.emailAccount.deleteMany() },
    { name: "handover_slips", fn: () => prisma.handoverSlip.deleteMany() },
    { name: "asset_audits", fn: () => prisma.assetAudit.deleteMany() },
    { name: "asset_history", fn: () => prisma.assetHistory.deleteMany() },
    { name: "ticket_comments", fn: () => prisma.ticketComment.deleteMany() },
    { name: "tickets", fn: () => prisma.ticket.deleteMany() },
    { name: "support_logs", fn: () => prisma.supportLog.deleteMany() },
    { name: "maintenance", fn: () => prisma.maintenanceRecord.deleteMany() },
    { name: "licenses", fn: () => prisma.softwareLicense.deleteMany() },
    { name: "assets", fn: () => prisma.asset.deleteMany() },
    { name: "employees", fn: () => prisma.employee.deleteMany() },
    { name: "vendors", fn: () => prisma.vendor.deleteMany() },
    { name: "locations", fn: () => prisma.location.deleteMany() },
    { name: "departments", fn: () => prisma.department.deleteMany() },
  ];

  const report: Record<string, number> = {};
  for (const step of deleteOrder) {
    try {
      const res = await step.fn();
      report[step.name] = res.count;
    } catch (err) {
      console.warn(`Clear error on ${step.name}:`, err);
      report[step.name] = 0;
    }
  }

  await mssqlSetDoc(
    "settings",
    "default",
    {
      companyName: "Mainetti IT",
      portalSubtitle: "IT Portal",
      divisionName: "Enterprise Technology & Infrastructure",
      currency: "BDT",
      dateFormat: "MM/DD/YYYY",
      timezone: "UTC",
      emailNotifications: true,
      lowStockAlerts: true,
      maintenanceMode: false,
      autoBackup: true,
      updatedAt: new Date().toISOString(),
    },
    false
  );

  return report;
}
