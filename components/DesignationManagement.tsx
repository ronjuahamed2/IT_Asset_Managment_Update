"use client";

import { useState } from "react";
import {
  Briefcase,
  Plus,
  Search,
  Pencil,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  Lock,
  AlertCircle,
  CheckCircle2,
  Loader2,
  RotateCcw,
} from "lucide-react";
import Modal from "@/components/Modal";
import Card from "@/components/Card";
import { useSettings, DEFAULT_DESIGNATIONS } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";

export default function DesignationManagement() {
  const {
    settings,
    addDesignation,
    updateDesignation,
    deleteDesignation,
    resetDesignations,
  } = useSettings();
  const { isAdmin, user, canEdit } = useAuth();

  const effectiveIsAdmin =
    isAdmin ||
    canEdit("settings") ||
    user?.email?.toLowerCase() === "ronjuahamed24@gmail.com" ||
    (user as any)?.username === "admin" ||
    (user as any)?.role === "Admin";

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState<{ old: string; next: string } | null>(null);
  const [deletingTitle, setDeletingTitle] = useState<string | null>(null);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [actionMessage, setActionMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const designations =
    settings.designations && settings.designations.length > 0
      ? settings.designations
      : DEFAULT_DESIGNATIONS;

  const filtered = designations.filter((d) =>
    d.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleOpenAdd = () => {
    if (!effectiveIsAdmin) {
      setActionMessage({
        type: "error",
        text: "Permission Denied: Only administrators can add predefined designations.",
      });
      return;
    }
    setActionMessage(null);
    setNewTitle("");
    setIsAddModalOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTitle.trim();
    if (!clean) return;
    if (designations.some((d) => d.toLowerCase() === clean.toLowerCase())) {
      setActionMessage({ type: "error", text: `Designation '${clean}' already exists.` });
      setIsAddModalOpen(false);
      return;
    }

    setIsSaving(true);
    try {
      await addDesignation(clean);
      setActionMessage({ type: "success", text: `Designation '${clean}' added to predefined list!` });
      setIsAddModalOpen(false);
    } catch (err: any) {
      setActionMessage({ type: "error", text: err?.message || "Failed to add designation." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTitle) return;
    const clean = editingTitle.next.trim();
    if (!clean) return;

    setIsSaving(true);
    try {
      await updateDesignation(editingTitle.old, clean);
      setActionMessage({
        type: "success",
        text: `Designation updated from '${editingTitle.old}' to '${clean}'.`,
      });
      setEditingTitle(null);
    } catch (err: any) {
      setActionMessage({ type: "error", text: err?.message || "Failed to update designation." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTitle) return;
    if (designations.length <= 1) {
      setActionMessage({
        type: "error",
        text: "At least one predefined designation must remain in the system.",
      });
      setDeletingTitle(null);
      return;
    }
    setIsSaving(true);
    try {
      await deleteDesignation(deletingTitle);
      setActionMessage({
        type: "success",
        text: `Designation '${deletingTitle}' removed from predefined list.`,
      });
      setDeletingTitle(null);
    } catch (err: any) {
      setActionMessage({ type: "error", text: err?.message || "Failed to delete designation." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmReset = async () => {
    setIsSaving(true);
    try {
      await resetDesignations();
      setActionMessage({
        type: "success",
        text: `Restored ${DEFAULT_DESIGNATIONS.length} default predefined designations.`,
      });
      setIsResetModalOpen(false);
    } catch (err: any) {
      setActionMessage({ type: "error", text: err?.message || "Failed to reset designations." });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="sticky top-[4.5rem] sm:top-[5rem] z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2.5 -mx-1 px-1 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800/70">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Briefcase size={22} className="text-mainetti-800 dark:text-rose-400" />
              <span>Predefined Designations</span>
            </h2>
            {effectiveIsAdmin ? (
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <ShieldCheck size={13} />
                Edit Enabled ({designations.length})
              </span>
            ) : (
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                <Lock size={13} />
                Read Only
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Predefine employee job titles &amp; roles. Users select directly from this dropdown in the Employee form.
          </p>
        </div>

        {effectiveIsAdmin ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsResetModalOpen(true)}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-xs transition-colors cursor-pointer"
              title="Restore default list"
            >
              <RotateCcw size={14} />
              <span className="hidden sm:inline">Restore Defaults</span>
            </button>
            <button
              type="button"
              onClick={handleOpenAdd}
              className="flex items-center justify-center gap-2 px-4 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-semibold text-xs transition-colors shadow-sm cursor-pointer"
            >
              <Plus size={15} />
              <span>Add Designation</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 px-3.5 py-2 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 shrink-0">
            <Lock size={14} />
            <span>Read-Only Mode</span>
          </div>
        )}
      </div>

      {actionMessage && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            actionMessage.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300"
              : "bg-red-50 dark:bg-rose-950/40 border-red-200 dark:border-rose-800/70 text-red-700 dark:text-rose-300"
          }`}
        >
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
            className="text-xs hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {!effectiveIsAdmin && (
        <div className="flex items-center gap-2.5 p-3.5 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-xl text-amber-800 dark:text-amber-300 text-xs font-medium">
          <ShieldAlert size={16} className="shrink-0" />
          <span>You are viewing predefined designations in read-only mode.</span>
        </div>
      )}

      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
        <input
          type="text"
          placeholder="Search predefined designations..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full h-10 pl-10 pr-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-mainetti-800/15 focus:border-mainetti-800 outline-none transition-all"
        />
      </div>

      <Card className="p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No matching designations found.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {filtered.map((title) => (
              <div
                key={title}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Briefcase size={14} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {title}
                  </span>
                </div>
                {effectiveIsAdmin && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingTitle({ old: title, next: title })}
                      className="p-1.5 text-slate-400 hover:text-mainetti-800 dark:hover:text-rose-400 hover:bg-white dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                      title="Rename Designation"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingTitle(title)}
                      className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
                      title="Remove Designation"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Add Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Add Predefined Designation"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider block">
              Designation / Role Title *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g. Senior Merchandiser, Deputy Manager (IT)"
              className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 outline-none"
            />
          </div>
          <div className="pt-3 border-t border-gray-100 dark:border-slate-800 flex gap-3">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setIsAddModalOpen(false)}
              className="flex-1 py-2.5 px-4 bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 text-gray-700 dark:text-slate-200 rounded-xl font-bold text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 py-2.5 px-4 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-bold text-xs cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSaving && <Loader2 size={14} className="animate-spin" />}
              <span>Add to Dropdown</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Modal */}
      <Modal
        isOpen={!!editingTitle}
        onClose={() => setEditingTitle(null)}
        title="Rename Predefined Designation"
      >
        {editingTitle && (
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider block">
                Designation Title *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={editingTitle.next}
                onChange={(e) => setEditingTitle({ ...editingTitle, next: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800 outline-none"
              />
            </div>
            <div className="pt-3 border-t border-gray-100 dark:border-slate-800 flex gap-3">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setEditingTitle(null)}
                className="flex-1 py-2.5 px-4 bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 text-gray-700 dark:text-slate-200 rounded-xl font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 py-2.5 px-4 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-bold text-xs cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isSaving && <Loader2 size={14} className="animate-spin" />}
                <span>Save Changes</span>
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Modal */}
      <Modal
        isOpen={!!deletingTitle}
        onClose={() => !isSaving && setDeletingTitle(null)}
        title="Remove Predefined Designation"
      >
        {deletingTitle && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Remove <strong>&quot;{deletingTitle}&quot;</strong> from the predefined designation dropdown? Existing employees holding this title will keep their saved title.
            </p>
            <div className="pt-3 border-t border-gray-100 dark:border-slate-800 flex gap-3">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setDeletingTitle(null)}
                className="flex-1 py-2.5 px-4 bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 rounded-xl font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 px-4 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                {isSaving ? "Removing..." : "Remove"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Reset Modal */}
      <Modal
        isOpen={isResetModalOpen}
        onClose={() => !isSaving && setIsResetModalOpen(false)}
        title="Restore Default Designations"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            This will reset the predefined designation dropdown back to the {DEFAULT_DESIGNATIONS.length} standard corporate roles.
          </p>
          <div className="pt-3 border-t border-gray-100 dark:border-slate-800 flex gap-3">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setIsResetModalOpen(false)}
              className="flex-1 py-2.5 px-4 bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 rounded-xl font-bold text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={handleConfirmReset}
              className="flex-1 py-2.5 px-4 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-bold text-xs cursor-pointer disabled:opacity-50"
            >
              {isSaving ? "Restoring..." : "Restore Defaults"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
