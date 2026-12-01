"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Wifi,
  WifiOff,
  Activity,
  Clock,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Search,
  Download,
  Pencil,
  Trash2,
  Building2,
  MapPin,
  Phone,
  Copy,
  Check,
  X,
  FileSpreadsheet,
  Calendar,
  Banknote,
  Loader2,
  History,
  BarChart3,
  Terminal,
  ChevronDown,
} from "lucide-react";
import Card from "@/components/Card";
import Modal from "@/components/Modal";
import IpAddressInput from "@/components/IpAddressInput";
import TablePagination, { usePagination } from "@/components/TablePagination";
import { db } from "@/lib/firebase";
import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
} from "@/lib/data-client";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { useTheme } from "@/context/ThemeContext";
import { useToast } from "@/context/ToastContext";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { cn, matchesSisterConcern, isValidIpv4 } from "@/lib/utils";
import { downloadCsv } from "@/lib/google-sheets";

interface VendorOption {
  id: string;
  name: string;
  contactPerson?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
}

interface IspConnection {
  id: string;
  providerName: string;
  vendorId?: string;
  connectionLabel?: string;
  sisterConcern: string;
  location: string;
  role: "Primary" | "Backup / Failover" | "Dedicated P2P";
  connectionType: string;
  bandwidth: string;
  publicIp?: string;
  gatewayIp?: string;
  circuitId?: string;
  routerMac?: string;
  startDate: string;
  contractExpiry?: string;
  monthlyCost: number;
  slaTargetPercent: number;
  nocPhone?: string;
  nocEmail?: string;
  accountManager?: string;
  status: "Active" | "Down" | "Suspended" | "Disconnected";
  activeOutageId?: string;
  notes?: string;
  planHistory?: Array<{
    oldBandwidth: string;
    newBandwidth: string;
    oldCost: number;
    newCost: number;
    changedAt: string;
    changedBy: string;
    notes?: string;
  }>;
  createdAt?: any;
  updatedAt?: any;
}

interface IspDowntimeLog {
  id: string;
  connectionId: string;
  providerName: string;
  connectionLabel?: string;
  sisterConcern: string;
  location: string;
  startedAt: string;
  restoredAt?: string;
  durationMinutes: number;
  status: "Ongoing" | "Resolved";
  cause: string;
  ispTicketNo?: string;
  notes?: string;
  loggedBy?: string;
  restoredBy?: string;
  createdAt?: any;
}

const OUTAGE_CAUSES = [
  "Fiber Cut",
  "ISP Upstream Issue",
  "Power / UPS Failure",
  "Router / ONT Fault",
  "Slow Speed / Packet Loss",
  "Scheduled Maintenance",
  "Other",
];

const CONNECTION_TYPES = [
  "Dedicated Fiber (DIA)",
  "Corporate Broadband",
  "Home/SOHO Broadband",
  "4G / 5G LTE Backup",
  "Starlink Satellite",
  "Point-to-Point MPLS",
];

// Auto-format MAC Address with colons every 2 hex characters (e.g. AA:BB:CC:DD:EE:FF)
const formatMacAddressInput = (raw: string): string => {
  const hexOnly = raw.replace(/[^0-9a-fA-F]/g, "").toUpperCase().slice(0, 12);
  const pairs = hexOnly.match(/.{1,2}/g);
  return pairs ? pairs.join(":") : "";
};

const toLocalDatetimeInput = (isoOrDate?: string | Date): string => {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const formatDurationMinutes = (mins: number): string => {
  const clean = Math.max(0, Math.round(mins));
  if (clean < 60) return `${clean}m`;
  const days = Math.floor(clean / 1440);
  const hours = Math.floor((clean % 1440) / 60);
  const remMins = clean % 60;
  if (days > 0) return `${days}d ${hours}h ${remMins}m`;
  return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
};

const formatTenureFromDate = (dateStr?: string): string => {
  if (!dateStr) return "";
  const start = new Date(dateStr);
  if (isNaN(start.getTime())) return "";
  const diffDays = Math.max(0, Math.floor((Date.now() - start.getTime()) / (1000 * 60 * 60 * 24)));
  const years = Math.floor(diffDays / 365);
  const months = Math.floor((diffDays % 365) / 30);
  if (years > 0) return `${years}y ${months}m active`;
  if (months > 0) return `${months}m active`;
  return `${diffDays}d active`;
};

export default function InternetIspPage() {
  const { user } = useAuth();
  const { settings, formatCurrency, activeSisterConcern, setActiveSisterConcern } = useSettings();
  const { tableDensity, setTableDensity } = useTheme();
  const { toast } = useToast();
  const currency = settings.currency || "BDT";
  const defaultCompany =
    settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";

  const [connections, setConnections] = useState<IspConnection[]>([]);
  const [downtimeLogs, setDowntimeLogs] = useState<IspDowntimeLog[]>([]);
  const [locationsList, setLocationsList] = useState<string[]>([]);
  const [vendorsList, setVendorsList] = useState<VendorOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Quick Vendor Registration from ISP setup
  const [isNewVendorModalOpen, setIsNewVendorModalOpen] = useState(false);
  const [savingNewVendor, setSavingNewVendor] = useState(false);
  const [newVendorForm, setNewVendorForm] = useState({
    name: "",
    contactPerson: "",
    phone: "",
    email: "",
    address: "",
    website: "",
  });

  const [activeTab, setActiveTab] = useState<"connections" | "downtime">("connections");
  const [searchQuery, setSearchQuery] = useState("");
  const [locationFilter, setLocationFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  // Downtime tab filters
  const [dtConnectionFilter, setDtConnectionFilter] = useState("All");
  const [dtCauseFilter, setDtCauseFilter] = useState("All");
  const [dtStatusFilter, setDtStatusFilter] = useState("All");
  const [dtPeriodFilter, setDtPeriodFilter] = useState<"all" | "30d" | "month">("all");

  // Detail Drawer & Webhook Info Modal
  const [drawerConnection, setDrawerConnection] = useState<IspConnection | null>(null);
  const [historyConn, setHistoryConn] = useState<IspConnection | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [isWebhookModalOpen, setIsWebhookModalOpen] = useState(false);

  // Add / Edit Connection Modal
  const [isConnModalOpen, setIsConnModalOpen] = useState(false);
  const [editingConn, setEditingConn] = useState<IspConnection | null>(null);
  const [savingConn, setSavingConn] = useState(false);
  const [connForm, setConnForm] = useState({
    providerName: "",
    vendorId: "",
    connectionLabel: "",
    sisterConcern: defaultCompany,
    location: "",
    role: "Primary" as IspConnection["role"],
    connectionType: "Dedicated Fiber (DIA)",
    bandwidth: "",
    publicIp: "",
    gatewayIp: "",
    circuitId: "",
    routerMac: "",
    startDate: new Date().toISOString().split("T")[0],
    contractExpiry: "",
    monthlyCost: "",
    slaTargetPercent: "99.5",
    nocPhone: "",
    nocEmail: "",
    accountManager: "",
    status: "Active" as IspConnection["status"],
    notes: "",
  });

  // Outage / Downtime Modal
  const [isOutageModalOpen, setIsOutageModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<IspDowntimeLog | null>(null);
  const [savingOutage, setSavingOutage] = useState(false);
  const [outageForm, setOutageForm] = useState({
    connectionId: "",
    isOngoing: false,
    startedAt: toLocalDatetimeInput(),
    restoredAt: toLocalDatetimeInput(),
    cause: "ISP Upstream Issue",
    ispTicketNo: "",
    notes: "",
  });

  // Quick Mark Restored Modal
  const [restoringLog, setRestoringLog] = useState<IspDowntimeLog | null>(null);
  const [restoreTimeInput, setRestoreTimeInput] = useState(toLocalDatetimeInput());
  const [restoreNoteInput, setRestoreNoteInput] = useState("");
  const [savingRestore, setSavingRestore] = useState(false);

  // Delete Modals
  const [connToDelete, setConnToDelete] = useState<IspConnection | null>(null);
  const [logToDelete, setLogToDelete] = useState<IspDowntimeLog | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    const unsubConn = onSnapshot(
      collection(db, "isp_connections"),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
          sisterConcern: d.data().sisterConcern || defaultCompany,
          vendorId: d.data().vendorId || "",
          monthlyCost: Number(d.data().monthlyCost) || 0,
          slaTargetPercent: Number(d.data().slaTargetPercent) || 99.5,
        })) as IspConnection[];
        list.sort((a, b) => (a.location || "").localeCompare(b.location || ""));
        setConnections(list);
        setLoading(false);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, "isp_connections");
        } catch {}
        setLoading(false);
      }
    );

    const unsubLogs = onSnapshot(
      collection(db, "isp_downtime_logs"),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
          sisterConcern: d.data().sisterConcern || defaultCompany,
          durationMinutes: Number(d.data().durationMinutes) || 0,
        })) as IspDowntimeLog[];
        list.sort((a, b) => new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime());
        setDowntimeLogs(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, "isp_downtime_logs");
        } catch {}
      }
    );

    const unsubLocs = onSnapshot(collection(db, "locations"), (snap) => {
      const locs = snap.docs
        .map((d) => String(d.data().name || "").trim())
        .filter(Boolean)
        .sort();
      setLocationsList(locs);
    });

    const unsubVendors = onSnapshot(
      collection(db, "vendors"),
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: String(data.name || "").trim(),
              contactPerson: String(data.contactPerson || data.contactName || "").trim(),
              contactName: String(data.contactName || data.contactPerson || "").trim(),
              phone: String(data.phone || "").trim(),
              email: String(data.email || "").trim(),
              address: String(data.address || "").trim(),
            };
          })
          .filter((v) => Boolean(v.name));
        list.sort((a, b) => a.name.localeCompare(b.name));
        setVendorsList(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, "vendors");
        } catch {}
      }
    );

    return () => {
      unsubConn();
      unsubLogs();
      unsubLocs();
      unsubVendors();
    };
  }, [user, defaultCompany]);

  // Keep drawerConnection synced with live edits
  useEffect(() => {
    setDrawerConnection((prev) => {
      if (!prev) return null;
      return connections.find((c) => c.id === prev.id) || prev;
    });
  }, [connections]);

  const handleCopy = (label: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedText(label);
    toast.info(`Copied ${label}`);
    setTimeout(() => setCopiedText(null), 1800);
  };

  // Filtered by Sister Concern first
  const concernConnections = useMemo(() => {
    if (activeSisterConcern === "All") return connections;
    return connections.filter((c) => matchesSisterConcern(c.sisterConcern, activeSisterConcern, defaultCompany));
  }, [connections, activeSisterConcern, defaultCompany]);

  const concernLogs = useMemo(() => {
    if (activeSisterConcern === "All") return downtimeLogs;
    return downtimeLogs.filter((l) => matchesSisterConcern(l.sisterConcern, activeSisterConcern, defaultCompany));
  }, [downtimeLogs, activeSisterConcern, defaultCompany]);

  // Helper to get effective duration of a log (if ongoing, compute elapsed up to now)
  const getEffectiveDurationMinutes = (log: IspDowntimeLog): number => {
    if (log.status === "Resolved" && log.durationMinutes > 0) return log.durationMinutes;
    const start = new Date(log.startedAt).getTime();
    if (isNaN(start)) return log.durationMinutes || 0;
    const end = log.restoredAt ? new Date(log.restoredAt).getTime() : Date.now();
    return Math.max(0, Math.round((end - start) / 60000));
  };

  // 30-day downtime & uptime stats per connectionId
  const connectionMetricsMap = useMemo(() => {
    const map: Record<
      string,
      { totalIncidents: number; totalMinutes: number; last30Minutes: number; uptime30d: number }
    > = {};
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const total30dMinutes = 30 * 24 * 60;

    connections.forEach((c) => {
      map[c.id] = { totalIncidents: 0, totalMinutes: 0, last30Minutes: 0, uptime30d: 100 };
    });

    downtimeLogs.forEach((log) => {
      if (!map[log.connectionId]) {
        map[log.connectionId] = { totalIncidents: 0, totalMinutes: 0, last30Minutes: 0, uptime30d: 100 };
      }
      const mins = getEffectiveDurationMinutes(log);
      map[log.connectionId].totalIncidents += 1;
      map[log.connectionId].totalMinutes += mins;

      const startTs = new Date(log.startedAt).getTime();
      if (!isNaN(startTs) && startTs >= thirtyDaysAgo) {
        map[log.connectionId].last30Minutes += mins;
      }
    });

    Object.keys(map).forEach((id) => {
      const m = map[id];
      const clampedDown = Math.min(total30dMinutes, m.last30Minutes);
      m.uptime30d = Number((((total30dMinutes - clampedDown) / total30dMinutes) * 100).toFixed(2));
    });

    return map;
  }, [connections, downtimeLogs]);

  // Overall KPI stats for filtered Sister Concern
  const kpiStats = useMemo(() => {
    const activeCount = concernConnections.filter((c) => c.status === "Active").length;
    const downCount = concernConnections.filter((c) => c.status === "Down").length;
    const monthlySpend = concernConnections
      .filter((c) => c.status !== "Disconnected")
      .reduce((acc, c) => acc + (Number(c.monthlyCost) || 0), 0);

    const totalDowntimeMinutes = concernLogs.reduce(
      (acc, log) => acc + getEffectiveDurationMinutes(log),
      0
    );

    const avgUptime =
      concernConnections.length > 0
        ? Number(
            (
              concernConnections.reduce(
                (acc, c) => acc + (connectionMetricsMap[c.id]?.uptime30d ?? 100),
                0
              ) / concernConnections.length
            ).toFixed(2)
          )
        : 100;

    const ongoingOutages = concernLogs.filter((l) => l.status === "Ongoing");

    return {
      totalConnections: concernConnections.length,
      activeCount,
      downCount,
      monthlySpend,
      totalDowntimeMinutes,
      totalIncidents: concernLogs.length,
      avgUptime,
      ongoingOutages,
    };
  }, [concernConnections, concernLogs, connectionMetricsMap]);

  // Filtered Connections Table
  const availableLocations = useMemo(() => {
    const set = new Set<string>(locationsList);
    concernConnections.forEach((c) => {
      if (c.location) set.add(c.location);
    });
    return Array.from(set).sort();
  }, [locationsList, concernConnections]);

  const filteredConnections = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return concernConnections.filter((c) => {
      if (locationFilter !== "All" && c.location !== locationFilter) return false;
      if (statusFilter !== "All" && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.providerName?.toLowerCase().includes(q) ||
        c.connectionLabel?.toLowerCase().includes(q) ||
        c.location?.toLowerCase().includes(q) ||
        c.publicIp?.toLowerCase().includes(q) ||
        c.circuitId?.toLowerCase().includes(q) ||
        c.sisterConcern?.toLowerCase().includes(q)
      );
    });
  }, [concernConnections, searchQuery, locationFilter, statusFilter]);

  // Filtered Downtime Logs Table
  const filteredDowntimeLogs = useMemo(() => {
    const now = new Date();
    const thirtyDaysAgo = now.getTime() - 30 * 24 * 60 * 60 * 1000;
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    return concernLogs.filter((log) => {
      if (dtConnectionFilter !== "All" && log.connectionId !== dtConnectionFilter) return false;
      if (dtCauseFilter !== "All" && log.cause !== dtCauseFilter) return false;
      if (dtStatusFilter !== "All" && log.status !== dtStatusFilter) return false;
      if (dtPeriodFilter === "30d") {
        const ts = new Date(log.startedAt).getTime();
        if (isNaN(ts) || ts < thirtyDaysAgo) return false;
      } else if (dtPeriodFilter === "month") {
        const d = new Date(log.startedAt);
        if (isNaN(d.getTime()) || d.getMonth() !== currentMonth || d.getFullYear() !== currentYear) {
          return false;
        }
      }
      return true;
    });
  }, [concernLogs, dtConnectionFilter, dtCauseFilter, dtStatusFilter, dtPeriodFilter]);

  const {
    pageSize: connPageSize,
    setPageSize: setConnPageSize,
    currentPage: connPage,
    setCurrentPage: setConnPage,
    paginatedItems: paginatedConnections,
  } = usePagination(filteredConnections, 25);

  const {
    pageSize: dtPageSize,
    setPageSize: setDtPageSize,
    currentPage: dtPage,
    setCurrentPage: setDtPage,
    paginatedItems: paginatedDowntimeLogs,
  } = usePagination(filteredDowntimeLogs, 25);

  // ISP Provider Performance Leaderboard
  const providerSummaryRows = useMemo(() => {
    const byProvider: Record<
      string,
      {
        providerName: string;
        linesCount: number;
        totalSpend: number;
        incidents: number;
        downtimeMins: number;
        avgUptime: number;
      }
    > = {};

    concernConnections.forEach((c) => {
      const key = (c.providerName || "Unknown ISP").trim();
      if (!byProvider[key]) {
        byProvider[key] = {
          providerName: key,
          linesCount: 0,
          totalSpend: 0,
          incidents: 0,
          downtimeMins: 0,
          avgUptime: 100,
        };
      }
      byProvider[key].linesCount += 1;
      if (c.status !== "Disconnected") {
        byProvider[key].totalSpend += Number(c.monthlyCost) || 0;
      }
      const m = connectionMetricsMap[c.id];
      if (m) {
        byProvider[key].incidents += m.totalIncidents;
        byProvider[key].downtimeMins += m.totalMinutes;
      }
    });

    Object.values(byProvider).forEach((row) => {
      const matching = concernConnections.filter(
        (c) => (c.providerName || "Unknown ISP").trim() === row.providerName
      );
      if (matching.length > 0) {
        row.avgUptime = Number(
          (
            matching.reduce((acc, c) => acc + (connectionMetricsMap[c.id]?.uptime30d ?? 100), 0) /
            matching.length
          ).toFixed(2)
        );
      }
    });

    return Object.values(byProvider).sort((a, b) => b.avgUptime - a.avgUptime);
  }, [concernConnections, connectionMetricsMap]);

  // Quick vendor registration handler
  const handleCreateVendorFromIsp = async (e: React.FormEvent) => {
    e.preventDefault();
    const vendorName = newVendorForm.name.trim();
    if (!vendorName) {
      toast.error("Vendor name required", "Please enter the vendor / ISP provider name.");
      return;
    }
    setSavingNewVendor(true);
    try {
      const docRef = await addDoc(collection(db, "vendors"), {
        name: vendorName,
        contactPerson: newVendorForm.contactPerson.trim(),
        contactName: newVendorForm.contactPerson.trim(),
        phone: newVendorForm.phone.trim(),
        email: newVendorForm.email.trim(),
        address: newVendorForm.address.trim(),
        website: newVendorForm.website.trim(),
        notes: "Registered via ISP Connection Setup",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      toast.success("Vendor Registered", `${vendorName} added to vendor registry.`);
      setConnForm((prev) => ({
        ...prev,
        vendorId: docRef.id,
        providerName: vendorName,
        nocPhone: prev.nocPhone || newVendorForm.phone.trim(),
        nocEmail: prev.nocEmail || newVendorForm.email.trim(),
        accountManager: prev.accountManager || newVendorForm.contactPerson.trim(),
      }));
      setIsNewVendorModalOpen(false);
      setNewVendorForm({
        name: "",
        contactPerson: "",
        phone: "",
        email: "",
        address: "",
        website: "",
      });
    } catch (err: any) {
      toast.error("Failed to register vendor", err?.message);
    } finally {
      setSavingNewVendor(false);
    }
  };

  // Open Add / Edit Connection Modal
  const openAddConnectionModal = () => {
    setEditingConn(null);
    setConnForm({
      providerName: "",
      vendorId: "",
      connectionLabel: "",
      sisterConcern: activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany,
      location: availableLocations[0] || "",
      role: "Primary",
      connectionType: "Dedicated Fiber (DIA)",
      bandwidth: "",
      publicIp: "",
      gatewayIp: "",
      circuitId: "",
      routerMac: "",
      startDate: new Date().toISOString().split("T")[0],
      contractExpiry: "",
      monthlyCost: "",
      slaTargetPercent: "99.5",
      nocPhone: "",
      nocEmail: "",
      accountManager: "",
      status: "Active",
      notes: "",
    });
    setIsConnModalOpen(true);
  };

  const openEditConnectionModal = (conn: IspConnection) => {
    const matchedVendor = vendorsList.find(
      (v) =>
        (conn.vendorId && v.id === conn.vendorId) ||
        v.name.toLowerCase() === (conn.providerName || "").trim().toLowerCase()
    );
    setEditingConn(conn);
    setConnForm({
      providerName: conn.providerName || matchedVendor?.name || "",
      vendorId: conn.vendorId || matchedVendor?.id || "",
      connectionLabel: conn.connectionLabel || "",
      sisterConcern: conn.sisterConcern || defaultCompany,
      location: conn.location || "",
      role: conn.role || "Primary",
      connectionType: conn.connectionType || "Dedicated Fiber (DIA)",
      bandwidth: conn.bandwidth || "",
      publicIp: conn.publicIp || "",
      gatewayIp: conn.gatewayIp || "",
      circuitId: conn.circuitId || "",
      routerMac: conn.routerMac || "",
      startDate: conn.startDate && conn.startDate.length >= 10 ? conn.startDate.slice(0, 10) : new Date().toISOString().split("T")[0],
      contractExpiry: conn.contractExpiry || "",
      monthlyCost: String(conn.monthlyCost || ""),
      slaTargetPercent: String(conn.slaTargetPercent || "99.5"),
      nocPhone: conn.nocPhone || (matchedVendor?.phone || ""),
      nocEmail: conn.nocEmail || (matchedVendor?.email || ""),
      accountManager: conn.accountManager || (matchedVendor?.contactPerson || matchedVendor?.contactName || ""),
      status: conn.status || "Active",
      notes: conn.notes || "",
    });
    setIsConnModalOpen(true);
  };

  const handleSaveConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    const matchedVendor = vendorsList.find(
      (v) =>
        (connForm.vendorId && v.id === connForm.vendorId) ||
        v.name.toLowerCase() === connForm.providerName.trim().toLowerCase()
    );
    if (!matchedVendor && (!editingConn || !connForm.providerName.trim())) {
      toast.error("Vendor Required", "Please select a registered Vendor from the Vendor Registry or register a new vendor first.");
      return;
    }
    if (!connForm.location.trim()) {
      toast.error("Required fields missing", "Please enter or select the Office / Branch location.");
      return;
    }
    if (connForm.publicIp.trim() && !isValidIpv4(connForm.publicIp)) {
      toast.error("Invalid Public IP", "Please enter all 4 IPv4 octets between 0 and 255 (e.g. 103.145.22.10).");
      return;
    }
    setSavingConn(true);
    try {
      const costNum = Number(connForm.monthlyCost) || 0;
      const bwNew = connForm.bandwidth.trim();
      const existingHistory = editingConn?.planHistory || [];
      const planChanged = editingConn && (bwNew !== editingConn.bandwidth || costNum !== editingConn.monthlyCost);
      const updatedHistory = planChanged
        ? [
            ...existingHistory,
            {
              oldBandwidth: editingConn.bandwidth,
              newBandwidth: bwNew,
              oldCost: editingConn.monthlyCost,
              newCost: costNum,
              changedAt: new Date().toISOString(),
              changedBy: user?.email || "Admin",
              notes: `Plan changed from ${editingConn.bandwidth} @ ${formatCurrency(editingConn.monthlyCost)} to ${bwNew} @ ${formatCurrency(costNum)}`,
            },
          ]
        : existingHistory;

      const payload = {
        providerName: matchedVendor ? matchedVendor.name : connForm.providerName.trim(),
        vendorId: matchedVendor ? matchedVendor.id : (connForm.vendorId || null),
        connectionLabel: connForm.connectionLabel.trim(),
        sisterConcern: connForm.sisterConcern || defaultCompany,
        location: connForm.location.trim(),
        role: connForm.role,
        connectionType: connForm.connectionType,
        bandwidth: bwNew,
        publicIp: connForm.publicIp.trim(),
        gatewayIp: connForm.gatewayIp.trim(),
        circuitId: connForm.circuitId.trim(),
        routerMac: connForm.routerMac.trim(),
        startDate: connForm.startDate,
        contractExpiry: connForm.contractExpiry,
        monthlyCost: costNum,
        planHistory: updatedHistory,
        slaTargetPercent: Number(connForm.slaTargetPercent) || 99.5,
        nocPhone: connForm.nocPhone.trim(),
        nocEmail: connForm.nocEmail.trim(),
        accountManager: connForm.accountManager.trim(),
        status: connForm.status,
        notes: connForm.notes.trim(),
        updatedAt: serverTimestamp(),
      };

      if (editingConn) {
        await updateDoc(doc(db, "isp_connections", editingConn.id), payload);
        toast.success("ISP connection updated", `${payload.providerName} · ${payload.location}`);
      } else {
        await addDoc(collection(db, "isp_connections"), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast.success("ISP connection added", `${payload.providerName} · ${payload.location}`);
      }
      setIsConnModalOpen(false);
      setEditingConn(null);
    } catch (err) {
      toast.error("Failed to save ISP connection");
      try {
        handleFirestoreError(
          err,
          editingConn ? OperationType.UPDATE : OperationType.CREATE,
          editingConn ? `isp_connections/${editingConn.id}` : "isp_connections"
        );
      } catch {}
    } finally {
      setSavingConn(false);
    }
  };

  // Open Report Outage Modal
  const openReportOutageModal = (preselectedConn?: IspConnection) => {
    const targetConn = preselectedConn || concernConnections[0];
    setEditingLog(null);
    setOutageForm({
      connectionId: targetConn?.id || "",
      isOngoing: false,
      startedAt: toLocalDatetimeInput(new Date(Date.now() - 60 * 60 * 1000)),
      restoredAt: toLocalDatetimeInput(),
      cause: "ISP Upstream Issue",
      ispTicketNo: "",
      notes: "",
    });
    setIsOutageModalOpen(true);
  };

  const openEditLogModal = (log: IspDowntimeLog) => {
    setEditingLog(log);
    setOutageForm({
      connectionId: log.connectionId,
      isOngoing: log.status === "Ongoing",
      startedAt: toLocalDatetimeInput(log.startedAt),
      restoredAt: log.restoredAt ? toLocalDatetimeInput(log.restoredAt) : toLocalDatetimeInput(),
      cause: log.cause || "ISP Upstream Issue",
      ispTicketNo: log.ispTicketNo || "",
      notes: log.notes || "",
    });
    setIsOutageModalOpen(true);
  };

  const previewOutageDuration = useMemo(() => {
    if (outageForm.isOngoing) return "Ongoing (Live Timer)";
    const s = new Date(outageForm.startedAt).getTime();
    const r = new Date(outageForm.restoredAt).getTime();
    if (isNaN(s) || isNaN(r) || r < s) return "Invalid end time";
    return formatDurationMinutes(Math.round((r - s) / 60000));
  }, [outageForm.isOngoing, outageForm.startedAt, outageForm.restoredAt]);

  const handleSaveOutage = async (e: React.FormEvent) => {
    e.preventDefault();
    const conn = connections.find((c) => c.id === outageForm.connectionId);
    if (!conn || !outageForm.startedAt) return;

    const startIso = new Date(outageForm.startedAt).toISOString();
    let restoreIso = "";
    let durationMinutes = 0;

    if (!outageForm.isOngoing && outageForm.restoredAt) {
      const startMs = new Date(outageForm.startedAt).getTime();
      const endMs = new Date(outageForm.restoredAt).getTime();
      if (endMs < startMs) return;
      restoreIso = new Date(outageForm.restoredAt).toISOString();
      durationMinutes = Math.max(1, Math.round((endMs - startMs) / 60000));
    }

    setSavingOutage(true);
    try {
      const logPayload = {
        connectionId: conn.id,
        providerName: conn.providerName,
        connectionLabel: conn.connectionLabel || "",
        sisterConcern: conn.sisterConcern || defaultCompany,
        location: conn.location,
        startedAt: startIso,
        restoredAt: restoreIso,
        durationMinutes,
        status: outageForm.isOngoing ? "Ongoing" : "Resolved",
        cause: outageForm.cause,
        ispTicketNo: outageForm.ispTicketNo.trim(),
        notes: outageForm.notes.trim(),
        loggedBy: (user as any)?.displayName || user?.email || "IT Staff",
        restoredBy: outageForm.isOngoing ? "" : (user as any)?.displayName || user?.email || "IT Staff",
        updatedAt: serverTimestamp(),
      };

      if (editingLog) {
        await updateDoc(doc(db, "isp_downtime_logs", editingLog.id), logPayload);
        await updateDoc(doc(db, "isp_connections", conn.id), {
          status: outageForm.isOngoing ? "Down" : "Active",
          activeOutageId: outageForm.isOngoing ? editingLog.id : "",
          updatedAt: serverTimestamp(),
        });
      } else {
        const added = await addDoc(collection(db, "isp_downtime_logs"), {
          ...logPayload,
          createdAt: serverTimestamp(),
        });
        if (outageForm.isOngoing) {
          await updateDoc(doc(db, "isp_connections", conn.id), {
            status: "Down",
            activeOutageId: added.id,
            updatedAt: serverTimestamp(),
          });
        }
      }

      toast.success(
        outageForm.isOngoing ? "Outage marked as ongoing" : "Downtime incident logged",
        `${conn.providerName} · ${conn.location}`
      );
      setIsOutageModalOpen(false);
      setEditingLog(null);
    } catch (err) {
      toast.error("Failed to save downtime log");
      try {
        handleFirestoreError(
          err,
          editingLog ? OperationType.UPDATE : OperationType.CREATE,
          "isp_downtime_logs"
        );
      } catch {}
    } finally {
      setSavingOutage(false);
    }
  };

  const openQuickRestore = (log: IspDowntimeLog) => {
    setRestoringLog(log);
    setRestoreTimeInput(toLocalDatetimeInput());
    setRestoreNoteInput(log.notes || "");
  };

  const handleConfirmQuickRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restoringLog) return;
    const startMs = new Date(restoringLog.startedAt).getTime();
    const endMs = new Date(restoreTimeInput).getTime();
    const durationMinutes = Math.max(1, Math.round((endMs - startMs) / 60000));

    setSavingRestore(true);
    try {
      await updateDoc(doc(db, "isp_downtime_logs", restoringLog.id), {
        restoredAt: new Date(restoreTimeInput).toISOString(),
        durationMinutes,
        status: "Resolved",
        notes: restoreNoteInput.trim(),
        restoredBy: (user as any)?.displayName || user?.email || "IT Staff",
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, "isp_connections", restoringLog.connectionId), {
        status: "Active",
        activeOutageId: "",
        updatedAt: serverTimestamp(),
      });
      toast.success("ISP connection restored", `${restoringLog.providerName} (${formatDurationMinutes(durationMinutes)} downtime)`);
      setRestoringLog(null);
    } catch (err) {
      toast.error("Failed to mark link restored");
      try {
        handleFirestoreError(err, OperationType.UPDATE, `isp_downtime_logs/${restoringLog.id}`);
      } catch {}
    } finally {
      setSavingRestore(false);
    }
  };

  const handleDeleteConfirmed = async () => {
    setDeleting(true);
    try {
      if (connToDelete) {
        await deleteDoc(doc(db, "isp_connections", connToDelete.id));
        if (drawerConnection?.id === connToDelete.id) setDrawerConnection(null);
        toast.info("ISP connection removed", connToDelete.providerName);
        setConnToDelete(null);
      } else if (logToDelete) {
        await deleteDoc(doc(db, "isp_downtime_logs", logToDelete.id));
        if (logToDelete.status === "Ongoing") {
          await updateDoc(doc(db, "isp_connections", logToDelete.connectionId), {
            status: "Active",
            activeOutageId: "",
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        toast.info("Downtime log deleted");
        setLogToDelete(null);
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleExportConnectionsCsv = () => {
    const headers = [
      "ISP Provider",
      "Label",
      "Sister Concern",
      "Location",
      "Role",
      "Connection Type",
      "Bandwidth",
      "Public IP",
      "Gateway IP",
      "Circuit / PPPoE ID",
      "Router MAC",
      "Start Date",
      "Contract Expiry",
      "Monthly Cost",
      "SLA Target (%)",
      "30d Uptime (%)",
      "Total Incidents",
      "Total Downtime (Mins)",
      "NOC Phone",
      "NOC Email",
      "Status",
      "Notes",
    ];
    const rows = filteredConnections.map((c) => {
      const m = connectionMetricsMap[c.id] || { uptime30d: 100, totalIncidents: 0, totalMinutes: 0 };
      return [
        c.providerName,
        c.connectionLabel || "",
        c.sisterConcern || "",
        c.location,
        c.role,
        c.connectionType,
        c.bandwidth,
        c.publicIp || "",
        c.gatewayIp || "",
        c.circuitId || "",
        c.routerMac || "",
        c.startDate,
        c.contractExpiry || "",
        c.monthlyCost || 0,
        c.slaTargetPercent || 99.5,
        m.uptime30d,
        m.totalIncidents,
        m.totalMinutes,
        c.nocPhone || "",
        c.nocEmail || "",
        c.status,
        c.notes || "",
      ];
    });
    downloadCsv(`ISP_Connections_${new Date().toISOString().split("T")[0]}.csv`, headers, rows);
    toast.success("Connections CSV downloaded");
  };

  const handleExportDowntimeCsv = () => {
    const headers = [
      "ISP Provider",
      "Location",
      "Sister Concern",
      "Started At",
      "Restored At",
      "Duration (Minutes)",
      "Duration Formatted",
      "Status",
      "Cause",
      "ISP Ticket No",
      "Logged By",
      "Notes",
    ];
    const rows = filteredDowntimeLogs.map((l) => {
      const mins = getEffectiveDurationMinutes(l);
      return [
        l.providerName,
        l.location,
        l.sisterConcern || "",
        l.startedAt ? new Date(l.startedAt).toLocaleString() : "",
        l.restoredAt ? new Date(l.restoredAt).toLocaleString() : "Ongoing",
        mins,
        formatDurationMinutes(mins),
        l.status,
        l.cause,
        l.ispTicketNo || "",
        l.loggedBy || "",
        l.notes || "",
      ];
    });
    downloadCsv(`ISP_Downtime_Logs_${new Date().toISOString().split("T")[0]}.csv`, headers, rows);
    toast.success("Downtime logs CSV downloaded");
  };

  const drawerLogs = useMemo(() => {
    if (!drawerConnection) return [];
    return downtimeLogs.filter((l) => l.connectionId === drawerConnection.id);
  }, [drawerConnection, downtimeLogs]);

  const rowPad = tableDensity === "compact" ? "py-2" : "py-3.5";

  return (
    <div className="space-y-6 pb-16">
      {/* Page Header */}
      <div className="sticky-page-header flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            ISP Information
          </h1>
          <p className="font-medium text-xs sm:text-sm mt-1">
            Track branch internet providers, activation history, monthly bills, and outage downtime logs.
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center justify-start xl:justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsWebhookModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl font-semibold text-xs whitespace-nowrap shrink-0 cursor-pointer transition-all backdrop-blur-sm"
            title="Automated MikroTik / UptimeRobot Ping Webhook"
          >
            <Terminal size={14} />
            <span>Ping Webhook</span>
          </button>
          <button
            type="button"
            onClick={() => openReportOutageModal()}
            disabled={concernConnections.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 text-rose-100 rounded-xl font-semibold text-xs whitespace-nowrap shrink-0 cursor-pointer transition-all backdrop-blur-sm disabled:opacity-50"
          >
            <WifiOff size={14} />
            <span>Report Outage</span>
          </button>
          <button
            type="button"
            onClick={openAddConnectionModal}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl font-bold text-xs whitespace-nowrap shrink-0 shadow-md shadow-black/20 cursor-pointer transition-all active:scale-95"
          >
            <Plus size={15} />
            <span>Add ISP Line</span>
          </button>
        </div>
      </div>

      {/* Spreadsheet & Export Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 px-4 py-2.5 rounded-2xl border border-gray-100 dark:border-slate-800 shadow-2xs">
        <span className="text-xs font-semibold text-gray-500 dark:text-slate-400">
          ISP Reports &amp; Data Export
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportConnectionsCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-800 dark:text-slate-200 rounded-xl font-bold hover:bg-gray-100 dark:hover:bg-slate-700 text-xs whitespace-nowrap cursor-pointer"
          >
            <Download size={14} className="text-emerald-700 dark:text-emerald-400" />
            <span>Export Connections CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportDowntimeCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-800 dark:text-slate-200 rounded-xl font-bold hover:bg-gray-100 dark:hover:bg-slate-700 text-xs whitespace-nowrap cursor-pointer"
          >
            <Clock size={14} className="text-rose-700 dark:text-rose-400" />
            <span>Export Downtime CSV</span>
          </button>
          <Link
            href="/sheets"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300 rounded-xl font-bold hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-xs whitespace-nowrap"
          >
            <FileSpreadsheet size={14} />
            <span>Google Sheets</span>
          </Link>
        </div>
      </div>

      {/* Sister Concern Scope Selector */}
      <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-gray-100 dark:border-slate-800 shadow-xs space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase text-gray-400 tracking-wider flex items-center gap-1.5">
            <Building2 size={13} className="text-mainetti-800 dark:text-rose-400" />
            Filter By Sister Concern / Company
          </span>
          <span className="text-xs font-bold text-gray-500 dark:text-slate-400 tabular-nums">
            {concernConnections.length} Connections Tracked
          </span>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveSisterConcern("All")}
            className={cn(
              "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer",
              activeSisterConcern === "All"
                ? "bg-mainetti-800 text-white shadow-sm"
                : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-700"
            )}
          >
            All Companies ({connections.length})
          </button>
          {(settings.sisterConcerns || []).map((sc) => {
            const count = connections.filter((c) => matchesSisterConcern(c.sisterConcern, sc.name, defaultCompany)).length;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => setActiveSisterConcern(sc.name)}
                className={cn(
                  "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer",
                  activeSisterConcern === sc.name
                    ? "bg-mainetti-800 text-white shadow-sm"
                    : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-700"
                )}
              >
                {sc.name} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500 dark:text-slate-400">Active ISP Lines</span>
            <div className="p-2 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 rounded-xl">
              <Wifi size={17} />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2 tabular-nums">
            {kpiStats.activeCount}{" "}
            <span className="text-xs font-bold text-gray-400">
              / {kpiStats.totalConnections} total
            </span>
          </p>
          <p className="text-xs font-semibold mt-1 text-gray-500 dark:text-slate-400">
            {kpiStats.downCount > 0 ? (
              <span className="text-red-600 dark:text-rose-400 font-bold">{kpiStats.downCount} currently down</span>
            ) : (
              <span className="text-emerald-700 dark:text-emerald-400">All active lines online</span>
            )}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500 dark:text-slate-400">Monthly ISP Spend</span>
            <div className="p-2 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 rounded-xl">
              <Banknote size={17} />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2 tabular-nums">
            {formatCurrency(kpiStats.monthlySpend)}
          </p>
          <p className="text-xs font-medium text-gray-400 mt-1 tabular-nums">
            Est. {formatCurrency(kpiStats.monthlySpend * 12)} / year
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500 dark:text-slate-400">30-Day Avg Uptime</span>
            <div className="p-2 bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-400 rounded-xl">
              <Activity size={17} />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2 tabular-nums">
            {kpiStats.avgUptime}%
          </p>
          <p className="text-xs font-medium text-gray-400 mt-1">
            Calculated from outage duration logs
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500 dark:text-slate-400">Total Downtime Logged</span>
            <div className="p-2 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 rounded-xl">
              <Clock size={17} />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2 tabular-nums">
            {formatDurationMinutes(kpiStats.totalDowntimeMinutes)}
          </p>
          <p className="text-xs font-medium text-gray-400 mt-1 tabular-nums">
            Across {kpiStats.totalIncidents} recorded outages
          </p>
        </Card>
      </div>

      {/* Live Outage Banner (Only shown if an outage is currently Ongoing) */}
      {kpiStats.ongoingOutages.length > 0 && (
        <div className="bg-red-50 dark:bg-rose-950/30 border border-red-200 dark:border-rose-900 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-red-800 dark:text-rose-300 font-bold text-xs uppercase tracking-wider">
            <AlertTriangle size={16} className="text-red-600 dark:text-rose-400 shrink-0" />
            <span>Active Internet Outage Detected ({kpiStats.ongoingOutages.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {kpiStats.ongoingOutages.map((outage) => (
              <div
                key={outage.id}
                className="bg-white dark:bg-slate-900 border border-red-200 dark:border-rose-900/70 rounded-xl p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-gray-900 dark:text-white truncate">
                    {outage.providerName} · {outage.location}
                  </p>
                  <p className="text-[11px] text-red-700 dark:text-rose-300 font-semibold mt-0.5 tabular-nums">
                    Down for {formatDurationMinutes(getEffectiveDurationMinutes(outage))} · {outage.cause}
                  </p>
                  <p className="text-[10.5px] text-gray-400">
                    Started {new Date(outage.startedAt).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openQuickRestore(outage)}
                  className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors"
                >
                  Mark Restored
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Segmented View Tabs + Global Density Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-2xl shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab("connections")}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer",
              activeTab === "connections"
                ? "bg-mainetti-800 text-white shadow-xs"
                : "text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white"
            )}
          >
            <Wifi size={14} />
            <span>ISP Connections ({filteredConnections.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("downtime")}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer",
              activeTab === "downtime"
                ? "bg-mainetti-800 text-white shadow-xs"
                : "text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white"
            )}
          >
            <History size={14} />
            <span>Downtime Logs &amp; SLA ({filteredDowntimeLogs.length})</span>
          </button>
        </div>

        <div className="hidden md:flex items-center gap-1 p-1 bg-gray-100 dark:bg-slate-900 border border-transparent dark:border-slate-800 rounded-xl">
          <button
            type="button"
            onClick={() => setTableDensity("comfortable")}
            className={cn(
              "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer",
              tableDensity === "comfortable"
                ? "bg-white dark:bg-slate-800 text-gray-900 dark:text-white shadow-2xs"
                : "text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200"
            )}
          >
            Comfortable
          </button>
          <button
            type="button"
            onClick={() => setTableDensity("compact")}
            className={cn(
              "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer",
              tableDensity === "compact"
                ? "bg-white dark:bg-slate-800 text-gray-900 dark:text-white shadow-2xs"
                : "text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200"
            )}
          >
            Compact
          </button>
        </div>
      </div>

      {/* TAB 1: ISP CONNECTIONS */}
      {activeTab === "connections" && (
        <div className="space-y-4">
          {/* Search & Filters */}
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by ISP name, office location, Public IP, or Circuit ID..."
                className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-gray-900 dark:text-slate-100 focus:ring-2 focus:ring-mainetti-800/20 focus:border-mainetti-800 outline-none"
              />
            </div>
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl text-xs font-bold text-gray-700 dark:text-slate-200 outline-none"
            >
              <option value="All">All Locations</option>
              {availableLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl text-xs font-bold text-gray-700 dark:text-slate-200 outline-none"
            >
              <option value="All">All Statuses</option>
              <option value="Active">Active (Online)</option>
              <option value="Down">Down (Outage)</option>
              <option value="Suspended">Suspended</option>
              <option value="Disconnected">Disconnected</option>
            </select>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl animate-pulse" />
              ))}
            </div>
          ) : filteredConnections.length === 0 ? (
            <Card className="p-12 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-mainetti-50 dark:bg-rose-950/40 text-mainetti-800 dark:text-rose-400 flex items-center justify-center">
                <Wifi size={26} />
              </div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">No Internet Connections Found</h3>
              <p className="text-xs text-gray-500 dark:text-slate-400 max-w-md mx-auto">
                Add each office or factory&apos;s primary and backup ISP providers to start tracking activation dates, monthly costs, and downtime history.
              </p>
              <button
                type="button"
                onClick={openAddConnectionModal}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                <Plus size={15} />
                <span>Add First ISP Connection</span>
              </button>
            </Card>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-950/95 backdrop-blur-xs">
                    <tr className="border-b border-gray-200/70 dark:border-slate-800 text-[10.5px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
                      <th className="px-5 py-3.5">ISP Provider &amp; Line</th>
                      <th className="px-5 py-3.5">Location &amp; Company</th>
                      <th className="px-5 py-3.5">Since / Renewal</th>
                      <th className="px-5 py-3.5">Bandwidth &amp; IP</th>
                      <th className="px-5 py-3.5">30d Uptime / Downtime</th>
                      <th className="px-5 py-3.5 text-right">Monthly Bill</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                    {paginatedConnections.map((conn) => {
                      const metrics = connectionMetricsMap[conn.id] || {
                        uptime30d: 100,
                        totalIncidents: 0,
                        totalMinutes: 0,
                      };
                      const meetsSla = metrics.uptime30d >= (conn.slaTargetPercent || 99.5);
                      const ongoingLog = downtimeLogs.find(
                        (l) => l.connectionId === conn.id && l.status === "Ongoing"
                      );

                      return (
                        <tr
                          key={conn.id}
                          onClick={() => setDrawerConnection(conn)}
                          className="hover:bg-gray-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                        >
                          <td className={`px-5 ${rowPad}`}>
                            <p className="font-bold text-gray-900 dark:text-white">{conn.providerName}</p>
                            <p className="text-[11px] text-gray-500 dark:text-slate-400">
                              {conn.role} · {conn.connectionType}
                              {conn.connectionLabel ? ` · ${conn.connectionLabel}` : ""}
                            </p>
                          </td>

                          <td className={`px-5 ${rowPad}`}>
                            <p className="font-semibold text-gray-800 dark:text-slate-200 flex items-center gap-1">
                              <MapPin size={12} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
                              <span>{conn.location}</span>
                            </p>
                            <p className="text-[11px] text-gray-400 truncate max-w-[180px]">
                              {conn.sisterConcern}
                            </p>
                          </td>

                          <td className={`px-5 ${rowPad} tabular-nums`}>
                            <p className="font-semibold text-gray-800 dark:text-slate-200">
                              {conn.startDate || "Not Set"}
                            </p>
                            <p className="text-[11px] text-gray-400">
                              {formatTenureFromDate(conn.startDate)}
                              {conn.contractExpiry ? ` · Exp ${conn.contractExpiry}` : ""}
                            </p>
                          </td>

                          <td className={`px-5 ${rowPad}`}>
                            <p className="font-bold text-gray-900 dark:text-white">{conn.bandwidth || "—"}</p>
                            <p className="font-mono text-[11px] text-gray-500 dark:text-slate-400">
                              {conn.publicIp || conn.circuitId || "No IP recorded"}
                            </p>
                          </td>

                          <td className={`px-5 ${rowPad} tabular-nums`}>
                            <p
                              className={cn(
                                "font-bold",
                                meetsSla ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"
                              )}
                            >
                              {metrics.uptime30d}%{" "}
                              <span className="text-[10px] font-medium text-gray-400">
                                (SLA {conn.slaTargetPercent}%)
                              </span>
                            </p>
                            <p className="text-[11px] text-gray-500 dark:text-slate-400">
                              {metrics.totalIncidents} incidents ·{" "}
                              {formatDurationMinutes(metrics.totalMinutes)} down
                            </p>
                          </td>

                          <td className={`px-5 ${rowPad} text-right font-mono font-bold text-gray-900 dark:text-white tabular-nums`}>
                            {formatCurrency(conn.monthlyCost || 0)}
                          </td>

                          <td className={`px-5 ${rowPad}`}>
                            {conn.status === "Active" && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 size={13} /> Active
                              </span>
                            )}
                            {conn.status === "Down" && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 dark:text-rose-400">
                                <WifiOff size={13} /> Down
                              </span>
                            )}
                            {conn.status === "Suspended" && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-400">
                                <AlertTriangle size={13} /> Suspended
                              </span>
                            )}
                            {conn.status === "Disconnected" && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-gray-500 dark:text-slate-400">
                                <X size={13} /> Disconnected
                              </span>
                            )}
                          </td>

                          <td
                            className={`px-5 ${rowPad} text-right`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {ongoingLog ? (
                                <button
                                  type="button"
                                  onClick={() => openQuickRestore(ongoingLog)}
                                  className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[10.5px] font-bold cursor-pointer"
                                >
                                  Restore
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openReportOutageModal(conn)}
                                  className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-lg text-[10.5px] font-bold cursor-pointer"
                                  title="Log downtime or outage"
                                >
                                  Log Down
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setHistoryConn(conn)}
                                title="View Bandwidth & Cost History Timeline"
                                className="p-1.5 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40 rounded-lg cursor-pointer"
                              >
                                <History size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditConnectionModal(conn)}
                                className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg cursor-pointer"
                                title="Edit ISP Connection"
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConnToDelete(conn)}
                                className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                                title="Delete Connection"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <TablePagination
            totalItems={filteredConnections.length}
            pageSize={connPageSize}
            currentPage={connPage}
            onPageChange={setConnPage}
            onPageSizeChange={setConnPageSize}
            itemLabel="connections"
          />
        </div>
      )}

      {/* TAB 2: DOWNTIME LOGS & PROVIDER SLA COMPARISON */}
      {activeTab === "downtime" && (
        <div className="space-y-6">
          {/* ISP Reliability Comparison Matrix */}
          {providerSummaryRows.length > 0 && (
            <Card className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <BarChart3 size={18} className="text-mainetti-800 dark:text-rose-400" />
                  <h2 className="text-base font-bold text-gray-900 dark:text-white">
                    ISP Reliability &amp; Performance Comparison
                  </h2>
                </div>
                <span className="text-xs text-gray-400 font-medium">
                  Ranked by 30-Day Uptime %
                </span>
              </div>

              <div className="overflow-x-auto max-h-[60vh] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs">
                    <tr className="border-b border-gray-200 dark:border-slate-800 text-[10.5px] font-bold uppercase tracking-wider text-gray-400">
                      <th className="py-2.5 pr-4">ISP Provider</th>
                      <th className="py-2.5 px-4 text-right">Lines</th>
                      <th className="py-2.5 px-4 text-right">Monthly Spend</th>
                      <th className="py-2.5 px-4 text-right">Total Outages</th>
                      <th className="py-2.5 px-4 text-right">Total Downtime</th>
                      <th className="py-2.5 pl-4 text-right">30-Day Uptime</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-slate-800 tabular-nums">
                    {providerSummaryRows.map((row) => (
                      <tr key={row.providerName}>
                        <td className="py-3 pr-4 font-bold text-gray-900 dark:text-white">{row.providerName}</td>
                        <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300">{row.linesCount}</td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-gray-800 dark:text-slate-200">
                          {formatCurrency(row.totalSpend)}
                        </td>
                        <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300">{row.incidents}</td>
                        <td className="py-3 px-4 text-right font-mono text-gray-700 dark:text-slate-300">
                          {formatDurationMinutes(row.downtimeMins)}
                        </td>
                        <td
                          className={cn(
                            "py-3 pl-4 text-right font-bold",
                            row.avgUptime >= 99.5
                              ? "text-emerald-700 dark:text-emerald-400"
                              : row.avgUptime >= 98
                              ? "text-amber-700 dark:text-amber-400"
                              : "text-red-700 dark:text-rose-400"
                          )}
                        >
                          {row.avgUptime}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* Outage Filters */}
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={dtConnectionFilter}
              onChange={(e) => setDtConnectionFilter(e.target.value)}
              className="px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl text-xs font-bold text-gray-700 dark:text-slate-200 outline-none"
            >
              <option value="All">All ISP Lines</option>
              {concernConnections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.providerName} — {c.location}
                </option>
              ))}
            </select>

            <select
              value={dtCauseFilter}
              onChange={(e) => setDtCauseFilter(e.target.value)}
              className="px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl text-xs font-bold text-gray-700 dark:text-slate-200 outline-none"
            >
              <option value="All">All Causes</option>
              {OUTAGE_CAUSES.map((cause) => (
                <option key={cause} value={cause}>
                  {cause}
                </option>
              ))}
            </select>

            <select
              value={dtStatusFilter}
              onChange={(e) => setDtStatusFilter(e.target.value)}
              className="px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl text-xs font-bold text-gray-700 dark:text-slate-200 outline-none"
            >
              <option value="All">All Statuses</option>
              <option value="Ongoing">Ongoing Only</option>
              <option value="Resolved">Resolved Only</option>
            </select>

            <select
              value={dtPeriodFilter}
              onChange={(e) => setDtPeriodFilter(e.target.value as any)}
              className="px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl text-xs font-bold text-gray-700 dark:text-slate-200 outline-none"
            >
              <option value="all">All Time</option>
              <option value="month">This Month</option>
              <option value="30d">Last 30 Days</option>
            </select>
          </div>

          {filteredDowntimeLogs.length === 0 ? (
            <Card className="p-10 text-center space-y-2">
              <CheckCircle2 size={28} className="mx-auto text-emerald-600" />
              <h3 className="text-base font-bold text-gray-900 dark:text-white">No Downtime Incidents Recorded</h3>
              <p className="text-xs text-gray-500 dark:text-slate-400">
                Use &ldquo;Report Outage&rdquo; whenever an ISP link goes down or to backfill past downtime records.
              </p>
            </Card>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-950/95 backdrop-blur-xs">
                    <tr className="border-b border-gray-200/70 dark:border-slate-800 text-[10.5px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
                      <th className="px-5 py-3.5">ISP &amp; Location</th>
                      <th className="px-5 py-3.5">Outage Window</th>
                      <th className="px-5 py-3.5">Duration</th>
                      <th className="px-5 py-3.5">Cause &amp; Ticket #</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                    {paginatedDowntimeLogs.map((log) => {
                      const mins = getEffectiveDurationMinutes(log);
                      return (
                        <tr key={log.id} className="hover:bg-gray-50/70 dark:hover:bg-slate-800/40">
                          <td className={`px-5 ${rowPad}`}>
                            <p className="font-bold text-gray-900 dark:text-white">{log.providerName}</p>
                            <p className="text-[11px] text-gray-500 dark:text-slate-400">
                              {log.location} · {log.sisterConcern}
                            </p>
                          </td>

                          <td className={`px-5 ${rowPad} tabular-nums`}>
                            <p className="font-semibold text-gray-800 dark:text-slate-200">
                              {log.startedAt ? new Date(log.startedAt).toLocaleString() : "—"}
                            </p>
                            <p className="text-[11px] text-gray-400">
                              {log.status === "Ongoing"
                                ? "Still down — waiting for restore"
                                : `Restored ${log.restoredAt ? new Date(log.restoredAt).toLocaleString() : ""}`}
                            </p>
                          </td>

                          <td className={`px-5 ${rowPad} font-mono font-bold text-gray-900 dark:text-white tabular-nums`}>
                            {formatDurationMinutes(mins)}
                          </td>

                          <td className={`px-5 ${rowPad}`}>
                            <p className="font-semibold text-gray-800 dark:text-slate-200">{log.cause}</p>
                            <p className="text-[11px] text-gray-500 dark:text-slate-400">
                              {log.ispTicketNo ? `Ref: ${log.ispTicketNo}` : log.notes || "—"}
                            </p>
                          </td>

                          <td className={`px-5 ${rowPad}`}>
                            {log.status === "Ongoing" ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 dark:text-rose-400">
                                <WifiOff size={13} /> Ongoing
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 size={13} /> Resolved
                              </span>
                            )}
                          </td>

                          <td className={`px-5 ${rowPad} text-right`}>
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {log.status === "Ongoing" && (
                                <button
                                  type="button"
                                  onClick={() => openQuickRestore(log)}
                                  className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[10.5px] font-bold cursor-pointer"
                                >
                                  Restore
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditLogModal(log)}
                                className="p-1.5 text-gray-400 hover:text-mainetti-800 dark:hover:text-rose-400 hover:bg-mainetti-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                title="Edit Downtime Log"
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setLogToDelete(log)}
                                className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                                title="Delete Log"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <TablePagination
            totalItems={filteredDowntimeLogs.length}
            pageSize={dtPageSize}
            currentPage={dtPage}
            onPageChange={setDtPage}
            onPageSizeChange={setDtPageSize}
            itemLabel="outage logs"
          />
        </div>
      )}

      {/* SLIDE-OVER CONNECTION DETAIL & HISTORY DRAWER */}
      {drawerConnection && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 h-full shadow-2xl overflow-y-auto p-6 sm:p-7 space-y-6 animate-in slide-in-from-right duration-200 border-l border-gray-100 dark:border-slate-800">
            <div className="flex items-start justify-between gap-3 border-b border-gray-100 dark:border-slate-800 pb-4">
              <div>
                <p className="text-[11px] font-bold text-mainetti-800 dark:text-rose-400 uppercase tracking-wider">
                  {drawerConnection.role} · {drawerConnection.connectionType}
                </p>
                <h2 className="text-xl font-bold text-gray-900 dark:text-white mt-0.5">
                  {drawerConnection.providerName}
                </h2>
                <p className="text-xs text-gray-500 dark:text-slate-400 font-medium">
                  {drawerConnection.location} · {drawerConnection.sisterConcern}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerConnection(null)}
                className="p-2 text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 rounded-xl hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Linked Vendor Details */}
            {(() => {
              const matchedVendor = vendorsList.find(
                (v) =>
                  (drawerConnection.vendorId && v.id === drawerConnection.vendorId) ||
                  v.name.toLowerCase() === (drawerConnection.providerName || "").trim().toLowerCase()
              );
              return (
                <div className="p-3.5 bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200/80 dark:border-rose-900/40 rounded-xl space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                      <Building2 size={14} className="text-mainetti-800 dark:text-rose-400" />
                      <span>Linked Vendor: {drawerConnection.providerName}</span>
                    </span>
                    <Link
                      href="/vendors"
                      className="text-[11px] font-bold text-mainetti-800 dark:text-rose-400 hover:underline inline-flex items-center gap-0.5"
                    >
                      Vendor Directory →
                    </Link>
                  </div>
                  {matchedVendor ? (
                    <div className="text-[11px] text-gray-600 dark:text-slate-300 space-y-0.5">
                      {matchedVendor.contactPerson && (
                        <p>Contact / Account Manager: <span className="font-semibold">{matchedVendor.contactPerson}</span></p>
                      )}
                      {matchedVendor.phone && (
                        <p>Phone: <span className="font-semibold font-mono">{matchedVendor.phone}</span></p>
                      )}
                      {matchedVendor.email && (
                        <p>Email: <span className="font-semibold">{matchedVendor.email}</span></p>
                      )}
                      {matchedVendor.address && (
                        <p className="text-gray-400">{matchedVendor.address}</p>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400">
                      Legacy ISP name. Click Edit Connection to link with an official registered vendor record.
                    </p>
                  )}
                </div>
              );
            })()}

            {/* Key Specs */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-gray-50 dark:bg-slate-800/70 rounded-xl">
                <span className="text-[10.5px] font-bold text-gray-400 uppercase">Started On</span>
                <p className="font-bold text-gray-900 dark:text-white mt-0.5 tabular-nums">
                  {drawerConnection.startDate || "Not Set"}
                </p>
                <p className="text-[11px] text-gray-500 dark:text-slate-400">{formatTenureFromDate(drawerConnection.startDate)}</p>
              </div>
              <div className="p-3 bg-gray-50 dark:bg-slate-800/70 rounded-xl">
                <span className="text-[10.5px] font-bold text-gray-400 uppercase">Monthly Cost</span>
                <p className="font-mono font-bold text-gray-900 dark:text-white mt-0.5 tabular-nums">
                  {formatCurrency(drawerConnection.monthlyCost || 0)}
                </p>
                <p className="text-[11px] text-gray-500 dark:text-slate-400">
                  {drawerConnection.bandwidth || "Bandwidth N/A"}
                </p>
              </div>
            </div>

            {/* Technical Copy Grid */}
            <div className="space-y-2 border-t border-gray-100 dark:border-slate-800 pt-4 text-xs">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                Network &amp; Circuit Details
              </p>
              {[
                { label: "Connection ID", value: drawerConnection.id },
                { label: "Public IP", value: drawerConnection.publicIp },
                { label: "Gateway IP", value: drawerConnection.gatewayIp },
                { label: "Circuit / PPPoE ID", value: drawerConnection.circuitId },
                { label: "Router / ONT MAC", value: drawerConnection.routerMac },
                { label: "NOC Phone", value: drawerConnection.nocPhone },
                { label: "NOC Email", value: drawerConnection.nocEmail },
              ]
                .filter((x) => x.value)
                .map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between py-2 px-3 bg-gray-50 dark:bg-slate-800/70 rounded-xl"
                  >
                    <span className="text-gray-500 dark:text-slate-400 font-medium">{item.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-gray-900 dark:text-slate-100">{item.value}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(item.label, String(item.value))}
                        className="p-1 text-gray-400 hover:text-mainetti-800 dark:hover:text-rose-400 cursor-pointer"
                        title="Copy"
                      >
                        {copiedText === item.label ? (
                          <Check size={13} className="text-emerald-600" />
                        ) : (
                          <Copy size={13} />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
            </div>

            {/* Connection Outage Timeline */}
            <div className="space-y-3 border-t border-gray-100 dark:border-slate-800 pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
                  Downtime History ({drawerLogs.length})
                </h3>
                <button
                  type="button"
                  onClick={() => openReportOutageModal(drawerConnection)}
                  className="px-3 py-1.5 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-900 rounded-xl text-[11px] font-bold cursor-pointer"
                >
                  + Log Outage
                </button>
              </div>

              {drawerLogs.length === 0 ? (
                <p className="text-xs text-gray-400 py-4 text-center">
                  No downtime incidents recorded for this line yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {drawerLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3.5 rounded-xl border border-gray-200/80 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-800/40 space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-gray-900 dark:text-white">{log.cause}</span>
                        <span
                          className={cn(
                            "font-mono font-bold tabular-nums",
                            log.status === "Ongoing" ? "text-red-600 dark:text-rose-400" : "text-gray-800 dark:text-slate-200"
                          )}
                        >
                          {formatDurationMinutes(getEffectiveDurationMinutes(log))}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500 dark:text-slate-400 tabular-nums">
                        {new Date(log.startedAt).toLocaleString()}
                        {log.restoredAt ? ` → ${new Date(log.restoredAt).toLocaleString()}` : " (Ongoing)"}
                      </p>
                      {(log.ispTicketNo || log.notes) && (
                        <p className="text-[11px] text-gray-600 dark:text-slate-300">
                          {log.ispTicketNo ? `Ticket #${log.ispTicketNo} · ` : ""}
                          {log.notes}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* AUTOMATED PING / MIKROTIK WEBHOOK MODAL */}
      <Modal
        isOpen={isWebhookModalOpen}
        onClose={() => setIsWebhookModalOpen(false)}
        title="Automated Ping &amp; MikroTik Netwatch Webhook"
      >
        <div className="space-y-4 text-xs">
          <p className="text-gray-600 dark:text-slate-300 leading-relaxed">
            Connect your MikroTik router (Netwatch), UptimeRobot, or monitoring script to automatically mark an ISP line <strong>Down</strong> or <strong>Restored</strong> and record exact downtime duration in Firestore.
          </p>

          <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-gray-800 dark:text-slate-200">Endpoint (POST)</span>
              <button
                type="button"
                onClick={() => handleCopy("Webhook URL", `${typeof window !== "undefined" ? window.location.origin : ""}/api/isp/webhook`)}
                className="inline-flex items-center gap-1 text-mainetti-800 dark:text-rose-400 font-bold cursor-pointer"
              >
                <Copy size={12} /> Copy URL
              </button>
            </div>
            <code className="block font-mono text-[11px] text-gray-900 dark:text-emerald-300 break-all">
              POST {typeof window !== "undefined" ? window.location.origin : ""}/api/isp/webhook
            </code>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950 text-slate-100 border border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-[10.5px] text-slate-400 uppercase font-bold">
              <span>JSON Payload Example</span>
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    "Webhook JSON",
                    JSON.stringify(
                      {
                        publicIp: connections[0]?.publicIp || "103.145.22.10",
                        event: "down",
                        cause: "ISP Upstream Issue",
                        notes: "MikroTik Netwatch unreachable",
                      },
                      null,
                      2
                    )
                  )
                }
                className="text-rose-400 hover:underline cursor-pointer"
              >
                Copy JSON
              </button>
            </div>
            <pre className="font-mono text-[11px] overflow-x-auto text-emerald-300 leading-relaxed">
{`{
  "publicIp": "${connections[0]?.publicIp || "103.145.22.10"}",
  "event": "down",   // "down" or "up"
  "cause": "ISP Upstream Issue",
  "notes": "Auto-detected via MikroTik Netwatch"
}`}
            </pre>
          </div>

          <p className="text-[11px] text-gray-500 dark:text-slate-400">
            Tip: You can match any link by <code>connectionId</code>, <code>publicIp</code>, or <code>circuitId</code>. If <code>ISP_WEBHOOK_SECRET</code> is set in environment variables, pass header <code>x-webhook-secret</code>.
          </p>
        </div>
      </Modal>

      {/* ADD / EDIT ISP CONNECTION MODAL */}
      <Modal
        isOpen={isConnModalOpen}
        onClose={() => setIsConnModalOpen(false)}
        title={editingConn ? "Edit ISP Connection" : "Add Office Internet / ISP Connection"}
      >
        <form onSubmit={handleSaveConnection} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
                  <Building2 size={12} className="text-mainetti-800 dark:text-rose-400" />
                  ISP Provider (Vendor Registry) *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setNewVendorForm({
                      name: "",
                      contactPerson: "",
                      phone: "",
                      email: "",
                      address: "",
                      website: "",
                    });
                    setIsNewVendorModalOpen(true);
                  }}
                  className="text-[10.5px] font-bold text-mainetti-800 dark:text-rose-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={11} />
                  + Register Vendor
                </button>
              </div>
              <div className="relative">
                <select
                  required
                  value={
                    connForm.vendorId ||
                    vendorsList.find((v) => v.name.toLowerCase() === connForm.providerName.toLowerCase())?.id ||
                    (connForm.providerName ? "__legacy__" : "")
                  }
                  onChange={(e) => {
                    const selectedId = e.target.value;
                    if (selectedId === "__new__") {
                      setNewVendorForm({
                        name: "",
                        contactPerson: "",
                        phone: "",
                        email: "",
                        address: "",
                        website: "",
                      });
                      setIsNewVendorModalOpen(true);
                      return;
                    }
                    if (selectedId === "__legacy__") {
                      return;
                    }
                    const v = vendorsList.find((item) => item.id === selectedId);
                    if (v) {
                      setConnForm((prev) => ({
                        ...prev,
                        vendorId: v.id,
                        providerName: v.name,
                        nocPhone: prev.nocPhone || v.phone || "",
                        nocEmail: prev.nocEmail || v.email || "",
                        accountManager: prev.accountManager || v.contactPerson || v.contactName || "",
                      }));
                    } else {
                      setConnForm((prev) => ({ ...prev, vendorId: "", providerName: "" }));
                    }
                  }}
                  className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 outline-none appearance-none cursor-pointer pr-9"
                >
                  <option value="">-- Select Registered Vendor / ISP Provider * --</option>
                  {connForm.providerName &&
                    !connForm.vendorId &&
                    !vendorsList.some((v) => v.name.toLowerCase() === connForm.providerName.toLowerCase()) && (
                      <option value="__legacy__">{connForm.providerName} (Unregistered Legacy ISP)</option>
                    )}
                  {vendorsList.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} {v.contactPerson ? `· ${v.contactPerson}` : ""} {v.phone ? `(${v.phone})` : ""}
                    </option>
                  ))}
                  <option value="__new__">+ Register New Vendor / ISP Company...</option>
                </select>
                <ChevronDown
                  size={15}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                />
              </div>

              {connForm.providerName ? (
                <div className="flex items-center gap-1.5 pt-0.5 text-[10.5px] text-emerald-600 dark:text-emerald-400 font-medium">
                  <Check size={12} className="shrink-0" />
                  <span className="truncate">
                    Linked Vendor: <strong>{connForm.providerName}</strong>
                    {connForm.vendorId ? " (ID Linked)" : ""}
                  </span>
                </div>
              ) : (
                <p className="text-[10px] text-amber-600 dark:text-amber-400">
                  ISP Provider must be selected from the Vendor list or registered as a new vendor.
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Office / Branch Location *
              </label>
              <input
                type="text"
                required
                list="isp-locations-datalist"
                value={connForm.location}
                onChange={(e) => setConnForm({ ...connForm, location: e.target.value })}
                placeholder="e.g. Dhaka HQ, Gazipur Factory"
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
              />
              <datalist id="isp-locations-datalist">
                {availableLocations.map((loc) => (
                  <option key={loc} value={loc} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Sister Concern / Company
              </label>
              <select
                value={connForm.sisterConcern}
                onChange={(e) => setConnForm({ ...connForm, sisterConcern: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
              >
                {(settings.sisterConcerns || []).map((sc) => (
                  <option key={sc.id} value={sc.name}>
                    {sc.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Line Role &amp; Label
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={connForm.role}
                  onChange={(e) =>
                    setConnForm({ ...connForm, role: e.target.value as IspConnection["role"] })
                  }
                  className="w-full px-2.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
                >
                  <option value="Primary">Primary</option>
                  <option value="Backup / Failover">Backup</option>
                  <option value="Dedicated P2P">P2P Link</option>
                </select>
                <input
                  type="text"
                  value={connForm.connectionLabel}
                  onChange={(e) => setConnForm({ ...connForm, connectionLabel: e.target.value })}
                  placeholder="Floor / Desk"
                  className="w-full px-2.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Connection Type
              </label>
              <select
                value={connForm.connectionType}
                onChange={(e) => setConnForm({ ...connForm, connectionType: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
              >
                {CONNECTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Bandwidth Package
              </label>
              <input
                type="text"
                value={connForm.bandwidth}
                onChange={(e) => setConnForm({ ...connForm, bandwidth: e.target.value })}
                placeholder="e.g. 100 Mbps Dedicated"
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider flex items-center justify-between">
                <span className="flex items-center gap-1"><Calendar size={11} /> Start Date (Taken Since) *</span>
                <span className="text-[10px] text-amber-600 font-semibold">(Locked / Read-only)</span>
              </label>
              <input
                type="date"
                disabled
                value={connForm.startDate}
                className="w-full px-3.5 py-2.5 bg-gray-100 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold outline-none cursor-not-allowed opacity-80 text-gray-600 dark:text-slate-300"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Contract Renewal / Expiry Date
              </label>
              <input
                type="date"
                value={connForm.contractExpiry}
                onChange={(e) => setConnForm({ ...connForm, contractExpiry: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Monthly Bill ({currency})
              </label>
              <input
                type="number"
                min={0}
                value={connForm.monthlyCost}
                onChange={(e) => setConnForm({ ...connForm, monthlyCost: e.target.value })}
                placeholder="e.g. 15000"
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono font-bold outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                SLA Target (%) &amp; Status
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.1"
                  max={100}
                  min={50}
                  value={connForm.slaTargetPercent}
                  onChange={(e) => setConnForm({ ...connForm, slaTargetPercent: e.target.value })}
                  className="w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono font-bold outline-none"
                />
                <select
                  value={connForm.status}
                  onChange={(e) =>
                    setConnForm({ ...connForm, status: e.target.value as IspConnection["status"] })
                  }
                  className="w-full px-2.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
                >
                  <option value="Active">Active</option>
                  <option value="Down">Down</option>
                  <option value="Suspended">Suspended</option>
                  <option value="Disconnected">Disconnected</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                  Public / Static IP
                </label>
                <span className="text-[10px] font-medium text-gray-400">IPv4 · Auto-dot</span>
              </div>
              <IpAddressInput
                value={connForm.publicIp}
                onChange={(val) => setConnForm({ ...connForm, publicIp: val })}
                placeholder="103.145.22.10"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Circuit / PPPoE User ID
              </label>
              <input
                type="text"
                value={connForm.circuitId}
                onChange={(e) => setConnForm({ ...connForm, circuitId: e.target.value })}
                placeholder="e.g. MBD-HQ-0041"
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono font-bold outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Router / ONT MAC
              </label>
              <input
                type="text"
                value={connForm.routerMac}
                onChange={(e) =>
                  setConnForm({ ...connForm, routerMac: formatMacAddressInput(e.target.value) })
                }
                placeholder="AA:BB:CC:DD:EE:FF"
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono font-bold uppercase outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider flex items-center gap-1">
                <Phone size={11} /> ISP NOC Support Phone
              </label>
              <input
                type="text"
                value={connForm.nocPhone}
                onChange={(e) => setConnForm({ ...connForm, nocPhone: e.target.value })}
                placeholder="e.g. +880 9678-123456"
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <div className="space-y-1 md:col-span-2">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Notes / Contract Terms
              </label>
              <input
                type="text"
                value={connForm.notes}
                onChange={(e) => setConnForm({ ...connForm, notes: e.target.value })}
                placeholder="Any remarks about routing, failover, or billing..."
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold outline-none"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-gray-100 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setIsConnModalOpen(false)}
              className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingConn}
              className="px-6 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              {savingConn ? "Saving..." : editingConn ? "Update Connection" : "Save ISP Connection"}
            </button>
          </div>
        </form>
      </Modal>

      {/* QUICK REGISTER VENDOR MODAL */}
      <Modal
        isOpen={isNewVendorModalOpen}
        onClose={() => setIsNewVendorModalOpen(false)}
        title="Register New ISP Vendor"
      >
        <form onSubmit={handleCreateVendorFromIsp} className="space-y-3.5">
          <p className="text-xs text-gray-600 dark:text-slate-300">
            Register this ISP or telecommunications provider in the Vendor database. It will immediately be linked to this connection.
          </p>

          <div className="space-y-1">
            <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
              Vendor / ISP Company Name *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={newVendorForm.name}
              onChange={(e) => setNewVendorForm({ ...newVendorForm, name: e.target.value })}
              placeholder="e.g. Link3 Technologies Ltd., Amber IT Ltd., Carnival Internet"
              className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Account Manager / Contact Person
              </label>
              <input
                type="text"
                value={newVendorForm.contactPerson}
                onChange={(e) => setNewVendorForm({ ...newVendorForm, contactPerson: e.target.value })}
                placeholder="e.g. Tanvir Hasan"
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Support / NOC Phone
              </label>
              <input
                type="text"
                value={newVendorForm.phone}
                onChange={(e) => setNewVendorForm({ ...newVendorForm, phone: e.target.value })}
                placeholder="e.g. +880 9678-123456"
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Support / Billing Email
              </label>
              <input
                type="email"
                value={newVendorForm.email}
                onChange={(e) => setNewVendorForm({ ...newVendorForm, email: e.target.value })}
                placeholder="e.g. noc@link3.net"
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Website
              </label>
              <input
                type="text"
                value={newVendorForm.website}
                onChange={(e) => setNewVendorForm({ ...newVendorForm, website: e.target.value })}
                placeholder="https://www.link3.net"
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
              Office Address
            </label>
            <input
              type="text"
              value={newVendorForm.address}
              onChange={(e) => setNewVendorForm({ ...newVendorForm, address: e.target.value })}
              placeholder="e.g. Gulshan-1, Dhaka 1212"
              className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setIsNewVendorModalOpen(false)}
              className="px-4 py-2 text-xs font-bold text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingNewVendor}
              className="px-4 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {savingNewVendor && <Loader2 size={13} className="animate-spin" />}
              <span>Save &amp; Link Vendor</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* REPORT / EDIT OUTAGE MODAL */}
      <Modal
        isOpen={isOutageModalOpen}
        onClose={() => setIsOutageModalOpen(false)}
        title={editingLog ? "Edit Downtime Incident" : "Report / Log ISP Downtime"}
      >
        <form onSubmit={handleSaveOutage} className="space-y-4">
          <div className="space-y-1">
            <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
              Select Internet Connection *
            </label>
            <select
              required
              value={outageForm.connectionId}
              onChange={(e) => setOutageForm({ ...outageForm, connectionId: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
            >
              <option value="">Choose ISP Line...</option>
              {connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.providerName} — {c.location} ({c.role})
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2.5 p-3 bg-rose-50/70 border border-rose-200 rounded-xl cursor-pointer text-xs font-bold text-rose-900">
            <input
              type="checkbox"
              checked={outageForm.isOngoing}
              onChange={(e) => setOutageForm({ ...outageForm, isOngoing: e.target.checked })}
              className="w-4 h-4 text-rose-700 rounded"
            />
            <span>Currently Down (Live Outage — mark line as Down until restored)</span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Outage Started At *
              </label>
              <input
                type="datetime-local"
                required
                value={outageForm.startedAt}
                onChange={(e) => setOutageForm({ ...outageForm, startedAt: e.target.value })}
                className="w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
              />
            </div>

            {!outageForm.isOngoing && (
              <div className="space-y-1">
                <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                  Restored At *
                </label>
                <input
                  type="datetime-local"
                  required={!outageForm.isOngoing}
                  value={outageForm.restoredAt}
                  onChange={(e) => setOutageForm({ ...outageForm, restoredAt: e.target.value })}
                  className="w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
                />
              </div>
            )}
          </div>

          <div className="px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl flex items-center justify-between text-xs">
            <span className="font-semibold text-gray-500">Calculated Downtime Duration:</span>
            <span className="font-mono font-black text-gray-900">{previewOutageDuration}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Root Cause
              </label>
              <select
                value={outageForm.cause}
                onChange={(e) => setOutageForm({ ...outageForm, cause: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
              >
                {OUTAGE_CAUSES.map((cause) => (
                  <option key={cause} value={cause}>
                    {cause}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                ISP Complaint / Ticket #
              </label>
              <input
                type="text"
                value={outageForm.ispTicketNo}
                onChange={(e) => setOutageForm({ ...outageForm, ispTicketNo: e.target.value })}
                placeholder="e.g. L3-INC-8821"
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono font-bold outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
              Details / Reason Notes
            </label>
            <textarea
              rows={2}
              value={outageForm.notes}
              onChange={(e) => setOutageForm({ ...outageForm, notes: e.target.value })}
              placeholder="Describe what happened and ISP feedback..."
              className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none"
            />
          </div>

          <div className="pt-3 border-t border-gray-100 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setIsOutageModalOpen(false)}
              className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingOutage}
              className="px-6 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              {savingOutage ? "Saving..." : "Save Downtime Log"}
            </button>
          </div>
        </form>
      </Modal>

      {/* QUICK MARK RESTORED MODAL */}
      <Modal
        isOpen={!!restoringLog}
        onClose={() => setRestoringLog(null)}
        title="Mark Internet Connection Restored"
      >
        {restoringLog && (
          <form onSubmit={handleConfirmQuickRestore} className="space-y-4">
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs space-y-1">
              <p className="font-black text-emerald-950">
                {restoringLog.providerName} · {restoringLog.location}
              </p>
              <p className="text-emerald-800">
                Outage started: {new Date(restoringLog.startedAt).toLocaleString()}
              </p>
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Restore Time *
              </label>
              <input
                type="datetime-local"
                required
                value={restoreTimeInput}
                onChange={(e) => setRestoreTimeInput(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-gray-500 uppercase tracking-wider">
                Resolution Notes
              </label>
              <input
                type="text"
                value={restoreNoteInput}
                onChange={(e) => setRestoreNoteInput(e.target.value)}
                placeholder="e.g. Fiber splicing completed by ISP team"
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none"
              />
            </div>

            <div className="pt-3 border-t border-gray-100 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRestoringLog(null)}
                className="px-4 py-2.5 bg-gray-100 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingRestore}
                className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                {savingRestore ? "Updating..." : "Confirm Restored"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ISP Plan & Cost History Modal */}
      {historyConn && (
        <Modal
          isOpen={true}
          onClose={() => setHistoryConn(null)}
          title={`Bandwidth & Cost History — ${historyConn.providerName} (${historyConn.location})`}
        >
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl space-y-1">
              <p className="font-bold text-slate-900 dark:text-white text-sm">
                {historyConn.providerName} {historyConn.connectionLabel ? `(${historyConn.connectionLabel})` : ""}
              </p>
              <p className="text-gray-500 dark:text-slate-400">
                Current Bandwidth: <strong className="text-emerald-600 dark:text-emerald-400 font-bold">{historyConn.bandwidth || "N/A"}</strong> | Current Monthly Cost: <strong className="text-mainetti-800 dark:text-rose-400 font-mono text-sm">{formatCurrency(historyConn.monthlyCost)}</strong>
              </p>
            </div>

            <div>
              <h4 className="font-bold text-gray-800 dark:text-slate-200 uppercase tracking-wide text-[11px] mb-2">
                Bandwidth &amp; Monthly Bill Change History
              </h4>
              {(!historyConn.planHistory || historyConn.planHistory.length === 0) ? (
                <p className="text-gray-400 italic p-3 bg-gray-50 dark:bg-slate-800/50 rounded-xl text-center">
                  No previous bandwidth or cost changes recorded. Current plan is initial or unmodified.
                </p>
              ) : (
                <div className="space-y-2">
                  {historyConn.planHistory.map((h, i) => (
                    <div key={i} className="flex items-center justify-between p-2.5 bg-gray-50 dark:bg-slate-800 rounded-xl border border-gray-100 dark:border-slate-700">
                      <div>
                        <p className="font-bold text-gray-900 dark:text-white">
                          Bandwidth: <span className="text-amber-600 dark:text-amber-400">{h.oldBandwidth || "N/A"}</span> &rarr; <span className="text-emerald-600 dark:text-emerald-400">{h.newBandwidth || "N/A"}</span>
                        </p>
                        <p className="font-medium text-gray-600 dark:text-slate-300 mt-0.5">
                          Monthly Cost: <span className="text-rose-600 dark:text-rose-400 font-mono">{formatCurrency(h.oldCost)}</span> &rarr; <span className="text-emerald-600 dark:text-emerald-400 font-mono">{formatCurrency(h.newCost)}</span>
                        </p>
                        <p className="text-[10px] text-gray-400 mt-1">By {h.changedBy || "Admin"} on {new Date(h.changedAt).toLocaleString()}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setHistoryConn(null)}
                className="px-4 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Close History
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      <Modal
        isOpen={!!connToDelete || !!logToDelete}
        onClose={() => {
          if (!deleting) {
            setConnToDelete(null);
            setLogToDelete(null);
          }
        }}
        title={connToDelete ? "Delete ISP Connection" : "Delete Downtime Log"}
      >
        <div className="space-y-4">
          <p className="text-xs text-gray-600 font-medium">
            {connToDelete
              ? `Are you sure you want to delete ${connToDelete.providerName} (${connToDelete.location}) from your ISP records?`
              : `Are you sure you want to delete this downtime log for ${logToDelete?.providerName}?`}
          </p>
          <div className="flex justify-end gap-2.5 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={() => {
                setConnToDelete(null);
                setLogToDelete(null);
              }}
              className="px-4 py-2 bg-gray-100 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDeleteConfirmed}
              disabled={deleting}
              className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5"
            >
              {deleting && <Loader2 size={13} className="animate-spin" />}
              <span>Delete</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
