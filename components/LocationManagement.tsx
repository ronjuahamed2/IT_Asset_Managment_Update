"use client";

import { useState, useEffect } from "react";
import { 
  MapPin, 
  Plus, 
  Trash2, 
  Pencil, 
  Loader2, 
  CheckCircle2, 
  AlertCircle, 
  Navigation, 
  X, 
  Check, 
  AlertTriangle 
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

interface LocationItem {
  id: string;
  name: string;
  createdAt?: any;
}

export default function LocationManagement() {
  const { user, isAdmin, canEdit } = useAuth();
  const canManageLocations = isAdmin || canEdit("settings") || canEdit("locations");
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [usageCounts, setUsageCounts] = useState<Record<string, number>>({});
  const [newLocation, setNewLocation] = useState("");
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // In-app Delete Confirmation Modal (Replaces browser window.confirm which is blocked in iframes)
  const [deleteModalLoc, setDeleteModalLoc] = useState<LocationItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Listen to locations collection
  useEffect(() => {
    const q = query(collection(db, "locations"), orderBy("name", "asc"));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
        setLocations(data);
        setLoading(false);
      },
      (err) => {
        console.warn("Locations listener note:", err);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // Listen to employees and assets to check usage counts
  useEffect(() => {
    let empCounts: Record<string, number> = {};
    let assetCounts: Record<string, number> = {};

    const updateCombined = () => {
      const combined: Record<string, number> = {};
      Object.keys(empCounts).forEach(k => {
        combined[k] = (combined[k] || 0) + empCounts[k];
      });
      Object.keys(assetCounts).forEach(k => {
        combined[k] = (combined[k] || 0) + assetCounts[k];
      });
      setUsageCounts(combined);
    };

    const unsubEmployees = onSnapshot(
      collection(db, "employees"),
      (snapshot) => {
        const counts: Record<string, number> = {};
        snapshot.docs.forEach((d) => {
          const loc = (d.data().location as string)?.trim();
          if (loc) {
            const key = loc.toLowerCase();
            counts[key] = (counts[key] || 0) + 1;
          }
        });
        empCounts = counts;
        updateCombined();
      },
      (err) => console.warn("Employees count note:", err)
    );

    const unsubAssets = onSnapshot(
      collection(db, "assets"),
      (snapshot) => {
        const counts: Record<string, number> = {};
        snapshot.docs.forEach((d) => {
          const loc = (d.data().location as string)?.trim();
          if (loc) {
            const key = loc.toLowerCase();
            counts[key] = (counts[key] || 0) + 1;
          }
        });
        assetCounts = counts;
        updateCombined();
      },
      (err) => console.warn("Assets count note:", err)
    );

    return () => {
      unsubEmployees();
      unsubAssets();
    };
  }, []);

  const getUsageCount = (locName: string) => {
    return usageCounts[locName.trim().toLowerCase()] || 0;
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageLocations) return;
    const locName = newLocation.trim();
    if (!locName) return;

    if (locations.some(l => l.name.toLowerCase() === locName.toLowerCase())) {
      setError(`Location "${locName}" already exists.`);
      return;
    }

    setAdding(true);
    setError("");
    setSuccess("");

    try {
      await addDoc(collection(db, "locations"), {
        name: locName,
        createdBy: user?.email || "ronjuahamed24@gmail.com",
        authorName: user?.displayName || "Ronju Ahamed (Admin)",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setNewLocation("");
      setSuccess(`Location "${locName}" added successfully!`);
      setTimeout(() => setSuccess(""), 4000);
    } catch (err: any) {
      console.error("Error adding location:", err);
      setError(err?.message || "Failed to add location. Please try again.");
    } finally {
      setAdding(false);
    }
  };

  const handleStartEdit = (locItem: LocationItem) => {
    setEditingId(locItem.id);
    setEditingName(locItem.name);
    setError("");
  };

  const handleSaveEdit = async (locId: string, oldName: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setError("Location name cannot be empty.");
      return;
    }

    if (trimmed.toLowerCase() !== oldName.toLowerCase() && 
        locations.some(l => l.id !== locId && l.name.toLowerCase() === trimmed.toLowerCase())) {
      setError(`Another location with name "${trimmed}" already exists.`);
      return;
    }

    setSavingEdit(true);
    setError("");

    try {
      await updateDoc(doc(db, "locations", locId), {
        name: trimmed,
        updatedAt: serverTimestamp()
      });
      setEditingId(null);
      setSuccess(`Location renamed to "${trimmed}" successfully.`);
      setTimeout(() => setSuccess(""), 3500);
    } catch (err: any) {
      console.error("Error updating location:", err);
      setError("Failed to update location. Please try again.");
    } finally {
      setSavingEdit(false);
    }
  };

  // Open the in-app confirmation modal
  const handleOpenDeleteModal = (locItem: LocationItem) => {
    setError("");
    setDeleteModalLoc(locItem);
  };

  // Confirm and perform deletion
  const handleConfirmDelete = async () => {
    if (!deleteModalLoc) return;

    setDeleting(true);
    setError("");

    try {
      await deleteDoc(doc(db, "locations", deleteModalLoc.id));
      const deletedName = deleteModalLoc.name;
      setDeleteModalLoc(null);
      setSuccess(`Location "${deletedName}" has been deleted.`);
      setTimeout(() => setSuccess(""), 3500);
    } catch (err: any) {
      console.error("Error deleting location:", err);
      setError("Failed to delete location from database. Please try again.");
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
            <MapPin size={22} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">Office Locations</h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Create, edit, and manage office sites, plants, and warehouses across facilities.
            </p>
          </div>
        </div>
      </div>

      {/* Add Location Form */}
      {canManageLocations && (
        <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="flex-1 relative">
            <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              value={newLocation}
              onChange={(e) => setNewLocation(e.target.value)}
              placeholder="Type location name (e.g. Mainetti Dhaka HQ) and press Add"
              className="w-full h-11 pl-10 pr-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/15 focus:border-mainetti-800 outline-none transition-all placeholder:text-slate-400"
            />
          </div>
          <button
            type="submit"
            disabled={adding || !newLocation.trim()}
            className="px-5 h-11 bg-mainetti-800 text-white rounded-xl font-semibold text-xs hover:bg-mainetti-900 transition-colors shadow-sm disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            {adding ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
            <span>Add Location</span>
          </button>
        </form>
      )}

      {/* Notifications */}
      {error && (
        <div className="mb-6 p-4 bg-red-50 text-red-700 rounded-xl text-xs font-bold flex items-center gap-2.5 border border-red-200 animate-in fade-in">
          <AlertCircle size={17} className="shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="mb-6 p-4 bg-emerald-50 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-2.5 border border-emerald-200 animate-in fade-in">
          <CheckCircle2 size={17} className="shrink-0 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      {/* Locations List */}
      <div className="space-y-4">
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 size={32} className="animate-spin text-mainetti-800" />
          </div>
        ) : locations.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {locations.map((loc) => {
              const inUseCount = getUsageCount(loc.name);
              const isEditing = editingId === loc.id;

              return (
                <div
                  key={loc.id}
                  className={`flex items-center justify-between p-4 rounded-xl transition-all border ${
                    isEditing
                      ? "bg-white dark:bg-slate-900 border-mainetti-800 dark:border-rose-500 ring-2 ring-mainetti-800/10"
                      : "bg-slate-50 dark:bg-slate-800/60 hover:bg-white dark:hover:bg-slate-800 border-slate-200/70 dark:border-slate-700/80"
                  }`}
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0 pr-3">
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-mainetti-100/60 dark:bg-rose-950/50 text-mainetti-800 dark:text-rose-400">
                      <Navigation size={16} />
                    </div>

                    {isEditing ? (
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleSaveEdit(loc.id, loc.name);
                            if (e.key === "Escape") setEditingId(null);
                          }}
                          className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-mainetti-700 dark:border-rose-500 rounded-lg text-sm font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-mainetti-800"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(loc.id, loc.name)}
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
                          {loc.name}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          {inUseCount > 0
                            ? `${inUseCount} assigned ${inUseCount === 1 ? "record" : "records"}`
                            : "0 active records"}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Action Buttons */}
                  {!isEditing && canManageLocations && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(loc)}
                        className="p-2 text-slate-400 hover:text-mainetti-800 dark:hover:text-rose-400 hover:bg-mainetti-50 dark:hover:bg-slate-700 rounded-lg transition-all cursor-pointer"
                        title={`Edit ${loc.name}`}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenDeleteModal(loc)}
                        className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/40 rounded-lg transition-all cursor-pointer"
                        title={`Delete ${loc.name}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-12 px-6 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
            <MapPin size={38} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
            <p className="text-slate-700 dark:text-slate-200 font-semibold text-sm mb-1">No locations added yet</p>
            <p className="text-slate-400 dark:text-slate-500 text-xs max-w-md mx-auto">
              Type a location name above and click &quot;Add Location&quot; to add your office sites, plants, or warehouses.
            </p>
          </div>
        )}
      </div>

      {/* In-App Delete Confirmation Modal */}
      {deleteModalLoc && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 sm:p-7 max-w-md w-full shadow-2xl border border-slate-200 dark:border-slate-800 space-y-5">
            <div className="w-12 h-12 bg-rose-50 dark:bg-rose-950/50 text-red-600 dark:text-rose-400 rounded-xl flex items-center justify-center mx-auto">
              <Trash2 size={24} />
            </div>

            <div className="text-center space-y-2">
              <h3 className="text-xl font-black text-gray-900">Delete Location?</h3>
              <p className="text-sm text-gray-600">
                Are you sure you want to delete <strong className="text-gray-900">&quot;{deleteModalLoc.name}&quot;</strong>?
              </p>

              {getUsageCount(deleteModalLoc.name) > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-left text-xs text-amber-900 font-medium space-y-1 mt-2">
                  <div className="flex items-center gap-1.5 font-bold text-amber-800">
                    <AlertTriangle size={15} />
                    <span>Active Records Notice</span>
                  </div>
                  <p>
                    This location is currently assigned to <strong>{getUsageCount(deleteModalLoc.name)} asset(s) or staff</strong>.
                    Deleting it will remove the location entry from future selections.
                  </p>
                </div>
              )}
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteModalLoc(null)}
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
                <span>{deleting ? "Deleting..." : "Delete Location"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
