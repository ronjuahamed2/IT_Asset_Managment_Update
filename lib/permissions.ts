export type PermissionAction = "read" | "view" | "edit";

export interface ModulePermission {
  read: boolean;
  view: boolean;
  edit: boolean;
}

export type PermissionModuleId =
  | "dashboard"
  | "assets"
  | "accessories"
  | "audit"
  | "software"
  | "emails"
  | "employees"
  | "sim_cards"
  | "tickets"
  | "help_desk"
  | "support_chat"
  | "maintenance"
  | "vendors"
  | "departments"
  | "locations"
  | "internet"
  | "network"
  | "knowledge_base"
  | "financials"
  | "reporting"
  | "sheets"
  | "ai_insights"
  | "users"
  | "settings";

export type PermissionMatrix = Record<PermissionModuleId, ModulePermission>;

export interface PermissionModuleDefinition {
  id: PermissionModuleId;
  label: string;
  group: "Overview & Inventory" | "Security & Software" | "Operations & People" | "Finance & Administration";
  href: string;
  description: string;
}

export const PERMISSION_MODULES: PermissionModuleDefinition[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    group: "Overview & Inventory",
    href: "/",
    description: "KPI overview, portfolio valuation, and live operational alerts",
  },
  {
    id: "assets",
    label: "Hardware Assets & QR",
    group: "Overview & Inventory",
    href: "/assets",
    description: "Asset inventory, QR tag scanning, custody, and hardware forms",
  },
  {
    id: "accessories",
    label: "Accessories & Stock",
    group: "Overview & Inventory",
    href: "/accessories",
    description: "Consumables, peripherals, issue/return logs, and stock thresholds",
  },
  {
    id: "audit",
    label: "Physical Audit",
    group: "Overview & Inventory",
    href: "/audit",
    description: "Floor asset verification and variance audit logs",
  },
  {
    id: "software",
    label: "Software & Licenses",
    group: "Security & Software",
    href: "/software",
    description: "SaaS & device licenses, seat assignments, and expiry alerts",
  },
  {
    id: "emails",
    label: "Email, Duo & VPN Security",
    group: "Security & Software",
    href: "/emails",
    description: "Corporate mailboxes, Duo MFA, Cynet, and VPN profiles",
  },
  {
    id: "employees",
    label: "Employees Directory",
    group: "Operations & People",
    href: "/employees",
    description: "Staff roster, line managers, handover slips, and device allocations",
  },
  {
    id: "sim_cards",
    label: "SIM & Telecom",
    group: "Operations & People",
    href: "/sim-cards",
    description: "Corporate SIM registry, credit limits, and monthly telecom bills",
  },
  {
    id: "tickets",
    label: "Ticketing System",
    group: "Operations & People",
    href: "/tickets",
    description: "Service desk queue, comments, and SLA resolution",
  },
  {
    id: "help_desk",
    label: "Help Desk",
    group: "Operations & People",
    href: "/support",
    description: "Quick support incident logs and periodic help desk reports",
  },
  {
    id: "support_chat",
    label: "IT Support Chat",
    group: "Operations & People",
    href: "/support-chat",
    description: "Private live chat with the IT Department and error screenshot sharing",
  },
  {
    id: "maintenance",
    label: "Maintenance",
    group: "Operations & People",
    href: "/maintenance",
    description: "Scheduled hardware servicing and repair records",
  },
  {
    id: "vendors",
    label: "Vendors",
    group: "Operations & People",
    href: "/vendors",
    description: "Suppliers, service contracts, and vendor contacts",
  },
  {
    id: "departments",
    label: "Departments",
    group: "Operations & People",
    href: "/departments",
    description: "Organizational departments and headcounts",
  },
  {
    id: "locations",
    label: "Locations",
    group: "Operations & People",
    href: "/locations",
    description: "Branch offices, factory plants, and store rooms",
  },
  {
    id: "internet",
    label: "ISP Information",
    group: "Operations & People",
    href: "/internet",
    description: "ISP circuits, public IPs, uptime logs, and SLA monitoring",
  },
  {
    id: "network",
    label: "Network & IPAM",
    group: "Operations & People",
    href: "/network",
    description: "Core routers, switches, firewalls, Wi-Fi APs, subnets, and VLAN management",
  },
  {
    id: "knowledge_base",
    label: "Knowledge Base",
    group: "Operations & People",
    href: "/knowledge-base",
    description: "IT tutorials, PDF/Word SOP guides, troubleshooting manuals, and training docs",
  },
  {
    id: "financials",
    label: "Financials",
    group: "Finance & Administration",
    href: "/financials",
    description: "CapEx valuation, depreciation schedule, and monthly OpEx",
  },
  {
    id: "reporting",
    label: "Reporting & Exports",
    group: "Finance & Administration",
    href: "/reporting",
    description: "Executive reports, CSV exports, and compliance snapshots",
  },
  {
    id: "sheets",
    label: "Google Sheets Sync",
    group: "Finance & Administration",
    href: "/sheets",
    description: "Workbook synchronization with Google Sheets",
  },
  {
    id: "ai_insights",
    label: "AI & Forecasts",
    group: "Finance & Administration",
    href: "/ai-insights",
    description: "Predictive maintenance, anomaly detection, natural language chat, and budget forecasting",
  },
  {
    id: "users",
    label: "Users & Permissions",
    group: "Finance & Administration",
    href: "/settings?tab=users",
    description: "Portal user accounts, roles, and Read/View/Edit permissions",
  },
  {
    id: "settings",
    label: "System Settings",
    group: "Finance & Administration",
    href: "/settings",
    description: "Branding, sister concerns, categories, backups, and database tools",
  },
];

export const PORTAL_ROLE_OPTIONS = [
  { value: "Admin", label: "Admin (Full Control)" },
  { value: "Manager", label: "Manager (Supervisory)" },
  { value: "IT Support", label: "IT Support (Operations & Help Desk)" },
  { value: "User", label: "User (Standard Access)" },
  { value: "Viewer", label: "Viewer (Read & View Only)" },
] as const;

export function createUniformMatrix(perm: ModulePermission): PermissionMatrix {
  const matrix = {} as PermissionMatrix;
  for (const mod of PERMISSION_MODULES) {
    matrix[mod.id] = { ...perm };
  }
  return matrix;
}

export function createEmptyMatrix(): PermissionMatrix {
  return createUniformMatrix({ read: false, view: false, edit: false });
}

export function createFullMatrix(): PermissionMatrix {
  return createUniformMatrix({ read: true, view: true, edit: true });
}

export function getDefaultMatrixForRole(role?: string): PermissionMatrix {
  const normalized = (role || "User").trim().toLowerCase();

  if (normalized === "admin" || normalized === "super admin") {
    return createFullMatrix();
  }

  if (normalized === "manager") {
    const m = createUniformMatrix({ read: true, view: true, edit: true });
    m.financials = { read: true, view: true, edit: false };
    m.reporting = { read: true, view: true, edit: false };
    m.users = { read: true, view: true, edit: false };
    m.settings = { read: true, view: true, edit: false };
    return m;
  }

  if (normalized === "it support" || normalized === "technician" || normalized === "support") {
    const m = createUniformMatrix({ read: true, view: true, edit: false });
    const editable: PermissionModuleId[] = [
      "assets",
      "accessories",
      "audit",
      "software",
      "emails",
      "employees",
      "sim_cards",
      "tickets",
      "help_desk",
      "support_chat",
      "maintenance",
      "vendors",
      "internet",
      "network",
      "knowledge_base",
    ];
    for (const id of editable) {
      m[id] = { read: true, view: true, edit: true };
    }
    m.users = { read: false, view: false, edit: false };
    m.settings = { read: false, view: false, edit: false };
    m.financials = { read: false, view: false, edit: false };
    return m;
  }

  if (normalized === "viewer" || normalized === "read only" || normalized === "read-only") {
    const m = createUniformMatrix({ read: true, view: true, edit: false });
    m.support_chat = { read: true, view: true, edit: true };
    m.users = { read: false, view: false, edit: false };
    m.settings = { read: false, view: false, edit: false };
    return m;
  }

  // Default "User" (Standard Staff Access)
  const m = createUniformMatrix({ read: true, view: true, edit: false });
  m.tickets = { read: true, view: true, edit: true };
  m.help_desk = { read: true, view: true, edit: true };
  m.support_chat = { read: true, view: true, edit: true };
  m.knowledge_base = { read: true, view: true, edit: false };
  m.financials = { read: false, view: false, edit: false };
  m.users = { read: false, view: false, edit: false };
  m.settings = { read: false, view: false, edit: false };
  return m;
}

/**
 * Ensures logical hierarchy inside a single module:
 * - Turning ON `edit` also enables `view` and `read`
 * - Turning ON `view` also enables `read`
 * - Turning OFF `read` disables `view` and `edit`
 * - Turning OFF `view` disables `edit`
 */
export function normalizeModulePermission(perm: Partial<ModulePermission> | undefined): ModulePermission {
  const edit = Boolean(perm?.edit);
  const view = edit || Boolean(perm?.view);
  const read = view || Boolean(perm?.read);
  return { read, view, edit };
}

export function applyPermissionCascade(
  matrix: PermissionMatrix,
  moduleId: PermissionModuleId,
  action: PermissionAction,
  enabled: boolean
): PermissionMatrix {
  const current = matrix[moduleId] || { read: false, view: false, edit: false };
  let next: ModulePermission;

  if (action === "edit") {
    next = enabled
      ? { read: true, view: true, edit: true }
      : { read: current.read, view: current.view, edit: false };
  } else if (action === "view") {
    next = enabled
      ? { read: true, view: true, edit: current.edit }
      : { read: current.read, view: false, edit: false };
  } else {
    next = enabled
      ? { read: true, view: current.view, edit: current.edit }
      : { read: false, view: false, edit: false };
  }

  return {
    ...matrix,
    [moduleId]: next,
  };
}

function legacyArrayToMatrix(list: string[], role?: string): PermissionMatrix {
  const matrix = getDefaultMatrixForRole(role);
  const lower = new Set(list.map((s) => String(s).trim().toLowerCase()));

  if (lower.has("manage assets")) {
    matrix.assets = { read: true, view: true, edit: true };
    matrix.accessories = { read: true, view: true, edit: true };
    matrix.audit = { read: true, view: true, edit: true };
    matrix.maintenance = { read: true, view: true, edit: true };
    matrix.internet = { read: true, view: true, edit: true };
  }
  if (lower.has("manage software")) {
    matrix.software = { read: true, view: true, edit: true };
    matrix.emails = { read: true, view: true, edit: true };
  }
  if (lower.has("manage employees")) {
    matrix.employees = { read: true, view: true, edit: true };
    matrix.sim_cards = { read: true, view: true, edit: true };
    matrix.departments = { read: true, view: true, edit: true };
    matrix.locations = { read: true, view: true, edit: true };
  }
  if (lower.has("view reports")) {
    matrix.reporting = { read: true, view: true, edit: false };
    matrix.financials = { read: true, view: true, edit: false };
    matrix.sheets = { read: true, view: true, edit: true };
  }
  if (lower.has("manage users")) {
    matrix.users = { read: true, view: true, edit: true };
  }
  if (lower.has("system settings")) {
    matrix.settings = { read: true, view: true, edit: true };
  }

  return matrix;
}

export function parsePermissionMatrix(
  rawPermissions: unknown,
  role?: string,
  isSuperAdmin = false
): PermissionMatrix {
  if (isSuperAdmin || (role || "").trim().toLowerCase() === "admin") {
    return createFullMatrix();
  }

  let parsed: any = rawPermissions;
  if (typeof rawPermissions === "string") {
    const trimmed = rawPermissions.trim();
    if (!trimmed) {
      return getDefaultMatrixForRole(role);
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return legacyArrayToMatrix(
        trimmed.split(",").map((s) => s.trim()).filter(Boolean),
        role
      );
    }
  }

  if (Array.isArray(parsed)) {
    if (parsed.length === 0) return getDefaultMatrixForRole(role);
    return legacyArrayToMatrix(parsed, role);
  }

  if (parsed && typeof parsed === "object") {
    const sourceMatrix = parsed.matrix && typeof parsed.matrix === "object" ? parsed.matrix : parsed;
    const base = getDefaultMatrixForRole(role);
    let hasAnyKey = false;
    for (const mod of PERMISSION_MODULES) {
      if (sourceMatrix[mod.id] && typeof sourceMatrix[mod.id] === "object") {
        hasAnyKey = true;
        base[mod.id] = normalizeModulePermission(sourceMatrix[mod.id]);
      }
    }
    if (hasAnyKey) return base;
  }

  return getDefaultMatrixForRole(role);
}

export function serializePermissionMatrix(matrix: PermissionMatrix): string {
  const sanitized = {} as PermissionMatrix;
  for (const mod of PERMISSION_MODULES) {
    sanitized[mod.id] = normalizeModulePermission(matrix[mod.id]);
  }
  return JSON.stringify({
    version: 2,
    matrix: sanitized,
  });
}

export function summarizePermissionMatrix(matrix: PermissionMatrix, role?: string) {
  let readCount = 0;
  let viewCount = 0;
  let editCount = 0;
  const totalModules = PERMISSION_MODULES.length;

  for (const mod of PERMISSION_MODULES) {
    const p = matrix[mod.id];
    if (p?.read) readCount++;
    if (p?.view) viewCount++;
    if (p?.edit) editCount++;
  }

  const isFullAdmin =
    (role || "").toLowerCase() === "admin" ||
    (readCount === totalModules && viewCount === totalModules && editCount === totalModules);

  return {
    readCount,
    viewCount,
    editCount,
    totalModules,
    isFullAdmin,
  };
}

export function getModuleFromPath(pathname: string, tab?: string | null): PermissionModuleId {
  const clean = (pathname || "/").split("?")[0].replace(/\/+$/, "") || "/";
  if (clean === "/") return "dashboard";
  if (clean.startsWith("/assets")) return "assets";
  if (clean.startsWith("/accessories")) return "accessories";
  if (clean.startsWith("/audit")) return "audit";
  if (clean.startsWith("/software")) return "software";
  if (clean.startsWith("/emails")) return "emails";
  if (clean.startsWith("/employees")) return "employees";
  if (clean.startsWith("/sim-cards")) return "sim_cards";
  if (clean.startsWith("/tickets")) return "tickets";
  if (clean.startsWith("/support-chat")) return "support_chat";
  if (clean.startsWith("/support")) return "help_desk";
  if (clean.startsWith("/maintenance")) return "maintenance";
  if (clean.startsWith("/vendors")) return "vendors";
  if (clean.startsWith("/departments")) return "departments";
  if (clean.startsWith("/locations")) return "locations";
  if (clean.startsWith("/internet")) return "internet";
  if (clean.startsWith("/network")) return "network";
  if (clean.startsWith("/knowledge-base")) return "knowledge_base";
  if (clean.startsWith("/financials")) return "financials";
  if (clean.startsWith("/reporting")) return "reporting";
  if (clean.startsWith("/sheets")) return "sheets";
  if (clean.startsWith("/settings")) {
    return tab === "users" ? "users" : "settings";
  }
  return "dashboard";
}
