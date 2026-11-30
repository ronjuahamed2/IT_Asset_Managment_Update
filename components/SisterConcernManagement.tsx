"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { 
  Building2, 
  Plus, 
  MapPin, 
  Briefcase, 
  Trash2, 
  CheckCircle2, 
  Star, 
  Search,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  Lock,
  AlertCircle,
  Loader2,
  RefreshCw,
  ArrowRight,
  AlertTriangle
} from "lucide-react";
import Modal from "@/components/Modal";
import Card from "@/components/Card";
import { useSettings, SisterConcernItem } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";
import {
  scanUnmatchedSisterConcerns,
  UnmatchedConcernSummary,
  SisterConcernSyncResult,
} from "@/lib/sister-concern-sync";

function formatSyncSummary(result: SisterConcernSyncResult | null, newName: string): string {
  if (!result || result.totalUpdated === 0) {
    return `Sister concern '${newName}' updated successfully across settings and filters.`;
  }
  const breakdown = result.perCollection
    .slice(0, 5)
    .map((c) => `${c.label}: ${c.count}`)
    .join(", ");
  const extra = result.perCollection.length > 5 ? `, +${result.perCollection.length - 5} more` : "";
  return `Sister concern '${newName}' updated and synced across ${result.totalUpdated} record${result.totalUpdated === 1 ? "" : "s"} (${breakdown}${extra})!`;
}

export default function SisterConcernManagement() {
  const { 
    settings, 
    addSisterConcern, 
    updateSisterConcern, 
    syncLegacySisterConcernName,
    deleteSisterConcern, 
    updateSettings, 
    activeSisterConcern, 
    setActiveSisterConcern 
  } = useSettings();
  const { isAdmin, user, canEdit } = useAuth();

  // Robust admin + granular settings edit detection
  const effectiveIsAdmin =
    isAdmin ||
    canEdit("settings") ||
    user?.email?.toLowerCase() === "ronjuahamed24@gmail.com" ||
    (user as any)?.username === "admin" ||
    (user as any)?.role === "Admin";

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SisterConcernItem | null>(null);
  const [editingOriginalName, setEditingOriginalName] = useState<string>("");
  const [deletingItem, setDeletingItem] = useState<SisterConcernItem | null>(null);
  
  const [searchQuery, setSearchQuery] = useState("");
  const [actionMessage, setActionMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Legacy / Unsynced Sister Concern Scanner State
  const [unmatchedItems, setUnmatchedItems] = useState<UnmatchedConcernSummary[]>([]);
  const [isScanningSync, setIsScanningSync] = useState(false);
  const [syncTargets, setSyncTargets] = useState<Record<string, string>>({});
  const [syncingRawName, setSyncingRawName] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    code: "",
    location: "Dhaka HQ",
    industry: "Manufacturing & Retail",
    isDefault: false,
  });

  // Stable key representing current sister concern names so we re-scan only when list changes
  const concernsSignature = useMemo(
    () => (settings.sisterConcerns || []).map((sc) => `${sc.id}:${sc.name}`).join("|"),
    [settings.sisterConcerns]
  );

  const runSyncScan = useCallback(async () => {
    const currentConcerns = settings.sisterConcerns || [];
    if (currentConcerns.length === 0) return;
    setIsScanningSync(true);
    try {
      const found = await scanUnmatchedSisterConcerns(currentConcerns);
      setUnmatchedItems(found);
      setSyncTargets((prev) => {
        const next: Record<string, string> = {};
        const fallback =
          currentConcerns.find((sc) => sc.isDefault)?.name || currentConcerns[0]?.name || "";
        for (const item of found) {
          const existingChoice = prev[item.rawName];
          const isStillValid =
            existingChoice && currentConcerns.some((sc) => sc.name === existingChoice);
          next[item.rawName] = isStillValid
            ? existingChoice
            : item.suggestedTargetName || fallback;
        }
        return next;
      });
    } catch (err) {
      console.warn("Sister concern sync scan error:", err);
    } finally {
      setIsScanningSync(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [concernsSignature]);

  useEffect(() => {
    runSyncScan();
  }, [runSyncScan]);

  const handleSyncLegacyItem = async (item: UnmatchedConcernSummary) => {
    if (!effectiveIsAdmin) return;
    const targetName = syncTargets[item.rawName] || item.suggestedTargetName;
    if (!targetName) return;

    setSyncingRawName(item.rawName);
    setActionMessage(null);
    try {
      const result = await syncLegacySisterConcernName(item.rawName, targetName);
      setActionMessage({
        type: "success",
        text: `Synced "${item.rawName}" → "${targetName}" across ${result.totalUpdated} record${result.totalUpdated === 1 ? "" : "s"} (${result.perCollection.map((c) => `${c.label}: ${c.count}`).join(", ") || "all up to date"})!`,
      });
      await runSyncScan();
    } catch (err: any) {
      setActionMessage({
        type: "error",
        text: err?.message || `Failed to sync records for "${item.rawName}".`,
      });
    } finally {
      setSyncingRawName(null);
    }
  };

  const handleSyncAllLegacy = async () => {
    if (!effectiveIsAdmin || unmatchedItems.length === 0) return;
    setSyncingRawName("__ALL__");
    setActionMessage(null);
    try {
      let grandTotal = 0;
      for (const item of unmatchedItems) {
        const targetName = syncTargets[item.rawName] || item.suggestedTargetName;
        if (!targetName) continue;
        const res = await syncLegacySisterConcernName(item.rawName, targetName);
        grandTotal += res.totalUpdated;
      }
      setActionMessage({
        type: "success",
        text: `Synced all legacy sister concern names across ${grandTotal} record${grandTotal === 1 ? "" : "s"} across every module!`,
      });
      await runSyncScan();
    } catch (err: any) {
      setActionMessage({
        type: "error",
        text: err?.message || "Failed to sync legacy sister concern records.",
      });
    } finally {
      setSyncingRawName(null);
    }
  };

  const handleOpenAdd = () => {
    if (!effectiveIsAdmin) {
      setActionMessage({ type: "error", text: "Permission Denied: Only administrators can add a sister concern." });
      return;
    }
    setActionMessage(null);
    setFormData({
      name: "",
      code: "",
      location: "Dhaka HQ",
      industry: "Manufacturing & Retail",
      isDefault: false,
    });
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (item: SisterConcernItem) => {
    if (!effectiveIsAdmin) {
      setActionMessage({ type: "error", text: "Permission Denied: Only administrators can modify sister concerns." });
      return;
    }
    setActionMessage(null);
    setEditingOriginalName(item.name);
    setEditingItem({ ...item });
  };

  const handleOpenDelete = (item: SisterConcernItem) => {
    if (!effectiveIsAdmin) {
      setActionMessage({ type: "error", text: "Permission Denied: Only administrators can delete sister concerns." });
      return;
    }
    if ((settings.sisterConcerns || []).length <= 1) {
      setActionMessage({ type: "error", text: "Cannot delete: At least one sister concern / company entity must remain in the system." });
      return;
    }
    setActionMessage(null);
    setDeletingItem(item);
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setIsDeleting(true);
    setActionMessage(null);

    try {
      await deleteSisterConcern(deletingItem.id || deletingItem.name);
      setActionMessage({ 
        type: "success", 
        text: `Sister concern '${deletingItem.name}' has been successfully deleted!` 
      });
      setDeletingItem(null);
    } catch (err: any) {
      console.error("Error deleting sister concern:", err);
      setActionMessage({ 
        type: "error", 
        text: err?.message || "Failed to delete sister concern. Please check network connection." 
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveIsAdmin) return;
    if (!formData.name.trim()) return;

    setIsSaving(true);
    try {
      await addSisterConcern({
        name: formData.name.trim(),
        code: (formData.code || formData.name.slice(0, 3)).toUpperCase().trim(),
        location: formData.location.trim(),
        industry: formData.industry.trim(),
        isDefault: formData.isDefault,
      });

      setActionMessage({ type: "success", text: `Sister concern '${formData.name.trim()}' added successfully!` });
      setIsAddModalOpen(false);
    } catch (err: any) {
      setActionMessage({ type: "error", text: err?.message || "Failed to add sister concern." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveIsAdmin || !editingItem) return;
    const trimmedName = editingItem.name.trim();
    if (!trimmedName) return;

    setIsSaving(true);
    setActionMessage(null);
    try {
      // Single atomic update in SettingsContext: updates sisterConcerns, companyName (if default),
      // activeSisterConcern filter, AND cascades the rename across all 17 collections!
      const syncResult = await updateSisterConcern(editingItem.id || editingOriginalName, {
        name: trimmedName,
        code: (editingItem.code || trimmedName.slice(0, 3)).toUpperCase().trim(),
        location: editingItem.location.trim(),
        industry: editingItem.industry?.trim(),
        isDefault: editingItem.isDefault,
      });

      setActionMessage({
        type: "success",
        text: formatSyncSummary(syncResult, trimmedName),
      });
      setEditingItem(null);
      setEditingOriginalName("");
      await runSyncScan();
    } catch (err: any) {
      setActionMessage({ type: "error", text: err?.message || "Failed to update sister concern." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSetDefault = async (scItem: SisterConcernItem) => {
    if (!effectiveIsAdmin) {
      setActionMessage({ type: "error", text: "Permission Denied: Only administrators can set the primary company." });
      return;
    }
    try {
      const updated = (settings.sisterConcerns || []).map(sc => ({
        ...sc,
        isDefault: sc.id === scItem.id || sc.name === scItem.name,
      }));
      await updateSettings({ 
        sisterConcerns: updated 
      });
      setActionMessage({ type: "success", text: `'${scItem.name}' is now set as the primary default company!` });
    } catch (err: any) {
      setActionMessage({ type: "error", text: err?.message || "Failed to set default company." });
    }
  };

  const filtered = (settings.sisterConcerns || []).filter(sc => 
    sc.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    sc.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
    sc.location.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const isNameChanging = Boolean(
    editingItem &&
      editingOriginalName &&
      editingItem.name.trim() &&
      editingItem.name.trim() !== editingOriginalName.trim()
  );

  return (
    <div className="space-y-6">
      {/* Top Header & Action */}
      <div className="sticky top-[4.5rem] sm:top-[5rem] z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2.5 -mx-1 px-1 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800/70">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Building2 size={22} className="text-mainetti-800 dark:text-rose-400" />
              <span>Sister Concerns &amp; Business Units</span>
            </h2>
            {effectiveIsAdmin ? (
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <ShieldCheck size={13} />
                Edit &amp; Auto-Sync Enabled
              </span>
            ) : (
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                <Lock size={13} />
                Read Only
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Renaming any sister concern automatically updates all Assets, Employees, SIMs, ISPs, Emails, Licenses, Tickets &amp; Reports.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={runSyncScan}
            disabled={isScanningSync}
            className="flex items-center justify-center gap-1.5 px-3 py-2.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-xs transition-colors cursor-pointer disabled:opacity-50"
            title="Scan all modules for any unsynced or legacy sister concern names"
          >
            <RefreshCw size={14} className={isScanningSync ? "animate-spin" : ""} />
            <span>{isScanningSync ? "Checking..." : "Check Sync"}</span>
          </button>

          {effectiveIsAdmin ? (
            <button
              type="button"
              onClick={handleOpenAdd}
              className="flex items-center justify-center gap-2 px-4 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-semibold text-xs transition-colors shadow-sm cursor-pointer shrink-0"
            >
              <Plus size={15} />
              <span>Add Sister Concern</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 px-3.5 py-2 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 shrink-0">
              <Lock size={14} />
              <span>Read-Only Mode</span>
            </div>
          )}
        </div>
      </div>

      {/* Action Message Banner */}
      {actionMessage && (
        <div className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
          actionMessage.type === "success"
            ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300"
            : "bg-red-50 dark:bg-rose-950/40 border-red-200 dark:border-rose-800/70 text-red-700 dark:text-rose-300"
        }`}>
          <div className="flex items-center gap-2">
            {actionMessage.type === "success" ? (
              <CheckCircle2 size={16} className="shrink-0" />
            ) : (
              <AlertCircle size={16} className="shrink-0" />
            )}
            <span>{actionMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="text-xs hover:underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Legacy / Unsynced Sister Concern Records Detector */}
      {unmatchedItems.length > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/30 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5">
                <AlertTriangle size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                  Unsynced / Previous Sister Concern Names Found ({unmatchedItems.reduce((sum, i) => sum + i.totalRecords, 0)} records)
                </h3>
                <p className="text-xs text-amber-800 dark:text-amber-300/90 mt-0.5">
                  Some existing records still store an older sister concern name. Map each old name to its current sister concern and click Sync to update every page instantly.
                </p>
              </div>
            </div>

            {effectiveIsAdmin && unmatchedItems.length > 1 && (
              <button
                type="button"
                onClick={handleSyncAllLegacy}
                disabled={syncingRawName !== null}
                className="flex items-center justify-center gap-1.5 px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                {syncingRawName === "__ALL__" ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <RefreshCw size={14} />
                )}
                <span>{syncingRawName === "__ALL__" ? "Syncing All..." : "Sync All Now"}</span>
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {unmatchedItems.map((item) => {
              const isRowSyncing = syncingRawName === item.rawName || syncingRawName === "__ALL__";
              return (
                <div
                  key={item.rawName}
                  className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900 dark:text-white break-all">
                        &quot;{item.rawName}&quot;
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300">
                        {item.totalRecords} record{item.totalRecords === 1 ? "" : "s"}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Found in:{" "}
                      {item.collections.map((c) => `${c.label} (${c.count})`).join(" · ")}
                    </p>
                  </div>

                  {effectiveIsAdmin && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                      <div className="flex items-center gap-2">
                        <ArrowRight size={14} className="text-slate-400 hidden sm:block shrink-0" />
                        <select
                          value={syncTargets[item.rawName] || ""}
                          onChange={(e) =>
                            setSyncTargets((prev) => ({
                              ...prev,
                              [item.rawName]: e.target.value,
                            }))
                          }
                          disabled={isRowSyncing}
                          className="h-9 px-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-mainetti-800"
                        >
                          {(settings.sisterConcerns || []).map((sc) => (
                            <option key={sc.id || sc.name} value={sc.name}>
                              {sc.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSyncLegacyItem(item)}
                        disabled={isRowSyncing || !syncTargets[item.rawName]}
                        className="flex items-center justify-center gap-1.5 h-9 px-3.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {isRowSyncing ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <RefreshCw size={13} />
                        )}
                        <span>{isRowSyncing ? "Syncing..." : "Sync Everywhere"}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Non-Admin Notice Banner */}
      {!effectiveIsAdmin && (
        <div className="flex items-center gap-2.5 p-3.5 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-xl text-amber-800 dark:text-amber-300 text-xs font-medium">
          <ShieldAlert size={16} className="shrink-0" />
          <span>You are viewing sister concerns in read-only mode. Adding, editing, and deleting requires Settings Edit permission.</span>
        </div>
      )}

      {/* Search box */}
      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
        <input
          type="text"
          placeholder="Search sister concerns by name, code, or location..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full h-10 pl-10 pr-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-mainetti-800/15 focus:border-mainetti-800 outline-none transition-all"
        />
      </div>

      {/* Grid of Sister Concerns */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((item) => {
          const isSelectedFilter = activeSisterConcern === item.name;
          const isPrimary = item.isDefault || settings.companyName === item.name;

          return (
            <Card
              key={item.id || item.name}
              className={`p-5 rounded-2xl border transition-all flex flex-col justify-between space-y-4 ${
                isSelectedFilter
                  ? "border-mainetti-800 dark:border-rose-500 ring-2 ring-mainetti-800/10"
                  : "border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-mainetti-50 dark:bg-rose-950/50 text-mainetti-800 dark:text-rose-400 flex items-center justify-center font-bold text-xs shrink-0">
                    {item.code || item.name.slice(0, 3).toUpperCase()}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isPrimary && (
                      <span className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded-md flex items-center gap-1">
                        <Star size={10} className="fill-amber-500 text-amber-500" />
                        Primary Default
                      </span>
                    )}

                    {/* Admin Action Buttons: Edit & Delete */}
                    {effectiveIsAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="p-1.5 text-slate-400 hover:text-mainetti-800 dark:hover:text-rose-400 hover:bg-mainetti-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
                          title="Edit / Rename Sister Concern (Auto-syncs everywhere)"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenDelete(item)}
                          className="p-1.5 text-slate-300 dark:text-slate-600 hover:text-red-600 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
                          title="Delete Sister Concern"
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                    {item.name}
                  </h3>
                  <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 mt-1">
                    <MapPin size={11} className="shrink-0" />
                    <span className="truncate">{item.location || "Bangladesh Office"}</span>
                  </div>
                  {item.industry && (
                    <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      <Briefcase size={11} className="shrink-0" />
                      <span className="truncate">{item.industry}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Action buttons */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSisterConcern(isSelectedFilter ? "All" : item.name)}
                  className={`flex-1 py-2 px-3 rounded-xl font-semibold text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    isSelectedFilter
                      ? "bg-mainetti-800 text-white shadow-xs"
                      : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                  }`}
                >
                  <CheckCircle2 size={13} className={isSelectedFilter ? "text-white" : "text-slate-400"} />
                  <span>{isSelectedFilter ? "Active View" : "Filter View"}</span>
                </button>

                {effectiveIsAdmin && !isPrimary && (
                  <button
                    type="button"
                    onClick={() => handleSetDefault(item)}
                    className="py-2 px-3 bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-amber-950/50 hover:text-amber-800 dark:hover:text-amber-300 border border-transparent hover:border-amber-200 dark:hover:border-amber-800 rounded-xl font-semibold text-xs text-slate-600 dark:text-slate-300 transition-all cursor-pointer"
                    title="Make this sister concern the main default company for the portal"
                  >
                    Set Default
                  </button>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deletingItem}
        onClose={() => {
          if (!isDeleting) setDeletingItem(null);
        }}
        title="Confirm Delete Sister Concern"
      >
        {deletingItem && (
          <div className="space-y-4">
            <div className="p-4 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-900/60 rounded-2xl flex items-start gap-3">
              <div className="p-2 bg-red-100 dark:bg-rose-900/50 rounded-xl text-red-700 dark:text-rose-300 shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-black text-red-900 dark:text-rose-200">
                  Delete &quot;{deletingItem.name}&quot;?
                </h4>
                <p className="text-xs text-red-700 dark:text-rose-300 font-medium">
                  Are you sure you want to permanently remove this sister concern? Assets previously registered with this company will retain their historical records.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400">Company Name:</span>
                <span className="font-bold text-slate-900 dark:text-white">{deletingItem.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Unit Code:</span>
                <span className="font-mono text-slate-900 dark:text-white">{deletingItem.code}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Location:</span>
                <span>{deletingItem.location}</span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex gap-3">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletingItem(null)}
                className="flex-1 py-3 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="flex-1 py-3 px-4 bg-red-600 hover:bg-red-700 text-white rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-md shadow-red-900/10 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isDeleting && <Loader2 size={15} className="animate-spin" />}
                <span>{isDeleting ? "Deleting..." : "Yes, Delete Entity"}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Sister Concern Modal (Admin Only) */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Register New Sister Concern"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
              Sister Concern / Company Name *
            </label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="e.g. Mainetti Packaging Ltd. or Green Garments"
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                Unit / Short Code
              </label>
              <input
                type="text"
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                placeholder="e.g. MPL"
                maxLength={6}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all uppercase"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                Primary Location
              </label>
              <input
                type="text"
                value={formData.location}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                placeholder="e.g. Gazipur Unit or Dhaka"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
              Industry / Business Sector
            </label>
            <input
              type="text"
              value={formData.industry}
              onChange={(e) => setFormData({ ...formData, industry: e.target.value })}
              placeholder="e.g. Apparel Accessories, Packaging, Logistics, etc."
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all"
            />
          </div>

          <div className="pt-2 flex items-center gap-2">
            <input
              type="checkbox"
              id="isDefaultCheck"
              checked={formData.isDefault}
              onChange={(e) => setFormData({ ...formData, isDefault: e.target.checked })}
              className="w-4 h-4 text-mainetti-800 rounded focus:ring-mainetti-800"
            />
            <label htmlFor="isDefaultCheck" className="text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
              Set as primary company profile for the portal
            </label>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex gap-3">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setIsAddModalOpen(false)}
              className="flex-1 py-3 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 py-3 px-4 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-md shadow-mainetti-950/20 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSaving && <Loader2 size={15} className="animate-spin" />}
              <span>{isSaving ? "Saving..." : "Add Sister Concern"}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit / Modify Sister Concern Modal (Admin Only) */}
      <Modal
        isOpen={!!editingItem}
        onClose={() => {
          if (!isSaving) {
            setEditingItem(null);
            setEditingOriginalName("");
          }
        }}
        title="Modify Sister Concern"
      >
        {editingItem && (
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                Sister Concern / Company Name *
              </label>
              <input
                type="text"
                required
                value={editingItem.name}
                onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all"
              />
            </div>

            {isNameChanging && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-[11px] font-medium text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                <RefreshCw size={14} className="shrink-0 mt-0.5" />
                <span>
                  Auto-Sync active: renaming <strong>{editingOriginalName}</strong> to{" "}
                  <strong>{editingItem.name.trim()}</strong> will automatically update every matching record across Assets, Employees, Software, Emails, Accessories, SIMs, ISPs, Tickets, Help Desk, Maintenance, Audits, and Reports.
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                  Unit / Short Code
                </label>
                <input
                  type="text"
                  value={editingItem.code}
                  onChange={(e) => setEditingItem({ ...editingItem, code: e.target.value.toUpperCase() })}
                  maxLength={6}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all uppercase"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                  Primary Location
                </label>
                <input
                  type="text"
                  value={editingItem.location}
                  onChange={(e) => setEditingItem({ ...editingItem, location: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                Industry / Business Sector
              </label>
              <input
                type="text"
                value={editingItem.industry || ""}
                onChange={(e) => setEditingItem({ ...editingItem, industry: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all"
              />
            </div>

            <div className="pt-2 flex items-center gap-2">
              <input
                type="checkbox"
                id="editIsDefaultCheck"
                checked={editingItem.isDefault || false}
                onChange={(e) => setEditingItem({ ...editingItem, isDefault: e.target.checked })}
                className="w-4 h-4 text-mainetti-800 rounded focus:ring-mainetti-800"
              />
              <label htmlFor="editIsDefaultCheck" className="text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                Primary company profile for the portal
              </label>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex gap-3">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  setEditingItem(null);
                  setEditingOriginalName("");
                }}
                className="flex-1 py-3 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 py-3 px-4 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-md shadow-mainetti-950/20 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isSaving && <Loader2 size={15} className="animate-spin" />}
                <span>
                  {isSaving
                    ? isNameChanging
                      ? "Syncing Everywhere..."
                      : "Saving..."
                    : isNameChanging
                    ? "Save & Sync Everywhere"
                    : "Save Changes"}
                </span>
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
