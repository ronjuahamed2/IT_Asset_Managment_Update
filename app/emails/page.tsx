"use client";

import { useState, useEffect, useMemo } from "react";
import {
  MailCheck,
  Plus,
  Search,
  ShieldCheck,
  ShieldAlert,
  SmartphoneNfc,
  AlertTriangle,
  Users,
  Laptop,
  Edit,
  Trash2,
  Download,
  FileSpreadsheet,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Loader2,
  Building2,
  UserX,
  Lock,
  GlobeLock,
  KeyRound,
  Server,
} from "lucide-react";
import Card from "@/components/Card";
import Modal from "@/components/Modal";
import EmailSecurityBulkModal from "@/components/EmailSecurityBulkModal";
import TablePagination, { usePagination } from "@/components/TablePagination";
import { useSettings } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  writeBatch,
  serverTimestamp,
} from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { cn, matchesSisterConcern } from "@/lib/utils";

interface EmailAccount {
  id: string;
  email: string;
  displayName?: string;
  accountType: string;
  provider: string;
  licensePlan?: string;
  monthlyCost?: number;
  quotaGB?: number;
  accountStatus: string;
  sisterConcern?: string;
  employeeId?: string | null;
  employeeName?: string | null;
  employeeStatus?: string | null;
  department?: string | null;
  linkedAssetId?: string | null;
  linkedAssetName?: string | null;
  hostName?: string | null;
  resolvedHostName?: string | null;
  duoStatus: string;
  duoMethod?: string;
  duoDevice?: string;
  duoLastSync?: string;
  hardwareTokenType?: string;
  hardwareTokenSerial?: string;
  cynetStatus?: string;
  cynetPolicy?: string;
  cynetLastCheck?: string;
  signetStatus?: string;
  signetPolicy?: string;
  signetLastCheck?: string;
  vpnStatus?: string;
  vpnClient?: string;
  vpnProfile?: string;
  notes?: string;
}

type FilterTab =
  | "all"
  | "vpn_enrolled"
  | "hardware_tokens"
  | "missing_duo"
  | "missing_cynet"
  | "offboarded"
  | "shared";

const emptyForm = {
  email: "",
  displayName: "",
  accountType: "User Mailbox",
  provider: "Microsoft 365",
  licensePlan: "M365 Business Standard",
  monthlyCost: "12",
  quotaGB: "50",
  accountStatus: "Active",
  sisterConcern: "",
  employeeId: "",
  linkedAssetId: "",
  hostName: "",
  duoStatus: "Enrolled",
  duoMethod: "Duo Push App",
  duoDevice: "",
  duoLastSync: new Date().toISOString().split("T")[0],
  hardwareTokenType: "None",
  hardwareTokenSerial: "",
  cynetStatus: "Protected",
  cynetPolicy: "Corporate Standard Policy",
  cynetLastCheck: new Date().toISOString().split("T")[0],
  vpnStatus: "Not Enrolled",
  vpnClient: "FortiClient SSO VPN",
  vpnProfile: "Corporate SSO Tunnel",
  notes: "",
};

export default function EmailSecurityInventory() {
  const { settings, formatCurrency, activeSisterConcern, setActiveSisterConcern } = useSettings();
  const { user } = useAuth();

  const [accounts, setAccounts] = useState<EmailAccount[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("all");

  // Modal & Form State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<EmailAccount | null>(null);
  const [formData, setFormData] = useState(emptyForm);
  const [isSaving, setIsSaving] = useState(false);

  // Bulk Importer & Auto-link
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [isAutoLinking, setIsAutoLinking] = useState(false);

  // Delete confirmation & banners
  const [deletingAccount, setDeletingAccount] = useState<EmailAccount | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const defaultCompany =
    settings.sisterConcerns?.[0]?.name ||
    settings.companyName ||
    "Mainetti Bangladesh Ltd.";

  useEffect(() => {
    const qEmails = query(collection(db, "email_accounts"), orderBy("updatedAt", "desc"));
    const unsubEmails = onSnapshot(
      qEmails,
      (snap) => {
        setAccounts(snap.docs.map((d) => ({ id: d.id, ...d.data() } as EmailAccount)));
        setLoading(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, "email_accounts");
        setLoading(false);
      }
    );

    const unsubEmployees = onSnapshot(collection(db, "employees"), (snap) => {
      setEmployees(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    const unsubAssets = onSnapshot(collection(db, "assets"), (snap) => {
      setAssets(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubEmails();
      unsubEmployees();
      unsubAssets();
    };
  }, []);

  const formatAssetLabel = (asset: any) =>
    `${asset.name}${asset.serialNumber ? ` (${asset.serialNumber})` : asset.assetTag ? ` (${asset.assetTag})` : ""}`;

  const getAssetsForEmployee = (emp: any, assetList: any[]) => {
    if (!emp) return [];
    const empNameLower = (emp.name || "").trim().toLowerCase();
    const empEmailLower = (emp.email || "").trim().toLowerCase();
    const matched = assetList.filter((a) => {
      if (a.employeeId) {
        return a.employeeId === emp.id;
      }
      if (empEmailLower && a.employee?.email && a.employee.email.trim().toLowerCase() === empEmailLower) {
        return true;
      }
      if (empNameLower && a.employee?.name && a.employee.name.trim().toLowerCase() === empNameLower) {
        return true;
      }
      if (empNameLower && a.assignedEmployeeName && a.assignedEmployeeName.trim().toLowerCase() === empNameLower) {
        return true;
      }
      if (Array.isArray(emp.assets) && emp.assets.includes(a.id)) {
        return true;
      }
      return false;
    });

    const getPriority = (cat?: string) => {
      const c = (cat || "").toLowerCase();
      if (c.includes("laptop")) return 1;
      if (c.includes("desktop") || c.includes("workstation") || c.includes("pc")) return 2;
      if (c.includes("mobile") || c.includes("phone") || c.includes("tablet")) return 3;
      return 4;
    };

    return matched.sort((a, b) => getPriority(a.category) - getPriority(b.category));
  };

  // Resolve live employee status & linked asset (automatically inherits employee's assigned hardware from Assets Inventory)
  const enrichedAccounts = useMemo(() => {
    const empMap = new Map(employees.map((e) => [e.id, e]));
    const empByEmail = new Map(
      employees
        .filter((e) => e.email)
        .map((e) => [e.email.toLowerCase().trim(), e])
    );
    const assetMap = new Map(assets.map((a) => [a.id, a]));

    return accounts.map((acc) => {
      const emp =
        (acc.employeeId && empMap.get(acc.employeeId)) ||
        empByEmail.get((acc.email || "").toLowerCase().trim());
      const empAssets = emp ? getAssetsForEmployee(emp, assets) : [];
      const liveAsset =
        (acc.linkedAssetId ? assetMap.get(acc.linkedAssetId) : null) ||
        empAssets[0] ||
        null;

      const resolvedEmpStatus = emp?.status || acc.employeeStatus || null;
      const isOffboarded =
        resolvedEmpStatus === "Inactive" || resolvedEmpStatus === "Terminated";
      const isOffboardedWaste =
        isOffboarded && (acc.accountStatus === "Active" || acc.vpnStatus === "Enrolled");

      const isDuoMissing =
        acc.accountStatus === "Active" &&
        acc.accountType === "User Mailbox" &&
        acc.duoStatus !== "Enrolled";

      const resolvedCynetStatus = acc.cynetStatus ?? acc.signetStatus ?? "Unprotected";
      const resolvedCynetPolicy = acc.cynetPolicy ?? acc.signetPolicy ?? "";
      const resolvedCynetLastCheck = acc.cynetLastCheck ?? acc.signetLastCheck ?? "";

      const isCynetMissing =
        acc.accountStatus === "Active" &&
        acc.accountType === "User Mailbox" &&
        resolvedCynetStatus !== "Protected";

      const hasHardwareToken =
        !!acc.hardwareTokenType && acc.hardwareTokenType !== "None";

      return {
        ...acc,
        cynetStatus: resolvedCynetStatus,
        cynetPolicy: resolvedCynetPolicy,
        cynetLastCheck: resolvedCynetLastCheck,
        vpnStatus: acc.vpnStatus || "Not Enrolled",
        vpnClient: acc.vpnClient || "FortiClient SSO VPN",
        hardwareTokenType: acc.hardwareTokenType || "None",
        resolvedEmployeeName: emp?.name || acc.employeeName || null,
        resolvedEmployeeStatus: resolvedEmpStatus,
        resolvedDepartment: emp?.department || acc.department || null,
        resolvedAssetLabel: liveAsset
          ? formatAssetLabel(liveAsset)
          : acc.linkedAssetName || null,
        resolvedHostName: liveAsset?.hostName || acc.hostName || null,
        isOffboardedWaste,
        isDuoMissing,
        isCynetMissing,
        hasHardwareToken,
      };
    });
  }, [accounts, employees, assets]);

  // Exclude employees already assigned to other Email/VPN/Security accounts
  // (keeps the currently assigned employee visible when editing an existing record)
  const assignedEmployeeIds = useMemo(() => {
    const set = new Set<string>();
    accounts.forEach((acc) => {
      if (editingAccount && acc.id === editingAccount.id) return;
      if (acc.employeeId) set.add(acc.employeeId);
    });
    return set;
  }, [accounts, editingAccount]);

  const availableEmployees = useMemo(() => {
    return employees.filter(
      (emp) => !assignedEmployeeIds.has(emp.id) || emp.id === formData.employeeId
    );
  }, [employees, assignedEmployeeIds, formData.employeeId]);

  // Assets already assigned to the currently selected employee in Assets Inventory
  const selectedEmployeeAssets = useMemo(() => {
    if (!formData.employeeId) return [];
    const emp = employees.find((e) => e.id === formData.employeeId);
    return getAssetsForEmployee(emp, assets);
  }, [formData.employeeId, employees, assets]);

  const otherHardwareAssets = useMemo(() => {
    const ownedIds = new Set(selectedEmployeeAssets.map((a) => a.id));
    return assets.filter((a) => !ownedIds.has(a.id));
  }, [assets, selectedEmployeeAssets]);

  const scopedAccounts = useMemo(() => {
    return enrichedAccounts.filter((acc) =>
      matchesSisterConcern(acc.sisterConcern, activeSisterConcern, defaultCompany)
    );
  }, [enrichedAccounts, activeSisterConcern, defaultCompany]);

  const filteredAccounts = useMemo(() => {
    return scopedAccounts.filter((acc) => {
      if (activeTab === "vpn_enrolled" && acc.vpnStatus !== "Enrolled") return false;
      if (activeTab === "hardware_tokens" && !acc.hasHardwareToken) return false;
      if (activeTab === "missing_duo" && !acc.isDuoMissing) return false;
      if (activeTab === "missing_cynet" && !acc.isCynetMissing) return false;
      if (activeTab === "offboarded" && !acc.isOffboardedWaste) return false;
      if (activeTab === "shared" && acc.accountType === "User Mailbox") return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          acc.email?.toLowerCase().includes(q) ||
          acc.displayName?.toLowerCase().includes(q) ||
          acc.resolvedEmployeeName?.toLowerCase().includes(q) ||
          acc.duoDevice?.toLowerCase().includes(q) ||
          acc.hardwareTokenType?.toLowerCase().includes(q) ||
          acc.hardwareTokenSerial?.toLowerCase().includes(q) ||
          acc.vpnProfile?.toLowerCase().includes(q) ||
          acc.cynetPolicy?.toLowerCase().includes(q) ||
          acc.resolvedAssetLabel?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [scopedAccounts, activeTab, search]);

  const {
    pageSize: emailPageSize,
    setPageSize: setEmailPageSize,
    currentPage: emailPage,
    setCurrentPage: setEmailPage,
    paginatedItems: paginatedAccounts,
  } = usePagination(filteredAccounts, 25);

  // Metrics
  const metrics = useMemo(() => {
    const activeUserMailboxes = scopedAccounts.filter(
      (a) => a.accountStatus === "Active" && a.accountType === "User Mailbox"
    );
    const duoEnrolled = activeUserMailboxes.filter((a) => a.duoStatus === "Enrolled").length;
    const cynetProtected = activeUserMailboxes.filter((a) => a.cynetStatus === "Protected").length;
    const vpnEnrolledCount = scopedAccounts.filter((a) => a.vpnStatus === "Enrolled").length;
    const hardwareTokenCount = scopedAccounts.filter((a) => a.hasHardwareToken).length;
    const missingDuoCount = scopedAccounts.filter((a) => a.isDuoMissing).length;
    const missingCynetCount = scopedAccounts.filter((a) => a.isCynetMissing).length;
    const offboardedCount = scopedAccounts.filter((a) => a.isOffboardedWaste).length;
    const monthlySpend = scopedAccounts
      .filter((a) => a.accountStatus === "Active")
      .reduce((sum, a) => sum + (Number(a.monthlyCost) || 0), 0);

    const duoPct =
      activeUserMailboxes.length > 0
        ? Math.round((duoEnrolled / activeUserMailboxes.length) * 100)
        : 0;
    const cynetPct =
      activeUserMailboxes.length > 0
        ? Math.round((cynetProtected / activeUserMailboxes.length) * 100)
        : 0;

    return {
      total: scopedAccounts.length,
      activeUserCount: activeUserMailboxes.length,
      duoEnrolled,
      duoPct,
      cynetProtected,
      cynetPct,
      vpnEnrolledCount,
      hardwareTokenCount,
      missingDuoCount,
      missingCynetCount,
      offboardedCount,
      monthlySpend,
    };
  }, [scopedAccounts]);

  const openAddModal = () => {
    setEditingAccount(null);
    setFormData({
      ...emptyForm,
      sisterConcern: activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany,
    });
    setIsFormOpen(true);
  };

  const openEditModal = (acc: EmailAccount) => {
    setEditingAccount(acc);
    const emp =
      (acc.employeeId && employees.find((e) => e.id === acc.employeeId)) ||
      employees.find(
        (e) => e.email && e.email.toLowerCase().trim() === (acc.email || "").toLowerCase().trim()
      ) ||
      null;
    const autoAsset = emp ? getAssetsForEmployee(emp, assets)[0] : null;
    setFormData({
      email: acc.email || "",
      displayName: acc.displayName || "",
      accountType: acc.accountType || "User Mailbox",
      provider: acc.provider || "Microsoft 365",
      licensePlan: acc.licensePlan || "",
      monthlyCost: String(acc.monthlyCost ?? "0"),
      quotaGB: String(acc.quotaGB ?? "50"),
      accountStatus: acc.accountStatus || "Active",
      sisterConcern: acc.sisterConcern || defaultCompany,
      employeeId: acc.employeeId || emp?.id || "",
      linkedAssetId: acc.linkedAssetId || autoAsset?.id || "",
      hostName: acc.hostName || autoAsset?.hostName || "",
      duoStatus: acc.duoStatus || "Not Enrolled",
      duoMethod: acc.duoMethod || "Duo Push App",
      duoDevice: acc.duoDevice || "",
      duoLastSync: acc.duoLastSync || new Date().toISOString().split("T")[0],
      hardwareTokenType: acc.hardwareTokenType || "None",
      hardwareTokenSerial: acc.hardwareTokenSerial || "",
      cynetStatus: acc.cynetStatus ?? acc.signetStatus ?? "Unprotected",
      cynetPolicy: acc.cynetPolicy ?? acc.signetPolicy ?? "",
      cynetLastCheck: acc.cynetLastCheck ?? acc.signetLastCheck ?? new Date().toISOString().split("T")[0],
      vpnStatus: acc.vpnStatus || "Not Enrolled",
      vpnClient: acc.vpnClient || "FortiClient SSO VPN",
      vpnProfile: acc.vpnProfile || "Corporate SSO Tunnel",
      notes: acc.notes || "",
    });
    setIsFormOpen(true);
  };

  const handleEmployeeSelect = (empId: string) => {
    const prevEmp = employees.find((e) => e.id === formData.employeeId);
    const emp = employees.find((e) => e.id === empId);
    const empAssets = emp ? getAssetsForEmployee(emp, assets) : [];
    const primaryAsset = empAssets[0] || null;

    setFormData((prev) => {
      const shouldReplaceEmail =
        !prev.email || (prevEmp?.email && prev.email.toLowerCase() === prevEmp.email.toLowerCase());
      const shouldReplaceName =
        !prev.displayName || (prevEmp?.name && prev.displayName === prevEmp.name);

      return {
        ...prev,
        employeeId: empId,
        email: shouldReplaceEmail ? (emp?.email || "") : prev.email,
        displayName: shouldReplaceName ? (emp?.name || "") : prev.displayName,
        sisterConcern: emp?.sisterConcern || prev.sisterConcern,
        linkedAssetId: emp ? (primaryAsset?.id || "") : "",
        hostName: primaryAsset?.hostName || prev.hostName || "",
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.email.trim()) return;
    setIsSaving(true);
    setBanner(null);

    try {
      const emp = employees.find((em) => em.id === formData.employeeId);
      const asset = assets.find((as) => as.id === formData.linkedAssetId);

      const payload = {
        email: formData.email.trim().toLowerCase(),
        displayName: formData.displayName.trim() || emp?.name || formData.email.split("@")[0],
        accountType: formData.accountType,
        provider: formData.provider,
        licensePlan: formData.licensePlan.trim(),
        monthlyCost: Number(formData.monthlyCost) || 0,
        quotaGB: Number(formData.quotaGB) || 50,
        accountStatus: formData.accountStatus,
        sisterConcern: formData.sisterConcern || defaultCompany,
        employeeId: emp?.id || null,
        employeeName: emp?.name || null,
        employeeStatus: emp?.status || null,
        department: emp?.department || null,
        linkedAssetId: asset?.id || null,
        linkedAssetName: asset
          ? `${asset.name}${asset.serialNumber ? ` (${asset.serialNumber})` : asset.assetTag ? ` (${asset.assetTag})` : ""}`
          : null,
        hostName: formData.hostName.trim() || asset?.hostName || null,
        duoStatus: formData.duoStatus,
        duoMethod: formData.duoMethod,
        duoDevice: formData.duoDevice.trim(),
        duoLastSync: formData.duoLastSync,
        hardwareTokenType: formData.hardwareTokenType,
        hardwareTokenSerial: formData.hardwareTokenSerial.trim(),
        cynetStatus: formData.cynetStatus,
        cynetPolicy: formData.cynetPolicy.trim(),
        cynetLastCheck: formData.cynetLastCheck,
        vpnStatus: formData.vpnStatus,
        vpnClient: formData.vpnClient.trim() || "FortiClient SSO VPN",
        vpnProfile: formData.vpnProfile.trim(),
        notes: formData.notes.trim(),
        updatedAt: serverTimestamp(),
      };

      if (editingAccount) {
        await updateDoc(doc(db, "email_accounts", editingAccount.id), payload);
        setBanner({ type: "success", text: `Updated ${payload.email}` });
      } else {
        await addDoc(collection(db, "email_accounts"), {
          ...payload,
          createdAt: serverTimestamp(),
          createdBy: user?.email || "Admin",
        });
        setBanner({ type: "success", text: `Added ${payload.email} to inventory.` });
      }

      setIsFormOpen(false);
    } catch (err: any) {
      setBanner({ type: "error", text: err?.message || "Failed to save account." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleAutoLinkStaffAndAssets = async () => {
    setIsAutoLinking(true);
    setBanner(null);
    try {
      const empByEmail = new Map(
        employees
          .filter((e) => e.email)
          .map((e) => [e.email.toLowerCase().trim(), e])
      );
      const batch = writeBatch(db);
      let linkedCount = 0;

      accounts.forEach((acc) => {
        const key = (acc.email || "").toLowerCase().trim();
        const emp =
          (acc.employeeId && employees.find((e) => e.id === acc.employeeId)) ||
          empByEmail.get(key);
        if (!emp) return;

        const empAsset = getAssetsForEmployee(emp, assets)[0] || null;

        const needsUpdate =
          acc.employeeId !== emp.id ||
          acc.employeeStatus !== emp.status ||
          (empAsset && acc.linkedAssetId !== empAsset.id);

        if (needsUpdate) {
          batch.update(doc(db, "email_accounts", acc.id), {
            employeeId: emp.id,
            employeeName: emp.name,
            employeeStatus: emp.status,
            department: emp.department || null,
            sisterConcern: emp.sisterConcern || acc.sisterConcern || defaultCompany,
            linkedAssetId: empAsset?.id || acc.linkedAssetId || null,
            linkedAssetName: empAsset
              ? formatAssetLabel(empAsset)
              : acc.linkedAssetName || null,
            hostName: empAsset?.hostName || acc.hostName || null,
            updatedAt: serverTimestamp(),
          });
          linkedCount++;
        }
      });

      if (linkedCount > 0) {
        await batch.commit();
        setBanner({
          type: "success",
          text: `Auto-linked ${linkedCount} email accounts with matching Employees & Hardware Assets.`,
        });
      } else {
        setBanner({
          type: "success",
          text: "All matching email accounts are already synchronized with Employees & Hardware Assets.",
        });
      }
    } catch (err: any) {
      setBanner({ type: "error", text: err?.message || "Auto-link failed." });
    } finally {
      setIsAutoLinking(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingAccount) return;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(db, "email_accounts", deletingAccount.id));
      setDeletingAccount(null);
      setBanner({ type: "success", text: `Removed ${deletingAccount.email}` });
    } catch (err: any) {
      setBanner({ type: "error", text: err?.message || "Delete failed." });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "Email",
      "Display Name",
      "Type",
      "Provider",
      "Plan",
      "Monthly Cost",
      "Status",
      "Assigned Staff",
      "Staff Status",
      "Linked Hardware",
      "Duo MFA Status",
      "Duo Method",
      "Duo Device",
      "Hardware Token Type",
      "Hardware Token Serial",
      "Cynet Security",
      "Cynet Policy",
      "FortiClient VPN Status",
      "VPN Client",
      "VPN Profile",
      "Sister Concern",
    ];
    const rows = filteredAccounts.map((a) => [
      a.email,
      a.displayName || "",
      a.accountType,
      a.provider,
      a.licensePlan || "",
      a.monthlyCost ?? 0,
      a.accountStatus,
      a.resolvedEmployeeName || "Unassigned",
      a.resolvedEmployeeStatus || "N/A",
      a.resolvedAssetLabel || "None",
      a.duoStatus,
      a.duoMethod || "",
      a.duoDevice || "",
      a.hardwareTokenType || "None",
      a.hardwareTokenSerial || "",
      a.cynetStatus,
      a.cynetPolicy || "",
      a.vpnStatus || "Not Enrolled",
      a.vpnClient || "FortiClient SSO VPN",
      a.vpnProfile || "",
      a.sisterConcern || defaultCompany,
    ]);

    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `Mainetti_Email_Duo_Cynet_VPN_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="sticky-page-header flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Email &amp; Security Inventory
          </h2>
          <p className="text-xs sm:text-sm font-medium mt-1">
            Corporate mailboxes, Cisco Duo MFA, YubiKey tokens, Cynet Security, and FortiClient SSO VPN enrollment.
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center justify-start xl:justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={handleAutoLinkStaffAndAssets}
            disabled={isAutoLinking}
            title="Auto-Link Staff & Assets"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl text-xs font-semibold transition-all backdrop-blur-sm whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={isAutoLinking ? "animate-spin" : ""} />
            <span>{isAutoLinking ? "Linking..." : "Auto-Link"}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsBulkOpen(true)}
            title="Import / Merge CSV"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl text-xs font-semibold transition-all backdrop-blur-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet size={14} />
            <span>Import CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            title="Export CSV"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl text-xs font-semibold transition-all backdrop-blur-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-black/20 active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus size={15} />
            <span>Add Email</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={cn(
            "p-3.5 rounded-2xl border flex items-center justify-between text-xs font-bold",
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          )}
        >
          <div className="flex items-center gap-2">
            {banner.type === "success" ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            <span>{banner.text}</span>
          </div>
          <button onClick={() => setBanner(null)} className="text-current opacity-70 hover:opacity-100 cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <Card className="p-5 border-none shadow-sm bg-white rounded-3xl space-y-2">
          <div className="flex items-center justify-between">
            <div className="p-2.5 bg-mainetti-50 text-mainetti-800 rounded-2xl">
              <MailCheck size={20} />
            </div>
            <span className="text-[10px] font-black text-gray-500 bg-gray-100 px-2 py-0.5 rounded-xl">
              {formatCurrency(metrics.monthlySpend)} / mo
            </span>
          </div>
          <p className="text-[11px] font-black uppercase tracking-widest text-gray-400 pt-1">
            Email Accounts
          </p>
          <p className="text-3xl font-black text-gray-900">{metrics.total}</p>
        </Card>

        <Card className="p-5 border-none shadow-sm bg-white rounded-3xl space-y-2">
          <div className="flex items-center justify-between">
            <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-2xl">
              <SmartphoneNfc size={20} />
            </div>
            <span
              className={cn(
                "text-[10px] font-black px-2 py-0.5 rounded-xl",
                metrics.duoPct === 100
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-700"
              )}
            >
              {metrics.duoPct}% MFA
            </span>
          </div>
          <p className="text-[11px] font-black uppercase tracking-widest text-gray-400 pt-1">
            Duo Enrolled
          </p>
          <p className="text-3xl font-black text-gray-900">
            {metrics.duoEnrolled}{" "}
            <span className="text-xs font-bold text-gray-400">/ {metrics.activeUserCount}</span>
          </p>
        </Card>

        <Card className="p-5 border-none shadow-sm bg-white rounded-3xl space-y-2">
          <div className="flex items-center justify-between">
            <div className="p-2.5 bg-sky-50 text-sky-600 rounded-2xl">
              <GlobeLock size={20} />
            </div>
            <span className="text-[10px] font-black text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-xl">
              {metrics.hardwareTokenCount} HW Tokens
            </span>
          </div>
          <p className="text-[11px] font-black uppercase tracking-widest text-gray-400 pt-1">
            FortiClient VPN
          </p>
          <p className="text-3xl font-black text-gray-900">{metrics.vpnEnrolledCount}</p>
        </Card>

        <Card className="p-5 border-none shadow-sm bg-white rounded-3xl space-y-2">
          <div className="flex items-center justify-between">
            <div className="p-2.5 bg-purple-50 text-purple-600 rounded-2xl">
              <ShieldCheck size={20} />
            </div>
            <span
              className={cn(
                "text-[10px] font-black px-2 py-0.5 rounded-xl",
                metrics.cynetPct === 100
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-purple-50 text-purple-700"
              )}
            >
              {metrics.cynetPct}% Covered
            </span>
          </div>
          <p className="text-[11px] font-black uppercase tracking-widest text-gray-400 pt-1">
            Cynet Security
          </p>
          <p className="text-3xl font-black text-gray-900">
            {metrics.cynetProtected}{" "}
            <span className="text-xs font-bold text-gray-400">/ {metrics.activeUserCount}</span>
          </p>
        </Card>

        <Card className="p-5 border-none shadow-sm bg-white rounded-3xl space-y-2">
          <div className="flex items-center justify-between">
            <div
              className={cn(
                "p-2.5 rounded-2xl",
                metrics.missingDuoCount + metrics.missingCynetCount + metrics.offboardedCount > 0
                  ? "bg-rose-50 text-rose-600"
                  : "bg-emerald-50 text-emerald-600"
              )}
            >
              <ShieldAlert size={20} />
            </div>
            <span className="text-[10px] font-black text-rose-700 bg-rose-50 px-2 py-0.5 rounded-xl">
              {metrics.offboardedCount} Offboarded
            </span>
          </div>
          <p className="text-[11px] font-black uppercase tracking-widest text-gray-400 pt-1">
            Gap Alerts
          </p>
          <p className="text-3xl font-black text-gray-900">
            {metrics.missingDuoCount + metrics.missingCynetCount + metrics.offboardedCount}
          </p>
        </Card>
      </div>

      {/* Filters & Search Bar */}
      <Card className="p-5 border-none shadow-sm bg-white rounded-3xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Tabs */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: "all", label: `All (${scopedAccounts.length})` },
              { id: "vpn_enrolled", label: `VPN Enrolled (${metrics.vpnEnrolledCount})` },
              { id: "hardware_tokens", label: `YubiKey / HW Tokens (${metrics.hardwareTokenCount})` },
              { id: "missing_duo", label: `Missing Duo (${metrics.missingDuoCount})` },
              { id: "missing_cynet", label: `Missing Cynet (${metrics.missingCynetCount})` },
              { id: "offboarded", label: `Offboarded Waste (${metrics.offboardedCount})` },
              {
                id: "shared",
                label: `Shared / Service (${scopedAccounts.filter((a) => a.accountType !== "User Mailbox").length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as FilterTab)}
                className={cn(
                  "px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer",
                  activeTab === tab.id
                    ? "bg-mainetti-800 text-white shadow-sm"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <div className="relative flex-1 sm:w-72">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search email, VPN profile, YubiKey S/N..."
                className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-2xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800 focus:bg-white"
              />
            </div>

            <div className="hidden sm:flex items-center gap-1.5 px-3 py-2 bg-gray-50 border border-gray-200 rounded-2xl">
              <Building2 size={14} className="text-mainetti-800" />
              <select
                value={activeSisterConcern}
                onChange={(e) => setActiveSisterConcern(e.target.value)}
                className="bg-transparent text-xs font-bold text-gray-800 outline-none cursor-pointer max-w-[160px]"
              >
                <option value="All">All Companies</option>
                {(settings.sisterConcerns || []).map((sc) => (
                  <option key={sc.id} value={sc.name}>
                    {sc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center text-gray-400 gap-2">
            <Loader2 size={28} className="animate-spin text-mainetti-800" />
            <p className="text-xs font-bold">Loading email, Duo, Cynet &amp; VPN accounts...</p>
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div className="py-16 text-center border-2 border-dashed border-gray-100 rounded-3xl space-y-3">
            <MailCheck size={40} className="mx-auto text-gray-300" />
            <div>
              <p className="text-sm font-black text-gray-800">No Matching Email / VPN Accounts</p>
              <p className="text-xs text-gray-500 mt-1">
                Click &quot;Add Email&quot; or &quot;Import / Merge CSV&quot; to bring your email users, FortiClient SSO VPN, and hardware tokens here.
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs">
                <tr className="border-b border-gray-100 text-[11px] font-black uppercase tracking-wider text-gray-400">
                  <th className="py-3.5 px-3">Email Identity</th>
                  <th className="py-3.5 px-3">Employee &amp; Device</th>
                  <th className="py-3.5 px-3">Duo MFA &amp; Hardware Token</th>
                  <th className="py-3.5 px-3">FortiClient SSO VPN</th>
                  <th className="py-3.5 px-3">Cynet Security</th>
                  <th className="py-3.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-xs">
                {paginatedAccounts.map((acc) => (
                  <tr
                    key={acc.id}
                    className={cn(
                      "hover:bg-gray-50/70 transition-colors",
                      acc.isOffboardedWaste && "bg-rose-50/40"
                    )}
                  >
                    <td className="py-3.5 px-3">
                      <div className="font-bold text-gray-900 font-mono">{acc.email}</div>
                      <div className="text-[11px] text-gray-500 font-medium flex items-center gap-1.5 mt-0.5">
                        <span>{acc.displayName || "—"}</span>
                        <span>•</span>
                        <span className="px-1.5 py-0.5 bg-gray-100 rounded text-[10px] font-bold text-gray-600">
                          {acc.provider}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-gray-800">
                        <Users size={13} className="text-gray-400 shrink-0" />
                        <span>{acc.resolvedEmployeeName || "Unassigned"}</span>
                        {acc.isOffboardedWaste && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-rose-100 text-rose-700 rounded text-[10px] font-black">
                            <UserX size={10} /> Staff {acc.resolvedEmployeeStatus}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
                        <Laptop size={12} className="text-gray-400 shrink-0" />
                        <span className="truncate max-w-[180px]">
                          {acc.resolvedAssetLabel || "No linked hardware"}
                        </span>
                      </div>
                      {acc.resolvedHostName && (
                        <div className="flex items-center gap-1.5 text-[10px] text-emerald-700 font-mono font-semibold">
                          <Server size={11} className="text-emerald-600 shrink-0" />
                          <span>Host: {acc.resolvedHostName}</span>
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-3 space-y-1">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl text-[11px] font-black",
                          acc.duoStatus === "Enrolled"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : acc.duoStatus === "Bypass" || acc.duoStatus === "Pending"
                            ? "bg-amber-50 text-amber-700 border border-amber-200"
                            : "bg-rose-50 text-rose-700 border border-rose-200"
                        )}
                      >
                        {acc.duoStatus === "Enrolled" ? (
                          <CheckCircle2 size={11} />
                        ) : (
                          <XCircle size={11} />
                        )}
                        {acc.duoStatus}
                      </span>
                      <div className="text-[11px] text-gray-500 truncate max-w-[190px]">
                        {acc.duoMethod || "—"}
                        {acc.duoDevice ? ` • ${acc.duoDevice}` : ""}
                      </div>
                      {acc.hasHardwareToken && (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-[10px] font-black">
                          <KeyRound size={10} />
                          <span>
                            {acc.hardwareTokenType}
                            {acc.hardwareTokenSerial ? `: ${acc.hardwareTokenSerial}` : ""}
                          </span>
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-3">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-black",
                          acc.vpnStatus === "Enrolled"
                            ? "bg-sky-50 text-sky-700 border border-sky-200"
                            : acc.vpnStatus === "Pending"
                            ? "bg-amber-50 text-amber-700 border border-amber-200"
                            : acc.vpnStatus === "Revoked"
                            ? "bg-rose-50 text-rose-700 border border-rose-200"
                            : "bg-gray-100 text-gray-600 border border-gray-200"
                        )}
                      >
                        <GlobeLock size={11} />
                        {acc.vpnStatus}
                      </span>
                      <div className="text-[11px] text-gray-500 mt-1 truncate max-w-[170px]">
                        {acc.vpnStatus === "Enrolled"
                          ? acc.vpnProfile || acc.vpnClient
                          : "No active tunnel"}
                      </div>
                    </td>

                    <td className="py-3.5 px-3">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-black",
                          acc.cynetStatus === "Protected"
                            ? "bg-purple-50 text-purple-700 border border-purple-200"
                            : acc.cynetStatus === "Pending" || acc.cynetStatus === "Outdated"
                            ? "bg-amber-50 text-amber-700 border border-amber-200"
                            : "bg-rose-50 text-rose-700 border border-rose-200"
                        )}
                      >
                        <Lock size={11} />
                        {acc.cynetStatus}
                      </span>
                      <div className="text-[11px] text-gray-500 mt-1 truncate max-w-[160px]">
                        {acc.cynetPolicy || "No policy assigned"}
                      </div>
                    </td>

                    <td className="py-3.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => openEditModal(acc)}
                          className="p-2 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl transition-colors cursor-pointer"
                          title="Edit Account"
                        >
                          <Edit size={15} />
                        </button>
                        <button
                          onClick={() => setDeletingAccount(acc)}
                          className="p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-colors cursor-pointer"
                          title="Delete Account"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {!loading && (
        <TablePagination
          totalItems={filteredAccounts.length}
          pageSize={emailPageSize}
          currentPage={emailPage}
          onPageChange={setEmailPage}
          onPageSizeChange={setEmailPageSize}
          itemLabel="accounts"
        />
      )}

      {/* Add / Edit Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={editingAccount ? "Edit Email, VPN & Security Profile" : "Add Email, VPN & Security Account"}
        maxWidth="2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {/* Basic Email Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1.5">
                Corporate Email Address *
              </label>
              <input
                type="email"
                required
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="user@mainetti.com"
                className="w-full h-[38px] px-3 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1.5">Display Name</label>
              <input
                type="text"
                value={formData.displayName}
                onChange={(e) => setFormData({ ...formData, displayName: e.target.value })}
                placeholder="e.g. Md. Karim Ahmed"
                className="w-full h-[38px] px-3 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-bold text-gray-700">
                  Assigned Employee
                </label>
                {assignedEmployeeIds.size > 0 && (
                  <span className="text-[10px] font-semibold text-gray-400">
                    {availableEmployees.length} available · {assignedEmployeeIds.size} assigned
                  </span>
                )}
              </div>
              <select
                value={formData.employeeId}
                onChange={(e) => handleEmployeeSelect(e.target.value)}
                className="w-full h-[38px] px-3 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
              >
                <option value="">-- Unassigned / Shared --</option>
                {availableEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.department || "Staff"}) — {emp.status}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-bold text-gray-700">
                  Linked Endpoint Hardware
                </label>
                {selectedEmployeeAssets.length > 0 ? (
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md">
                    Auto-linked from Assets ({selectedEmployeeAssets.length})
                  </span>
                ) : formData.employeeId ? (
                  <span className="text-[10px] font-semibold text-gray-400">
                    No asset assigned to staff yet
                  </span>
                ) : null}
              </div>
              <select
                value={formData.linkedAssetId}
                onChange={(e) => {
                  const assetId = e.target.value;
                  const selAsset = assets.find((a) => a.id === assetId);
                  setFormData({
                    ...formData,
                    linkedAssetId: assetId,
                    hostName: selAsset?.hostName || formData.hostName,
                  });
                }}
                className={cn(
                  "w-full h-[38px] px-3 border rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800",
                  selectedEmployeeAssets.some((a) => a.id === formData.linkedAssetId)
                    ? "bg-emerald-50/50 border-emerald-300 text-emerald-950 font-semibold"
                    : "bg-gray-50 border-gray-200"
                )}
              >
                <option value="">
                  {selectedEmployeeAssets.length > 0
                    ? "-- Auto-detect from Employee Assets --"
                    : "-- None Selected --"}
                </option>
                {selectedEmployeeAssets.length > 0 && (
                  <optgroup label="Assigned to This Employee (From Assets)">
                    {selectedEmployeeAssets.map((a) => (
                      <option key={a.id} value={a.id}>
                        ✓ {formatAssetLabel(a)}
                      </option>
                    ))}
                  </optgroup>
                )}
                {otherHardwareAssets.length > 0 && (
                  <optgroup
                    label={
                      selectedEmployeeAssets.length > 0
                        ? "Other Hardware (Optional Override)"
                        : "All Hardware Assets"
                    }
                  >
                    {otherHardwareAssets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {formatAssetLabel(a)}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1.5">Host / Computer Name</label>
              <input
                type="text"
                placeholder="e.g. PC-DHAKA-01 or Laptop-IT"
                value={formData.hostName}
                onChange={(e) => setFormData({ ...formData, hostName: e.target.value })}
                className="w-full h-[38px] px-3 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1.5">Account Type</label>
              <select
                value={formData.accountType}
                onChange={(e) => setFormData({ ...formData, accountType: e.target.value })}
                className="w-full h-[38px] px-3 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
              >
                <option value="User Mailbox">User Mailbox</option>
                <option value="Shared Mailbox">Shared Mailbox</option>
                <option value="Group / Alias">Group / Alias</option>
                <option value="Service Account">Service Account</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1.5">Mail Provider</label>
              <select
                value={formData.provider}
                onChange={(e) => setFormData({ ...formData, provider: e.target.value })}
                className="w-full h-[38px] px-3 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
              >
                <option value="Microsoft 365">Microsoft 365</option>
                <option value="Google Workspace">Google Workspace</option>
                <option value="Zimbra / cPanel">Zimbra / cPanel</option>
                <option value="Exchange On-Prem">Exchange On-Prem</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1.5">License Plan</label>
              <input
                type="text"
                value={formData.licensePlan}
                onChange={(e) => setFormData({ ...formData, licensePlan: e.target.value })}
                className="w-full h-[38px] px-3 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">Monthly Cost</label>
                <input
                  type="number"
                  step="0.01"
                  value={formData.monthlyCost}
                  onChange={(e) => setFormData({ ...formData, monthlyCost: e.target.value })}
                  className="w-full h-[38px] px-3 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">Status</label>
                <select
                  value={formData.accountStatus}
                  onChange={(e) => setFormData({ ...formData, accountStatus: e.target.value })}
                  className="w-full h-[38px] px-3 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
                >
                  <option value="Active">Active</option>
                  <option value="Suspended">Suspended</option>
                  <option value="Archive">Archive</option>
                </select>
              </div>
            </div>
          </div>

          {/* Duo Authenticator & Hardware Token Block */}
          <div className="p-4 bg-emerald-50/50 border border-emerald-200 rounded-2xl space-y-3.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
              <SmartphoneNfc size={15} />
              Cisco Duo MFA &amp; YubiKey / Hardware Token
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-gray-700 mb-1.5 truncate">
                  Duo Status
                </label>
                <select
                  value={formData.duoStatus}
                  onChange={(e) => setFormData({ ...formData, duoStatus: e.target.value })}
                  className="w-full h-[38px] px-3 bg-white border border-emerald-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400"
                >
                  <option value="Enrolled">Enrolled</option>
                  <option value="Pending">Pending</option>
                  <option value="Bypass">Bypass</option>
                  <option value="Not Enrolled">Not Enrolled</option>
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-gray-700 mb-1.5 truncate">
                  Auth Method
                </label>
                <select
                  value={formData.duoMethod}
                  onChange={(e) => setFormData({ ...formData, duoMethod: e.target.value })}
                  className="w-full h-[38px] px-3 bg-white border border-emerald-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400"
                >
                  <option value="Duo Push App">Duo Push App</option>
                  <option value="YubiKey Hardware Key">YubiKey Hardware Key</option>
                  <option value="Cisco Duo Hardware Token">Cisco Duo Hardware Token</option>
                  <option value="YubiKey + Duo Push">YubiKey + Duo Push</option>
                  <option value="SMS / Phone">SMS / Phone</option>
                  <option value="Biometric / Passkey">Biometric / Passkey</option>
                  <option value="None">None</option>
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-gray-700 mb-1.5 truncate">
                  Registered Mobile Device
                </label>
                <input
                  type="text"
                  value={formData.duoDevice}
                  onChange={(e) => setFormData({ ...formData, duoDevice: e.target.value })}
                  placeholder="e.g. iPhone 15 / Samsung"
                  className="w-full h-[38px] px-3 bg-white border border-emerald-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-gray-700 mb-1.5 truncate">
                  Hardware Token Type
                </label>
                <select
                  value={formData.hardwareTokenType}
                  onChange={(e) => setFormData({ ...formData, hardwareTokenType: e.target.value })}
                  className="w-full h-[38px] px-3 bg-white border border-emerald-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400"
                >
                  <option value="None">None (App Only)</option>
                  <option value="YubiKey (FIDO2/OTP)">YubiKey (FIDO2 / OTP)</option>
                  <option value="Cisco Duo Hardware Token">Cisco Duo Hardware Token</option>
                  <option value="YubiKey + Duo Token">Both (YubiKey + Duo Token)</option>
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-gray-700 mb-1.5 truncate">
                  Hardware Token Serial / Key ID
                </label>
                <input
                  type="text"
                  value={formData.hardwareTokenSerial}
                  onChange={(e) => setFormData({ ...formData, hardwareTokenSerial: e.target.value })}
                  placeholder="e.g. YK-2489120 or DUO-HT-441"
                  className="w-full h-[38px] px-3 bg-white border border-emerald-200 rounded-xl text-xs font-mono font-medium outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400"
                />
              </div>
            </div>
          </div>

          {/* FortiClient SSO VPN Block */}
          <div className="p-4 bg-sky-50/50 border border-sky-200 rounded-2xl space-y-3.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-sky-800 flex items-center gap-1.5">
              <GlobeLock size={15} />
              FortiClient SSO VPN Enrollment
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-gray-700 mb-1.5 truncate">
                  VPN Status
                </label>
                <select
                  value={formData.vpnStatus}
                  onChange={(e) => setFormData({ ...formData, vpnStatus: e.target.value })}
                  className="w-full h-[38px] px-3 bg-white border border-sky-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-400"
                >
                  <option value="Enrolled">Enrolled</option>
                  <option value="Pending">Pending</option>
                  <option value="Revoked">Revoked</option>
                  <option value="Not Enrolled">Not Enrolled</option>
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-gray-700 mb-1.5 truncate">
                  VPN Client
                </label>
                <input
                  type="text"
                  value={formData.vpnClient}
                  onChange={(e) => setFormData({ ...formData, vpnClient: e.target.value })}
                  className="w-full h-[38px] px-3 bg-white border border-sky-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-400"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-gray-700 mb-1.5 truncate">
                  VPN Portal / Group Profile
                </label>
                <input
                  type="text"
                  value={formData.vpnProfile}
                  onChange={(e) => setFormData({ ...formData, vpnProfile: e.target.value })}
                  placeholder="e.g. Corporate SSO Tunnel"
                  className="w-full h-[38px] px-3 bg-white border border-sky-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-400"
                />
              </div>
            </div>
          </div>

          {/* Cynet Security Block */}
          <div className="p-4 bg-purple-50/50 border border-purple-200 rounded-2xl space-y-3.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-purple-800 flex items-center gap-1.5">
              <ShieldCheck size={15} />
              Cynet Security Protection
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-gray-700 mb-1.5 truncate">
                  Cynet Status
                </label>
                <select
                  value={formData.cynetStatus}
                  onChange={(e) => setFormData({ ...formData, cynetStatus: e.target.value })}
                  className="w-full h-[38px] px-3 bg-white border border-purple-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-purple-500/30 focus:border-purple-400"
                >
                  <option value="Protected">Protected</option>
                  <option value="Pending">Pending</option>
                  <option value="Outdated">Outdated</option>
                  <option value="Unprotected">Unprotected</option>
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-gray-700 mb-1.5 truncate">
                  Cynet Policy / Tier
                </label>
                <input
                  type="text"
                  value={formData.cynetPolicy}
                  onChange={(e) => setFormData({ ...formData, cynetPolicy: e.target.value })}
                  placeholder="e.g. Corporate Zero-Trust / EDR"
                  className="w-full h-[38px] px-3 bg-white border border-purple-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-purple-500/30 focus:border-purple-400"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold disabled:opacity-50 flex items-center gap-2 cursor-pointer"
            >
              {isSaving && <Loader2 size={14} className="animate-spin" />}
              <span>{editingAccount ? "Save Changes" : "Create Account"}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Bulk CSV / Merge Importer */}
      <EmailSecurityBulkModal
        isOpen={isBulkOpen}
        onClose={() => setIsBulkOpen(false)}
        existingAccounts={accounts}
        employees={employees}
        assets={assets}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deletingAccount}
        onClose={() => setDeletingAccount(null)}
        title="Remove Email Account"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-700 font-medium">
            Remove <strong className="font-mono">{deletingAccount?.email}</strong> from the Email &amp; Security inventory?
          </p>
          <div className="flex justify-end gap-3">
            <button
              onClick={() => setDeletingAccount(null)}
              className="px-4 py-2 bg-gray-100 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirmDelete}
              disabled={isDeleting}
              className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isDeleting ? "Removing..." : "Confirm Remove"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
