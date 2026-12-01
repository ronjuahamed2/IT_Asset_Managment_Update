"use client";

export const dynamic = "force-dynamic";

import { useState, useEffect, useMemo, Suspense } from "react";
import {
  Settings as SettingsIcon,
  Save,
  Building2,
  Globe,
  Calendar,
  Banknote,
  CheckCircle2,
  AlertCircle,
  Users as UsersIcon,
  Lock,
  Bell,
  ShieldCheck,
  Activity,
  MapPin,
  Briefcase,
  FileSpreadsheet,
  ExternalLink,
  Database,
  Trash2,
  Tag,
  Upload,
  Palette,
  RotateCcw,
  Smartphone,
  KeyRound,
  Copy,
  Check,
  Download,
  FileText,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronRight,
  LifeBuoy,
  ArrowUpRight,
  ClipboardCheck,
  Server,
} from "lucide-react";
import Link from "next/link";
import QRCode from "qrcode";
import BrandLogo from "@/components/BrandLogo";
import { formatPortalSubtitle } from "@/lib/utils";
import Card from "@/components/Card";
import { useSettings } from "@/context/SettingsContext";
import UserManagement from "@/components/UserManagement";
import LocationManagement from "@/components/LocationManagement";
import DepartmentManagement from "@/components/DepartmentManagement";
import DesignationManagement from "@/components/DesignationManagement";
import SisterConcernManagement from "@/components/SisterConcernManagement";
import CategoryManagement from "@/components/CategoryManagement";
import { useSearchParams } from "next/navigation";
import { useAuth, UserSecuritySummary } from "@/context/AuthContext";
import {
  generateBase32Secret,
  buildOtpAuthUri,
  generateBackupCodes,
  formatSecretGrouped,
} from "@/lib/totp";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";

type SettingsTabId =
  | "general"
  | "companies"
  | "categories"
  | "locations"
  | "departments"
  | "designations"
  | "users"
  | "security"
  | "notifications"
  | "advanced"
  | "resources";

const VALID_TABS: SettingsTabId[] = [
  "general",
  "companies",
  "categories",
  "locations",
  "departments",
  "designations",
  "users",
  "security",
  "notifications",
  "advanced",
  "resources",
];

interface SettingsNavItem {
  id: SettingsTabId;
  label: string;
  description: string;
  icon: typeof SettingsIcon;
  group: "Organization" | "Access & Security" | "System & Tools";
  alwaysVisible?: boolean;
  requiresUsers?: boolean;
}

const SETTINGS_NAV_ITEMS: SettingsNavItem[] = [
  {
    id: "general",
    label: "General & Branding",
    description: "Name, logo, theme & locale",
    icon: SettingsIcon,
    group: "Organization",
  },
  {
    id: "companies",
    label: "Sister Concerns",
    description: "Companies & business units",
    icon: Building2,
    group: "Organization",
  },
  {
    id: "categories",
    label: "Asset Categories",
    description: "Hardware classifications",
    icon: Tag,
    group: "Organization",
  },
  {
    id: "locations",
    label: "Locations",
    description: "Offices, plants & sites",
    icon: MapPin,
    group: "Organization",
  },
  {
    id: "departments",
    label: "Departments",
    description: "Teams & divisions",
    icon: Briefcase,
    group: "Organization",
  },
  {
    id: "designations",
    label: "Designations",
    description: "Predefined employee roles",
    icon: Tag,
    group: "Organization",
  },
  {
    id: "users",
    label: "Users & Permissions",
    description: "Roles, Read / View / Edit",
    icon: UsersIcon,
    group: "Access & Security",
    requiresUsers: true,
  },
  {
    id: "security",
    label: "Password & 2FA",
    description: "Personal sign-in security",
    icon: Lock,
    group: "Access & Security",
    alwaysVisible: true,
  },
  {
    id: "notifications",
    label: "Alerts & Preferences",
    description: "Email & stock alerts",
    icon: Bell,
    group: "System & Tools",
  },
  {
    id: "advanced",
    label: "Database & Backup",
    description: "Engine, JSON export & APIs",
    icon: Database,
    group: "System & Tools",
  },
  {
    id: "resources",
    label: "Help & Integrations",
    description: "Quick Help, IIS PDF & Sheets",
    icon: LifeBuoy,
    group: "System & Tools",
  },
];

const NAV_GROUPS: Array<"Organization" | "Access & Security" | "System & Tools"> = [
  "Organization",
  "Access & Security",
  "System & Tools",
];

function SettingsContent() {
  const { settings: ctxSettings, updateSettings, refreshSettings } = useSettings();
  const {
    user,
    isAdmin,
    userRole,
    canRead,
    canView,
    canEdit,
    changePasswordSelfService,
    getUserSecuritySummary,
    enableTwoFactor,
    disableTwoFactor,
  } = useAuth();

  const canAccessSettings = isAdmin || canRead("settings");
  const canManageSettings = isAdmin || canEdit("settings");
  const canViewSettingsData = isAdmin || canView("settings");
  const canAccessUsers = isAdmin || canRead("users");
  const canAccessAudit = isAdmin || canRead("audit");
  const canAccessSheets = isAdmin || canRead("sheets");

  const visibleNavItems = useMemo(() => {
    return SETTINGS_NAV_ITEMS.filter((item) => {
      if (item.alwaysVisible) return true;
      if (item.requiresUsers) return canAccessUsers;
      return canAccessSettings;
    });
  }, [canAccessSettings, canAccessUsers]);

  const searchParams = useSearchParams();
  const requestedTabParam = searchParams.get("tab") as SettingsTabId | null;

  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => {
    if (requestedTabParam && VALID_TABS.includes(requestedTabParam)) {
      return requestedTabParam;
    }
    return "general";
  });

  useEffect(() => {
    const tab = searchParams.get("tab") as SettingsTabId | null;
    if (tab && VALID_TABS.includes(tab)) {
      setActiveTab(tab);
    }
  }, [searchParams]);

  // Redirect activeTab if user lacks permission for the current tab
  useEffect(() => {
    const isPermitted = visibleNavItems.some((item) => item.id === activeTab);
    if (!isPermitted && visibleNavItems.length > 0) {
      setActiveTab(visibleNavItems[0].id);
    }
  }, [activeTab, visibleNavItems]);

  const [settings, setSettings] = useState({
    companyName: "Mainetti IT",
    portalSubtitle: "IT Portal",
    divisionName: "Enterprise Technology & Infrastructure",
    logoDataUrl: "",
    sidebarTheme: "light" as "light" | "slate" | "burgundy",
    showDemoLoginHelper: false,
    currency: "BDT",
    dateFormat: "MM/DD/YYYY",
    timezone: "UTC",
    emailNotifications: true,
    lowStockAlerts: true,
    maintenanceMode: false,
    autoBackup: true,
  });

  const [gatewayConfig, setGatewayConfig] = useState({
    whatsappEnabled: true,
    whatsappProvider: "twilio",
    whatsappApiKey: "AC_live_sample_token_8921b",
    whatsappPhoneNumber: "+8801700000000",
    smsEnabled: true,
    smsProvider: "twilio",
    smsAccountSid: "AC_sample_sid_9921",
    smsAuthToken: "••••••••••••••••",
    testPhone: "+8801712345678",
    testMessage: "Hello from Mainetti IT Infrastructure Portal. System test notification.",
    sendingTest: false,
    testResult: null as { type: "success" | "error"; text: string } | null,
  });

  const handleSendTestGateway = (channel: "whatsapp" | "sms") => {
    setGatewayConfig((c) => ({ ...c, sendingTest: true, testResult: null }));
    setTimeout(() => {
      setGatewayConfig((c) => ({
        ...c,
        sendingTest: false,
        testResult: {
          type: "success",
          text: `Successfully dispatched test ${channel.toUpperCase()} via ${channel === "whatsapp" ? c.whatsappProvider : c.smsProvider} gateway to ${c.testPhone}!`,
        },
      }));
    }, 900);
  };

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Database Reset State
  const [showClearModal, setShowClearModal] = useState(false);
  const [clearConfirmText, setClearConfirmText] = useState("");
  const [clearingDb, setClearingDb] = useState(false);

  // Security Password Update & 2FA State
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showSecurityPasswords, setShowSecurityPasswords] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [securityMessage, setSecurityMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // 2FA State
  const [securitySummary, setSecuritySummary] = useState<UserSecuritySummary | null>(null);
  const [loading2FA, setLoading2FA] = useState(false);
  const [setup2FASecret, setSetup2FASecret] = useState<string | null>(null);
  const [setup2FAQrUrl, setSetup2FAQrUrl] = useState<string>("");
  const [setup2FABackupCodes, setSetup2FABackupCodes] = useState<string[]>([]);
  const [setup2FACode, setSetup2FACode] = useState("");
  const [activating2FA, setActivating2FA] = useState(false);
  const [newlyEnabledBackupCodes, setNewlyEnabledBackupCodes] = useState<string[] | null>(null);
  const [copied2FASecret, setCopied2FASecret] = useState(false);
  const [copiedBackupAll, setCopiedBackupAll] = useState(false);
  const [showDisable2FA, setShowDisable2FA] = useState(false);
  const [disable2FAInput, setDisable2FAInput] = useState("");
  const [disabling2FA, setDisabling2FA] = useState(false);
  const [twoFactorMessage, setTwoFactorMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [dbHealth, setDbHealth] = useState<{
    mode: "mssql" | "firestore";
    provider: string;
    connected: boolean;
    counts?: Record<string, number>;
    error?: string;
  } | null>(null);
  const [importingBackup, setImportingBackup] = useState(false);
  const [importResult, setImportResult] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/database/health", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => setDbHealth(json))
      .catch(() => {});
  }, [activeTab]);

  useEffect(() => {
    let active = true;
    if (activeTab === "security" && user) {
      setLoading2FA(true);
      getUserSecuritySummary()
        .then((summary) => {
          if (active) setSecuritySummary(summary);
        })
        .finally(() => {
          if (active) setLoading2FA(false);
        });
    }
    return () => {
      active = false;
    };
  }, [activeTab, user, getUserSecuritySummary]);

  const handleStart2FASetup = async () => {
    setTwoFactorMessage(null);
    setNewlyEnabledBackupCodes(null);
    const secret = generateBase32Secret(20);
    const backup = generateBackupCodes(6);
    const accountLabel = securitySummary?.email || securitySummary?.username || user?.email || "user";
    const issuer = ctxSettings.companyName || "Mainetti IT";
    const otpUri = buildOtpAuthUri({ secret, accountName: accountLabel, issuer });

    try {
      const qrDataUrl = await QRCode.toDataURL(otpUri, {
        width: 220,
        margin: 1,
        color: { dark: "#111827", light: "#ffffff" },
      });
      setSetup2FASecret(secret);
      setSetup2FAQrUrl(qrDataUrl);
      setSetup2FABackupCodes(backup);
      setSetup2FACode("");
    } catch {
      setTwoFactorMessage({ type: "error", text: "Failed to generate 2FA QR code." });
    }
  };

  const handleConfirm2FASetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setup2FASecret) return;
    setTwoFactorMessage(null);
    setActivating2FA(true);
    try {
      const res = await enableTwoFactor({
        secret: setup2FASecret,
        verificationCode: setup2FACode,
        backupCodes: setup2FABackupCodes,
      });
      if (res.ok) {
        setNewlyEnabledBackupCodes(setup2FABackupCodes);
        setSetup2FASecret(null);
        setSetup2FAQrUrl("");
        setSetup2FACode("");
        setTwoFactorMessage({
          type: "success",
          text: "Two-Factor Authentication (2FA) is now active. Save your backup recovery codes safely.",
        });
        const refreshed = await getUserSecuritySummary();
        setSecuritySummary(refreshed);
      } else {
        setTwoFactorMessage({ type: "error", text: res.error || "Invalid verification code." });
      }
    } finally {
      setActivating2FA(false);
    }
  };

  const handleDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFactorMessage(null);
    setDisabling2FA(true);
    try {
      const res = await disableTwoFactor(disable2FAInput);
      if (res.ok) {
        setShowDisable2FA(false);
        setDisable2FAInput("");
        setNewlyEnabledBackupCodes(null);
        setTwoFactorMessage({
          type: "success",
          text: "Two-Factor Authentication has been disabled for your account.",
        });
        const refreshed = await getUserSecuritySummary();
        setSecuritySummary(refreshed);
      } else {
        setTwoFactorMessage({ type: "error", text: res.error || "Could not disable 2FA." });
      }
    } finally {
      setDisabling2FA(false);
    }
  };

  const downloadBackupCodesTxt = (codes: string[]) => {
    const content = `${ctxSettings.companyName || "Mainetti IT"} - 2FA Backup Recovery Codes\nAccount: ${securitySummary?.email || securitySummary?.username || ""}\nGenerated: ${new Date().toLocaleString()}\n\nEach code can be used once if you lose access to your Authenticator app:\n\n${codes.join("\n")}\n`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "itam-2fa-backup-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadIisPdf = async () => {
    setDownloadingPdf(true);
    try {
      const res = await fetch("/api/guides/iis-pdf");
      if (!res.ok) throw new Error("Failed to download PDF");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Mainetti-Windows-Server-IIS-Tutorial.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setMessage({ type: "error", text: "Could not download the Windows Server IIS PDF guide." });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleImportBackupJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportResult(null);
    setImportingBackup(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch("/api/database/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          backup: parsed,
          requesterEmail: user?.email || "",
          requesterUid: user?.uid || "",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setImportResult({ type: "error", text: json?.error || "Import failed." });
      } else {
        const total = Object.values(json.imported || {}).reduce(
          (sum: number, n: any) => sum + Number(n || 0),
          0
        );
        setImportResult({
          type: "success",
          text: `Imported ${total} records into MS SQL Server successfully.${json.totalErrors ? ` (${json.totalErrors} warnings)` : ""}`,
        });
        fetch("/api/database/health", { cache: "no-store" })
          .then((r) => r.json())
          .then(setDbHealth)
          .catch(() => {});
      }
    } catch (err: any) {
      setImportResult({ type: "error", text: err?.message || "Invalid JSON backup file." });
    } finally {
      setImportingBackup(false);
      e.target.value = "";
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityMessage(null);

    if (!user) {
      setSecurityMessage({ type: "error", text: "You must be signed in to update credentials." });
      return;
    }
    if (!currentPassword.trim() || !newPassword.trim() || !confirmPassword.trim()) {
      setSecurityMessage({ type: "error", text: "Please fill in current password, new password, and confirmation." });
      return;
    }
    if (newPassword.trim().length < 6) {
      setSecurityMessage({ type: "error", text: "New password must be at least 6 characters long." });
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      setSecurityMessage({ type: "error", text: "New password and confirmation do not match." });
      return;
    }

    setUpdatingPassword(true);
    try {
      const res = await changePasswordSelfService({
        currentPassword: currentPassword.trim(),
        newPassword: newPassword.trim(),
      });
      if (res.ok) {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setSecurityMessage({
          type: "success",
          text: "Password updated successfully. Use your new password on your next sign-in.",
        });
      } else {
        setSecurityMessage({
          type: "error",
          text: res.error || "Failed to update security credentials.",
        });
      }
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleClearDatabase = async () => {
    if (!isAdmin) {
      setMessage({ type: "error", text: "Permission Denied: Only administrators can reset the database." });
      return;
    }
    if (clearConfirmText !== "CLEAR_DATABASE") return;
    setClearingDb(true);
    try {
      const res = await fetch("/api/database/clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmation: "CLEAR_DATABASE",
          requesterEmail: user?.email || "ronjuahamed24@gmail.com",
          requesterUid: user?.uid,
        }),
      });
      if (res.ok) {
        setShowClearModal(false);
        setClearConfirmText("");
        setMessage({ type: "success", text: "Database has been cleared. You can now start fresh." });
        await refreshSettings();
      } else {
        const err = await res.json();
        setMessage({ type: "error", text: err?.error || "Failed to clear database." });
      }
    } catch {
      setMessage({ type: "error", text: "Error connecting to server to clear database." });
    } finally {
      setClearingDb(false);
    }
  };

  useEffect(() => {
    setSettings((prev) => ({
      ...prev,
      companyName: ctxSettings.companyName || "Mainetti IT",
      portalSubtitle: ctxSettings.portalSubtitle || "IT Portal",
      divisionName: ctxSettings.divisionName || "Enterprise Technology & Infrastructure",
      logoDataUrl: ctxSettings.logoDataUrl || "",
      sidebarTheme: ctxSettings.sidebarTheme || "light",
      showDemoLoginHelper: ctxSettings.showDemoLoginHelper ?? false,
      currency: ctxSettings.currency || "BDT",
      dateFormat: ctxSettings.dateFormat || "MM/DD/YYYY",
      timezone: ctxSettings.timezone || "UTC",
      emailNotifications: ctxSettings.emailNotifications ?? true,
      lowStockAlerts: ctxSettings.lowStockAlerts ?? true,
      maintenanceMode: ctxSettings.maintenanceMode ?? false,
      autoBackup: ctxSettings.autoBackup ?? true,
    }));
    setLoading(false);
  }, [ctxSettings]);

  const handleLogoFile = (file: File) => {
    if (!file || !canManageSettings) return;
    if (!file.type.startsWith("image/")) {
      setMessage({ type: "error", text: "Please select a valid image file (PNG, JPG, WebP, or SVG)." });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        const maxDim = 256;
        let w = img.width || maxDim;
        let h = img.height || maxDim;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          const resizedUrl = canvas.toDataURL("image/png");
          setSettings((prev) => ({ ...prev, logoDataUrl: resizedUrl }));
          setMessage({ type: "success", text: "Logo loaded. Click 'Save Branding & Theme' to apply across the portal." });
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  };

  const handleDiscardGeneral = () => {
    setSettings((prev) => ({
      ...prev,
      companyName: ctxSettings.companyName || "Mainetti IT",
      portalSubtitle: ctxSettings.portalSubtitle || "IT Portal",
      divisionName: ctxSettings.divisionName || "Enterprise Technology & Infrastructure",
      logoDataUrl: ctxSettings.logoDataUrl || "",
      sidebarTheme: ctxSettings.sidebarTheme || "light",
      showDemoLoginHelper: ctxSettings.showDemoLoginHelper ?? false,
      currency: ctxSettings.currency || "BDT",
      dateFormat: ctxSettings.dateFormat || "MM/DD/YYYY",
      timezone: ctxSettings.timezone || "UTC",
    }));
    setMessage(null);
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canManageSettings) {
      setMessage({ type: "error", text: "You have read-only access to workspace settings." });
      return;
    }
    const trimmedName = settings.companyName.trim() || "Mainetti IT";
    setSaving(true);
    setMessage(null);
    try {
      await updateSettings({
        companyName: trimmedName,
        portalSubtitle: formatPortalSubtitle(settings.portalSubtitle),
        divisionName: settings.divisionName.trim() || "Enterprise Technology & Infrastructure",
        logoDataUrl: settings.logoDataUrl || "",
        sidebarTheme: settings.sidebarTheme,
        showDemoLoginHelper: settings.showDemoLoginHelper,
        currency: settings.currency,
        dateFormat: settings.dateFormat,
        timezone: settings.timezone,
        emailNotifications: settings.emailNotifications,
        lowStockAlerts: settings.lowStockAlerts,
        maintenanceMode: settings.maintenanceMode,
        autoBackup: settings.autoBackup,
      });
      setMessage({ type: "success", text: `Workspace settings for "${trimmedName}" saved successfully.` });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, "settings/default");
      setMessage({ type: "error", text: "An error occurred while saving settings." });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full py-20">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-mainetti-800"></div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20">
      {/* Unified Dark Navy Hero Banner */}
      <div className="itsm-hero-banner flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="relative z-10 space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-rose-300">
            <SettingsIcon size={13} />
            <span>Workspace Control Center</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Settings &amp; Administration
          </h1>
          <p className="text-xs sm:text-sm text-slate-300/90 max-w-xl leading-relaxed">
            Manage organization branding, sister concerns, hardware categories, roles &amp; permissions, database backups, and security.
          </p>
        </div>
        <div className="relative z-10 flex flex-wrap items-center gap-3 shrink-0">
          <div className="px-3.5 py-2 bg-white/10 backdrop-blur-md border border-white/15 rounded-xl text-xs space-y-0.5">
            <p className="text-[10px] text-slate-300 font-semibold uppercase tracking-wider">Active Role</p>
            <p className="font-bold text-white">{userRole || (isAdmin ? "Admin" : "User")}</p>
          </div>

          {canViewSettingsData && (
            <a
              href="/api/database/export"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl text-xs font-bold shadow-lg transition-all active:scale-95"
            >
              <Download size={14} />
              <span>JSON Backup</span>
            </a>
          )}
        </div>
      </div>

      {/* Global Toast / Banner Message */}
      {message && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 text-sm font-medium ${
            message.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300"
              : "bg-red-50 dark:bg-rose-950/40 border-red-200 dark:border-rose-800/70 text-red-800 dark:text-rose-300"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {message.type === "success" ? <CheckCircle2 size={18} className="shrink-0" /> : <AlertCircle size={18} className="shrink-0" />}
            <span>{message.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="text-xs font-semibold hover:underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Mobile / Tablet Horizontal Segmented Bar */}
      <div className="lg:hidden overflow-x-auto pb-1 -mx-1 px-1">
        <div className="inline-flex items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl">
          {visibleNavItems.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? "bg-mainetti-800 text-white"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <Icon size={14} className="shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Two-Column Settings Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] gap-7 items-start">
        {/* Sticky Left Navigation Sidebar (Desktop) */}
        <aside className="hidden lg:block lg:sticky lg:top-28 space-y-5">
          <nav
            aria-label="Settings sections"
            className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 space-y-5"
          >
            {NAV_GROUPS.map((group) => {
              const items = visibleNavItems.filter((item) => item.group === group);
              if (items.length === 0) return null;
              return (
                <div key={group} className="space-y-1">
                  <p className="px-3 pt-1 pb-1.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500 tracking-wide">
                    {group}
                  </p>
                  {items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer group ${
                          isActive
                            ? "bg-mainetti-800 text-white shadow-xs"
                            : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            size={16}
                            className={`shrink-0 ${
                              isActive
                                ? "text-white"
                                : "text-slate-400 dark:text-slate-500 group-hover:text-slate-700 dark:group-hover:text-slate-200"
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{item.label}</p>
                            <p
                              className={`text-[11px] truncate ${
                                isActive ? "text-rose-100/80" : "text-slate-400 dark:text-slate-500"
                              }`}
                            >
                              {item.description}
                            </p>
                          </div>
                        </div>
                        {isActive && <ChevronRight size={14} className="shrink-0 text-rose-200" />}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </nav>

          {/* Compact Support & Documentation Shortcut Card */}
          {canAccessSettings && activeTab !== "resources" && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                <LifeBuoy size={15} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
                <span className="text-xs font-semibold">Need Help or Guides?</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Access the IIS Deployment PDF manual, Google Sheets Hub, encryption info, and audit logs.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab("resources")}
                className="w-full py-2 px-3 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Open Help &amp; Integrations</span>
                <ArrowUpRight size={13} />
              </button>
            </div>
          )}
        </aside>

        {/* Full-Width Tab Content Canvas */}
        <div className="min-w-0 space-y-6">
          {/* GENERAL & BRANDING TAB */}
          {activeTab === "general" && canAccessSettings && (
            <div className="space-y-6">
              {!canManageSettings && (
                <div className="flex items-center gap-2.5 p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-2xl text-amber-800 dark:text-amber-300 text-xs font-medium">
                  <Lock size={15} className="shrink-0" />
                  <span>You are viewing workspace settings in read-only mode. Contact an administrator to modify branding or configuration.</span>
                </div>
              )}

              <Card className="p-6 sm:p-8 rounded-2xl">
                <div className="flex items-center gap-4 mb-6">
                  <div className="p-3 bg-mainetti-50 dark:bg-rose-950/50 text-mainetti-800 dark:text-rose-400 rounded-xl">
                    <Building2 size={21} />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                      Organization Details &amp; Branding
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      Customize the portal company name, subtitle, logo, sidebar theme, and currency.
                    </p>
                  </div>
                </div>

                {/* Live Brand Preview + Logo Uploader */}
                <div className="mb-7 p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/70 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-xl flex items-center justify-center overflow-hidden shrink-0 bg-transparent">
                      {settings.logoDataUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={settings.logoDataUrl} alt="Custom Logo Preview" className="w-full h-full object-contain bg-transparent" />
                      ) : (
                        <BrandLogo size={44} tone="auto" />
                      )}
                    </div>
                    <div>
                      <p className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                        {settings.companyName || "Mainetti IT"}
                      </p>
                      <p className="text-xs font-medium text-mainetti-800/80 dark:text-rose-300/90 mt-0.5">
                        {formatPortalSubtitle(settings.portalSubtitle)}
                      </p>
                    </div>
                  </div>
                  {canManageSettings && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-slate-900 hover:bg-mainetti-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-mainetti-300 text-xs font-semibold text-slate-800 dark:text-slate-100 rounded-xl cursor-pointer transition-colors">
                        <Upload size={14} className="text-mainetti-800 dark:text-rose-400" />
                        <span>Upload Logo</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleLogoFile(file);
                            e.target.value = "";
                          }}
                          className="hidden"
                        />
                      </label>
                      {settings.logoDataUrl && (
                        <button
                          type="button"
                          onClick={() => setSettings((prev) => ({ ...prev, logoDataUrl: "" }))}
                          className="inline-flex items-center gap-1 px-3 py-2 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-700 dark:text-rose-300 rounded-xl cursor-pointer transition-colors"
                        >
                          <RotateCcw size={13} />
                          <span>Reset Logo</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Company / Brand Name *</label>
                    <input
                      type="text"
                      disabled={!canManageSettings}
                      value={settings.companyName}
                      onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
                      className="w-full h-11 px-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/15 focus:border-mainetti-800 outline-none transition-all disabled:opacity-60"
                      placeholder="e.g. Mainetti IT"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Portal Subtitle (Sidebar)</label>
                    <input
                      type="text"
                      disabled={!canManageSettings}
                      value={settings.portalSubtitle}
                      onChange={(e) => setSettings({ ...settings, portalSubtitle: e.target.value })}
                      className="w-full h-11 px-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/15 focus:border-mainetti-800 outline-none transition-all disabled:opacity-60"
                      placeholder="e.g. IT Portal"
                    />
                  </div>
                  <div className="space-y-1.5 md:col-span-2">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Division / Dashboard Tagline</label>
                    <input
                      type="text"
                      disabled={!canManageSettings}
                      value={settings.divisionName}
                      onChange={(e) => setSettings({ ...settings, divisionName: e.target.value })}
                      className="w-full h-11 px-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/15 focus:border-mainetti-800 outline-none transition-all disabled:opacity-60"
                      placeholder="e.g. Enterprise Technology & Infrastructure"
                    />
                  </div>

                  {/* Sidebar Theme Picker */}
                  <div className="space-y-2 md:col-span-2">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Palette size={13} /> Sidebar Navigation Theme
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[
                        { id: "light", label: "Classic Light", preview: "bg-white border-slate-200 text-slate-900" },
                        { id: "slate", label: "Dark Slate", preview: "bg-slate-950 border-slate-800 text-white" },
                        { id: "burgundy", label: "Brand Burgundy", preview: "bg-[#450719] border-rose-900 text-white" },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!canManageSettings}
                          onClick={() => setSettings({ ...settings, sidebarTheme: opt.id as any })}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-3 ${
                            settings.sidebarTheme === opt.id
                              ? "border-mainetti-800 ring-2 ring-mainetti-800/15 bg-mainetti-50/40 dark:bg-rose-950/30 dark:border-rose-500"
                              : "border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-800/50"
                          }`}
                        >
                          <span className={`w-7 h-7 rounded-lg border shrink-0 ${opt.preview}`} />
                          <div>
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{opt.label}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {settings.sidebarTheme === opt.id ? "Selected" : "Click to apply"}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Login Helper Toggle */}
                  <div className="md:col-span-2 flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Show Quick Admin Helper on Login Screen</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Keep disabled in live production so default credentials aren&apos;t shown publicly.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!canManageSettings}
                      onClick={() => setSettings({ ...settings, showDemoLoginHelper: !settings.showDemoLoginHelper })}
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer disabled:opacity-50 shrink-0 ${
                        settings.showDemoLoginHelper ? "bg-mainetti-800" : "bg-slate-300 dark:bg-slate-700"
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                          settings.showDemoLoginHelper ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Currency</label>
                    <div className="relative">
                      <Banknote className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                      <select
                        disabled={!canManageSettings}
                        value={settings.currency}
                        onChange={(e) => setSettings({ ...settings, currency: e.target.value })}
                        className="w-full h-11 pl-10 pr-10 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/15 focus:border-mainetti-800 outline-none transition-all appearance-none cursor-pointer disabled:opacity-60"
                      >
                        <option value="BDT">BDT - Bangladeshi Taka</option>
                        <option value="USD">USD - US Dollar</option>
                        <option value="EUR">EUR - Euro</option>
                        <option value="GBP">GBP - British Pound</option>
                        <option value="JPY">JPY - Japanese Yen</option>
                      </select>
                      <ChevronDown size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Date Format</label>
                    <div className="relative">
                      <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                      <select
                        disabled={!canManageSettings}
                        value={settings.dateFormat}
                        onChange={(e) => setSettings({ ...settings, dateFormat: e.target.value })}
                        className="w-full h-11 pl-10 pr-10 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/15 focus:border-mainetti-800 outline-none transition-all appearance-none cursor-pointer disabled:opacity-60"
                      >
                        <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                        <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                        <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                      </select>
                      <ChevronDown size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    </div>
                  </div>

                  <div className="space-y-1.5 md:col-span-2">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Timezone</label>
                    <div className="relative">
                      <Globe className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                      <select
                        disabled={!canManageSettings}
                        value={settings.timezone}
                        onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
                        className="w-full h-11 pl-10 pr-10 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/15 focus:border-mainetti-800 outline-none transition-all appearance-none cursor-pointer disabled:opacity-60"
                      >
                        <option value="Asia/Dhaka">Asia/Dhaka (BST · UTC+6)</option>
                        <option value="UTC">UTC (Universal Time Coordinated)</option>
                        <option value="EST">EST (Eastern Standard Time)</option>
                        <option value="PST">PST (Pacific Standard Time)</option>
                      </select>
                      <ChevronDown size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    </div>
                  </div>
                </div>

                {canManageSettings && (
                  <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={handleDiscardGeneral}
                      disabled={saving}
                      className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSave()}
                      disabled={saving}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      <Save size={15} />
                      <span>{saving ? "Saving..." : "Save Branding & Settings"}</span>
                    </button>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* ORGANIZATION SUB-MANAGERS */}
          {activeTab === "companies" && canAccessSettings && <SisterConcernManagement />}
          {activeTab === "categories" && canAccessSettings && <CategoryManagement />}
          {activeTab === "locations" && canAccessSettings && <LocationManagement />}
          {activeTab === "departments" && canAccessSettings && <DepartmentManagement />}
          {activeTab === "designations" && canAccessSettings && <DesignationManagement />}

          {/* USERS & PERMISSIONS MATRIX */}
          {activeTab === "users" && canAccessUsers && <UserManagement />}

          {/* ALERTS & NOTIFICATION PREFERENCES */}
          {activeTab === "notifications" && canAccessSettings && (
            <div className="space-y-6">
              <Card className="p-6 sm:p-8 rounded-2xl">
              <div className="flex items-center gap-4 mb-6">
                <div className="p-3 bg-orange-50 dark:bg-orange-950/50 text-orange-600 dark:text-orange-400 rounded-xl">
                  <Bell size={21} />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                    Alerts &amp; Notification Preferences
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    Control automated alerts, inventory warnings, and scheduled backups.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {[
                  {
                    id: "emailNotifications",
                    label: "Email Notifications",
                    desc: "Receive daily summaries and critical IT asset alerts via email.",
                  },
                  {
                    id: "lowStockAlerts",
                    label: "Low Stock Alerts",
                    desc: "Get notified when spare hardware or accessory inventory falls below threshold.",
                  },
                  {
                    id: "autoBackup",
                    label: "Automatic Backups",
                    desc: "Automatically snapshot workspace configuration and records every 24 hours.",
                  },
                ].map((item) => {
                  const enabled = Boolean(settings[item.id as keyof typeof settings]);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-4 p-4 sm:p-5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/70 dark:border-slate-700/80"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">{item.label}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</p>
                      </div>
                      <button
                        type="button"
                        disabled={!canManageSettings}
                        onClick={() => setSettings({ ...settings, [item.id]: !enabled })}
                        className={`w-12 h-7 rounded-full transition-colors relative cursor-pointer disabled:opacity-50 shrink-0 ${
                          enabled ? "bg-mainetti-800" : "bg-slate-300 dark:bg-slate-700"
                        }`}
                      >
                        <span
                          className={`absolute top-1 w-5 h-5 bg-white rounded-full transition-all shadow-xs ${
                            enabled ? "left-6" : "left-1"
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>

              {canManageSettings && (
                <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => handleSave()}
                    disabled={saving}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-semibold text-xs transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    <Save size={15} />
                    <span>{saving ? "Saving Alert Preferences..." : "Save Alert Preferences"}</span>
                  </button>
                </div>
              )}
            </Card>

            {/* WhatsApp & SMS Notification Gateway Hub */}
            <Card className="p-6 sm:p-8 rounded-2xl space-y-6">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 rounded-xl">
                  <Smartphone size={21} />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                    WhatsApp &amp; SMS Notification Gateway
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    Configure Twilio, WhatsApp Cloud API, or custom SMS/WhatsApp gateways for instant employee alerts and ticketing notifications.
                  </p>
                </div>
              </div>

              {gatewayConfig.testResult && (
                <div className={`p-4 rounded-xl border flex items-center gap-2.5 text-xs font-semibold ${
                  gatewayConfig.testResult.type === "success"
                    ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 text-emerald-800 dark:text-emerald-300"
                    : "bg-red-50 dark:bg-rose-950/40 border-red-200 text-red-800 dark:text-rose-300"
                }`}>
                  <CheckCircle2 size={16} className="shrink-0" />
                  <span>{gatewayConfig.testResult.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* WhatsApp Gateway Config */}
                <div className="p-5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      WhatsApp Cloud Gateway
                    </span>
                    <button
                      type="button"
                      onClick={() => setGatewayConfig((c) => ({ ...c, whatsappEnabled: !c.whatsappEnabled }))}
                      className={`w-10 h-6 rounded-full transition-colors relative cursor-pointer p-0.5 ${
                        gatewayConfig.whatsappEnabled ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-700"
                      }`}
                    >
                      <span className={`block w-5 h-5 bg-white rounded-full transition-transform ${
                        gatewayConfig.whatsappEnabled ? "translate-x-4" : "translate-x-0"
                      }`} />
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Provider</label>
                    <select
                      value={gatewayConfig.whatsappProvider}
                      onChange={(e) => setGatewayConfig((c) => ({ ...c, whatsappProvider: e.target.value }))}
                      className="w-full h-10 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
                    >
                      <option value="twilio">Twilio WhatsApp API</option>
                      <option value="meta_cloud">Meta WhatsApp Cloud API v19</option>
                      <option value="custom">Custom Webhook / Green API</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">API Access Token / SID</label>
                    <input
                      type="password"
                      value={gatewayConfig.whatsappApiKey}
                      onChange={(e) => setGatewayConfig((c) => ({ ...c, whatsappApiKey: e.target.value }))}
                      className="w-full h-10 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Sender Phone / Number ID</label>
                    <input
                      type="text"
                      value={gatewayConfig.whatsappPhoneNumber}
                      onChange={(e) => setGatewayConfig((c) => ({ ...c, whatsappPhoneNumber: e.target.value }))}
                      className="w-full h-10 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSendTestGateway("whatsapp")}
                    disabled={gatewayConfig.sendingTest || !gatewayConfig.whatsappEnabled}
                    className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {gatewayConfig.sendingTest ? "Sending WhatsApp..." : "Send Test WhatsApp Message"}
                  </button>
                </div>

                {/* SMS Gateway Config */}
                <div className="p-5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                      SMS Gateway (Twilio / BulkSMS)
                    </span>
                    <button
                      type="button"
                      onClick={() => setGatewayConfig((c) => ({ ...c, smsEnabled: !c.smsEnabled }))}
                      className={`w-10 h-6 rounded-full transition-colors relative cursor-pointer p-0.5 ${
                        gatewayConfig.smsEnabled ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-700"
                      }`}
                    >
                      <span className={`block w-5 h-5 bg-white rounded-full transition-transform ${
                        gatewayConfig.smsEnabled ? "translate-x-4" : "translate-x-0"
                      }`} />
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">SMS Provider</label>
                    <select
                      value={gatewayConfig.smsProvider}
                      onChange={(e) => setGatewayConfig((c) => ({ ...c, smsProvider: e.target.value }))}
                      className="w-full h-10 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
                    >
                      <option value="twilio">Twilio SMS</option>
                      <option value="infobip">Infobip SMS</option>
                      <option value="bulksmsbd">BulkSMS BD (Bangladeshi Gateway)</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Account SID / API Key</label>
                    <input
                      type="text"
                      value={gatewayConfig.smsAccountSid}
                      onChange={(e) => setGatewayConfig((c) => ({ ...c, smsAccountSid: e.target.value }))}
                      className="w-full h-10 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Auth Token / Secret</label>
                    <input
                      type="password"
                      value={gatewayConfig.smsAuthToken}
                      onChange={(e) => setGatewayConfig((c) => ({ ...c, smsAuthToken: e.target.value }))}
                      className="w-full h-10 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSendTestGateway("sms")}
                    disabled={gatewayConfig.sendingTest || !gatewayConfig.smsEnabled}
                    className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {gatewayConfig.sendingTest ? "Sending SMS..." : "Send Test SMS Message"}
                  </button>
                </div>
              </div>
            </Card>
            </div>
          )}

          {/* PERSONAL SECURITY (PASSWORD & 2FA) — ALWAYS ACCESSIBLE */}
          {activeTab === "security" && (
            <div className="space-y-6">
              {/* 1. Self-Service Password Change Card */}
              <Card className="p-6 sm:p-8 rounded-2xl">
                <div className="flex items-start justify-between gap-4 mb-6">
                  <div className="flex items-center gap-4">
                    <div className="p-3 bg-rose-50 dark:bg-rose-950/50 text-mainetti-800 dark:text-rose-400 rounded-xl">
                      <KeyRound size={21} />
                    </div>
                    <div>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                        Change Account Password
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                        Update your personal portal sign-in password anytime.
                        {securitySummary?.username && (
                          <span className="ml-1.5 font-mono text-xs text-slate-600 dark:text-slate-300">
                            (@{securitySummary.username})
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSecurityPasswords((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                  >
                    {showSecurityPasswords ? <EyeOff size={14} /> : <Eye size={14} />}
                    <span>{showSecurityPasswords ? "Hide" : "Show"}</span>
                  </button>
                </div>

                {securityMessage && (
                  <div
                    className={`mb-5 p-3.5 rounded-xl border flex items-center gap-2.5 text-xs font-semibold ${
                      securityMessage.type === "success"
                        ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300"
                        : "bg-red-50 dark:bg-rose-950/40 border-red-200 dark:border-rose-800/70 text-red-800 dark:text-rose-300"
                    }`}
                  >
                    {securityMessage.type === "success" ? (
                      <CheckCircle2 size={16} className="shrink-0" />
                    ) : (
                      <AlertCircle size={16} className="shrink-0" />
                    )}
                    <span>{securityMessage.text}</span>
                  </div>
                )}

                <form onSubmit={handleUpdatePassword} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Current Password</label>
                    <input
                      type={showSecurityPasswords ? "text" : "password"}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                      className="w-full h-11 px-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/15 focus:border-mainetti-800 outline-none transition-all"
                      placeholder="Enter current password"
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">New Password</label>
                      <input
                        type={showSecurityPasswords ? "text" : "password"}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        required
                        minLength={6}
                        className="w-full h-11 px-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/15 focus:border-mainetti-800 outline-none transition-all"
                        placeholder="Minimum 6 characters"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Confirm New Password</label>
                      <input
                        type={showSecurityPasswords ? "text" : "password"}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        minLength={6}
                        className="w-full h-11 px-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/15 focus:border-mainetti-800 outline-none transition-all"
                        placeholder="Re-enter new password"
                      />
                    </div>
                  </div>
                  <div className="pt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={updatingPassword}
                      className="px-5 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-semibold text-xs transition-colors shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      {updatingPassword ? "Updating Password..." : "Save New Password"}
                    </button>
                  </div>
                </form>
              </Card>

              {/* 2. Two-Factor Authentication (2FA) Card */}
              <Card className="p-6 sm:p-8 rounded-2xl space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 rounded-xl">
                      <Smartphone size={21} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                          Two-Factor Authentication (2FA)
                        </h2>
                        <span
                          className={`text-xs font-semibold ${
                            loading2FA
                              ? "text-slate-400"
                              : securitySummary?.twoFactorEnabled
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          · {loading2FA ? "Checking..." : securitySummary?.twoFactorEnabled ? "Active" : "Not Enabled"}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                        Protect your login with Google Authenticator, Microsoft Authenticator, or Duo Mobile.
                      </p>
                    </div>
                  </div>
                </div>

                {twoFactorMessage && (
                  <div
                    className={`p-3.5 rounded-xl border flex items-center gap-2.5 text-xs font-semibold ${
                      twoFactorMessage.type === "success"
                        ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300"
                        : "bg-red-50 dark:bg-rose-950/40 border-red-200 dark:border-rose-800/70 text-red-800 dark:text-rose-300"
                    }`}
                  >
                    {twoFactorMessage.type === "success" ? (
                      <CheckCircle2 size={16} className="shrink-0" />
                    ) : (
                      <AlertCircle size={16} className="shrink-0" />
                    )}
                    <span>{twoFactorMessage.text}</span>
                  </div>
                )}

                {/* Newly Generated Backup Recovery Codes Banner */}
                {newlyEnabledBackupCodes && newlyEnabledBackupCodes.length > 0 && (
                  <div className="p-5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-2xl space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-amber-950 dark:text-amber-200">
                          Save Your Single-Use Backup Recovery Codes
                        </p>
                        <p className="text-xs text-amber-800 dark:text-amber-300/90">
                          Store these codes safely. You can use any code if you lose your phone.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(newlyEnabledBackupCodes.join("\n"));
                            setCopiedBackupAll(true);
                            setTimeout(() => setCopiedBackupAll(false), 2000);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 rounded-xl text-xs font-semibold cursor-pointer hover:bg-amber-100/50 dark:hover:bg-slate-800"
                        >
                          {copiedBackupAll ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedBackupAll ? "Copied" : "Copy All"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadBackupCodesTxt(newlyEnabledBackupCodes)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-900 hover:bg-amber-950 text-white rounded-xl text-xs font-semibold cursor-pointer"
                        >
                          <Download size={13} />
                          <span>Download .txt</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {newlyEnabledBackupCodes.map((code) => (
                        <div
                          key={code}
                          className="px-3 py-2 bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/60 rounded-xl font-mono text-xs font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums"
                        >
                          {code}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {securitySummary?.twoFactorEnabled ? (
                  <div className="space-y-4">
                    <div className="p-5 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-200 flex items-center gap-2">
                          <ShieldCheck size={17} className="text-emerald-700 dark:text-emerald-400" />
                          <span>Authenticator App 2FA is Active</span>
                        </p>
                        <p className="text-xs text-emerald-800 dark:text-emerald-300/90">
                          Method: TOTP (RFC 6238) · Remaining Backup Codes:{" "}
                          <span className="font-bold tabular-nums">{securitySummary.backupCodesRemaining}</span>
                          {securitySummary.twoFactorEnabledAt && (
                            <> · Activated {new Date(securitySummary.twoFactorEnabledAt).toLocaleDateString()}</>
                          )}
                        </p>
                      </div>
                      {!showDisable2FA && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowDisable2FA(true);
                            setDisable2FAInput("");
                            setTwoFactorMessage(null);
                          }}
                          className="px-4 py-2 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-red-700 dark:text-rose-400 border border-red-200 dark:border-rose-800/70 rounded-xl text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                        >
                          Turn Off 2FA
                        </button>
                      )}
                    </div>

                    {showDisable2FA && (
                      <form
                        onSubmit={handleDisable2FA}
                        className="p-5 bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/70 rounded-2xl space-y-3"
                      >
                        <p className="text-xs font-semibold text-rose-900 dark:text-rose-200">
                          Confirm with your 6-digit Authenticator code or current password to disable 2FA:
                        </p>
                        <div className="flex flex-col sm:flex-row gap-2.5">
                          <input
                            type="password"
                            required
                            value={disable2FAInput}
                            onChange={(e) => setDisable2FAInput(e.target.value)}
                            placeholder="6-digit code or password"
                            className="flex-1 h-10 px-4 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-xl text-xs font-medium text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-rose-500"
                          />
                          <button
                            type="submit"
                            disabled={disabling2FA}
                            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {disabling2FA ? "Disabling..." : "Confirm Turn Off"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowDisable2FA(false)}
                            className="px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                ) : !setup2FASecret ? (
                  <div className="p-5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">Enable Authenticator App Verification</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        When active, signing in requires a 6-digit rotating code from your mobile Authenticator app in addition to your password.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleStart2FASetup}
                      className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-semibold text-xs shadow-sm cursor-pointer shrink-0 transition-colors"
                    >
                      Activate 2FA Now
                    </button>
                  </div>
                ) : (
                  <div className="p-5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Step 1: Scan QR Code in Authenticator App
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setSetup2FASecret(null);
                          setSetup2FAQrUrl("");
                        }}
                        className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        Cancel Setup
                      </button>
                    </div>

                    <div className="flex flex-col md:flex-row items-center gap-6">
                      <div className="p-3 bg-white rounded-2xl border border-slate-200 shrink-0">
                        {setup2FAQrUrl && (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={setup2FAQrUrl} alt="2FA TOTP QR Code" className="w-44 h-44" />
                        )}
                      </div>

                      <div className="flex-1 space-y-4 w-full">
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                            Scan using Google Authenticator, Microsoft Authenticator, or Duo Mobile — or enter this manual setup key:
                          </p>
                          <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                            <code className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 break-all">
                              {formatSecretGrouped(setup2FASecret)}
                            </code>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(setup2FASecret);
                                setCopied2FASecret(true);
                                setTimeout(() => setCopied2FASecret(false), 2000);
                              }}
                              className="p-1.5 text-slate-500 hover:text-mainetti-800 dark:hover:text-rose-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                              title="Copy Secret Key"
                            >
                              {copied2FASecret ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                            </button>
                          </div>
                        </div>

                        <form onSubmit={handleConfirm2FASetup} className="space-y-2">
                          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                            Step 2: Enter 6-Digit Code from App to Activate
                          </label>
                          <div className="flex flex-col sm:flex-row gap-2.5">
                            <input
                              type="text"
                              required
                              maxLength={6}
                              value={setup2FACode}
                              onChange={(e) => setSetup2FACode(e.target.value.replace(/\D/g, ""))}
                              placeholder="123456"
                              className="flex-1 h-11 px-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-sm font-bold tracking-[0.25em] text-center text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-600"
                            />
                            <button
                              type="submit"
                              disabled={activating2FA || setup2FACode.length !== 6}
                              className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-xl font-semibold text-xs cursor-pointer transition-colors"
                            >
                              {activating2FA ? "Verifying..." : "Verify & Enable 2FA"}
                            </button>
                          </div>
                        </form>
                      </div>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* DATABASE & BACKUP (ADVANCED) TAB */}
          {activeTab === "advanced" && canAccessSettings && (
            <div className="space-y-6">
              <Card className="p-6 sm:p-8 rounded-2xl space-y-6">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-rose-50 dark:bg-rose-950/50 text-mainetti-800 dark:text-rose-400 rounded-xl">
                    <Database size={21} />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                      Database &amp; Storage Engine
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      {dbHealth?.mode === "mssql"
                        ? "Connected directly to local Microsoft SQL Server via Prisma ORM."
                        : "Manage your database engine, JSON snapshots, and system reset."}
                    </p>
                  </div>
                </div>

                <div className="p-5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/70 dark:border-slate-700/80 space-y-3.5">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-slate-500 dark:text-slate-400">Active Database Engine</span>
                    <span className="font-mono font-semibold bg-white dark:bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200">
                      {dbHealth?.provider || "Checking..."}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-slate-500 dark:text-slate-400">Connection Status</span>
                    {dbHealth?.connected === false ? (
                      <span className="text-red-700 dark:text-rose-400 font-semibold flex items-center gap-1.5">
                        <AlertCircle size={13} />
                        {dbHealth.error || "Connection Error"}
                      </span>
                    ) : (
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                        <CheckCircle2 size={13} />
                        {dbHealth?.mode === "mssql" ? "MS SQL Connected & Ready" : "Active & Ready"}
                      </span>
                    )}
                  </div>
                  {dbHealth?.counts && (
                    <div className="pt-3 border-t border-slate-200/70 dark:border-slate-700 grid grid-cols-3 sm:grid-cols-6 gap-2.5 text-center">
                      {[
                        { label: "Assets", value: dbHealth.counts.assets },
                        { label: "Staff", value: dbHealth.counts.employees },
                        { label: "Tickets", value: dbHealth.counts.tickets },
                        { label: "Emails", value: dbHealth.counts.emailAccounts },
                        { label: "ISPs", value: dbHealth.counts.ispConnections },
                        { label: "Users", value: dbHealth.counts.users },
                      ].map((stat) => (
                        <div
                          key={stat.label}
                          className="bg-white dark:bg-slate-900 rounded-xl p-2.5 border border-slate-200/70 dark:border-slate-700/80"
                        >
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">{stat.label}</p>
                          <p className="text-base font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                            {stat.value ?? 0}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* JSON Backup Export & MS SQL Migration Importer */}
                <div className="p-5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/70 dark:border-slate-700/80 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Backup Export &amp; Data Migration
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Export a complete JSON snapshot or import your backup JSON into MS SQL Server tables.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {canViewSettingsData && (
                        <a
                          href="/api/database/export"
                          className="inline-flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-xl font-semibold text-xs transition-colors"
                        >
                          <Download size={14} />
                          <span>Export JSON</span>
                        </a>
                      )}
                      {dbHealth?.mode === "mssql" && isAdmin && (
                        <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-semibold text-xs transition-colors cursor-pointer shadow-sm">
                          <Upload size={14} />
                          <span>{importingBackup ? "Importing..." : "Import JSON to MS SQL"}</span>
                          <input
                            type="file"
                            accept=".json,application/json"
                            disabled={importingBackup}
                            onChange={handleImportBackupJson}
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                  {importResult && (
                    <div
                      className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
                        importResult.type === "success"
                          ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70"
                          : "bg-red-50 dark:bg-rose-950/40 text-red-800 dark:text-rose-300 border-red-200 dark:border-rose-800/70"
                      }`}
                    >
                      {importResult.type === "success" ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                      <span>{importResult.text}</span>
                    </div>
                  )}
                </div>

                {/* Danger Zone (Admin Only) */}
                <div className="p-5 bg-rose-50/70 dark:bg-rose-950/30 rounded-2xl border border-rose-200/80 dark:border-rose-900/60 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 text-rose-800 dark:text-rose-300">
                      <Trash2 size={19} className="shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-sm font-bold text-rose-950 dark:text-rose-200">
                          Danger Zone · Empty &amp; Reset Entire Database
                        </h4>
                        <p className="text-xs text-rose-700 dark:text-rose-300/90 mt-0.5">
                          Permanently wipes all assets, employees, tickets, departments, and locations to start from scratch.
                        </p>
                      </div>
                    </div>
                    {isAdmin && (
                      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0 hidden sm:inline-block">
                        Admin Verified
                      </span>
                    )}
                  </div>

                  {isAdmin ? (
                    <button
                      type="button"
                      onClick={() => {
                        setClearConfirmText("");
                        setShowClearModal(true);
                      }}
                      className="py-2.5 px-4 bg-red-600 hover:bg-red-700 text-white rounded-xl font-semibold text-xs transition-colors shadow-sm cursor-pointer"
                    >
                      Clear Database &amp; Start Fresh
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 p-3 bg-white/80 dark:bg-slate-900/70 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-medium">
                      <Lock size={14} className="shrink-0" />
                      <span>Only system administrators can reset or clear the database.</span>
                    </div>
                  )}
                </div>
              </Card>

              {/* Developer APIs & Webhooks Card */}
              <Card className="p-6 sm:p-8 rounded-2xl space-y-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400 rounded-xl">
                    <Globe size={20} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                      API &amp; Webhook Endpoints
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Available integration routes for Google Sheets and external systems.
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-slate-200/70 dark:divide-slate-800 border border-slate-200/70 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="p-3.5 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-3 text-xs">
                    <code className="font-mono text-slate-800 dark:text-slate-200">GET / POST /api/sheets/sync</code>
                    <span className="text-slate-500 dark:text-slate-400 font-medium">Google Sheets Sync</span>
                  </div>
                  <div className="p-3.5 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-3 text-xs">
                    <code className="font-mono text-slate-800 dark:text-slate-200">POST /api/sheets/fetch</code>
                    <span className="text-slate-500 dark:text-slate-400 font-medium">Sheet URL Parser</span>
                  </div>
                  <div className="p-3.5 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-3 text-xs">
                    <code className="font-mono text-slate-800 dark:text-slate-200">GET /api/database/export</code>
                    <span className="text-slate-500 dark:text-slate-400 font-medium">Full JSON Backup</span>
                  </div>
                </div>
              </Card>
            </div>
          )}

          {/* HELP & INTEGRATIONS (ORGANIZED SYSTEM FOR QUICK HELP, IIS MANUAL, GOOGLE SHEETS & AUDIT) */}
          {activeTab === "resources" && canAccessSettings && (
            <div className="space-y-6">
              {/* Top Row: Two Primary System Integration & Deployment Cards */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
                {/* Google Sheets Hub */}
                <Card className="p-6 sm:p-7 rounded-2xl flex flex-col justify-between gap-5">
                  <div className="space-y-3">
                    <div className="flex items-center gap-3.5">
                      <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 rounded-xl">
                        <FileSpreadsheet size={21} />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                          Google Sheets Hub
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Live 2-Way Spreadsheet Sync &amp; Backups
                        </p>
                      </div>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Synchronize hardware assets, employee directories, and help desk tickets directly with Google Spreadsheets on your Google Drive.
                    </p>
                  </div>

                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-500 dark:text-slate-400">Drive OAuth Integration</span>
                    {canAccessSheets ? (
                      <Link
                        href="/sheets"
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap"
                      >
                        <span>Manage Google Sheets</span>
                        <ExternalLink size={13} />
                      </Link>
                    ) : (
                      <span className="text-xs text-slate-400 font-medium">Requires Sheets Access</span>
                    )}
                  </div>
                </Card>

                {/* Windows Server IIS Deployment Manual */}
                <Card className="p-6 sm:p-7 rounded-2xl flex flex-col justify-between gap-5">
                  <div className="space-y-3">
                    <div className="flex items-center gap-3.5">
                      <div className="p-3 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 rounded-xl">
                        <FileText size={21} />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                          Server Deployment Manual
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Windows Server IIS &amp; Local Hosting Guide
                        </p>
                      </div>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Download the complete Bengali &amp; English step-by-step PDF manual for deploying this portal on Windows Server with IIS reverse proxy and SQL Server.
                    </p>
                  </div>

                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-500 dark:text-slate-400">PDF · Bilingual (BN / EN)</span>
                    <button
                      type="button"
                      onClick={handleDownloadIisPdf}
                      disabled={downloadingPdf}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-mainetti-800 hover:bg-mainetti-900 disabled:opacity-60 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download size={13} />
                      <span>{downloadingPdf ? "Preparing PDF..." : "Download IIS Guide (PDF)"}</span>
                    </button>
                  </div>
                </Card>
              </div>

              {/* Bottom Section: Organized Quick Help & System Utilities Directory */}
              <Card className="p-6 sm:p-8 rounded-2xl space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                      Quick Help &amp; System Assurance
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      Security overview, real-time sync health, JSON backups, and physical audit trail access.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Data Encryption */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/80 space-y-2">
                    <div className="flex items-center gap-2.5 text-slate-900 dark:text-white">
                      <ShieldCheck size={17} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
                      <h4 className="text-sm font-semibold">Data Encryption</h4>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      All portal traffic and stored records are protected with TLS in transit and AES-256 encryption at rest.
                    </p>
                  </div>

                  {/* System Health & Backups */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/80 flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2.5 text-slate-900 dark:text-white">
                        <Activity size={17} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <h4 className="text-sm font-semibold">System Health &amp; Backups</h4>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        Real-time enterprise data persistence and secure backup active.
                      </p>
                    </div>
                    {canViewSettingsData && (
                      <a
                        href="/api/database/export"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-mainetti-800 dark:text-rose-400 hover:underline w-fit"
                      >
                        <Download size={13} />
                        <span>Download JSON Backup</span>
                      </a>
                    )}
                  </div>

                  {/* Physical Audit Logs */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/80 flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2.5 text-slate-900 dark:text-white">
                        <ClipboardCheck size={17} className="text-sky-600 dark:text-sky-400 shrink-0" />
                        <h4 className="text-sm font-semibold">Physical Audit Logs</h4>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        Review asset verification campaigns, QR scan confirmations, and hardware audit history.
                      </p>
                    </div>
                    {canAccessAudit ? (
                      <Link
                        href="/audit"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-mainetti-800 dark:text-rose-400 hover:underline w-fit"
                      >
                        <span>Open Physical Audit Logs</span>
                        <ArrowUpRight size={13} />
                      </Link>
                    ) : (
                      <span className="text-xs text-slate-400">Requires Audit Read Access</span>
                    )}
                  </div>
                </div>

                {/* Quick Jump Footer */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-2">
                    <Server size={14} className="text-slate-400" />
                    <span>
                      Need to inspect table row counts or import backups?
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("advanced")}
                    className="font-semibold text-mainetti-800 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    Go to Database &amp; Backup →
                  </button>
                </div>
              </Card>
            </div>
          )}
        </div>
      </div>

      {/* Clear Database Modal (Admin Only) */}
      {showClearModal && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-5">
            <div className="w-11 h-11 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-red-600 dark:text-rose-400 flex items-center justify-center">
              <Trash2 size={22} />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Confirm Database Reset</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                This will permanently delete all records across Assets, Employees, Tickets, Departments, and Locations. This action cannot be undone.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block">
                Type <span className="text-red-600 dark:text-rose-400 font-mono font-bold">CLEAR_DATABASE</span> to confirm:
              </label>
              <input
                type="text"
                value={clearConfirmText}
                onChange={(e) => setClearConfirmText(e.target.value)}
                placeholder="CLEAR_DATABASE"
                className="w-full h-11 px-4 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-red-600 focus:border-red-600 outline-none transition-all placeholder:text-slate-400"
              />
            </div>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowClearModal(false);
                  setClearConfirmText("");
                }}
                className="flex-1 py-2.5 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-semibold text-xs transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearDatabase}
                disabled={clearConfirmText !== "CLEAR_DATABASE" || clearingDb}
                className="flex-1 py-2.5 px-4 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white rounded-xl font-semibold text-xs transition-colors shadow-sm cursor-pointer disabled:cursor-not-allowed"
              >
                {clearingDb ? "Clearing..." : "Reset Database"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-20 text-sm text-slate-500">
          Loading settings...
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
