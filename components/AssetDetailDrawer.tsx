"use client";

import { useEffect, useState } from "react";
import {
  X,
  Copy,
  Check,
  QrCode,
  UserPlus,
  ArchiveRestore,
  Pencil,
  Laptop,
  Monitor,
  Smartphone,
  MousePointer2,
  Server,
  Network,
  Printer,
  Package,
  MapPin,
  User,
  Building2,
  Calendar,
  ShieldCheck,
  AlertTriangle,
  Clock,
  Banknote,
  Store,
  FileText,
  History,
  Wifi,
  KeyRound,
} from "lucide-react";
import { collection, onSnapshot, query, where } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { useSettings } from "@/context/SettingsContext";
import { cn } from "@/lib/utils";

export interface DrawerAsset {
  id: string;
  name: string;
  serialNumber: string;
  assetTag?: string;
  category: string;
  sisterConcern?: string;
  status: string;
  location: string;
  employeeId: string | null;
  employee?: { name: string };
  purchaseDate: string;
  warrantyExpiry: string;
  purchaseCost: number;
  vendor: string;
  depreciationLife: number;
  hostName?: string;
  ipAddress?: string;
  macAddress?: string;
  rackPort?: string;
  notes?: string;
}

interface AssetDetailDrawerProps {
  asset: DrawerAsset | null;
  onClose: () => void;
  onOpenQR: (asset: DrawerAsset) => void;
  onOpenAssign: (asset: DrawerAsset) => void;
  onOpenStatus: (asset: DrawerAsset) => void;
  onOpenEdit: (asset: DrawerAsset) => void;
}

function parseDateSafe(val: any): Date | null {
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

export default function AssetDetailDrawer({
  asset,
  onClose,
  onOpenQR,
  onOpenAssign,
  onOpenStatus,
  onOpenEdit,
}: AssetDetailDrawerProps) {
  const { settings, formatCurrency, formatDate } = useSettings();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [historyLogs, setHistoryLogs] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [linkedLicenses, setLinkedLicenses] = useState<any[]>([]);

  const defaultCompany =
    settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (asset) {
      window.addEventListener("keydown", handleEsc);
    }
    return () => window.removeEventListener("keydown", handleEsc);
  }, [asset, onClose]);

  useEffect(() => {
    if (!asset?.id) {
      setHistoryLogs([]);
      return;
    }

    setLoadingHistory(true);
    const q = query(collection(db, "asset_history"), where("assetId", "==", asset.id));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as any));
        items.sort((a, b) => {
          const da = parseDateSafe(a.timestamp)?.getTime() || 0;
          const dbTime = parseDateSafe(b.timestamp)?.getTime() || 0;
          return dbTime - da;
        });
        setHistoryLogs(items.slice(0, 12));
        setLoadingHistory(false);
      },
      () => {
        setLoadingHistory(false);
      }
    );

    const unsubLicenses = onSnapshot(
      collection(db, "licenses"),
      (snapshot) => {
        const matched = snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() } as any))
          .filter(
            (lic) =>
              Array.isArray(lic.assignedAssets) &&
              lic.assignedAssets.some((a: any) => a.assetId === asset.id)
          );
        setLinkedLicenses(matched);
      },
      () => {
        setLinkedLicenses([]);
      }
    );

    return () => {
      unsubscribe();
      unsubLicenses();
    };
  }, [asset?.id]);

  if (!asset) return null;

  const copyValue = async (key: string, text?: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {}
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case "Laptop":
        return <Laptop size={22} />;
      case "Desktop":
      case "Monitor":
        return <Monitor size={22} />;
      case "Mobile":
        return <Smartphone size={22} />;
      case "Peripheral":
        return <MousePointer2 size={22} />;
      case "Server":
        return <Server size={22} />;
      case "Network Equipment":
        return <Network size={22} />;
      case "Printer":
      case "Scanner":
        return <Printer size={22} />;
      default:
        return <Package size={22} />;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "Deployed":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "Purchased":
        return "bg-mainetti-50 text-mainetti-800 border-mainetti-200";
      case "In Repair":
        return "bg-amber-50 text-amber-700 border-amber-200";
      case "Damaged / Store":
        return "bg-rose-50 text-rose-700 border-rose-200";
      default:
        return "bg-gray-100 text-gray-700 border-gray-200";
    }
  };

  const warrantyInfo = (() => {
    if (!asset.warrantyExpiry) return null;
    const exp = parseDateSafe(asset.warrantyExpiry);
    if (!exp) return null;
    const diffDays = Math.ceil((exp.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    if (diffDays < 0) {
      return {
        label: `Expired ${Math.abs(diffDays)} days ago`,
        tone: "bg-red-50 text-red-700 border-red-200",
        icon: AlertTriangle,
      };
    }
    if (diffDays <= 30) {
      return {
        label: `Expiring in ${diffDays} days`,
        tone: "bg-amber-50 text-amber-700 border-amber-200",
        icon: Clock,
      };
    }
    return {
      label: `Active (${diffDays} days remaining)`,
      tone: "bg-emerald-50 text-emerald-700 border-emerald-200",
      icon: ShieldCheck,
    };
  })();

  const company = asset.sisterConcern || defaultCompany;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white dark:bg-slate-900 h-full shadow-2xl border-l border-gray-200 dark:border-slate-800 flex flex-col animate-in slide-in-from-right duration-200"
      >
        {/* Drawer Header */}
        <div className="p-6 border-b border-gray-100 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-mainetti-50 dark:bg-rose-950/50 text-mainetti-800 dark:text-rose-400 border border-mainetti-100 dark:border-rose-900/50 flex items-center justify-center shrink-0">
              {getCategoryIcon(asset.category)}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-gray-900 dark:text-white truncate">{asset.name}</h2>
                <span
                  className={cn(
                    "px-2.5 py-0.5 rounded-lg text-[11px] font-bold border whitespace-nowrap",
                    getStatusBadge(asset.status)
                  )}
                >
                  {asset.status}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-1 text-xs text-gray-500 dark:text-slate-400 flex-wrap">
                {asset.assetTag && (
                  <>
                    <span className="font-mono font-bold text-mainetti-800 dark:text-rose-300 bg-mainetti-50 dark:bg-rose-950/50 border border-mainetti-200 dark:border-rose-900 px-1.5 py-0.5 rounded">
                      {asset.assetTag}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyValue("tag", asset.assetTag)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500 hover:text-mainetti-800 cursor-pointer"
                      title="Copy Asset Tag"
                    >
                      {copiedKey === "tag" ? (
                        <Check size={12} className="text-emerald-600" />
                      ) : (
                        <Copy size={12} />
                      )}
                    </button>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span className="font-mono font-semibold text-gray-700 dark:text-slate-200">
                  S/N: {asset.serialNumber || "N/A"}
                </span>
                {asset.serialNumber && (
                  <button
                    type="button"
                    onClick={() => copyValue("sn", asset.serialNumber)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500 hover:text-mainetti-800 cursor-pointer"
                    title="Copy Serial Number"
                  >
                    {copiedKey === "sn" ? (
                      <Check size={13} className="text-emerald-600" />
                    ) : (
                      <Copy size={13} />
                    )}
                    <span>{copiedKey === "sn" ? "Copied" : "Copy"}</span>
                  </button>
                )}
                <span aria-hidden="true">·</span>
                <span>{asset.category}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close asset detail drawer"
            className="p-2 rounded-xl text-gray-400 hover:text-gray-800 hover:bg-gray-100 transition-colors cursor-pointer shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Quick Action Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenQR(asset);
              }}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-800 cursor-pointer transition-colors"
            >
              <QrCode size={15} className="text-mainetti-800" />
              <span>QR Tag</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAssign(asset);
              }}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-800 cursor-pointer transition-colors"
            >
              <UserPlus size={15} className="text-mainetti-800" />
              <span>Assign</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenStatus(asset);
              }}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-xs font-semibold text-gray-800 hover:text-rose-800 cursor-pointer transition-colors"
            >
              <ArchiveRestore size={15} className="text-rose-700" />
              <span>Status</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenEdit(asset);
              }}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 text-xs font-semibold text-white cursor-pointer transition-colors"
            >
              <Pencil size={15} />
              <span>Edit</span>
            </button>
          </div>

          {/* Network & Hardware Addressing */}
          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <Wifi size={14} className="text-mainetti-800" />
                Network & Port Specification
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 rounded-xl p-3">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Host Name</p>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <span className="text-xs font-mono font-bold text-slate-900 dark:text-white truncate">
                    {asset.hostName || "Not Assigned"}
                  </span>
                  {asset.hostName && (
                    <button
                      type="button"
                      onClick={() => copyValue("host", asset.hostName)}
                      className="text-slate-400 hover:text-mainetti-800 cursor-pointer shrink-0"
                      title="Copy Host Name"
                    >
                      {copiedKey === "host" ? (
                        <Check size={13} className="text-emerald-600" />
                      ) : (
                        <Copy size={13} />
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 rounded-xl p-3">
                <p className="text-[11px] font-medium text-slate-500">IP Address</p>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <span className="text-xs font-mono font-bold text-slate-900 tabular-nums truncate">
                    {asset.ipAddress || "Not Assigned"}
                  </span>
                  {asset.ipAddress && (
                    <button
                      type="button"
                      onClick={() => copyValue("ip", asset.ipAddress)}
                      className="text-slate-400 hover:text-mainetti-800 cursor-pointer shrink-0"
                      title="Copy IP Address"
                    >
                      {copiedKey === "ip" ? (
                        <Check size={13} className="text-emerald-600" />
                      ) : (
                        <Copy size={13} />
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200/70 rounded-xl p-3">
                <p className="text-[11px] font-medium text-slate-500">MAC Address</p>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <span className="text-xs font-mono font-bold text-slate-900 tabular-nums truncate">
                    {asset.macAddress || "Not Recorded"}
                  </span>
                  {asset.macAddress && (
                    <button
                      type="button"
                      onClick={() => copyValue("mac", asset.macAddress)}
                      className="text-slate-400 hover:text-mainetti-800 cursor-pointer shrink-0"
                      title="Copy MAC Address"
                    >
                      {copiedKey === "mac" ? (
                        <Check size={13} className="text-emerald-600" />
                      ) : (
                        <Copy size={13} />
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200/70 rounded-xl p-3">
                <p className="text-[11px] font-medium text-slate-500">Rack / Uplink Port</p>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {asset.rackPort || "N/A"}
                  </span>
                  {asset.rackPort && (
                    <button
                      type="button"
                      onClick={() => copyValue("rack", asset.rackPort)}
                      className="text-slate-400 hover:text-mainetti-800 cursor-pointer shrink-0"
                      title="Copy Rack/Port"
                    >
                      {copiedKey === "rack" ? (
                        <Check size={13} className="text-emerald-600" />
                      ) : (
                        <Copy size={13} />
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Warranty Status Banner */}
          {warrantyInfo && (
            <div className={cn("p-3.5 rounded-2xl border flex items-center justify-between gap-3", warrantyInfo.tone)}>
              <div className="flex items-center gap-2.5">
                <warrantyInfo.icon size={18} className="shrink-0" />
                <div>
                  <p className="text-xs font-bold">Warranty Coverage</p>
                  <p className="text-[11px] font-medium">{warrantyInfo.label}</p>
                </div>
              </div>
              <span className="text-xs font-mono font-bold tabular-nums">
                {formatDate(asset.warrantyExpiry)}
              </span>
            </div>
          )}

          {/* Core Information Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="p-3.5 rounded-2xl border border-gray-100 bg-gray-50/60 space-y-1">
              <p className="text-[11px] font-medium text-gray-500 flex items-center gap-1.5">
                <Building2 size={13} /> Sister Concern / Company
              </p>
              <p className="text-sm font-bold text-gray-900">{company}</p>
            </div>

            <div className="p-3.5 rounded-2xl border border-gray-100 bg-gray-50/60 space-y-1">
              <p className="text-[11px] font-medium text-gray-500 flex items-center gap-1.5">
                <User size={13} /> Assigned Custodian
              </p>
              <p className="text-sm font-bold text-gray-900">
                {asset.employee?.name || "In Stock / Unassigned"}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl border border-gray-100 bg-gray-50/60 space-y-1">
              <p className="text-[11px] font-medium text-gray-500 flex items-center gap-1.5">
                <MapPin size={13} /> Physical Location
              </p>
              <p className="text-sm font-bold text-gray-900">{asset.location || "N/A"}</p>
            </div>

            <div className="p-3.5 rounded-2xl border border-gray-100 bg-gray-50/60 space-y-1">
              <p className="text-[11px] font-medium text-gray-500 flex items-center gap-1.5">
                <Store size={13} /> Vendor / Supplier
              </p>
              <p className="text-sm font-bold text-gray-900">{asset.vendor || "Not Specified"}</p>
            </div>

            <div className="p-3.5 rounded-2xl border border-gray-100 bg-gray-50/60 space-y-1">
              <p className="text-[11px] font-medium text-gray-500 flex items-center gap-1.5">
                <Banknote size={13} /> Purchase Cost
              </p>
              <p className="text-sm font-bold text-gray-900 tabular-nums">
                {formatCurrency(asset.purchaseCost || 0)}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl border border-gray-100 bg-gray-50/60 space-y-1">
              <p className="text-[11px] font-medium text-gray-500 flex items-center gap-1.5">
                <Calendar size={13} /> Purchase Date & Lifespan
              </p>
              <p className="text-sm font-bold text-gray-900 tabular-nums">
                {asset.purchaseDate ? formatDate(asset.purchaseDate) : "N/A"} ·{" "}
                {asset.depreciationLife || 3} yrs
              </p>
            </div>
          </div>

          {/* Linked Device Licenses (Firewall / Server / Software Subscriptions) */}
          {linkedLicenses.length > 0 && (
            <div className="p-4 rounded-2xl border border-sky-200 bg-sky-50/50 space-y-2.5">
              <p className="text-xs font-bold text-sky-900 flex items-center gap-1.5">
                <KeyRound size={14} className="text-sky-700" />
                Linked Device Licenses ({linkedLicenses.length})
              </p>
              <div className="space-y-2">
                {linkedLicenses.map((lic) => (
                  <div
                    key={lic.id}
                    className="p-3 bg-white border border-sky-100 rounded-xl flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-gray-900 truncate">{lic.name}</p>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] text-gray-500 flex-wrap">
                        {lic.licenseKey && (
                          <span className="font-mono font-semibold text-gray-700">{lic.licenseKey}</span>
                        )}
                        {lic.expiryDate && (
                          <span>· Exp: {formatDate(lic.expiryDate)}</span>
                        )}
                      </div>
                    </div>
                    {lic.licenseKey && (
                      <button
                        type="button"
                        onClick={() => copyValue(`lic-${lic.id}`, lic.licenseKey)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 text-[11px] font-bold cursor-pointer shrink-0"
                        title="Copy License Key"
                      >
                        {copiedKey === `lic-${lic.id}` ? (
                          <Check size={12} className="text-emerald-600" />
                        ) : (
                          <Copy size={12} />
                        )}
                        <span>{copiedKey === `lic-${lic.id}` ? "Copied" : "Key"}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Notes */}
          {asset.notes && (
            <div className="p-4 rounded-2xl border border-rose-100 bg-rose-50/40 space-y-1">
              <p className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                <FileText size={14} /> Condition / Remarks Note
              </p>
              <p className="text-xs text-gray-700 leading-relaxed">{asset.notes}</p>
            </div>
          )}

          {/* Live Lifecycle History */}
          <div className="space-y-3 pt-2 border-t border-gray-100">
            <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
              <History size={14} className="text-mainetti-800" />
              Asset Lifecycle History
            </h3>

            {loadingHistory ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 bg-gray-100 rounded-xl animate-pulse" />
                ))}
              </div>
            ) : historyLogs.length === 0 ? (
              <p className="text-xs text-gray-400 py-4 text-center bg-gray-50 rounded-xl">
                No check-in/out or status change history recorded yet.
              </p>
            ) : (
              <div className="space-y-2">
                {historyLogs.map((log) => {
                  const dt = parseDateSafe(log.timestamp);
                  return (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl border border-gray-100 bg-gray-50/60 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-900">{log.action || "Updated"}</p>
                        {log.employee?.name && (
                          <p className="text-[11px] text-gray-500 mt-0.5">
                            Custodian: <span className="font-semibold text-gray-700">{log.employee.name}</span>
                          </p>
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-gray-500 tabular-nums shrink-0">
                        {dt ? formatDate(dt) : "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
