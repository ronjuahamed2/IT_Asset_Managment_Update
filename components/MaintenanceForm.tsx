"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Wrench,
  Calendar,
  Banknote,
  User,
  FileText,
  Monitor,
  AlertCircle,
  Loader2,
  Search,
  ChevronDown,
  Check,
  ArrowRight,
} from "lucide-react";
import { collection, addDoc, updateDoc, doc, serverTimestamp, getDoc, getDocs } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { useSettings } from "@/context/SettingsContext";

interface AssetOption {
  id: string;
  name: string;
  serialNumber?: string;
  assetTag?: string;
  category?: string;
  sisterConcern?: string;
  employeeId?: string | null;
  employee?: { name: string };
  status?: string;
}

interface MaintenanceFormProps {
  assetId?: string;
  initialData?: any;
  onSuccess: () => void;
  onCancel: () => void;
}

const MAINTENANCE_TYPES = [
  "Hardware Repair",
  "Screen Replacement",
  "Battery / Power Service",
  "OS & Software Reinstall",
  "Routine Preventative Check",
  "Cleaning & Fan Dusting",
  "RAM / SSD Upgrade",
];

const MAINTENANCE_STATUSES = [
  { value: "Scheduled", label: "Scheduled", activeClass: "bg-sky-600 text-white" },
  { value: "In Progress", label: "In Progress", activeClass: "bg-amber-600 text-white" },
  { value: "Completed", label: "Completed", activeClass: "bg-emerald-600 text-white" },
  { value: "Cancelled", label: "Cancelled", activeClass: "bg-slate-600 text-white" },
];

export default function MaintenanceForm({ assetId, initialData, onSuccess, onCancel }: MaintenanceFormProps) {
  const { settings, activeSisterConcern } = useSettings();
  const [availableAssets, setAvailableAssets] = useState<AssetOption[]>([]);
  const [loadingAssets, setLoadingAssets] = useState(true);
  const [assetSearch, setAssetSearch] = useState("");

  const defaultCompany =
    settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";
  const currency = settings.currency || "BDT";

  const [formData, setFormData] = useState({
    assetId: assetId || initialData?.assetId || "",
    maintenanceType: initialData?.maintenanceType || "Hardware Repair",
    status: initialData?.status || "Scheduled",
    scheduledDate: initialData?.scheduledDate
      ? new Date(initialData.scheduledDate).toISOString().split("T")[0]
      : new Date().toISOString().split("T")[0],
    cost: initialData?.cost || 0,
    notes: initialData?.notes || "",
    performedBy: initialData?.performedBy || "",
    sisterConcern:
      initialData?.sisterConcern || (activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany),
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchAssets = async () => {
      try {
        const snap = await getDocs(collection(db, "assets"));
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data() } as AssetOption));
        setAvailableAssets(data);
      } catch (err) {
        console.error("Error fetching assets:", err);
      } finally {
        setLoadingAssets(false);
      }
    };
    fetchAssets();
  }, []);

  const filteredAssets = useMemo(() => {
    const q = assetSearch.toLowerCase().trim();
    if (!q) return availableAssets;
    return availableAssets.filter((a) => {
      if (a.id === formData.assetId) return true;
      return (
        (a.name || "").toLowerCase().includes(q) ||
        (a.serialNumber || "").toLowerCase().includes(q) ||
        (a.assetTag || "").toLowerCase().includes(q) ||
        (a.sisterConcern || "").toLowerCase().includes(q) ||
        (a.employee?.name || "").toLowerCase().includes(q)
      );
    });
  }, [availableAssets, assetSearch, formData.assetId]);

  const selectedAssetObj = useMemo(
    () => availableAssets.find((a) => a.id === formData.assetId) || null,
    [availableAssets, formData.assetId]
  );

  const handleAssetChange = (pickedAssetId: string) => {
    const found = availableAssets.find((a) => a.id === pickedAssetId);
    setFormData((prev) => ({
      ...prev,
      assetId: pickedAssetId,
      sisterConcern: found?.sisterConcern || prev.sisterConcern,
    }));
  };

  const formatAssetOptionLabel = (asset: AssetOption) => {
    const idPart = asset.serialNumber || asset.assetTag;
    const comp = asset.sisterConcern || defaultCompany;
    return `${asset.name}${idPart ? ` (${idPart})` : ""} · ${comp} · ${asset.status || "In Stock"}`;
  };

  const statusSyncNote = useMemo(() => {
    if (!selectedAssetObj) return "";
    if (formData.status === "Scheduled" || formData.status === "In Progress") {
      return `Asset status will auto-sync to "In Repair"`;
    }
    if (formData.status === "Completed") {
      return `Asset will auto-restore to "${selectedAssetObj.employeeId ? "Deployed" : "In Stock"}"`;
    }
    return "Asset inventory status remains unchanged";
  }, [selectedAssetObj, formData.status]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.assetId) {
      setError("Please select the hardware asset that requires maintenance.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      let assetInfo = initialData?.asset || { name: "Unknown", serialNumber: "" };
      let targetAsset = availableAssets.find((a) => a.id === formData.assetId);

      if (!targetAsset && formData.assetId) {
        const assetDoc = await getDoc(doc(db, "assets", formData.assetId));
        if (assetDoc.exists()) {
          targetAsset = { id: assetDoc.id, ...assetDoc.data() } as AssetOption;
        }
      }

      if (targetAsset) {
        assetInfo = {
          id: targetAsset.id,
          name: targetAsset.name,
          serialNumber: targetAsset.serialNumber || targetAsset.assetTag || "",
          category: targetAsset.category || "Hardware",
          sisterConcern: targetAsset.sisterConcern || formData.sisterConcern,
        };
      }

      const maintenanceData = {
        ...formData,
        asset: assetInfo,
        sisterConcern: assetInfo.sisterConcern || formData.sisterConcern || defaultCompany,
        updatedAt: serverTimestamp(),
      };

      if (initialData?.id) {
        await updateDoc(doc(db, "maintenance", initialData.id), maintenanceData);
      } else {
        await addDoc(collection(db, "maintenance"), {
          ...maintenanceData,
          createdAt: serverTimestamp(),
        });
      }

      if (formData.assetId) {
        try {
          const assetRef = doc(db, "assets", formData.assetId);
          if (formData.status === "In Progress" || formData.status === "Scheduled") {
            await updateDoc(assetRef, {
              status: "In Repair",
              updatedAt: serverTimestamp(),
            });
          } else if (formData.status === "Completed") {
            const nextStatus = targetAsset?.employeeId ? "Deployed" : "Purchased";
            await updateDoc(assetRef, {
              status: nextStatus,
              updatedAt: serverTimestamp(),
            });
          }

          await addDoc(collection(db, "asset_history"), {
            assetId: formData.assetId,
            asset: {
              name: assetInfo.name,
              serialNumber: assetInfo.serialNumber || "",
            },
            action: `Maintenance ${formData.status}: ${formData.maintenanceType} (${formData.notes || "Servicing"})`,
            timestamp: serverTimestamp(),
          });
        } catch (e) {
          console.warn("Notice updating asset status on maintenance:", e);
        }
      }

      onSuccess();
    } catch (err: any) {
      handleFirestoreError(
        err,
        initialData?.id ? OperationType.UPDATE : OperationType.CREATE,
        initialData?.id ? `maintenance/${initialData.id}` : "maintenance"
      );
      setError(err?.message || "Failed to save maintenance record.");
    } finally {
      setLoading(false);
    }
  };

  const inputBase =
    "w-full h-10 pl-10 pr-3.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-mainetti-800 focus:ring-2 focus:ring-mainetti-800/15 outline-none transition-all";

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Live Service Order Preview Strip */}
      <div className="px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-mainetti-800 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Wrench size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {selectedAssetObj?.name || initialData?.asset?.name || "Select Hardware Asset"}
              </p>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                <span>{formData.maintenanceType}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formData.scheduledDate}</span>
                {statusSyncNote && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-600 dark:text-slate-300 font-medium inline-flex items-center gap-1">
                      <ArrowRight size={11} />
                      {statusSyncNote}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {currency} {(Number(formData.cost) || 0).toLocaleString()}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{formData.status}</p>
          </div>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 rounded-xl text-xs font-semibold border border-red-200 dark:border-red-800 flex items-center gap-2.5">
          <AlertCircle size={16} className="text-red-600 dark:text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Select Hardware Asset with Instant Search */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Hardware Asset Under Maintenance *
          </label>
          <span className="text-xs text-slate-400 dark:text-slate-500">
            {loadingAssets ? "Loading inventory..." : `${filteredAssets.length} devices`}
          </span>
        </div>

        {!(Boolean(assetId) && !initialData) && availableAssets.length > 6 && (
          <div className="relative">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={assetSearch}
              onChange={(e) => setAssetSearch(e.target.value)}
              placeholder="Quick filter by asset name, serial, tag, or user..."
              className="w-full h-9 pl-9 pr-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:border-mainetti-800"
            />
          </div>
        )}

        <div className="relative">
          <Monitor className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
          <select
            required
            value={formData.assetId}
            onChange={(e) => handleAssetChange(e.target.value)}
            disabled={!!assetId && !initialData}
            className={`${inputBase} pr-9 appearance-none cursor-pointer disabled:opacity-65`}
          >
            <option value="">-- Choose Asset from Inventory --</option>
            {filteredAssets.map((asset) => (
              <option key={asset.id} value={asset.id}>
                {formatAssetOptionLabel(asset)}
              </option>
            ))}
          </select>
          <ChevronDown
            size={15}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
        </div>
      </div>

      {/* Maintenance Type Quick Grid */}
      <div className="space-y-2">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Maintenance Type *
        </label>
        <div className="flex flex-wrap gap-1.5">
          {MAINTENANCE_TYPES.map((type) => {
            const active = formData.maintenanceType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => setFormData({ ...formData, maintenanceType: type })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                  active
                    ? "bg-mainetti-800 text-white border-mainetti-800 shadow-xs"
                    : "bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                {type}
              </button>
            );
          })}
        </div>
      </div>

      {/* Status Segmented Control */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Maintenance Status *
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
          {MAINTENANCE_STATUSES.map((st) => {
            const active = formData.status === st.value;
            return (
              <button
                key={st.value}
                type="button"
                onClick={() => setFormData({ ...formData, status: st.value })}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? `${st.activeClass} shadow-xs`
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                }`}
              >
                {st.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Date, Cost & Technician */}
      <div className="pt-5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Scheduled Date *
          </label>
          <div className="relative">
            <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="date"
              required
              value={formData.scheduledDate}
              onChange={(e) => setFormData({ ...formData, scheduledDate: e.target.value })}
              className={`${inputBase} tabular-nums`}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Service Cost ({currency})
          </label>
          <div className="relative">
            <Banknote className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="number"
              step="0.01"
              value={formData.cost}
              onChange={(e) => setFormData({ ...formData, cost: parseFloat(e.target.value) || 0 })}
              className={`${inputBase} tabular-nums`}
              placeholder="0.00"
            />
          </div>
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Technician / Service Center
          </label>
          <div className="relative">
            <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              value={formData.performedBy}
              onChange={(e) => setFormData({ ...formData, performedBy: e.target.value })}
              className={inputBase}
              placeholder="e.g. Mainetti Internal IT Team / Dell Authorized Service"
            />
          </div>
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Service Notes &amp; Diagnostic Details
          </label>
          <div className="relative">
            <FileText className="absolute left-3.5 top-3 text-slate-400" size={16} />
            <textarea
              rows={3}
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-mainetti-800 focus:ring-2 focus:ring-mainetti-800/15 outline-none transition-all resize-none"
              placeholder="Describe the defect, parts replaced, or diagnostic steps taken..."
            />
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
          <span>{loading ? "Saving..." : initialData ? "Update Record" : "Schedule Service"}</span>
        </button>
      </div>
    </form>
  );
}
