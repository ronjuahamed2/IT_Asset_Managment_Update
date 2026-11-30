"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "motion/react";
import {
  Package,
  Users,
  FileText,
  AlertCircle,
  ShieldCheck,
  LifeBuoy,
  CheckCircle2,
  FileSpreadsheet,
  Wrench,
  ClipboardCheck,
  ArrowRight,
  Clock,
  FileSignature,
  MailCheck,
  Boxes,
  Pencil,
  Loader2,
  Plus,
  QrCode,
  Wifi,
  WifiOff,
  TrendingUp,
  Smartphone,
  Search,
  X,
  Headphones,
  Laptop,
  LayoutGrid,
  Network,
  Layers,
  Ticket,
  BarChart3,
  Activity,
  ListChecks,
  Calendar,
  Megaphone,
  BookOpen,
  Info,
  Upload,
  Pin,
} from "lucide-react";
import Modal from "@/components/Modal";
import AssetForm from "@/components/AssetForm";
import LicenseForm from "@/components/LicenseForm";
import { formatPortalSubtitle, matchesSisterConcern, cn } from "@/lib/utils";
import { useSettings } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useToast } from "@/context/ToastContext";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  limit,
} from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";

const CATEGORY_COLORS = [
  "#851435",
  "#2563eb",
  "#059669",
  "#d97706",
  "#7c3aed",
  "#475569",
];

const TICKET_STATUS_COLORS = {
  open: "#b91c1c",
  inProgress: "#2563eb",
  onHold: "#d97706",
  resolved: "#15803d",
};

function parseAnyDate(val: any): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === "object" && typeof val.toDate === "function") {
    const d = val.toDate();
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === "object" && typeof val.seconds === "number") {
    const d = new Date(val.seconds * 1000);
    return isNaN(d.getTime()) ? null : d;
  }
  const parsed = new Date(val);
  return isNaN(parsed.getTime()) ? null : parsed;
}

interface SearchResultItem {
  id: string;
  label: string;
  detail: string;
  group: "Asset" | "Ticket" | "License" | "Email" | "ISP" | "Tutorial" | "Module";
  href: string;
}

function CustomGrowthTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: any[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 shadow-xl text-xs min-w-[155px]">
      <p className="font-bold text-slate-900 dark:text-white mb-2 pb-1.5 border-b border-slate-100 dark:border-slate-800">
        {label} Snapshot
      </p>
      <div className="space-y-1.5">
        {payload.map((entry: any) => (
          <div
            key={entry.dataKey}
            className="flex items-center justify-between gap-4 tabular-nums"
          >
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color }}
              />
              {entry.name}
            </span>
            <span className="font-bold text-slate-900 dark:text-white">
              {Number(entry.value || 0).toLocaleString("en-US")}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const router = useRouter();
  const {
    settings,
    formatDate,
    formatCurrency,
    activeSisterConcern,
    updateSettings,
  } = useSettings();
  const { user, signIn, canEdit } = useAuth();
  const { theme } = useTheme();
  const { toast } = useToast();

  // Live Firestore collections
  const [assetsList, setAssetsList] = useState<any[]>([]);
  const [licensesList, setLicensesList] = useState<any[]>([]);
  const [maintenanceList, setMaintenanceList] = useState<any[]>([]);
  const [ticketsList, setTicketsList] = useState<any[]>([]);
  const [supportLogsList, setSupportLogsList] = useState<any[]>([]);
  const [auditsList, setAuditsList] = useState<any[]>([]);
  const [slipsList, setSlipsList] = useState<any[]>([]);
  const [emailsList, setEmailsList] = useState<any[]>([]);
  const [accessoriesList, setAccessoriesList] = useState<any[]>([]);
  const [ispList, setIspList] = useState<any[]>([]);
  const [ispDowntimeList, setIspDowntimeList] = useState<any[]>([]);
  const [knowledgeList, setKnowledgeList] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Interactive Dashboard Controls
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchQueryRef = useRef(searchQuery);

  useEffect(() => {
    searchQueryRef.current = searchQuery;
  }, [searchQuery]);

  const [counterMode, setCounterMode] = useState<"tickets" | "assets">("tickets");
  const [donutMode, setDonutMode] = useState<"tickets" | "assets">("tickets");
  const [hoveredDonutIdx, setHoveredDonutIdx] = useState<number | null>(null);

  const [growthChartType, setGrowthChartType] = useState<"area" | "bar">("area");
  const [showAssets, setShowAssets] = useState(true);
  const [showLicenses, setShowLicenses] = useState(true);

  const [recentTab, setRecentTab] = useState<"tickets" | "activity">("tickets");
  const [modalType, setModalType] = useState<"asset" | "license" | null>(null);

  // Quick Brand Rename Modal
  const [isBrandModalOpen, setIsBrandModalOpen] = useState(false);
  const [brandNameInput, setBrandNameInput] = useState("");
  const [brandSubtitleInput, setBrandSubtitleInput] = useState("");
  const [brandTaglineInput, setBrandTaglineInput] = useState("");
  const [savingBrand, setSavingBrand] = useState(false);

  const defaultCompany =
    settings.sisterConcerns?.[0]?.name ||
    settings.companyName ||
    "Mainetti Bangladesh Pvt. Ltd.";

  // Close search dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSearchOpen(false);
        if (!searchQueryRef.current.trim()) {
          setIsSearchFocused(false);
        }
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Live Firestore subscriptions
  useEffect(() => {
    setLoading(true);

    const activityQuery = query(
      collection(db, "asset_history"),
      orderBy("timestamp", "desc"),
      limit(10)
    );

    const unsubscribeActivities = onSnapshot(
      activityQuery,
      (snapshot) => {
        setActivities(
          snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.GET, "asset_history")
    );

    const unsubscribeAssets = onSnapshot(
      collection(db, "assets"),
      (snapshot) => {
        setAssetsList(
          snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
        );
        setLoading(false);
      },
      (error) => handleFirestoreError(error, OperationType.GET, "assets")
    );

    const unsubscribeLicenses = onSnapshot(
      collection(db, "licenses"),
      (snapshot) => {
        setLicensesList(
          snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.GET, "licenses")
    );

    const unsubscribeMaintenance = onSnapshot(
      collection(db, "maintenance"),
      (snapshot) => {
        setMaintenanceList(
          snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.GET, "maintenance")
    );

    const unsubscribeTickets = onSnapshot(
      collection(db, "tickets"),
      (snapshot) => {
        setTicketsList(
          snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.GET, "tickets")
    );

    const unsubscribeSupport = onSnapshot(
      collection(db, "support_logs"),
      (snapshot) => {
        setSupportLogsList(
          snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.GET, "support_logs")
    );

    const unsubscribeAudits = onSnapshot(
      collection(db, "asset_audits"),
      (snapshot) => {
        setAuditsList(
          snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
        );
      },
      (error) => console.warn("asset_audits listener:", error)
    );

    const unsubscribeSlips = onSnapshot(
      collection(db, "handover_slips"),
      (snapshot) => {
        setSlipsList(
          snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
        );
      },
      (error) => console.warn("handover_slips listener:", error)
    );

    const unsubscribeEmails = onSnapshot(
      collection(db, "email_accounts"),
      (snapshot) => {
        setEmailsList(
          snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
        );
      },
      (error) => console.warn("email_accounts listener:", error)
    );

    const unsubscribeAccessories = onSnapshot(
      collection(db, "accessories"),
      (snapshot) => {
        setAccessoriesList(
          snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
        );
      },
      (error) => console.warn("accessories listener:", error)
    );

    const unsubscribeIsp = onSnapshot(
      collection(db, "isp_connections"),
      (snapshot) => {
        setIspList(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
      },
      (error) => console.warn("isp_connections listener:", error)
    );

    const unsubscribeIspDowntime = onSnapshot(
      collection(db, "isp_downtime_logs"),
      (snapshot) => {
        setIspDowntimeList(
          snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
        );
      },
      (error) => console.warn("isp_downtime_logs listener:", error)
    );

    const unsubscribeKnowledge = onSnapshot(
      collection(db, "knowledge_base"),
      (snapshot) => {
        setKnowledgeList(
          snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
        );
      },
      (error) => console.warn("knowledge_base listener:", error)
    );

    return () => {
      unsubscribeActivities();
      unsubscribeAssets();
      unsubscribeLicenses();
      unsubscribeMaintenance();
      unsubscribeTickets();
      unsubscribeSupport();
      unsubscribeAudits();
      unsubscribeSlips();
      unsubscribeEmails();
      unsubscribeAccessories();
      unsubscribeIsp();
      unsubscribeIspDowntime();
      unsubscribeKnowledge();
    };
  }, []);

  const matchesConcern = (itemSisterConcern?: string) => {
    return matchesSisterConcern(
      itemSisterConcern,
      activeSisterConcern,
      defaultCompany
    );
  };

  const filteredAssets = useMemo(
    () => assetsList.filter((a) => matchesConcern(a.sisterConcern)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [assetsList, activeSisterConcern, defaultCompany]
  );

  const filteredLicenses = useMemo(
    () => licensesList.filter((l) => matchesConcern(l.sisterConcern)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [licensesList, activeSisterConcern, defaultCompany]
  );

  const filteredTickets = useMemo(
    () => ticketsList.filter((t) => matchesConcern(t.sisterConcern)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ticketsList, activeSisterConcern, defaultCompany]
  );

  const filteredEmails = useMemo(
    () => emailsList.filter((e) => matchesConcern(e.sisterConcern)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [emailsList, activeSisterConcern, defaultCompany]
  );

  const filteredAccessories = useMemo(
    () => accessoriesList.filter((acc) => matchesConcern(acc.sisterConcern)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [accessoriesList, activeSisterConcern, defaultCompany]
  );

  const filteredIsps = useMemo(
    () => ispList.filter((isp) => matchesConcern(isp.sisterConcern)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ispList, activeSisterConcern, defaultCompany]
  );

  const filteredIspLogs = useMemo(
    () => ispDowntimeList.filter((log) => matchesConcern(log.sisterConcern)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ispDowntimeList, activeSisterConcern, defaultCompany]
  );

  const filteredKnowledge = useMemo(() => {
    return knowledgeList
      .filter((k) => matchesConcern(k.sisterConcern))
      .sort((a, b) => {
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
          return a.isPinned ? -1 : 1;
        }
        const da = parseAnyDate(a.createdAt)?.getTime() || 0;
        const dbTime = parseAnyDate(b.createdAt)?.getTime() || 0;
        return dbTime - da;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [knowledgeList, activeSisterConcern, defaultCompany]);

  const recentKnowledgeCount = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return filteredKnowledge.filter((k) => {
      const dt = parseAnyDate(k.createdAt);
      return dt ? dt.getTime() >= sevenDaysAgo : false;
    }).length;
  }, [filteredKnowledge]);

  const filteredMaintenance = useMemo(() => {
    const assetIds = new Set(filteredAssets.map((a) => a.id));
    return maintenanceList.filter(
      (m) =>
        activeSisterConcern === "All" ||
        matchesConcern(m.sisterConcern || m.asset?.sisterConcern) ||
        (m.assetId && assetIds.has(m.assetId))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maintenanceList, filteredAssets, activeSisterConcern, defaultCompany]);

  // Core statistics
  const stats = useMemo(() => {
    const now = new Date();
    const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const assignedCount = filteredAssets.filter(
      (a) => a.status === "Deployed"
    ).length;
    const repairCount = filteredAssets.filter(
      (a) => a.status === "In Repair"
    ).length;
    const totalSeatsUsed = filteredLicenses.reduce(
      (sum, l) =>
        sum +
        (Array.isArray(l.assignedUsers)
          ? l.assignedUsers.length
          : Number(l.installations || 0)),
      0
    );
    const supportThisMonth = supportLogsList.filter((s) => {
      const created = parseAnyDate(s.createdAt);
      return created && created >= firstDayOfMonth;
    }).length;

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const auditedLast30 = filteredAssets.filter((a) => {
      const audited = parseAnyDate(a.lastAuditedAt);
      return audited && audited >= thirtyDaysAgo;
    }).length;

    const activeMailboxes = filteredEmails.filter(
      (e) => e.accountStatus === "Active" && e.accountType === "User Mailbox"
    );
    const duoSecuredCount = activeMailboxes.filter(
      (e) =>
        e.duoStatus === "Enrolled" &&
        (e.cynetStatus ?? e.signetStatus) === "Protected"
    ).length;

    const ispActiveCount = filteredIsps.filter(
      (i) => i.status === "Active"
    ).length;
    const ispDownCount = filteredIsps.filter((i) => i.status === "Down").length;
    const ispMonthlySpend = filteredIsps
      .filter((i) => i.status !== "Disconnected")
      .reduce((acc, i) => acc + (Number(i.monthlyCost) || 0), 0);

    const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const total30dMins = 30 * 24 * 60;
    let ispAvgUptime = 100;
    if (filteredIsps.length > 0) {
      const perLine = filteredIsps.map((conn) => {
        const downMins = filteredIspLogs
          .filter((l) => l.connectionId === conn.id)
          .reduce((sum, l) => {
            const st = new Date(l.startedAt || 0).getTime();
            if (isNaN(st) || st < thirtyDaysAgoMs) return sum;
            const mins =
              l.status === "Resolved" && l.durationMinutes > 0
                ? Number(l.durationMinutes)
                : Math.max(
                    0,
                    Math.round(
                      ((l.restoredAt
                        ? new Date(l.restoredAt).getTime()
                        : Date.now()) -
                        st) /
                        60000
                    )
                  );
            return sum + mins;
          }, 0);
        return (
          ((total30dMins - Math.min(total30dMins, downMins)) / total30dMins) *
          100
        );
      });
      ispAvgUptime = Number(
        (perLine.reduce((a, b) => a + b, 0) / perLine.length).toFixed(2)
      );
    }

    const hardwarePortfolioValue = filteredAssets
      .filter((a) => a.status !== "Archived")
      .reduce((acc, a) => acc + (Number(a.purchaseCost) || 0), 0);

    const annualLicenseSpend = filteredLicenses.reduce(
      (acc, l) => acc + (Number(l.cost) || 0),
      0
    );
    const monthlyEmailSpend = filteredEmails
      .filter((e) => e.accountStatus === "Active")
      .reduce((acc, e) => acc + (Number(e.monthlyCost) || 0), 0);
    const monthlySoftwareAndMailOpEx =
      monthlyEmailSpend + annualLicenseSpend / 12;
    const totalMonthlyOpEx = ispMonthlySpend + monthlySoftwareAndMailOpEx;

    return {
      assetCount: filteredAssets.length,
      assignedCount,
      repairCount,
      licenseCount: filteredLicenses.length,
      totalSeatsUsed,
      supportCount: supportThisMonth,
      auditedLast30,
      signedSlipsCount: slipsList.length,
      auditEventsCount: auditsList.length,
      emailTotalCount: filteredEmails.length,
      duoCynetCompliantCount: duoSecuredCount,
      activeMailboxCount: activeMailboxes.length,
      ispTotalCount: filteredIsps.length,
      ispActiveCount,
      ispDownCount,
      ispMonthlySpend,
      ispAvgUptime,
      hardwarePortfolioValue,
      annualLicenseSpend,
      monthlySoftwareAndMailOpEx,
      totalMonthlyOpEx,
    };
  }, [
    filteredAssets,
    filteredLicenses,
    filteredEmails,
    filteredIsps,
    filteredIspLogs,
    supportLogsList,
    slipsList.length,
    auditsList.length,
  ]);

  // Live Ticket Breakdown
  const ticketStats = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let onHold = 0;
    let resolved = 0;

    filteredTickets.forEach((t) => {
      const s = (t.status || "Open").trim();
      if (s === "Open") open += 1;
      else if (s === "In Progress") inProgress += 1;
      else if (s === "On Hold" || s === "Pending") onHold += 1;
      else if (s === "Resolved" || s === "Closed") resolved += 1;
      else open += 1;
    });

    return {
      open,
      inProgress,
      onHold,
      resolved,
      total: filteredTickets.length,
      active: open + inProgress + onHold,
    };
  }, [filteredTickets]);

  // Sorted recent tickets (latest 5)
  const recentTickets = useMemo(() => {
    return [...filteredTickets]
      .sort((a, b) => {
        const da =
          parseAnyDate(a.updatedAt)?.getTime() ||
          parseAnyDate(a.createdAt)?.getTime() ||
          0;
        const dbTime =
          parseAnyDate(b.updatedAt)?.getTime() ||
          parseAnyDate(b.createdAt)?.getTime() ||
          0;
        return dbTime - da;
      })
      .slice(0, 5);
  }, [filteredTickets]);

  // Upcoming / active maintenance schedules
  const plannedMaintenance = useMemo(() => {
    return [...filteredMaintenance]
      .filter((m) => m.status !== "Completed" && m.status !== "Cancelled")
      .sort((a, b) => {
        const da = parseAnyDate(a.scheduledDate)?.getTime() || Number.MAX_SAFE_INTEGER;
        const dbTime = parseAnyDate(b.scheduledDate)?.getTime() || Number.MAX_SAFE_INTEGER;
        return da - dbTime;
      })
      .slice(0, 3);
  }, [filteredMaintenance]);

  // Real cumulative 6-month growth analytics
  const chartData = useMemo(() => {
    const months: { label: string; endOfMonth: Date }[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const monthDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const endOfMonth = new Date(
        monthDate.getFullYear(),
        monthDate.getMonth() + 1,
        0,
        23,
        59,
        59,
        999
      );
      months.push({
        label: monthDate.toLocaleDateString("en-US", { month: "short" }),
        endOfMonth,
      });
    }

    return months.map(({ label, endOfMonth }) => {
      const assetsUpToMonth = filteredAssets.filter((a) => {
        const d = parseAnyDate(a.purchaseDate) || parseAnyDate(a.createdAt);
        return d ? d <= endOfMonth : true;
      }).length;

      const licensesUpToMonth = filteredLicenses.filter((l) => {
        const d = parseAnyDate(l.purchaseDate) || parseAnyDate(l.createdAt);
        return d ? d <= endOfMonth : true;
      }).length;

      return {
        name: label,
        assets: assetsUpToMonth,
        licenses: licensesUpToMonth,
      };
    });
  }, [filteredAssets, filteredLicenses]);

  // Asset Category Distribution
  const distributionData = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredAssets.forEach((asset) => {
      const cat = (asset.category || "Uncategorized").trim();
      counts[cat] = (counts[cat] || 0) + 1;
    });

    const sorted = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([name, value], idx) => ({
        name,
        value,
        color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
      }));

    if (sorted.length <= 4) return sorted;

    const topFour = sorted.slice(0, 3);
    const otherTotal = sorted
      .slice(3)
      .reduce((sum, item) => sum + item.value, 0);
    return [
      ...topFour,
      { name: "Other", value: otherTotal, color: CATEGORY_COLORS[3] },
    ];
  }, [filteredAssets]);

  // Ticket Donut Data
  const ticketDonutData = useMemo(() => {
    const rows = [
      { name: "Open", value: ticketStats.open, color: TICKET_STATUS_COLORS.open },
      {
        name: "In Progress",
        value: ticketStats.inProgress,
        color: TICKET_STATUS_COLORS.inProgress,
      },
      {
        name: "On Hold",
        value: ticketStats.onHold,
        color: TICKET_STATUS_COLORS.onHold,
      },
      {
        name: "Resolved",
        value: ticketStats.resolved,
        color: TICKET_STATUS_COLORS.resolved,
      },
    ];
    return rows.filter((r) => r.value > 0);
  }, [ticketStats]);

  // Active Donut Dataset (auto-fallback to Asset Categories if no tickets exist and user hasn't toggled)
  const effectiveDonutMode =
    donutMode === "tickets" && ticketStats.total === 0 && distributionData.length > 0
      ? "assets"
      : donutMode;

  const activeDonutData =
    effectiveDonutMode === "tickets" ? ticketDonutData : distributionData;
  const activeDonutTotal =
    effectiveDonutMode === "tickets" ? ticketStats.total : stats.assetCount;

  // Live Action & Expiry Alerts (Announcements Rail)
  const actionAlerts = useMemo(() => {
    const now = new Date();
    const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const list: {
      id: string;
      category:
        | "warranty"
        | "license"
        | "maintenance"
        | "ticket"
        | "email"
        | "accessory"
        | "isp";
      severity: "critical" | "warning";
      title: string;
      subtitle: string;
      href: string;
    }[] = [];

    filteredIsps.forEach((isp) => {
      if (isp.status === "Down") {
        list.push({
          id: `isp-down-${isp.id}`,
          category: "isp",
          severity: "critical",
          title: `ISP Down: ${isp.providerName} (${isp.location})`,
          subtitle: `${isp.role || "Primary"} · ${isp.publicIp || isp.bandwidth || "Check outage log"}`,
          href: "/internet",
        });
      } else if (isp.contractExpiry) {
        const exp = parseAnyDate(isp.contractExpiry);
        if (exp && exp <= in30Days) {
          const daysLeft = Math.ceil(
            (exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
          );
          list.push({
            id: `isp-exp-${isp.id}`,
            category: "isp",
            severity: daysLeft <= 0 ? "critical" : "warning",
            title: `ISP Contract: ${isp.providerName}`,
            subtitle:
              daysLeft <= 0 ? "Contract expired" : `Renews in ${daysLeft}d`,
            href: "/internet",
          });
        }
      }
    });

    filteredAssets.forEach((a) => {
      const wDate = parseAnyDate(a.warrantyExpiry);
      if (
        wDate &&
        wDate <= in30Days &&
        a.status !== "Archived" &&
        a.status !== "Damaged / Store"
      ) {
        const daysLeft = Math.ceil(
          (wDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
        );
        list.push({
          id: `war-${a.id}`,
          category: "warranty",
          severity: daysLeft <= 0 ? "critical" : "warning",
          title: `${a.name} (${a.serialNumber || "No S/N"})`,
          subtitle:
            daysLeft <= 0
              ? `Warranty expired ${Math.abs(daysLeft)}d ago`
              : `Warranty expires in ${daysLeft}d`,
          href: "/assets",
        });
      }
    });

    filteredLicenses.forEach((l) => {
      const exp = parseAnyDate(l.expiryDate);
      const maxSeats = Number(l.maxInstallations || 0);
      const usedSeats = Array.isArray(l.assignedUsers)
        ? l.assignedUsers.length
        : Number(l.installations || 0);

      if (exp && exp <= in30Days) {
        const daysLeft = Math.ceil(
          (exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
        );
        list.push({
          id: `lic-exp-${l.id}`,
          category: "license",
          severity: daysLeft <= 0 ? "critical" : "warning",
          title: l.name,
          subtitle:
            daysLeft <= 0
              ? "Software license expired"
              : `License expires in ${daysLeft}d`,
          href: "/software",
        });
      } else if (maxSeats > 0 && usedSeats / maxSeats >= 0.9) {
        list.push({
          id: `lic-cap-${l.id}`,
          category: "license",
          severity: usedSeats >= maxSeats ? "critical" : "warning",
          title: l.name,
          subtitle: `Seat quota: ${usedSeats}/${maxSeats} assigned`,
          href: "/software",
        });
      }
    });

    filteredMaintenance.forEach((m) => {
      if (m.status === "Scheduled" || m.status === "In Progress") {
        const sDate = parseAnyDate(m.scheduledDate);
        if (sDate && sDate < now) {
          list.push({
            id: `mnt-${m.id}`,
            category: "maintenance",
            severity: "critical",
            title: `${m.asset?.name || "Asset"} — ${m.maintenanceType || "Service"}`,
            subtitle: `Scheduled ${formatDate(sDate)} is overdue`,
            href: "/maintenance",
          });
        }
      }
    });

    filteredTickets.forEach((t) => {
      if (
        (t.priority === "Urgent" || t.priority === "High") &&
        t.status !== "Resolved" &&
        t.status !== "Closed"
      ) {
        list.push({
          id: `tkt-${t.id}`,
          category: "ticket",
          severity: t.priority === "Urgent" ? "critical" : "warning",
          title: `${t.ticketNumber || "Ticket"}: ${t.title}`,
          subtitle: `${t.priority} priority · ${t.status}`,
          href: "/tickets",
        });
      }
    });

    filteredEmails.forEach((em) => {
      if (em.accountStatus === "Active" && em.accountType === "User Mailbox") {
        if (em.duoStatus !== "Enrolled") {
          list.push({
            id: `eml-duo-${em.id}`,
            category: "email",
            severity: "critical",
            title: em.email,
            subtitle: `Duo MFA: ${em.duoStatus || "Not Enrolled"}`,
            href: "/emails",
          });
        } else if ((em.cynetStatus ?? em.signetStatus) !== "Protected") {
          const cynetVal = em.cynetStatus ?? em.signetStatus ?? "Unprotected";
          list.push({
            id: `eml-cynet-${em.id}`,
            category: "email",
            severity: "warning",
            title: em.email,
            subtitle: `Cynet Security: ${cynetVal}`,
            href: "/emails",
          });
        }
      }
    });

    filteredAccessories.forEach((acc) => {
      const totalQty = Number(acc.totalQty) || 0;
      const issuedQty = Number(acc.issuedQty) || 0;
      const minStock = Number(acc.minStockLevel) || 0;
      const available = Math.max(0, totalQty - issuedQty);

      if (available <= minStock) {
        list.push({
          id: `acc-low-${acc.id}`,
          category: "accessory",
          severity: available === 0 ? "critical" : "warning",
          title: `${acc.name} (${acc.sku || acc.category})`,
          subtitle:
            available === 0
              ? "Out of stock — restock needed"
              : `Low stock: ${available} left (min ${minStock})`,
          href: "/accessories",
        });
      }
    });

    return list.sort((a, b) =>
      a.severity === "critical" && b.severity !== "critical" ? -1 : 1
    );
  }, [
    filteredAssets,
    filteredLicenses,
    filteredMaintenance,
    filteredTickets,
    filteredEmails,
    filteredAccessories,
    filteredIsps,
    formatDate,
  ]);

  // Live Portal Search across all real Firestore entities & system modules
  const searchResults = useMemo<SearchResultItem[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];

    const results: SearchResultItem[] = [];

    const moduleShortcuts: SearchResultItem[] = [
      { id: "mod-assets", label: "Hardware Assets Inventory", detail: "Manage laptops, desktops, printers & serials", group: "Module", href: "/assets" },
      { id: "mod-tickets", label: "IT Support & Ticketing", detail: "Track incident tickets & SLA resolution", group: "Module", href: "/tickets" },
      { id: "mod-software", label: "Software Licenses", detail: "Manage seats, keys & renewals", group: "Module", href: "/software" },
      { id: "mod-emails", label: "Email & Security (Duo / Cynet)", detail: "User mailboxes, hostnames & endpoint status", group: "Module", href: "/emails" },
      { id: "mod-network", label: "Network & IPAM", detail: "Subnets, static IPs, routers & VLANs", group: "Module", href: "/network" },
      { id: "mod-internet", label: "ISP & Internet Lines", detail: "Branch WAN circuits & uptime monitor", group: "Module", href: "/internet" },
      { id: "mod-audit", label: "Physical Asset Audit", detail: "QR/barcode floor verification scans", group: "Module", href: "/audit" },
      { id: "mod-employees", label: "Employees & Handover Slips", detail: "Staff directory & IT clearance certificates", group: "Module", href: "/employees" },
      { id: "mod-maintenance", label: "Planned Maintenance", detail: "Service windows & hardware repairs", group: "Module", href: "/maintenance" },
      { id: "mod-sim", label: "SIM & Telecom", detail: "Corporate mobile numbers & data plans", group: "Module", href: "/sim-cards" },
      { id: "mod-kb", label: "Knowledge Base & Tutorials", detail: "PDF manuals, Word docs & IT SOP guides", group: "Module", href: "/knowledge-base" },
    ];

    moduleShortcuts.forEach((m) => {
      if (
        m.label.toLowerCase().includes(q) ||
        m.detail.toLowerCase().includes(q)
      ) {
        results.push(m);
      }
    });

    filteredAssets.forEach((a) => {
      const hay = `${a.name || ""} ${a.serialNumber || ""} ${a.assetTag || ""} ${a.category || ""} ${a.assignedToName || ""}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `sr-a-${a.id}`,
          label: a.name || "Hardware Asset",
          detail: `${a.assetTag || a.serialNumber || "No Tag"} · ${a.status || "Active"}`,
          group: "Asset",
          href: "/assets",
        });
      }
    });

    filteredTickets.forEach((t) => {
      const hay = `${t.ticketNumber || ""} ${t.title || ""} ${t.category || ""} ${t.status || ""}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `sr-t-${t.id}`,
          label: `${t.ticketNumber || "Ticket"} — ${t.title}`,
          detail: `${t.category || "Support"} · ${t.status || "Open"}`,
          group: "Ticket",
          href: "/tickets",
        });
      }
    });

    filteredLicenses.forEach((l) => {
      const hay = `${l.name || ""} ${l.vendor || ""} ${l.category || ""}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `sr-l-${l.id}`,
          label: l.name || "Software License",
          detail: `${l.vendor || "License"} · ${l.maxInstallations || 0} Seats`,
          group: "License",
          href: "/software",
        });
      }
    });

    filteredEmails.forEach((e) => {
      const hay = `${e.email || ""} ${e.employeeName || ""} ${e.hostName || ""}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `sr-e-${e.id}`,
          label: e.email || "Email Account",
          detail: `${e.employeeName || "Mailbox"} · Duo: ${e.duoStatus || "N/A"}`,
          group: "Email",
          href: "/emails",
        });
      }
    });

    filteredIsps.forEach((isp) => {
      const hay = `${isp.providerName || ""} ${isp.location || ""} ${isp.publicIp || ""}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `sr-isp-${isp.id}`,
          label: `${isp.providerName} (${isp.location})`,
          detail: `${isp.status || "Active"} · ${isp.bandwidth || isp.publicIp || "WAN"}`,
          group: "ISP",
          href: "/internet",
        });
      }
    });

    filteredKnowledge.forEach((kb) => {
      const hay = `${kb.title || ""} ${kb.category || ""} ${kb.fileName || ""} ${kb.description || ""}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `sr-kb-${kb.id}`,
          label: kb.title || "Tutorial",
          detail: `${kb.fileExtension || "Guide"} · ${kb.category || "Knowledge Base"}`,
          group: "Tutorial",
          href: `/knowledge-base?open=${kb.id}`,
        });
      }
    });

    return results.slice(0, 8);
  }, [
    searchQuery,
    filteredAssets,
    filteredTickets,
    filteredLicenses,
    filteredEmails,
    filteredIsps,
    filteredKnowledge,
  ]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchResults.length > 0) {
      setSearchOpen(false);
      router.push(searchResults[0].href);
    } else if (searchQuery.trim()) {
      setSearchOpen(true);
    }
  };

  const openBrandModal = () => {
    setBrandNameInput(settings.companyName || "Mainetti Bangladesh Pvt. Ltd.");
    setBrandSubtitleInput(formatPortalSubtitle(settings.portalSubtitle));
    setBrandTaglineInput(
      settings.divisionName ||
        "Manage hardware assets, track IT tickets, software licenses, and infrastructure."
    );
    setIsBrandModalOpen(true);
  };

  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brandNameInput.trim()) return;
    setSavingBrand(true);
    try {
      await updateSettings({
        companyName: brandNameInput.trim(),
        portalSubtitle: formatPortalSubtitle(brandSubtitleInput),
        divisionName:
          brandTaglineInput.trim() ||
          "Manage hardware assets, track IT tickets, software licenses, and infrastructure.",
      });
      toast.success("Portal brand name updated");
      setIsBrandModalOpen(false);
    } finally {
      setSavingBrand(false);
    }
  };

  const utilizationPct =
    stats.assetCount > 0
      ? Math.round((stats.assignedCount / stats.assetCount) * 100)
      : 0;
  const auditCoveragePct =
    stats.assetCount > 0
      ? Math.round((stats.auditedLast30 / stats.assetCount) * 100)
      : 0;
  const emailSecurityPct =
    stats.activeMailboxCount > 0
      ? Math.round(
          (stats.duoCynetCompliantCount / stats.activeMailboxCount) * 100
        )
      : 100;

  // 10 Pastel Service Tiles (matching Mainetti ITSM Portal 2x5 layout)
  const serviceTiles = [
    {
      label: "IT Support",
      sub: "Incidents & Tickets",
      icon: Headphones,
      tileBg:
        "bg-[#FDF2F4] hover:bg-[#FCE7EB] dark:bg-rose-950/35 dark:hover:bg-rose-950/55 border-rose-200/60 dark:border-rose-900/40",
      iconColor: "text-[#851435] dark:text-rose-400",
      onClick: () => router.push("/tickets"),
    },
    {
      label: "New Hardware",
      sub: "Register Asset",
      icon: Laptop,
      tileBg:
        "bg-[#F0F7FF] hover:bg-[#E1F0FF] dark:bg-sky-950/35 dark:hover:bg-sky-950/55 border-sky-200/60 dark:border-sky-900/40",
      iconColor: "text-sky-600 dark:text-sky-400",
      onClick: () =>
        canEdit("assets") ? setModalType("asset") : router.push("/assets"),
    },
    {
      label: "Software",
      sub: `${stats.licenseCount} Licenses`,
      icon: LayoutGrid,
      tileBg:
        "bg-[#F4F3FF] hover:bg-[#EAE7FF] dark:bg-indigo-950/35 dark:hover:bg-indigo-950/55 border-indigo-200/60 dark:border-indigo-900/40",
      iconColor: "text-indigo-600 dark:text-indigo-400",
      onClick: () => router.push("/software"),
    },
    {
      label: "Email & Security",
      sub: "M365 · Duo · Cynet",
      icon: MailCheck,
      tileBg:
        "bg-[#ECFDF5] hover:bg-[#DDFBE9] dark:bg-emerald-950/35 dark:hover:bg-emerald-950/55 border-emerald-200/60 dark:border-emerald-900/40",
      iconColor: "text-emerald-600 dark:text-emerald-400",
      onClick: () => router.push("/emails"),
    },
    {
      label: "Assets Inventory",
      sub: `${stats.assetCount} Hardware`,
      icon: Package,
      tileBg:
        "bg-[#EFF6FF] hover:bg-[#E0EEFF] dark:bg-blue-950/35 dark:hover:bg-blue-950/55 border-blue-200/60 dark:border-blue-900/40",
      iconColor: "text-blue-600 dark:text-blue-400",
      onClick: () => router.push("/assets"),
    },
    {
      label: "Network & IPAM",
      sub: "Subnets & VLANs",
      icon: Network,
      tileBg:
        "bg-[#F5F3FF] hover:bg-[#ECE8FF] dark:bg-violet-950/35 dark:hover:bg-violet-950/55 border-violet-200/60 dark:border-violet-900/40",
      iconColor: "text-violet-600 dark:text-violet-400",
      onClick: () => router.push("/network"),
    },
    {
      label: "ISP & Internet",
      sub: `${stats.ispActiveCount}/${stats.ispTotalCount} Links Up`,
      icon: Wifi,
      tileBg:
        "bg-[#F0FDF4] hover:bg-[#E1FBE9] dark:bg-green-950/35 dark:hover:bg-green-950/55 border-green-200/60 dark:border-green-900/40",
      iconColor: "text-green-600 dark:text-green-400",
      onClick: () => router.push("/internet"),
    },
    {
      label: "Accessories",
      sub: "Store & Stock",
      icon: Boxes,
      tileBg:
        "bg-[#FFFBEB] hover:bg-[#FEF3C7] dark:bg-amber-950/35 dark:hover:bg-amber-950/55 border-amber-200/60 dark:border-amber-900/40",
      iconColor: "text-amber-600 dark:text-amber-400",
      onClick: () => router.push("/accessories"),
    },
    {
      label: "Employees",
      sub: "Custody & Handover",
      icon: Users,
      tileBg:
        "bg-[#ECFEFF] hover:bg-[#D9FAFD] dark:bg-cyan-950/35 dark:hover:bg-cyan-950/55 border-cyan-200/60 dark:border-cyan-900/40",
      iconColor: "text-cyan-600 dark:text-cyan-400",
      onClick: () => router.push("/employees"),
    },
    {
      label: "Physical Audit",
      sub: `${auditCoveragePct}% Verified`,
      icon: ClipboardCheck,
      tileBg:
        "bg-[#F8FAFC] hover:bg-[#EEF2F6] dark:bg-slate-800/70 dark:hover:bg-slate-800 border-slate-200/80 dark:border-slate-700/60",
      iconColor: "text-slate-700 dark:text-slate-300",
      onClick: () => router.push("/audit"),
    },
  ];

  // Live System Status Rows (5 live Firestore health indicators)
  const systemHealthRows = [
    {
      name: "Network & Branch ISPs",
      meta:
        stats.ispTotalCount > 0
          ? `${stats.ispActiveCount}/${stats.ispTotalCount} Up · ${stats.ispAvgUptime}%`
          : "No ISP lines added",
      healthy: stats.ispDownCount === 0,
      href: "/internet",
    },
    {
      name: "Email, Duo MFA & Cynet",
      meta:
        stats.activeMailboxCount > 0
          ? `${stats.duoCynetCompliantCount}/${stats.activeMailboxCount} Protected`
          : `${stats.emailTotalCount} Accounts`,
      healthy: emailSecurityPct >= 90,
      href: "/emails",
    },
    {
      name: "Hardware Fleet",
      meta: `${utilizationPct}% Deployed · ${stats.repairCount} In Repair`,
      healthy: stats.repairCount === 0,
      href: "/assets",
    },
    {
      name: "Software Licenses",
      meta: `${stats.licenseCount} Apps · ${stats.totalSeatsUsed} Seats`,
      healthy: true,
      href: "/software",
    },
    {
      name: "30-Day Physical Audit",
      meta: `${stats.auditedLast30}/${stats.assetCount} Verified (${auditCoveragePct}%)`,
      healthy: auditCoveragePct >= 50 || stats.assetCount === 0,
      href: "/audit",
    },
  ];

  // Operational Tools (Knowledge Base / Workflows rail)
  const operationalTools = [
    {
      label: "Rapid Physical Audit Mode",
      icon: QrCode,
      onClick: () => router.push("/audit"),
    },
    {
      label: "Bulk Excel / CSV Importer",
      icon: FileSpreadsheet,
      onClick: () => router.push("/assets"),
    },
    {
      label: "Digital Handover & Clearance",
      icon: FileSignature,
      onClick: () => router.push("/employees"),
    },
    {
      label: "Add Software License",
      icon: Plus,
      onClick: () =>
        canEdit("software")
          ? setModalType("license")
          : router.push("/software"),
    },
    {
      label: "SIM & Telecom Directory",
      icon: Smartphone,
      onClick: () => router.push("/sim-cards"),
    },
    {
      label: "Executive Reports & Exports",
      icon: FileText,
      onClick: () => router.push("/reporting"),
    },
  ];

  const activeHoveredSlice =
    hoveredDonutIdx !== null ? activeDonutData[hoveredDonutIdx] : null;

  const getTicketStatusStyle = (status?: string) => {
    const s = (status || "Open").trim();
    if (s === "Resolved" || s === "Closed") {
      return "text-emerald-700 dark:text-emerald-400";
    }
    if (s === "In Progress") {
      return "text-blue-700 dark:text-blue-400";
    }
    if (s === "On Hold" || s === "Pending") {
      return "text-amber-700 dark:text-amber-400";
    }
    return "text-[#851435] dark:text-rose-400";
  };

  const getTicketStatusDot = (status?: string) => {
    const s = (status || "Open").trim();
    if (s === "Resolved" || s === "Closed") return "bg-emerald-500";
    if (s === "In Progress") return "bg-blue-500";
    if (s === "On Hold" || s === "Pending") return "bg-amber-500";
    return "bg-[#851435] dark:bg-rose-400";
  };

  return (
    <div className="space-y-5 pb-10">
      {/* HERO BANNER — Dark Navy ITSM Portal Banner */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="relative z-20 rounded-2xl bg-[#0B2239] text-white shadow-lg shadow-slate-950/15"
      >
        {/* Background corporate workstation imagery + smooth navy scrim */}
        <div className="absolute inset-0 overflow-hidden rounded-2xl pointer-events-none">
          <Image
            src="/images/itsm_portal_hero_banner.jpg"
            alt="IT Service Portal Workstation"
            fill
            priority
            sizes="100vw"
            referrerPolicy="no-referrer"
            className="object-cover object-right opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#081A2C] via-[#0B2239]/95 via-55% to-[#0B2239]/30" />
        </div>

        <div className="relative z-10 px-5 sm:px-7 py-6 sm:py-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          {/* Left Identity */}
          <div className="flex items-start gap-3.5 max-w-xl min-w-0">
            <div className="w-1 self-stretch rounded-full bg-[#C81E4A] shrink-0 hidden sm:block" />
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs sm:text-sm font-semibold text-slate-200 tracking-wide">
                  {activeSisterConcern !== "All"
                    ? activeSisterConcern
                    : settings.companyName || "Mainetti Bangladesh"}
                </span>
                {activeSisterConcern === "All" && canEdit("settings") && (
                  <button
                    type="button"
                    onClick={openBrandModal}
                    title="Customize Company Name & Portal Subtitle"
                    aria-label="Customize Company Name and Portal Subtitle"
                    className="p-1 text-slate-300/80 hover:text-white hover:bg-white/10 rounded-md transition-colors cursor-pointer"
                  >
                    <Pencil size={13} />
                  </button>
                )}
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                {formatPortalSubtitle(settings.portalSubtitle) ||
                  "IT Service Portal"}
              </h1>
              <p className="text-xs sm:text-[13px] text-slate-300/90 leading-relaxed max-w-md">
                {settings.divisionName ||
                  "Manage hardware assets, track IT tickets, software licenses, and infrastructure."}
              </p>
            </div>
          </div>

          {/* Center-Right Live Search Bar */}
          <div
            ref={searchBoxRef}
            className={cn(
              "relative transition-all duration-300 ease-in-out shrink-0 mx-auto lg:mx-0",
              isSearchFocused || searchOpen || searchQuery.trim()
                ? "w-full sm:w-[410px]"
                : "w-64 sm:w-72 md:w-80 ml-auto lg:ml-0"
            )}
          >
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center bg-white dark:bg-slate-900 rounded-xl p-1.5 shadow-xl shadow-slate-950/30 border border-white/20 dark:border-slate-700"
            >
              <Search
                size={18}
                className="text-slate-400 ml-2.5 mr-2 shrink-0"
              />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => {
                  setIsSearchFocused(true);
                  setSearchOpen(true);
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search assets, tickets, software, email, ISP..."
                className="w-full bg-transparent border-0 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-0 py-1.5"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSearchOpen(false);
                  }}
                  aria-label="Clear search"
                  className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={15} />
                </button>
              )}
              <button
                type="submit"
                className="px-5 py-2 bg-[#851435] hover:bg-[#6d102b] text-white text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Search
              </button>
            </form>

            {/* Instant Search Results Dropdown */}
            <AnimatePresence>
              {searchOpen && searchQuery.trim().length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={{ duration: 0.16 }}
                  className="absolute left-0 right-0 top-full mt-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden z-50"
                >
                  {searchResults.length > 0 ? (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                      {searchResults.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            setSearchQuery("");
                            router.push(item.href);
                          }}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {item.label}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {item.detail}
                            </p>
                          </div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#851435] dark:text-rose-400 whitespace-nowrap shrink-0">
                            {item.group}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="px-4 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                      No matching assets, tickets, or services found for &ldquo;
                      {searchQuery}&rdquo;.
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.section>

      {/* Unauthenticated Sign-In Callout */}
      {!user && (
        <div className="p-5 bg-gradient-to-r from-[#450719] via-[#70132E] to-[#851435] text-white rounded-2xl shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="space-y-1 text-center md:text-left">
            <h3 className="text-base font-bold tracking-tight">
              Sign In to Synchronize Company Assets
            </h3>
            <p className="text-xs text-rose-100/85 font-medium">
              Sign in with Google to audit equipment, record digital handover
              signatures, and manage licenses with full attribution.
            </p>
          </div>
          <button
            type="button"
            onClick={signIn}
            className="px-5 py-2.5 bg-white hover:bg-rose-50 text-[#851435] rounded-xl font-bold text-xs uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sign In with Google
          </button>
        </div>
      )}

      {/* Existing Modals */}
      <Modal
        isOpen={modalType === "asset"}
        onClose={() => setModalType(null)}
        maxWidth="2xl"
        title="Add New Hardware Asset"
        subtitle="Register hardware identity, procurement cost, warranty & optional network specs"
      >
        <AssetForm
          onSuccess={() => {
            setModalType(null);
            toast.success("Asset saved to inventory");
          }}
          onCancel={() => setModalType(null)}
        />
      </Modal>

      <Modal
        isOpen={modalType === "license"}
        onClose={() => setModalType(null)}
        maxWidth="2xl"
        title="Add Software or Device License"
        subtitle="Configure user seats or hardware nodes, renewal schedule, and compliance limits"
      >
        <LicenseForm
          onSuccess={() => setModalType(null)}
          onCancel={() => setModalType(null)}
        />
      </Modal>

      <Modal
        isOpen={isBrandModalOpen}
        onClose={() => !savingBrand && setIsBrandModalOpen(false)}
        title="Customize Company Name & Brand"
      >
        <form onSubmit={handleSaveBrand} className="space-y-4">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Company / Portal Name *
            </label>
            <input
              required
              type="text"
              value={brandNameInput}
              onChange={(e) => setBrandNameInput(e.target.value)}
              placeholder="e.g. Mainetti Bangladesh Pvt. Ltd."
              className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 outline-none focus:bg-white focus:ring-2 focus:ring-[#851435]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Portal Title / Subtitle
            </label>
            <input
              type="text"
              value={brandSubtitleInput}
              onChange={(e) => setBrandSubtitleInput(e.target.value)}
              placeholder="e.g. IT Service Portal"
              className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold text-gray-900 outline-none focus:bg-white focus:ring-2 focus:ring-[#851435]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Dashboard Tagline
            </label>
            <input
              type="text"
              value={brandTaglineInput}
              onChange={(e) => setBrandTaglineInput(e.target.value)}
              placeholder="e.g. Manage hardware assets, track IT tickets, software licenses, and infrastructure."
              className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 outline-none focus:bg-white focus:ring-2 focus:ring-[#851435]"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-gray-100 gap-3">
            <button
              type="button"
              onClick={() => {
                setIsBrandModalOpen(false);
                router.push("/settings?tab=general");
              }}
              className="text-xs font-bold text-[#851435] hover:underline cursor-pointer"
            >
              Open Full Settings →
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsBrandModalOpen(false)}
                disabled={savingBrand}
                className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingBrand}
                className="px-5 py-2.5 rounded-xl bg-[#851435] hover:bg-[#6d102b] text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {savingBrand && <Loader2 size={14} className="animate-spin" />}
                <span>Save Name</span>
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* MAIN 12-COLUMN ITSM PORTAL WORKSPACE */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT PRIMARY CONTENT (9 COLS) */}
        <div className="xl:col-span-9 space-y-5 min-w-0">
          {/* ROW 1: IT Operations & Services (10 Pastel Icon Tiles) */}
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.05 }}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs"
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <Layers size={18} className="text-[#851435] dark:text-rose-400" />
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
                  IT Operations &amp; Services
                </h2>
              </div>
              <button
                type="button"
                onClick={() => router.push("/assets")}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#851435] dark:text-rose-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>View All Assets</span>
                <ArrowRight size={13} />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {serviceTiles.map((tile) => (
                <motion.button
                  key={tile.label}
                  type="button"
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={tile.onClick}
                  className={cn(
                    "flex flex-col items-center justify-center text-center px-3 py-4 rounded-xl border transition-colors cursor-pointer group",
                    tile.tileBg
                  )}
                >
                  <tile.icon
                    size={22}
                    strokeWidth={1.9}
                    className={cn(
                      "mb-2 transition-transform group-hover:scale-110",
                      tile.iconColor
                    )}
                  />
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight">
                    {tile.label}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-full tabular-nums">
                    {tile.sub}
                  </span>
                </motion.button>
              ))}
            </div>
          </motion.section>

          {/* ROW 2: 3-CARD OPERATIONAL ROW (Counters | Animated Donut | System Status) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            {/* Card A: Tickets / Fleet Counters */}
            <motion.section
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.1 }}
              className="md:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2 min-w-0">
                  <Ticket
                    size={17}
                    className="text-[#851435] dark:text-rose-400 shrink-0"
                  />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {counterMode === "tickets" ? "My Tickets" : "Asset Fleet"}
                  </h3>
                </div>
                <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-bold shrink-0">
                  <button
                    type="button"
                    onClick={() => setCounterMode("tickets")}
                    className={cn(
                      "px-2 py-1 rounded-md transition-colors cursor-pointer",
                      counterMode === "tickets"
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 dark:text-slate-400"
                    )}
                  >
                    Tickets
                  </button>
                  <button
                    type="button"
                    onClick={() => setCounterMode("assets")}
                    className={cn(
                      "px-2 py-1 rounded-md transition-colors cursor-pointer",
                      counterMode === "assets"
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 dark:text-slate-400"
                    )}
                  >
                    Assets
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="grid grid-cols-4 gap-2 py-4">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-14 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse"
                    />
                  ))}
                </div>
              ) : counterMode === "tickets" ? (
                <div className="grid grid-cols-4 divide-x divide-slate-100 dark:divide-slate-800 text-center py-2">
                  <button
                    type="button"
                    onClick={() => router.push("/tickets")}
                    className="px-1 hover:opacity-80 transition-opacity cursor-pointer"
                  >
                    <p className="text-2xl font-bold text-[#b91c1c] dark:text-rose-400 tabular-nums">
                      {ticketStats.open}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-tight">
                      Open
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push("/tickets")}
                    className="px-1 hover:opacity-80 transition-opacity cursor-pointer"
                  >
                    <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                      {ticketStats.inProgress}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-tight">
                      In Progress
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push("/tickets")}
                    className="px-1 hover:opacity-80 transition-opacity cursor-pointer"
                  >
                    <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                      {ticketStats.onHold}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-tight">
                      On Hold
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push("/tickets")}
                    className="px-1 hover:opacity-80 transition-opacity cursor-pointer"
                  >
                    <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {ticketStats.resolved}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-tight">
                      Resolved
                    </p>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-4 divide-x divide-slate-100 dark:divide-slate-800 text-center py-2">
                  <button
                    type="button"
                    onClick={() => router.push("/assets")}
                    className="px-1 hover:opacity-80 transition-opacity cursor-pointer"
                  >
                    <p className="text-2xl font-bold text-[#851435] dark:text-rose-400 tabular-nums">
                      {stats.assetCount}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-tight">
                      Total
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push("/assets")}
                    className="px-1 hover:opacity-80 transition-opacity cursor-pointer"
                  >
                    <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {stats.assignedCount}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-tight">
                      Deployed
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push("/assets")}
                    className="px-1 hover:opacity-80 transition-opacity cursor-pointer"
                  >
                    <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                      {stats.repairCount}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-tight">
                      In Repair
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push("/software")}
                    className="px-1 hover:opacity-80 transition-opacity cursor-pointer"
                  >
                    <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                      {stats.licenseCount}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-tight">
                      Licenses
                    </p>
                  </button>
                </div>
              )}

              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                <span>Help Desk (Month): {stats.supportCount}</span>
                <span>{utilizationPct}% Utilized</span>
              </div>
            </motion.section>

            {/* Card B: Interactive Animated Donut Summary */}
            <motion.section
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.14 }}
              className="md:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <BarChart3
                    size={17}
                    className="text-[#851435] dark:text-rose-400 shrink-0"
                  />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {effectiveDonutMode === "tickets"
                      ? "Ticket Summary"
                      : "Asset Breakdown"}
                  </h3>
                </div>
                <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-bold shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setDonutMode("tickets");
                      setHoveredDonutIdx(null);
                    }}
                    className={cn(
                      "px-2 py-1 rounded-md transition-colors cursor-pointer",
                      effectiveDonutMode === "tickets"
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 dark:text-slate-400"
                    )}
                  >
                    Tickets
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDonutMode("assets");
                      setHoveredDonutIdx(null);
                    }}
                    className={cn(
                      "px-2 py-1 rounded-md transition-colors cursor-pointer",
                      effectiveDonutMode === "assets"
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 dark:text-slate-400"
                    )}
                  >
                    Assets
                  </button>
                </div>
              </div>

              {activeDonutData.length > 0 ? (
                <div className="flex items-center gap-3">
                  <div className="w-[132px] h-[132px] relative shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          key={effectiveDonutMode}
                          data={activeDonutData}
                          cx="50%"
                          cy="50%"
                          innerRadius={40}
                          outerRadius={58}
                          paddingAngle={3}
                          dataKey="value"
                          stroke="none"
                          isAnimationActive={true}
                          animationDuration={900}
                          animationEasing="ease-out"
                          onMouseEnter={(_, index) => setHoveredDonutIdx(index)}
                          onMouseLeave={() => setHoveredDonutIdx(null)}
                        >
                          {activeDonutData.map((entry, index) => (
                            <Cell
                              key={`donut-${entry.name}`}
                              fill={entry.color}
                              fillOpacity={
                                hoveredDonutIdx === null ||
                                hoveredDonutIdx === index
                                  ? 1
                                  : 0.35
                              }
                              style={{
                                transition: "fill-opacity 200ms ease",
                                cursor: "pointer",
                              }}
                            />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-2">
                      <span className="text-xl font-bold text-slate-900 dark:text-white tabular-nums leading-none">
                        {activeHoveredSlice
                          ? activeHoveredSlice.value
                          : activeDonutTotal}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-1 truncate max-w-[74px]">
                        {activeHoveredSlice
                          ? activeHoveredSlice.name
                          : effectiveDonutMode === "tickets"
                            ? "Total Tickets"
                            : "Total Assets"}
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    {activeDonutData.map((item, idx) => {
                      const pct =
                        activeDonutTotal > 0
                          ? Math.round((item.value / activeDonutTotal) * 100)
                          : 0;
                      const isHighlighted = hoveredDonutIdx === idx;
                      return (
                        <div
                          key={item.name}
                          onMouseEnter={() => setHoveredDonutIdx(idx)}
                          onMouseLeave={() => setHoveredDonutIdx(null)}
                          className={cn(
                            "flex items-center justify-between gap-2 text-xs rounded-md px-1.5 py-0.5 transition-colors cursor-default",
                            isHighlighted
                              ? "bg-slate-100 dark:bg-slate-800"
                              : ""
                          )}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: item.color }}
                            />
                            <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                              {item.name}
                            </span>
                          </span>
                          <span className="text-[11px] font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap shrink-0">
                            {item.value}{" "}
                            <span className="font-medium text-slate-400">
                              ({pct}%)
                            </span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="h-[132px] flex flex-col items-center justify-center text-center text-xs text-slate-400">
                  <p className="font-semibold">No records in this scope</p>
                </div>
              )}
            </motion.section>

            {/* Card C: Live System Status */}
            <motion.section
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.18 }}
              className="md:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Activity
                    size={17}
                    className="text-[#851435] dark:text-rose-400 shrink-0"
                  />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    System Status
                  </h3>
                </div>
                <span
                  className={cn(
                    "text-[11px] font-bold whitespace-nowrap shrink-0 tabular-nums",
                    stats.ispDownCount > 0
                      ? "text-[#b91c1c] dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  )}
                >
                  {stats.ispDownCount > 0
                    ? `${stats.ispDownCount} Link Down`
                    : "All Operational"}
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {systemHealthRows.map((row) => (
                  <button
                    key={row.name}
                    type="button"
                    onClick={() => router.push(row.href)}
                    className="w-full py-1.5 flex items-center justify-between gap-2 text-left hover:opacity-80 transition-opacity cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {row.healthy ? (
                        <CheckCircle2
                          size={14}
                          className="text-emerald-600 dark:text-emerald-400 shrink-0"
                        />
                      ) : (
                        <AlertCircle
                          size={14}
                          className="text-amber-600 dark:text-amber-400 shrink-0"
                        />
                      )}
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {row.name}
                      </span>
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                      {row.meta}
                    </span>
                  </button>
                ))}
              </div>
            </motion.section>
          </div>

          {/* ROW 3: UPGRADED ANIMATED GROWTH ANALYTICS & IT VALUATION STRIP */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.22 }}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <div className="flex items-center gap-2">
                  <TrendingUp
                    size={17}
                    className="text-[#851435] dark:text-rose-400"
                  />
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
                    Growth Analytics &amp; Portfolio Spend
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Cumulative 6-month hardware &amp; software license trajectory.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Area / Bar animated switcher */}
                <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setGrowthChartType("area")}
                    className={cn(
                      "px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap",
                      growthChartType === "area"
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 dark:text-slate-400"
                    )}
                  >
                    Area
                  </button>
                  <button
                    type="button"
                    onClick={() => setGrowthChartType("bar")}
                    className={cn(
                      "px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap",
                      growthChartType === "bar"
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 dark:text-slate-400"
                    )}
                  >
                    Bar
                  </button>
                </div>

                {/* Series Toggles */}
                <button
                  type="button"
                  onClick={() => setShowAssets(!showAssets)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap",
                    showAssets
                      ? "bg-rose-50/70 dark:bg-rose-950/40 text-[#851435] dark:text-rose-300 border-rose-200 dark:border-rose-900"
                      : "bg-slate-50 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 line-through"
                  )}
                >
                  <span className="w-2 h-2 rounded-full bg-[#851435]" />
                  <span>Assets</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowLicenses(!showLicenses)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap",
                    showLicenses
                      ? "bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-900"
                      : "bg-slate-50 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 line-through"
                  )}
                >
                  <span className="w-2 h-2 rounded-full bg-[#2563eb]" />
                  <span>Licenses</span>
                </button>
              </div>
            </div>

            <div className="h-[245px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                {growthChartType === "area" ? (
                  <AreaChart
                    data={chartData}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient
                        id="itsmAssetsGrad"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="5%"
                          stopColor="#851435"
                          stopOpacity={0.34}
                        />
                        <stop
                          offset="95%"
                          stopColor="#851435"
                          stopOpacity={0.01}
                        />
                      </linearGradient>
                      <linearGradient
                        id="itsmLicensesGrad"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="5%"
                          stopColor="#2563eb"
                          stopOpacity={0.26}
                        />
                        <stop
                          offset="95%"
                          stopColor="#2563eb"
                          stopOpacity={0.01}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={theme === "dark" ? "#1e293b" : "#f1f5f9"}
                    />
                    <XAxis
                      dataKey="name"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "#94a3b8", fontSize: 11, fontWeight: 600 }}
                      dy={8}
                    />
                    <YAxis
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "#94a3b8", fontSize: 11, fontWeight: 600 }}
                    />
                    <Tooltip content={<CustomGrowthTooltip />} />
                    {showAssets && (
                      <Area
                        type="monotone"
                        dataKey="assets"
                        name="Hardware Assets"
                        stroke="#851435"
                        strokeWidth={3}
                        fillOpacity={1}
                        fill="url(#itsmAssetsGrad)"
                        dot={{ r: 3.5, fill: "#851435", strokeWidth: 0 }}
                        activeDot={{
                          r: 6,
                          fill: "#851435",
                          stroke: "#ffffff",
                          strokeWidth: 2,
                        }}
                        isAnimationActive={true}
                        animationDuration={1100}
                        animationEasing="ease-out"
                      />
                    )}
                    {showLicenses && (
                      <Area
                        type="monotone"
                        dataKey="licenses"
                        name="Software Licenses"
                        stroke="#2563eb"
                        strokeWidth={3}
                        fillOpacity={1}
                        fill="url(#itsmLicensesGrad)"
                        dot={{ r: 3.5, fill: "#2563eb", strokeWidth: 0 }}
                        activeDot={{
                          r: 6,
                          fill: "#2563eb",
                          stroke: "#ffffff",
                          strokeWidth: 2,
                        }}
                        isAnimationActive={true}
                        animationDuration={1100}
                        animationEasing="ease-out"
                      />
                    )}
                  </AreaChart>
                ) : (
                  <BarChart
                    data={chartData}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                    barGap={6}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={theme === "dark" ? "#1e293b" : "#f1f5f9"}
                    />
                    <XAxis
                      dataKey="name"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "#94a3b8", fontSize: 11, fontWeight: 600 }}
                      dy={8}
                    />
                    <YAxis
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "#94a3b8", fontSize: 11, fontWeight: 600 }}
                    />
                    <Tooltip
                      content={<CustomGrowthTooltip />}
                      cursor={{
                        fill:
                          theme === "dark"
                            ? "rgba(30,41,59,0.5)"
                            : "rgba(241,245,249,0.7)",
                      }}
                    />
                    {showAssets && (
                      <Bar
                        dataKey="assets"
                        name="Hardware Assets"
                        fill="#851435"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={32}
                        isAnimationActive={true}
                        animationDuration={900}
                        animationEasing="ease-out"
                      />
                    )}
                    {showLicenses && (
                      <Bar
                        dataKey="licenses"
                        name="Software Licenses"
                        fill="#2563eb"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={32}
                        isAnimationActive={true}
                        animationDuration={900}
                        animationEasing="ease-out"
                      />
                    )}
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>

            {/* Compact Hairline Financial Valuation Strip */}
            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Hardware Portfolio Value
                </p>
                <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                  {loading ? "—" : formatCurrency(stats.hardwarePortfolioValue)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Software &amp; M365 / Mo
                </p>
                <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                  {loading
                    ? "—"
                    : formatCurrency(Math.round(stats.monthlySoftwareAndMailOpEx))}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Branch ISP Links / Mo
                </p>
                <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                  {loading ? "—" : formatCurrency(stats.ispMonthlySpend)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Total IT OpEx / Mo
                </p>
                <p className="text-base sm:text-lg font-bold text-[#851435] dark:text-rose-400 mt-0.5 truncate">
                  {loading
                    ? "—"
                    : formatCurrency(Math.round(stats.totalMonthlyOpEx))}
                </p>
              </div>
            </div>
          </motion.section>

          {/* ROW 4: RECENT TICKETS / ACTIVITY TABLE + PLANNED MAINTENANCE */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Recent Tickets & Asset Activity Table (7/12) */}
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.26 }}
              className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2">
                    <ListChecks
                      size={17}
                      className="text-[#851435] dark:text-rose-400"
                    />
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      {recentTab === "tickets"
                        ? "My Recent Tickets"
                        : "Recent Asset Activity"}
                    </h3>
                  </div>

                  <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setRecentTab("tickets")}
                      className={cn(
                        "px-2.5 py-1 rounded-md transition-colors cursor-pointer",
                        recentTab === "tickets"
                          ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                          : "text-slate-500 dark:text-slate-400"
                      )}
                    >
                      Tickets
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecentTab("activity")}
                      className={cn(
                        "px-2.5 py-1 rounded-md transition-colors cursor-pointer",
                        recentTab === "activity"
                          ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                          : "text-slate-500 dark:text-slate-400"
                      )}
                    >
                      Activity
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    router.push(
                      recentTab === "tickets" ? "/tickets" : "/reporting"
                    )
                  }
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#851435] dark:text-rose-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>
                    {recentTab === "tickets" ? "View All Tickets" : "View Logs"}
                  </span>
                  <ArrowRight size={13} />
                </button>
              </div>

              {recentTab === "tickets" ? (
                recentTickets.length > 0 ? (
                  <div className="overflow-x-auto max-h-80 overflow-y-auto -mx-5 px-5">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs">
                        <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          <th className="py-2 pr-3 whitespace-nowrap">
                            Ticket #
                          </th>
                          <th className="py-2 pr-3">Subject</th>
                          <th className="py-2 pr-3 whitespace-nowrap">
                            Category
                          </th>
                          <th className="py-2 pr-3 whitespace-nowrap">
                            Status
                          </th>
                          <th className="py-2 text-right whitespace-nowrap">
                            Updated
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                        {recentTickets.map((t) => {
                          const dt =
                            parseAnyDate(t.updatedAt) ||
                            parseAnyDate(t.createdAt);
                          return (
                            <tr
                              key={t.id}
                              onClick={() => router.push("/tickets")}
                              className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                            >
                              <td className="py-2.5 pr-3 font-mono font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {t.ticketNumber || "IT-TKT"}
                              </td>
                              <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white max-w-[200px] truncate">
                                {t.title || "Support Request"}
                              </td>
                              <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {t.category || "General"}
                              </td>
                              <td className="py-2.5 pr-3 whitespace-nowrap">
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1.5 font-bold",
                                    getTicketStatusStyle(t.status)
                                  )}
                                >
                                  <span
                                    className={cn(
                                      "w-1.5 h-1.5 rounded-full",
                                      getTicketStatusDot(t.status)
                                    )}
                                  />
                                  {t.status || "Open"}
                                </span>
                              </td>
                              <td className="py-2.5 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                                {dt ? formatDate(dt) : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                    <p className="font-semibold">
                      No IT support tickets recorded yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => router.push("/tickets")}
                      className="text-[#851435] dark:text-rose-400 font-bold hover:underline cursor-pointer"
                    >
                      Create first ticket →
                    </button>
                  </div>
                )
              ) : activities.length > 0 ? (
                <div className="overflow-x-auto max-h-80 overflow-y-auto -mx-5 px-5">
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs">
                      <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        <th className="py-2 pr-3">Asset</th>
                        <th className="py-2 pr-3 whitespace-nowrap">Action</th>
                        <th className="py-2 pr-3 whitespace-nowrap">
                          Employee
                        </th>
                        <th className="py-2 text-right whitespace-nowrap">
                          Date
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                      {activities.slice(0, 5).map((act) => {
                        const dt = parseAnyDate(act.timestamp);
                        return (
                          <tr
                            key={act.id}
                            onClick={() => router.push("/assets")}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                          >
                            <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white max-w-[180px] truncate">
                              {act.asset?.name || "Hardware Asset"}
                            </td>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              <span
                                className={cn(
                                  "font-bold",
                                  act.action === "Check-out"
                                    ? "text-[#851435] dark:text-rose-400"
                                    : "text-emerald-700 dark:text-emerald-400"
                                )}
                              >
                                {act.action || "Updated"}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300 truncate max-w-[140px]">
                              {act.employee?.name || "IT Store"}
                            </td>
                            <td className="py-2.5 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                              {dt ? formatDate(dt) : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-slate-400 font-semibold">
                  No asset check-in or check-out logs recorded yet.
                </div>
              )}
            </motion.section>

            {/* Planned Maintenance Card (5/12 — Signature Soft Rose Card from Reference) */}
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.3 }}
              className="lg:col-span-5 bg-[#FDF2F4] dark:bg-rose-950/25 rounded-2xl border border-rose-200/75 dark:border-rose-900/50 p-5 shadow-xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <div className="flex items-center gap-2">
                    <Wrench
                      size={17}
                      className="text-[#851435] dark:text-rose-400"
                    />
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      Planned Maintenance
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => router.push("/maintenance")}
                    className="text-xs font-bold text-[#851435] dark:text-rose-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Manage →
                  </button>
                </div>

                {plannedMaintenance.length > 0 ? (
                  <div className="space-y-3">
                    {plannedMaintenance.map((m) => {
                      const sDate = parseAnyDate(m.scheduledDate);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => router.push("/maintenance")}
                          className="w-full text-left pb-3 last:pb-0 border-b last:border-b-0 border-rose-200/60 dark:border-rose-900/40 hover:opacity-85 transition-opacity cursor-pointer"
                        >
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {m.asset?.name || m.title || "Scheduled IT Service"}
                            {m.maintenanceType ? ` — ${m.maintenanceType}` : ""}
                          </p>
                          <div className="mt-1.5 space-y-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            <p className="flex items-center gap-1.5 tabular-nums">
                              <Calendar
                                size={12}
                                className="text-[#851435] dark:text-rose-400 shrink-0"
                              />
                              <span>
                                {sDate
                                  ? formatDate(sDate)
                                  : m.scheduledDate || "Date TBD"}
                              </span>
                            </p>
                            <p className="flex items-center gap-1.5">
                              <Clock
                                size={12}
                                className="text-[#851435] dark:text-rose-400 shrink-0"
                              />
                              <span>
                                Status: {m.status || "Scheduled"}
                                {m.vendor ? ` · ${m.vendor}` : ""}
                              </span>
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                    <p className="font-bold text-slate-900 dark:text-white">
                      No Scheduled Downtime Windows
                    </p>
                    <p className="flex items-start gap-2 leading-relaxed">
                      <Info
                        size={14}
                        className="text-[#851435] dark:text-rose-400 shrink-0 mt-0.5"
                      />
                      <span>
                        All preventive maintenance windows are clear.{" "}
                        {stats.repairCount > 0
                          ? `${stats.repairCount} hardware unit(s) currently in active repair.`
                          : "Zero devices awaiting repair."}
                      </span>
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-rose-200/60 dark:border-rose-900/40 flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Active Repairs: {stats.repairCount}</span>
                <button
                  type="button"
                  onClick={() => router.push("/maintenance")}
                  className="font-bold text-[#851435] dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Schedule Service
                </button>
              </div>
            </motion.section>
          </div>
        </div>

        {/* RIGHT RAIL (3 COLS — Alerts, Knowledge Base Shortcuts/Notifications, Tools, Compliance) */}
        <aside className="xl:col-span-3 space-y-5 min-w-0">
          {/* Card 1: Alerts & Notices (Announcements) */}
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.12 }}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <div className="flex items-center gap-2 min-w-0">
                <Megaphone
                  size={17}
                  className="text-[#851435] dark:text-rose-400 shrink-0"
                />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  Alerts &amp; Notices
                </h3>
              </div>
              <button
                type="button"
                onClick={() => router.push("/reporting")}
                className="text-[11px] font-bold text-[#851435] dark:text-rose-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                View All →
              </button>
            </div>

            {actionAlerts.length === 0 ? (
              <div className="flex items-start gap-2.5 text-xs text-emerald-700 dark:text-emerald-400 py-2">
                <ShieldCheck size={16} className="shrink-0 mt-0.5" />
                <p className="font-medium leading-relaxed">
                  All systems compliant. No ISP outages, expiring warranties, or
                  urgent alerts.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {actionAlerts.slice(0, 3).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => router.push(item.href)}
                    className="w-full py-2.5 first:pt-0 last:pb-0 text-left hover:opacity-80 transition-opacity cursor-pointer block"
                  >
                    <div className="flex items-center gap-1.5 mb-0.5">
                      {item.category === "isp" && item.severity === "critical" ? (
                        <WifiOff size={12} className="text-[#b91c1c] shrink-0" />
                      ) : (
                        <span
                          className={cn(
                            "w-1.5 h-1.5 rounded-full shrink-0",
                            item.severity === "critical"
                              ? "bg-[#b91c1c]"
                              : "bg-amber-500"
                          )}
                        />
                      )}
                      <span
                        className={cn(
                          "text-[10px] font-bold uppercase tracking-wider",
                          item.severity === "critical"
                            ? "text-[#b91c1c] dark:text-rose-400"
                            : "text-amber-700 dark:text-amber-400"
                        )}
                      >
                        {item.severity === "critical" ? "Important" : "Notice"}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {item.title}
                    </p>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {item.subtitle}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </motion.section>

          {/* Card 2: Knowledge Base & Tutorials Shortcuts / New Upload Notifications */}
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.16 }}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen
                  size={17}
                  className="text-[#851435] dark:text-rose-400 shrink-0"
                />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  Knowledge Base
                </h3>
                {recentKnowledgeCount > 0 && (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0 tabular-nums">
                    · {recentKnowledgeCount} New
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => router.push("/knowledge-base")}
                className="text-[11px] font-bold text-[#851435] dark:text-rose-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                View All →
              </button>
            </div>

            {filteredKnowledge.length === 0 ? (
              <div className="py-2 space-y-2.5">
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Upload PDF or Word tutorials &amp; SOP guides to display quick shortcuts and new-upload notifications here.
                </p>
                {canEdit("knowledge_base") && (
                  <button
                    type="button"
                    onClick={() => router.push("/knowledge-base?upload=1")}
                    className="w-full py-2 px-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-[#851435] dark:text-rose-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Upload size={13} />
                    <span>Upload Tutorial (PDF / DOC)</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredKnowledge.slice(0, 5).map((kb) => {
                    const dt = parseAnyDate(kb.createdAt);
                    const isNew =
                      dt && Date.now() - dt.getTime() <= 7 * 24 * 60 * 60 * 1000;
                    const ext = (
                      kb.fileExtension ||
                      (kb.externalUrl ? "LINK" : "GUIDE")
                    ).toUpperCase();
                    return (
                      <button
                        key={kb.id}
                        type="button"
                        onClick={() => router.push(`/knowledge-base?open=${kb.id}`)}
                        className="w-full py-2.5 first:pt-0 text-left group cursor-pointer block"
                      >
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
                            <span
                              className={cn(
                                ext === "PDF"
                                  ? "text-[#b91c1c] dark:text-rose-400"
                                  : ext === "DOC" || ext === "DOCX"
                                    ? "text-blue-600 dark:text-blue-400"
                                    : "text-emerald-700 dark:text-emerald-400"
                              )}
                            >
                              {ext}
                            </span>
                            <span className="text-slate-400 font-medium normal-case tracking-normal">
                              · {kb.category}
                            </span>
                            {isNew && (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                · New
                              </span>
                            )}
                          </span>
                          {kb.isPinned && (
                            <Pin
                              size={11}
                              className="text-[#851435] dark:text-rose-400 shrink-0"
                            />
                          )}
                        </div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-[#851435] dark:group-hover:text-rose-400 transition-colors truncate">
                          {kb.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                          {kb.fileName || kb.description || "IT Tutorial Guide"}
                          {dt ? ` · ${formatDate(dt)}` : ""}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {canEdit("knowledge_base") && (
                  <div className="pt-3 mt-1 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => router.push("/knowledge-base?upload=1")}
                      className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-700 dark:text-slate-200 hover:text-[#851435] dark:hover:text-rose-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Upload size={13} />
                      <span>Upload New Tutorial</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </motion.section>

          {/* Card 3: Operational Tools */}
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.22 }}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 min-w-0">
                <Wrench
                  size={17}
                  className="text-[#851435] dark:text-rose-400 shrink-0"
                />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  Operational Tools
                </h3>
              </div>
              <button
                type="button"
                onClick={() => router.push("/settings")}
                className="text-[11px] font-bold text-[#851435] dark:text-rose-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Settings →
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {operationalTools.map((tool) => (
                <button
                  key={tool.label}
                  type="button"
                  onClick={tool.onClick}
                  className="w-full py-2.5 flex items-center justify-between gap-2.5 text-left group hover:text-[#851435] dark:hover:text-rose-400 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <tool.icon
                      size={15}
                      className="text-slate-400 group-hover:text-[#851435] dark:group-hover:text-rose-400 shrink-0 transition-colors"
                    />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 group-hover:text-[#851435] dark:group-hover:text-rose-400 truncate">
                      {tool.label}
                    </span>
                  </span>
                  <ArrowRight
                    size={13}
                    className="text-slate-300 dark:text-slate-600 group-hover:text-[#851435] group-hover:translate-x-0.5 transition-all shrink-0"
                  />
                </button>
              ))}
            </div>
          </motion.section>

          {/* Card 4: Compliance & IT Help Desk Card */}
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.28 }}
            className="rounded-2xl bg-gradient-to-br from-[#851435] via-[#70132E] to-[#450719] text-white p-5 shadow-md"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold tracking-tight">
                Compliance &amp; Support
              </h3>
              <LifeBuoy size={17} className="text-rose-200" />
            </div>

            <div className="grid grid-cols-2 gap-3 py-3 border-y border-white/15 text-xs tabular-nums">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-200/80">
                  Audit Verified
                </p>
                <p className="text-lg font-bold mt-0.5">{auditCoveragePct}%</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-200/80">
                  Signed Slips
                </p>
                <p className="text-lg font-bold mt-0.5">
                  {stats.signedSlipsCount}
                </p>
              </div>
            </div>

            <p className="text-[11px] text-rose-100/85 mt-3 mb-4 leading-relaxed">
              Need immediate assistance or want to log an IT support session?
            </p>

            <button
              type="button"
              onClick={() => router.push("/support")}
              className="w-full py-2.5 bg-white hover:bg-rose-50 text-[#851435] rounded-xl font-bold text-xs transition-colors cursor-pointer"
            >
              Open Support Center
            </button>
          </motion.section>
        </aside>
      </div>
    </div>
  );
}
