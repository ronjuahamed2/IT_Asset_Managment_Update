"use client";

import { useState } from "react";
import { 
  Tag, 
  Plus, 
  Search, 
  Pencil, 
  Trash2, 
  ShieldCheck, 
  ShieldAlert, 
  Lock,
  Layers,
  Laptop,
  Monitor,
  Smartphone,
  Tablet,
  Printer,
  Scan,
  Server,
  Network,
  MousePointer2,
  Package,
  AlertCircle,
  CheckCircle2,
  Loader2
} from "lucide-react";
import Modal from "@/components/Modal";
import Card from "@/components/Card";
import { useSettings, CategoryItem, DEFAULT_CATEGORIES } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";

export default function CategoryManagement() {
  const { settings, addCategory, updateCategory, deleteCategory } = useSettings();
  const { isAdmin, user, canEdit } = useAuth();

  const effectiveIsAdmin =
    isAdmin ||
    canEdit("settings") ||
    user?.email?.toLowerCase() === "ronjuahamed24@gmail.com" ||
    (user as any)?.username === "admin" ||
    (user as any)?.role === "Admin";

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryItem | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<CategoryItem | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [actionMessage, setActionMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [formData, setFormData] = useState({
    name: "",
    code: "",
    description: "",
  });

  const categories = settings.categories && settings.categories.length > 0 
    ? settings.categories 
    : DEFAULT_CATEGORIES;

  const handleOpenAdd = () => {
    if (!effectiveIsAdmin) {
      setActionMessage({ type: "error", text: "Permission Denied: Only administrators can create new asset categories." });
      return;
    }
    setActionMessage(null);
    setFormData({
      name: "",
      code: "",
      description: "",
    });
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (category: CategoryItem) => {
    if (!effectiveIsAdmin) {
      setActionMessage({ type: "error", text: "Permission Denied: Only administrators can modify asset categories." });
      return;
    }
    setActionMessage(null);
    setEditingCategory(category);
  };

  const handleOpenDelete = (category: CategoryItem) => {
    if (!effectiveIsAdmin) {
      setActionMessage({ type: "error", text: "Permission Denied: Only administrators can delete asset categories." });
      return;
    }
    if (categories.length <= 1) {
      setActionMessage({ type: "error", text: "Cannot delete: At least one asset category must remain in the system." });
      return;
    }
    setActionMessage(null);
    setDeletingCategory(category);
  };

  const handleConfirmDelete = async () => {
    if (!deletingCategory) return;
    setIsDeleting(true);
    setActionMessage(null);

    try {
      await deleteCategory(deletingCategory.id || deletingCategory.name);
      setActionMessage({ 
        type: "success", 
        text: `Category '${deletingCategory.name}' has been successfully deleted!` 
      });
      setDeletingCategory(null);
    } catch (err: any) {
      console.error("Error deleting category:", err);
      setActionMessage({ 
        type: "error", 
        text: err?.message || "Failed to delete category." 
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
      await addCategory({
        name: formData.name.trim(),
        code: (formData.code || formData.name.slice(0, 3)).toUpperCase().trim(),
        description: formData.description.trim(),
      });

      setActionMessage({ type: "success", text: `Category '${formData.name.trim()}' added successfully!` });
      setIsAddModalOpen(false);
    } catch (err: any) {
      setActionMessage({ type: "error", text: err?.message || "Failed to create category." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveIsAdmin || !editingCategory) return;
    if (!editingCategory.name.trim()) return;

    setIsSaving(true);
    try {
      await updateCategory(editingCategory.id, {
        name: editingCategory.name.trim(),
        code: (editingCategory.code || editingCategory.name.slice(0, 3)).toUpperCase().trim(),
        description: editingCategory.description?.trim(),
      });

      setActionMessage({ type: "success", text: `Category '${editingCategory.name.trim()}' updated successfully!` });
      setEditingCategory(null);
    } catch (err: any) {
      setActionMessage({ type: "error", text: err?.message || "Failed to update category." });
    } finally {
      setIsSaving(false);
    }
  };

  const getCategoryIcon = (name: string) => {
    const lower = name.toLowerCase();
    if (lower.includes("laptop") || lower.includes("notebook")) return <Laptop size={18} />;
    if (lower.includes("desktop") || lower.includes("pc")) return <Monitor size={18} />;
    if (lower.includes("monitor") || lower.includes("screen")) return <Monitor size={18} />;
    if (lower.includes("mobile") || lower.includes("phone")) return <Smartphone size={18} />;
    if (lower.includes("tablet") || lower.includes("ipad")) return <Tablet size={18} />;
    if (lower.includes("print")) return <Printer size={18} />;
    if (lower.includes("scan")) return <Scan size={18} />;
    if (lower.includes("server")) return <Server size={18} />;
    if (lower.includes("network") || lower.includes("router") || lower.includes("switch")) return <Network size={18} />;
    if (lower.includes("peripheral") || lower.includes("mouse") || lower.includes("keyboard")) return <MousePointer2 size={18} />;
    return <Package size={18} />;
  };

  const filtered = categories.filter(c => 
    c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (c.code && c.code.toLowerCase().includes(searchQuery.toLowerCase())) ||
    (c.description && c.description.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      {/* Header and Add Action */}
      <div className="sticky top-[4.5rem] sm:top-[5rem] z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2.5 -mx-1 px-1 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800/70">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Tag size={22} className="text-mainetti-800 dark:text-rose-400" />
              <span>Asset Categories</span>
            </h2>
            {effectiveIsAdmin ? (
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <ShieldCheck size={13} />
                Edit Enabled
              </span>
            ) : (
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                <Lock size={13} />
                Read Only
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Create, modify, and manage hardware classifications synced to Asset Registration forms and reports.
          </p>
        </div>

        {effectiveIsAdmin ? (
          <button
            type="button"
            onClick={handleOpenAdd}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-semibold text-xs transition-colors shadow-sm cursor-pointer shrink-0"
          >
            <Plus size={15} />
            <span>Add Category</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 px-3.5 py-2 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 shrink-0">
            <Lock size={14} />
            <span>Read-Only Mode</span>
          </div>
        )}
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
            className="text-xs hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Non-Admin Notice Banner */}
      {!effectiveIsAdmin && (
        <div className="flex items-center gap-2.5 p-3.5 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-xl text-amber-800 dark:text-amber-300 text-xs font-medium">
          <ShieldAlert size={16} className="shrink-0" />
          <span>You are viewing categories in read-only mode. Modifying categories requires Settings Edit permission.</span>
        </div>
      )}

      {/* Search box */}
      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
        <input
          type="text"
          placeholder="Search categories by name, code or description..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full h-10 pl-10 pr-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-mainetti-800/15 focus:border-mainetti-800 outline-none transition-all"
        />
      </div>

      {/* Categories Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((cat) => (
          <Card
            key={cat.id || cat.name}
            className="p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between space-y-4"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-mainetti-50 dark:bg-rose-950/50 text-mainetti-800 dark:text-rose-400 flex items-center justify-center font-bold text-xs shrink-0">
                  {getCategoryIcon(cat.name)}
                </div>

                <div className="flex items-center gap-1.5">
                  {cat.code && (
                    <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400">
                      {cat.code}
                    </span>
                  )}
                  {effectiveIsAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(cat)}
                        className="p-1.5 text-slate-400 hover:text-mainetti-800 dark:hover:text-rose-400 hover:bg-mainetti-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                        title="Edit / Modify Category"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenDelete(cat)}
                        className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
                        title="Delete Category"
                      >
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                  {cat.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                  {cat.description || "Hardware & infrastructure asset category"}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-medium text-slate-400 dark:text-slate-500">
              <span className="flex items-center gap-1.5">
                <Layers size={12} />
                Active in Asset Forms
              </span>
            </div>
          </Card>
        ))}
      </div>

      {/* Delete Confirmation Modal (In-App Modal, No Browser Confirm!) */}
      <Modal
        isOpen={!!deletingCategory}
        onClose={() => {
          if (!isDeleting) setDeletingCategory(null);
        }}
        title="Confirm Delete Asset Category"
      >
        {deletingCategory && (
          <div className="space-y-4">
            <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-3">
              <div className="p-2 bg-red-100 rounded-xl text-red-700 shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-black text-red-900">
                  Delete category &quot;{deletingCategory.name}&quot;?
                </h4>
                <p className="text-xs text-red-700 font-medium">
                  Are you sure you want to permanently remove this asset category? Existing assets already assigned to this category will preserve their classification.
                </p>
              </div>
            </div>

            <div className="bg-gray-50 p-3.5 rounded-xl border border-gray-100 text-xs font-semibold text-gray-700 space-y-1">
              <div className="flex justify-between">
                <span className="text-gray-400">Category Name:</span>
                <span className="font-bold text-gray-900">{deletingCategory.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Category Code:</span>
                <span className="font-mono text-gray-900">{deletingCategory.code || "N/A"}</span>
              </div>
            </div>

            <div className="pt-3 border-t border-gray-100 flex gap-3">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletingCategory(null)}
                className="flex-1 py-3 px-4 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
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
                <span>{isDeleting ? "Deleting..." : "Yes, Delete Category"}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Category Modal (Admin Only) */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Add New Asset Category"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider block">
              Category Name *
            </label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="e.g. Projector, Conference Device, Audio System"
              className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold focus:bg-white focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider block">
              Category Code / Prefix
            </label>
            <input
              type="text"
              value={formData.code}
              onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
              placeholder="e.g. PRJ, CNF, AUD"
              maxLength={6}
              className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono font-bold focus:bg-white focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all uppercase"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider block">
              Description / Notes
            </label>
            <textarea
              rows={2}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Describe the hardware items covered by this category"
              className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all resize-none"
            />
          </div>

          <div className="pt-3 border-t border-gray-100 flex gap-3">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setIsAddModalOpen(false)}
              className="flex-1 py-3 px-4 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 py-3 px-4 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-md shadow-mainetti-950/20 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSaving && <Loader2 size={15} className="animate-spin" />}
              <span>{isSaving ? "Saving..." : "Create Category"}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit / Modify Category Modal (Admin Only) */}
      <Modal
        isOpen={!!editingCategory}
        onClose={() => setEditingCategory(null)}
        title="Modify Asset Category"
      >
        {editingCategory && (
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider block">
                Category Name *
              </label>
              <input
                type="text"
                required
                value={editingCategory.name}
                onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold focus:bg-white focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider block">
                Category Code / Prefix
              </label>
              <input
                type="text"
                value={editingCategory.code || ""}
                onChange={(e) => setEditingCategory({ ...editingCategory, code: e.target.value.toUpperCase() })}
                maxLength={6}
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono font-bold focus:bg-white focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all uppercase"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider block">
                Description / Notes
              </label>
              <textarea
                rows={2}
                value={editingCategory.description || ""}
                onChange={(e) => setEditingCategory({ ...editingCategory, description: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all resize-none"
              />
            </div>

            <div className="pt-3 border-t border-gray-100 flex gap-3">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setEditingCategory(null)}
                className="flex-1 py-3 px-4 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 py-3 px-4 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-md shadow-mainetti-950/20 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isSaving && <Loader2 size={15} className="animate-spin" />}
                <span>{isSaving ? "Saving..." : "Save Changes"}</span>
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
