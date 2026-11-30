"use client";

import { useState } from "react";
import {
  FileText,
  Key,
  Calendar,
  Banknote,
  Users,
  Building2,
  Loader2,
  AlertCircle,
  Server,
  Layers,
  ChevronDown,
  Check,
  Minus,
  Plus,
} from "lucide-react";
import { collection, addDoc, updateDoc, doc, serverTimestamp } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { useSettings } from "@/context/SettingsContext";

interface LicenseFormProps {
  onSuccess: () => void;
  onCancel: () => void;
  initialData?: any;
  licenseId?: string;
}

const toDateStr = (val?: any): string => {
  if (!val) return "";
  try {
    const d = new Date(val);
    if (!isNaN(d.getTime())) return d.toISOString().split("T")[0];
  } catch {}
  return "";
};

const addYearsFromToday = (years: number): string => {
  const d = new Date();
  d.setFullYear(d.getFullYear() + years);
  return d.toISOString().split("T")[0];
};

export default function LicenseForm({ onSuccess, onCancel, initialData, licenseId }: LicenseFormProps) {
  const { settings, activeSisterConcern } = useSettings();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const defaultCompany =
    settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";

  const existingAllocatedCount =
    (Array.isArray(initialData?.assignedUsers) ? initialData.assignedUsers.length : 0) +
    (Array.isArray(initialData?.assignedAssets) ? initialData.assignedAssets.length : 0);

  const [assignmentType, setAssignmentType] = useState<"user" | "device" | "both">(
    initialData?.assignmentType ||
      ((initialData?.assignedAssets?.length || 0) > 0 && (initialData?.assignedUsers?.length || 0) === 0
        ? "device"
        : "user")
  );
  const [sisterConcern, setSisterConcern] = useState<string>(
    initialData?.sisterConcern || (activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany)
  );
  const [name, setName] = useState<string>(initialData?.name || "");
  const [licenseKey, setLicenseKey] = useState<string>(initialData?.licenseKey || "");
  const [expiryDate, setExpiryDate] = useState<string>(toDateStr(initialData?.expiryDate));
  const [cost, setCost] = useState<string>(
    initialData?.cost !== undefined && initialData?.cost !== null ? String(initialData.cost) : "0"
  );
  const [maxInstallations, setMaxInstallations] = useState<number>(
    Number(initialData?.maxInstallations) || (assignmentType === "device" ? 1 : 10)
  );
  const [installations, setInstallations] = useState<number>(
    initialData?.installations !== undefined ? Number(initialData.installations) : existingAllocatedCount
  );

  const currency = settings.currency || "BDT";
  const parsedCost = parseFloat(cost) || 0;
  const safeMax = Math.max(1, maxInstallations || 1);
  const safeInst = Math.max(0, installations || 0);
  const utilizationPct = Math.min(100, Math.round((safeInst / safeMax) * 100));
  const isOverAllocated = safeInst > safeMax;
  const costPerUnit = safeMax > 0 ? parsedCost / safeMax : 0;

  const handleAssignmentTypeChange = (nextType: "user" | "device" | "both") => {
    setAssignmentType(nextType);
    if (!licenseId && !initialData?.maxInstallations) {
      if (nextType === "device" && maxInstallations === 10) {
        setMaxInstallations(1);
      } else if (nextType === "user" && maxInstallations === 1) {
        setMaxInstallations(10);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const maxInst = Math.max(1, Number(maxInstallations) || 1);
      const currentInst = Math.max(0, Number(installations) || existingAllocatedCount);
      const chosenCompany =
        sisterConcern ||
        initialData?.sisterConcern ||
        (activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany);

      const licenseData = {
        name: name.trim(),
        licenseKey: licenseKey.trim(),
        sisterConcern: chosenCompany,
        assignmentType,
        expiryDate: expiryDate || new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().split("T")[0],
        cost: parseFloat(cost) || 0,
        maxInstallations: maxInst,
        installations: currentInst,
        assignedUsers: initialData?.assignedUsers || [],
        assignedAssets: initialData?.assignedAssets || [],
        complianceStatus: currentInst > maxInst ? "Non-Compliant" : "Compliant",
        updatedAt: serverTimestamp(),
      };

      if (licenseId) {
        await updateDoc(doc(db, "licenses", licenseId), licenseData);
      } else {
        await addDoc(collection(db, "licenses"), {
          ...licenseData,
          createdAt: serverTimestamp(),
        });
      }

      onSuccess();
    } catch (err: any) {
      try {
        handleFirestoreError(
          err,
          licenseId ? OperationType.UPDATE : OperationType.CREATE,
          licenseId ? `licenses/${licenseId}` : "licenses"
        );
      } catch {}
      setError(err?.message || "Failed to save license record.");
    } finally {
      setLoading(false);
    }
  };

  const inputBase =
    "w-full h-10 pl-10 pr-3.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-mainetti-800 focus:ring-2 focus:ring-mainetti-800/15 outline-none transition-all";

  const TargetIcon = assignmentType === "device" ? Server : assignmentType === "both" ? Layers : Users;

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Live License Utilization & Compliance Strip */}
      <div className="px-4 py-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-mainetti-800 text-white flex items-center justify-center shrink-0 shadow-xs">
              <TargetIcon size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {name.trim() ||
                  (assignmentType === "device" ? "New Device / Appliance License" : "New Software License")}
              </p>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                <span>
                  {assignmentType === "device"
                    ? "Device / Hardware"
                    : assignmentType === "both"
                    ? "User & Device"
                    : "User / Employee"}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{sisterConcern}</span>
                {expiryDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">Renews {expiryDate}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="text-right shrink-0">
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {currency} {parsedCost.toLocaleString()}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {parsedCost > 0
                ? `${currency} ${Math.round(costPerUnit).toLocaleString()} / ${
                    assignmentType === "device" ? "node" : "seat"
                  }`
                : isOverAllocated
                ? "Over-Allocated"
                : "Compliant"}
            </p>
          </div>
        </div>

        {/* Utilization Progress Bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              Allocation: <strong className="text-slate-800 dark:text-slate-200">{safeInst}</strong> of{" "}
              <strong className="text-slate-800 dark:text-slate-200">{safeMax}</strong>{" "}
              {assignmentType === "device" ? "devices" : "seats"}
            </span>
            <span
              className={`font-semibold ${
                isOverAllocated
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
            >
              {isOverAllocated ? "Non-Compliant (Exceeds Limit)" : `${utilizationPct}% Used · Compliant`}
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                isOverAllocated
                  ? "bg-rose-600"
                  : utilizationPct >= 90
                  ? "bg-amber-500"
                  : "bg-mainetti-800"
              }`}
              style={{ width: `${utilizationPct}%` }}
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 rounded-xl text-xs font-semibold border border-red-200 dark:border-red-800 flex items-center gap-2.5">
          <AlertCircle size={16} className="text-red-600 dark:text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Assignment Target Selector */}
      <div className="space-y-2">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          License Assignment Target *
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[
            { id: "user", label: "User / Employee", desc: "M365, Adobe, SaaS seats", icon: Users },
            { id: "device", label: "Device / Hardware", desc: "Firewall, Server, Switch", icon: Server },
            { id: "both", label: "User & Device", desc: "Hybrid allocation", icon: Layers },
          ].map((opt) => {
            const Icon = opt.icon;
            const active = assignmentType === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleAssignmentTypeChange(opt.id as "user" | "device" | "both")}
                className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  active
                    ? "bg-mainetti-800 text-white border-mainetti-800 shadow-xs"
                    : "bg-slate-50 dark:bg-slate-800/60 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <Icon
                  size={16}
                  className={`mt-0.5 shrink-0 ${active ? "text-white" : "text-slate-500 dark:text-slate-400"}`}
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold leading-tight">{opt.label}</p>
                  <p
                    className={`text-[11px] mt-0.5 truncate ${
                      active ? "text-white/80" : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {opt.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* License Details */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="md:col-span-2 space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Sister Concern / Owning Company *
          </label>
          <div className="relative">
            <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
            <select
              required
              name="sisterConcern"
              value={sisterConcern}
              onChange={(e) => setSisterConcern(e.target.value)}
              className={`${inputBase} pr-9 appearance-none cursor-pointer`}
            >
              {(settings.sisterConcerns && settings.sisterConcerns.length > 0
                ? settings.sisterConcerns
                : [{ id: "def", name: defaultCompany, code: "DEF", location: "HQ" }]
              ).map((sc) => (
                <option key={sc.id} value={sc.name}>
                  {sc.name} ({sc.code}) — {sc.location}
                </option>
              ))}
              <option value="Enterprise Shared">Enterprise Shared (All Sister Concerns)</option>
            </select>
            <ChevronDown
              size={15}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
          </div>
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Software / Device License Name *
          </label>
          <div className="relative">
            <FileText className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              required
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                assignmentType === "device"
                  ? "e.g. FortiGate 60F UTM Subscription / Sophos XGS Firewall License"
                  : "e.g. Microsoft 365 Business Standard / Adobe Creative Cloud"
              }
              className={inputBase}
            />
          </div>
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            License Key / Activation Code *
          </label>
          <div className="relative">
            <Key className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              required
              name="licenseKey"
              value={licenseKey}
              onChange={(e) => setLicenseKey(e.target.value)}
              placeholder="XXXXX-XXXXX-XXXXX-XXXXX or Appliance / SaaS Portal ID"
              className={`${inputBase} font-mono`}
            />
          </div>
        </div>
      </div>

      {/* Renewal, Cost & Seat Capacity */}
      <div className="pt-5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Expiry / Renewal Date *
            </label>
            <div className="flex items-center gap-1">
              {[1, 2, 3].map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setExpiryDate(addYearsFromToday(yr))}
                  className="px-1.5 py-0.5 text-[11px] font-semibold text-mainetti-800 dark:text-mainetti-300 bg-mainetti-50 dark:bg-mainetti-900/30 hover:bg-mainetti-100 dark:hover:bg-mainetti-900/50 rounded-md transition-colors cursor-pointer"
                >
                  +{yr}y
                </button>
              ))}
            </div>
          </div>
          <div className="relative">
            <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              required
              name="expiryDate"
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className={`${inputBase} tabular-nums`}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Annual Cost / Subscription Fee ({currency}) *
          </label>
          <div className="relative">
            <Banknote className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              required
              name="cost"
              type="number"
              step="0.01"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              placeholder="0.00"
              className={`${inputBase} tabular-nums`}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {assignmentType === "device" ? "Total Device Licenses / Nodes *" : "Total Available Seats *"}
            </label>
            <div className="flex items-center gap-1">
              {(assignmentType === "device" ? [1, 2, 5] : [1, 10, 25, 50]).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setMaxInstallations(n)}
                  className={`px-1.5 py-0.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer tabular-nums ${
                    maxInstallations === n
                      ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMaxInstallations((v) => Math.max(1, v - 1))}
              aria-label="Decrease total seats"
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 shrink-0 cursor-pointer"
            >
              <Minus size={15} />
            </button>
            <input
              required
              name="maxInstallations"
              type="number"
              min={1}
              value={maxInstallations}
              onChange={(e) => setMaxInstallations(Math.max(1, parseInt(e.target.value, 10) || 1))}
              className="w-full h-10 px-3 text-center bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:border-mainetti-800 outline-none tabular-nums"
            />
            <button
              type="button"
              onClick={() => setMaxInstallations((v) => v + 1)}
              aria-label="Increase total seats"
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 shrink-0 cursor-pointer"
            >
              <Plus size={15} />
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Currently Assigned / Installed
          </label>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setInstallations((v) => Math.max(0, v - 1))}
              aria-label="Decrease assigned count"
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 shrink-0 cursor-pointer"
            >
              <Minus size={15} />
            </button>
            <input
              required
              name="installations"
              type="number"
              min={0}
              value={installations}
              onChange={(e) => setInstallations(Math.max(0, parseInt(e.target.value, 10) || 0))}
              className="w-full h-10 px-3 text-center bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:border-mainetti-800 outline-none tabular-nums"
            />
            <button
              type="button"
              onClick={() => setInstallations((v) => v + 1)}
              aria-label="Increase assigned count"
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 shrink-0 cursor-pointer"
            >
              <Plus size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Sticky Footer Action Bar */}
      <div className="sticky -bottom-5 sm:-bottom-6 -mx-5 sm:-mx-6 px-5 sm:px-6 py-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="px-5 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors text-sm cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-2.5 bg-mainetti-800 text-white rounded-xl font-semibold hover:bg-mainetti-900 transition-colors shadow-sm disabled:opacity-50 text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
          <span>{loading ? (licenseId ? "Updating..." : "Adding...") : licenseId ? "Update License" : "Add License"}</span>
        </button>
      </div>
    </form>
  );
}
