"use client";

import { useState, useEffect } from "react";
import { 
  Building2, 
  Plus, 
  Trash2, 
  Pencil, 
  Lock, 
  Loader2, 
  CheckCircle2, 
  AlertCircle, 
  Layers, 
  Users, 
  X, 
  Check, 
  ShieldAlert 
} from "lucide-react";
import Card from "./Card";
import { useAuth } from "@/context/AuthContext";

import { 
  collection, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  onSnapshot, 
  serverTimestamp, 
  query, 
  orderBy 
} from "@/lib/data-client";
import { db } from "@/lib/firebase";

interface Department {
  id: string;
  name: string;
  createdAt?: any;
}

export default function DepartmentManagement() {
  const { user, isAdmin, canEdit } = useAuth();
  const canManageDepartments = isAdmin || canEdit("settings") || canEdit("departments");
  const [departments, setDepartments] = useState<Department[]>([]);
  const [employeeCounts, setEmployeeCounts] = useState<Record<string, number>>({});
  const [newDepartment, setNewDepartment] = useState("");
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Locked item warning modal/banner
  const [lockedModal, setLockedModal] = useState<{ name: string; count: number } | null>(null);

  // In-app Delete Confirmation Modal (Replaces browser window.confirm which is blocked in iframes)
  const [deleteModalDept, setDeleteModalDept] = useState<Department | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Listen to departments
  useEffect(() => {
    const q = query(collection(db, "departments"), orderBy("name", "asc"));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
        setDepartments(data);
        setLoading(false);
      },
      (err) => {
        console.warn("Departments listener note:", err);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // Listen to employees to determine which departments are in active use
  useEffect(() => {
    const unsubEmployees = onSnapshot(
      collection(db, "employees"),
      (snapshot) => {
        const counts: Record<string, number> = {};
        snapshot.docs.forEach((d) => {
          const dept = (d.data().department as string)?.trim();
          if (dept) {
            const key = dept.toLowerCase();
            counts[key] = (counts[key] || 0) + 1;
          }
        });
        setEmployeeCounts(counts);
      },
      (err) => {
        console.warn("Employees usage count error:", err);
      }
    );

    return () => unsubEmployees();
  }, []);

  const getUsageCount = (deptName: string) => {
    return employeeCounts[deptName.trim().toLowerCase()] || 0;
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageDepartments) return;
    const deptName = newDepartment.trim();
    if (!deptName) return;

    // Check duplicate
    if (departments.some(d => d.name.toLowerCase() === deptName.toLowerCase())) {
      setError(`Department "${deptName}" already exists.`);
      return;
    }

    setAdding(true);
    setError("");
    setSuccess("");

    try {
      await addDoc(collection(db, "departments"), {
        name: deptName,
        createdBy: user?.email || "ronjuahamed24@gmail.com",
        authorName: user?.displayName || "Ronju Ahamed (Admin)",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setNewDepartment("");
      setSuccess(`Department "${deptName}" added successfully!`);
      setTimeout(() => setSuccess(""), 4000);
    } catch (err: any) {
      console.error("Error adding department:", err);
      setError(err?.message || "Failed to add department. Please try again.");
    } finally {
      setAdding(false);
    }
  };

  const handleStartEdit = (dept: Department) => {
    const count = getUsageCount(dept.name);
    if (count > 0) {
      setLockedModal({ name: dept.name, count });
      return;
    }
    setEditingId(dept.id);
    setEditingName(dept.name);
    setError("");
  };

  const handleSaveEdit = async (deptId: string, oldName: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setError("Department name cannot be empty.");
      return;
    }

    // Double check usage rule before updating
    const usage = getUsageCount(oldName);
    if (usage > 0) {
      setEditingId(null);
      setLockedModal({ name: oldName, count: usage });
      setError(`Cannot modify "${oldName}" because it is currently assigned to ${usage} employee(s).`);
      return;
    }

    if (trimmed.toLowerCase() !== oldName.toLowerCase() && 
        departments.some(d => d.id !== deptId && d.name.toLowerCase() === trimmed.toLowerCase())) {
      setError(`Another department with name "${trimmed}" already exists.`);
      return;
    }

    setSavingEdit(true);
    setError("");

    try {
      await updateDoc(doc(db, "departments", deptId), {
        name: trimmed,
        updatedAt: serverTimestamp()
      });
      setEditingId(null);
      setSuccess(`Department renamed to "${trimmed}" successfully.`);
      setTimeout(() => setSuccess(""), 3500);
    } catch (err: any) {
      console.error("Error updating department:", err);
      setError("Failed to update department. Please try again.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleOpenDeleteModal = (dept: Department) => {
    const usage = getUsageCount(dept.name);
    if (usage > 0) {
      setLockedModal({ name: dept.name, count: usage });
      return;
    }
    setError("");
    setDeleteModalDept(dept);
  };

  const handleConfirmDelete = async () => {
    if (!deleteModalDept) return;

    setDeleting(true);
    setError("");

    try {
      await deleteDoc(doc(db, "departments", deleteModalDept.id));
      const deletedName = deleteModalDept.name;
      setDeleteModalDept(null);
      setSuccess(`Department "${deletedName}" removed successfully.`);
      setTimeout(() => setSuccess(""), 3500);
    } catch (err: any) {
      console.error("Error deleting department:", err);
      setError("Failed to delete department from database.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Card className="p-6 sm:p-8 rounded-2xl">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-5 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-mainetti-50 dark:bg-rose-950/50 text-mainetti-800 dark:text-rose-400 rounded-xl">
            <Building2 size={22} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">Departments</h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Create, edit, and manage organizational departments. Active departments in use by staff are protected.
            </p>
          </div>
        </div>
      </div>

      {/* Add Department Input Form */}
      {canManageDepartments && (
        <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="flex-1 relative">
            <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              value={newDepartment}
              onChange={(e) => setNewDepartment(e.target.value)}
              placeholder="Type department name (e.g. Information Technology (IT)) and press Add"
              className="w-full h-11 pl-10 pr-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/15 focus:border-mainetti-800 outline-none transition-all placeholder:text-slate-400"
            />
          </div>
          <button
            type="submit"
            disabled={adding || !newDepartment.trim()}
            className="px-5 h-11 bg-mainetti-800 text-white rounded-xl font-semibold text-xs hover:bg-mainetti-900 transition-colors shadow-sm disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            {adding ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
            <span>Add Department</span>
          </button>
        </form>
      )}

      {/* Alerts */}
      {error && (
        <div className="mb-6 p-4 bg-red-50 text-red-700 rounded-xl text-xs font-bold flex items-center gap-2.5 border border-red-200">
          <AlertCircle size={17} className="shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="mb-6 p-4 bg-emerald-50 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-2.5 border border-emerald-200">
          <CheckCircle2 size={17} className="shrink-0 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      {/* Department List */}
      <div className="space-y-4">
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 size={32} className="animate-spin text-mainetti-800" />
          </div>
        ) : departments.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {departments.map((dept) => {
              const inUseCount = getUsageCount(dept.name);
              const isLocked = inUseCount > 0;
              const isEditing = editingId === dept.id;

              return (
                <div
                  key={dept.id}
                  className={`flex items-center justify-between p-4 rounded-xl transition-all border ${
                    isEditing
                      ? "bg-white dark:bg-slate-900 border-mainetti-800 dark:border-rose-500 ring-2 ring-mainetti-800/10"
                      : "bg-slate-50 dark:bg-slate-800/60 hover:bg-white dark:hover:bg-slate-800 border-slate-200/70 dark:border-slate-700/80"
                  }`}
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0 pr-3">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isLocked
                        ? "bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-400"
                        : "bg-mainetti-100/60 dark:bg-rose-950/50 text-mainetti-800 dark:text-rose-400"
                    }`}>
                      {isLocked ? <Lock size={15} /> : <Layers size={16} />}
                    </div>

                    {isEditing ? (
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleSaveEdit(dept.id, dept.name);
                            if (e.key === "Escape") setEditingId(null);
                          }}
                          className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-mainetti-700 dark:border-rose-500 rounded-lg text-sm font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-mainetti-800"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(dept.id, dept.name)}
                          disabled={savingEdit || !editingName.trim()}
                          className="p-2 bg-mainetti-800 text-white rounded-lg hover:bg-mainetti-900 transition-colors shrink-0 disabled:opacity-50 cursor-pointer"
                          title="Save changes"
                        >
                          {savingEdit ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="p-2 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-200 rounded-lg hover:bg-slate-300 dark:hover:bg-slate-600 transition-colors shrink-0 cursor-pointer"
                          title="Cancel"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ) : (
                      <div className="min-w-0 flex flex-col">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {dept.name}
                        </span>
                        <span
                          className={`text-xs mt-0.5 tabular-nums ${
                            isLocked
                              ? "text-amber-700 dark:text-amber-400"
                              : "text-emerald-700 dark:text-emerald-400"
                          }`}
                        >
                          {isLocked ? `In Use · ${inUseCount} staff` : "Unused · Editable"}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  {!isEditing && canManageDepartments && (
                    <div className="flex items-center gap-1 shrink-0">
                      {isLocked ? (
                        <button
                          type="button"
                          onClick={() => setLockedModal({ name: dept.name, count: inUseCount })}
                          className="px-2.5 py-1.5 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer"
                          title="Click to view why this department cannot be modified"
                        >
                          <Lock size={12} />
                          <span>Protected</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStartEdit(dept)}
                            className="p-2 text-slate-400 hover:text-mainetti-800 dark:hover:text-rose-400 hover:bg-mainetti-50 dark:hover:bg-slate-700 rounded-lg transition-all cursor-pointer"
                            title={`Edit ${dept.name}`}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenDeleteModal(dept)}
                            className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/40 rounded-lg transition-all cursor-pointer"
                            title={`Delete ${dept.name}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-12 px-6 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
            <Building2 size={38} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
            <p className="text-slate-700 dark:text-slate-200 font-semibold text-sm mb-1">No departments added yet</p>
            <p className="text-slate-400 dark:text-slate-500 text-xs max-w-md mx-auto">
              Type a department name above and click &quot;Add Department&quot; to create your custom departments.
            </p>
          </div>
        )}
      </div>

      {/* Modal / Dialog when a user tries to modify or delete a department that is in use */}
      {lockedModal && (
        <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-gray-100 space-y-5">
            <div className="w-12 h-12 bg-amber-50 text-amber-700 rounded-2xl flex items-center justify-center mx-auto">
              <ShieldAlert size={26} />
            </div>

            <div className="text-center space-y-2">
              <h3 className="text-lg font-black text-gray-900">Department Cannot Be Modified</h3>
              <p className="text-xs text-gray-600 font-medium leading-relaxed">
                The department <strong className="text-gray-900">&quot;{lockedModal.name}&quot;</strong> is currently assigned to <strong className="text-mainetti-800">{lockedModal.count} employee(s)</strong>.
              </p>
              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl text-left text-[11px] text-amber-900 font-semibold space-y-1">
                <p>• To protect active employee records, used departments cannot be edited or deleted.</p>
                <p>• To modify or remove this department, reassign those {lockedModal.count} employee(s) to another department first.</p>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setLockedModal(null)}
                className="w-full py-3 bg-mainetti-800 text-white rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-mainetti-900 transition-all shadow-md shadow-mainetti-950/20 cursor-pointer"
              >
                I Understand
              </button>
            </div>
          </div>
        </div>
      )}
      {/* In-App Delete Confirmation Modal (Guaranteed to work inside iframes) */}
      {deleteModalDept && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-gray-100 space-y-5 animate-in zoom-in-95">
            <div className="w-14 h-14 bg-red-50 text-red-600 rounded-2xl flex items-center justify-center mx-auto">
              <Trash2 size={28} />
            </div>

            <div className="text-center space-y-2">
              <h3 className="text-xl font-black text-gray-900">Delete Department?</h3>
              <p className="text-sm text-gray-600">
                Are you sure you want to delete <strong className="text-gray-900">&quot;{deleteModalDept.name}&quot;</strong>?
              </p>
              <p className="text-xs text-gray-400">
                This department is currently unused and can be safely deleted.
              </p>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteModalDept(null)}
                disabled={deleting}
                className="flex-1 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="flex-1 py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-md shadow-red-700/20 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {deleting && <Loader2 size={16} className="animate-spin" />}
                <span>{deleting ? "Deleting..." : "Delete Department"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
