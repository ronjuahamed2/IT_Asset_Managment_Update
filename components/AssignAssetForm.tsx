"use client";

import { useState, useEffect } from "react";
import { 
  User, 
  Building2, 
  Mail, 
  CheckCircle, 
  Search, 
  Package, 
  AlertCircle, 
  Loader2, 
  RotateCcw,
  Check,
  Filter
} from "lucide-react";
import { 
  collection, 
  getDocs, 
  updateDoc, 
  doc, 
  serverTimestamp, 
  arrayUnion, 
  arrayRemove, 
  addDoc, 
  getDoc 
} from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";

interface Employee {
  id: string;
  name: string;
  email: string;
  department: string;
  employeeId?: string;
  sisterConcern?: string;
  designation?: string;
  status?: string;
}

interface AssignAssetFormProps {
  assetId: string;
  onSuccess: () => void;
  onCancel: () => void;
}

export default function AssignAssetForm({ assetId, onSuccess, onCancel }: AssignAssetFormProps) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const [asset, setAsset] = useState<any>(null);
  const [allAssets, setAllAssets] = useState<any[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterByCompanyOnly, setFilterByCompanyOnly] = useState(false);
  const [companyFilter, setCompanyFilter] = useState<string>("All");
  const [hideInactive, setHideInactive] = useState(true);
  const [hideAlreadyAssigned, setHideAlreadyAssigned] = useState(true);
  const [transferAssetCompany, setTransferAssetCompany] = useState(false);

  const defaultCompany = settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";

  useEffect(() => {
    if (!user || !assetId) {
      setLoading(false);
      return;
    }

    const fetchData = async () => {
      try {
        const [assetSnap, empSnap, allAssetsSnap] = await Promise.all([
          getDoc(doc(db, "assets", assetId)),
          getDocs(collection(db, "employees")),
          getDocs(collection(db, "assets"))
        ]);

        if (assetSnap.exists()) {
          const aData = { id: assetSnap.id, ...assetSnap.data() } as any;
          setAsset(aData);
          if (aData.employeeId) {
            setSelectedEmployeeId(aData.employeeId);
          }
        }

        const empList = empSnap.docs.map(d => ({ id: d.id, ...d.data() } as Employee));
        setEmployees(empList);
        setAllAssets(allAssetsSnap.docs.map(d => ({ id: d.id, ...d.data() })));
      } catch (err: any) {
        try {
          handleFirestoreError(err, OperationType.GET, `assets/${assetId}`);
        } catch {}
        setError(err?.message || "Failed to load asset or employee list.");
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [user, assetId]);

  const assetCompany = asset?.sisterConcern || defaultCompany;
  const assetCategoryKey = String(asset?.category || "").trim().toLowerCase();

  // Employees who already hold another active/deployed asset of the same category
  // (always keeps the current asset's assigned employee visible for editing/unassigning)
  const sameCategoryAssignedIds = new Set<string>(
    allAssets
      .filter((a) => {
        if (a.id === assetId) return false;
        if (!a.employeeId) return false;
        const st = String(a.status || "").toLowerCase();
        if (st === "retired" || st === "disposed") return false;
        if (!assetCategoryKey) return true;
        return String(a.category || "").trim().toLowerCase() === assetCategoryKey;
      })
      .map((a) => String(a.employeeId))
  );

  const availableCompanies = Array.from(
    new Set(employees.map(emp => emp.sisterConcern || defaultCompany))
  ).sort();

  // Filter employees according to assignment status, company filter, active status, and search
  const filteredEmployees = employees.filter(emp => {
    const isCurrentHolder = Boolean(asset?.employeeId && asset.employeeId === emp.id);
    if (hideInactive && emp.status === "Inactive" && !isCurrentHolder) {
      return false;
    }
    if (hideAlreadyAssigned && sameCategoryAssignedIds.has(emp.id) && !isCurrentHolder) {
      return false;
    }
    const empCompany = emp.sisterConcern || defaultCompany;
    if (filterByCompanyOnly && empCompany !== assetCompany) {
      return false;
    }
    if (!filterByCompanyOnly && companyFilter !== "All" && empCompany !== companyFilter) {
      return false;
    }

    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      (emp.name || "").toLowerCase().includes(q) ||
      (emp.email || "").toLowerCase().includes(q) ||
      (emp.department || "").toLowerCase().includes(q) ||
      (emp.employeeId || "").toLowerCase().includes(q) ||
      empCompany.toLowerCase().includes(q)
    );
  });

  const selectedEmployee = employees.find(e => e.id === selectedEmployeeId) || null;
  const selectedEmployeeCompany = selectedEmployee ? (selectedEmployee.sisterConcern || defaultCompany) : "";
  const isCrossCompanySelection = Boolean(selectedEmployee && selectedEmployeeCompany !== assetCompany);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setError("You must be signed in to perform this action.");
      return;
    }
    if (!selectedEmployeeId) {
      setError("Please select an employee to allocate this asset.");
      return;
    }
    
    setSubmitting(true);
    setError("");

    try {
      const assetRef = doc(db, "assets", assetId);
      const employeeRef = doc(db, "employees", selectedEmployeeId);
      
      const assetSnap = await getDoc(assetRef);
      const employeeSnap = await getDoc(employeeRef);
      
      if (!assetSnap.exists() || !employeeSnap.exists()) {
        throw new Error("Asset or Employee not found in database.");
      }

      const assetData = assetSnap.data();
      const employeeData = employeeSnap.data();
      const targetEmpCompany = employeeData.sisterConcern || defaultCompany;
      const currentAssetCompany = assetData.sisterConcern || defaultCompany;
      const crossCompany = targetEmpCompany !== currentAssetCompany;

      let previousCustodianName = "";
      let usageDurationText = "";
      // If previously assigned to another employee, remove asset from old employee
      if (assetData.employeeId && assetData.employeeId !== selectedEmployeeId) {
        try {
          const oldEmpRef = doc(db, "employees", assetData.employeeId);
          const oldEmpSnap = await getDoc(oldEmpRef);
          if (oldEmpSnap.exists()) {
            previousCustodianName = oldEmpSnap.data().name || "";
          }
          await updateDoc(oldEmpRef, {
            assets: arrayRemove(assetId),
            updatedAt: serverTimestamp()
          });
        } catch {}

        if (assetData.assignedAt) {
          const prevDate = new Date(assetData.assignedAt.toDate ? assetData.assignedAt.toDate() : assetData.assignedAt);
          if (!isNaN(prevDate.getTime())) {
            const diffDays = Math.max(1, Math.round((Date.now() - prevDate.getTime()) / (1000 * 60 * 60 * 24)));
            const years = Math.floor(diffDays / 365);
            const months = Math.floor((diffDays % 365) / 30);
            const remDays = diffDays % 30;
            if (years > 0) {
              usageDurationText = ` after being used for ${years} year${years > 1 ? "s" : ""}${months > 0 ? ` ${months} month${months > 1 ? "s" : ""}` : ""} (${diffDays} days)`;
            } else if (months > 0) {
              usageDurationText = ` after being used for ${months} month${months > 1 ? "s" : ""}${remDays > 0 ? ` ${remDays} day${remDays > 1 ? "s" : ""}` : ""} (${diffDays} days)`;
            } else {
              usageDurationText = ` after being used for ${diffDays} day${diffDays > 1 ? "s" : ""}`;
            }
          }
        }
      }

      // Update asset record (supports cross-company allocation cleanly)
      const assetUpdates: Record<string, any> = {
        employeeId: selectedEmployeeId,
        employee: {
          name: employeeData.name,
          email: employeeData.email || "",
          department: employeeData.department || "",
          sisterConcern: targetEmpCompany
        },
        assignedEmployeeName: employeeData.name,
        assignedAt: serverTimestamp(),
        status: "Deployed",
        updatedAt: serverTimestamp()
      };

      if (crossCompany && transferAssetCompany) {
        assetUpdates.sisterConcern = targetEmpCompany;
        assetUpdates.sisterConcernId = null;
      }

      await updateDoc(assetRef, assetUpdates);

      // Update employee's assets array
      await updateDoc(employeeRef, {
        assets: arrayUnion(assetId),
        updatedAt: serverTimestamp()
      });

      const actionText = previousCustodianName
        ? `Transferred from ${previousCustodianName}${usageDurationText} to ${employeeData.name}`
        : crossCompany
        ? `Cross-company checked out (${currentAssetCompany}) to ${employeeData.name} (${targetEmpCompany})`
        : `Checked out to ${employeeData.name} (${targetEmpCompany})`;

      // Log assignment history (non-blocking if audit insert hits secondary constraint)
      try {
        await addDoc(collection(db, "asset_history"), {
          assetId,
          assetName: assetData.name,
          sisterConcern: crossCompany && transferAssetCompany ? targetEmpCompany : currentAssetCompany,
          asset: {
            name: assetData.name,
            serialNumber: assetData.serialNumber || "",
            sisterConcern: currentAssetCompany
          },
          employeeId: selectedEmployeeId,
          employeeName: employeeData.name,
          employee: {
            name: employeeData.name,
            sisterConcern: targetEmpCompany
          },
          performedBy: user?.displayName || user?.email || "Admin",
          action: actionText,
          notes: previousCustodianName
            ? `Reassigned from ${previousCustodianName} to ${employeeData.name}${usageDurationText}`
            : crossCompany
            ? `Asset owned by ${currentAssetCompany} assigned to ${employeeData.name} (${targetEmpCompany})${transferAssetCompany ? " — Company ownership transferred" : ""}`
            : `Checked out to ${employeeData.name} (${employeeData.department || "Staff"})`,
          timestamp: serverTimestamp()
        });
      } catch {}

      onSuccess();
    } catch (err: any) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `assets/${assetId}/assign`);
      } catch {}
      setError(err?.message || "Failed to complete asset assignment.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnassign = async () => {
    setSubmitting(true);
    setError("");

    try {
      const assetRef = doc(db, "assets", assetId);
      const assetSnap = await getDoc(assetRef);
      
      if (!assetSnap.exists()) {
        throw new Error("Asset record not found.");
      }

      const assetData = assetSnap.data();
      const currentEmployeeId = assetData.employeeId;

      if (currentEmployeeId) {
        try {
          const employeeRef = doc(db, "employees", currentEmployeeId);
          const employeeSnap = await getDoc(employeeRef);
          
          if (employeeSnap.exists()) {
            const employeeData = employeeSnap.data();
            
            let usageDurationText = "";
            if (assetData.assignedAt) {
              const prevDate = new Date(assetData.assignedAt.toDate ? assetData.assignedAt.toDate() : assetData.assignedAt);
              if (!isNaN(prevDate.getTime())) {
                const diffDays = Math.max(1, Math.round((Date.now() - prevDate.getTime()) / (1000 * 60 * 60 * 24)));
                const years = Math.floor(diffDays / 365);
                const months = Math.floor((diffDays % 365) / 30);
                const remDays = diffDays % 30;
                if (years > 0) {
                  usageDurationText = ` (Used for ${years} year${years > 1 ? "s" : ""}${months > 0 ? ` ${months} month${months > 1 ? "s" : ""}` : ""} / ${diffDays} days)`;
                } else if (months > 0) {
                  usageDurationText = ` (Used for ${months} month${months > 1 ? "s" : ""}${remDays > 0 ? ` ${remDays} day${remDays > 1 ? "s" : ""}` : ""} / ${diffDays} days)`;
                } else {
                  usageDurationText = ` (Used for ${diffDays} day${diffDays > 1 ? "s" : ""})`;
                }
              }
            }

            try {
              await addDoc(collection(db, "asset_history"), {
                assetId,
                assetName: assetData.name,
                sisterConcern: assetData.sisterConcern || defaultCompany,
                asset: {
                  name: assetData.name,
                  serialNumber: assetData.serialNumber || ""
                },
                employeeId: currentEmployeeId,
                employeeName: employeeData.name,
                employee: {
                  name: employeeData.name
                },
                performedBy: user?.displayName || user?.email || "Admin",
                action: `Returned to stock from ${employeeData.name}${usageDurationText}`,
                timestamp: serverTimestamp()
              });
            } catch {}

            await updateDoc(employeeRef, {
              assets: arrayRemove(assetId),
              updatedAt: serverTimestamp()
            });
          }
        } catch {}
      }
      
      await updateDoc(assetRef, {
        employeeId: null,
        employee: null,
        assignedEmployeeName: null,
        assignedAt: null,
        status: "Purchased",
        updatedAt: serverTimestamp()
      });

      onSuccess();
    } catch (err: any) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `assets/${assetId}/unassign`);
      } catch {}
      setError(err?.message || "Failed to return asset to stock.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="py-12 flex flex-col items-center justify-center gap-3 text-gray-500">
        <Loader2 size={28} className="animate-spin text-mainetti-800" />
        <span className="text-xs font-bold">Loading asset and employee data...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Asset Info Card */}
      {asset && (
        <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-mainetti-50 text-mainetti-800 flex items-center justify-center shrink-0">
              <Package size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-gray-900 leading-tight truncate">{asset.name}</p>
              <p className="text-[11px] font-mono font-bold text-gray-400 uppercase tracking-widest mt-0.5 truncate">
                {asset.serialNumber}{asset.hostName ? ` · ${asset.hostName}` : ""}
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="px-2.5 py-1 bg-mainetti-50 text-mainetti-900 text-xs font-bold rounded-xl border border-mainetti-100 inline-flex items-center gap-1.5">
              <Building2 size={12} className="text-mainetti-800" />
              <span>{assetCompany}</span>
            </span>
            <p className="text-[10px] text-gray-400 mt-1 font-semibold">
              Status: <span className="text-gray-700">{asset.status}</span>
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-red-50 text-red-700 rounded-xl text-xs font-bold border border-red-200 flex items-center gap-2">
          <AlertCircle size={15} className="shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-[11px] font-black uppercase text-gray-400 tracking-wider">
            Select Employee (All Sister Concerns Supported)
          </label>
          <div className="flex flex-wrap items-center gap-3">
            {sameCategoryAssignedIds.size > 0 && (
              <button
                type="button"
                onClick={() => setHideAlreadyAssigned(!hideAlreadyAssigned)}
                className="text-[11px] font-bold text-gray-500 hover:text-gray-800 cursor-pointer"
              >
                {hideAlreadyAssigned
                  ? `Show Assigned (${sameCategoryAssignedIds.size})`
                  : "Hide Assigned"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setHideInactive(!hideInactive)}
              className="text-[11px] font-bold text-gray-500 hover:text-gray-800 cursor-pointer"
            >
              {hideInactive ? "Show Inactive" : "Hide Inactive"}
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterByCompanyOnly(!filterByCompanyOnly);
                if (filterByCompanyOnly) setCompanyFilter("All");
              }}
              className="text-[11px] font-bold text-mainetti-800 hover:text-mainetti-950 flex items-center gap-1 cursor-pointer"
            >
              <Filter size={12} />
              <span>
                {filterByCompanyOnly
                  ? `Only "${assetCompany}"`
                  : "All Companies Active"}
              </span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              type="text"
              placeholder="Search employee by name, ID, company, or department..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs sm:text-sm font-medium focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
            />
          </div>
          {!filterByCompanyOnly && availableCompanies.length > 1 && (
            <select
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
              className="px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 outline-none focus:bg-white focus:ring-2 focus:ring-mainetti-800 sm:max-w-[190px]"
            >
              <option value="All">All Companies ({filteredEmployees.length})</option>
              {availableCompanies.map(comp => (
                <option key={comp} value={comp}>{comp}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Employee Options List */}
      <div className="grid grid-cols-1 gap-2.5 max-h-[240px] overflow-y-auto p-1 pr-1.5">
        {filteredEmployees.length === 0 ? (
          <div className="py-8 text-center text-gray-400 text-xs space-y-2">
            <p>No unassigned employees found matching the filter.</p>
            {hideAlreadyAssigned && sameCategoryAssignedIds.size > 0 && (
              <button
                type="button"
                onClick={() => setHideAlreadyAssigned(false)}
                className="block mx-auto text-mainetti-800 font-bold underline cursor-pointer"
              >
                Show {sameCategoryAssignedIds.size} employee(s) who already hold a {asset?.category || "device"}
              </button>
            )}
            {(filterByCompanyOnly || companyFilter !== "All") && (
              <button
                type="button"
                onClick={() => {
                  setFilterByCompanyOnly(false);
                  setCompanyFilter("All");
                }}
                className="block mx-auto text-mainetti-800 font-bold underline cursor-pointer"
              >
                Click to show staff from all sister concerns
              </button>
            )}
          </div>
        ) : (
          filteredEmployees.map((emp) => {
            const isSelected = selectedEmployeeId === emp.id;
            const isCurrentHolder = Boolean(asset?.employeeId && asset.employeeId === emp.id);
            const hasSameCat = sameCategoryAssignedIds.has(emp.id);
            const empCompany = emp.sisterConcern || defaultCompany;
            const isDifferentCompany = empCompany !== assetCompany;
            return (
              <button
                key={emp.id}
                type="button"
                onClick={() => setSelectedEmployeeId(emp.id)}
                className={`flex items-center gap-3 p-3 rounded-2xl border transition-all text-left cursor-pointer ${
                  isSelected
                    ? "border-mainetti-800 bg-mainetti-50/70 shadow-xs ring-1 ring-mainetti-800"
                    : "border-gray-100 hover:border-gray-200 hover:bg-gray-50"
                }`}
              >
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${
                  isSelected ? "bg-mainetti-800 text-white" : "bg-gray-100 text-gray-600"
                }`}>
                  {(emp.name || "?").charAt(0)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs font-bold text-gray-900 truncate">{emp.name}</p>
                    <span className="text-[10px] text-gray-400 font-mono">({emp.employeeId || "Staff"})</span>
                    {isCurrentHolder && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-black uppercase">
                        Current Holder
                      </span>
                    )}
                    {!isCurrentHolder && hasSameCat && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[9px] font-black uppercase">
                        Has {asset?.category || "Asset"}
                      </span>
                    )}
                    {isDifferentCompany && (
                      <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[9px] font-black uppercase">
                        Cross-Company
                      </span>
                    )}
                    {emp.status === "Inactive" && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[9px] font-black uppercase">
                        Inactive
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-gray-500 mt-0.5 truncate">
                    <span>{emp.department}</span>
                    <span>•</span>
                    <span className="text-mainetti-900 font-semibold truncate">{empCompany}</span>
                  </div>
                </div>
                {isSelected && (
                  <CheckCircle className="text-mainetti-800 shrink-0" size={18} />
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Cross-Company Notice + Optional Ownership Transfer */}
      {isCrossCompanySelection && (
        <div className="p-3.5 bg-sky-50 border border-sky-200 rounded-2xl space-y-2">
          <div className="flex items-start gap-2 text-xs text-sky-950 font-semibold">
            <Building2 size={15} className="text-sky-700 shrink-0 mt-0.5" />
            <span>
              Cross-Company Allocation: Asset owned by <strong>{assetCompany}</strong> will be assigned to{" "}
              <strong>{selectedEmployee?.name}</strong> ({selectedEmployeeCompany}).
            </span>
          </div>
          <label className="flex items-center gap-2 text-[11px] font-bold text-sky-900 cursor-pointer pl-5">
            <input
              type="checkbox"
              checked={transferAssetCompany}
              onChange={(e) => setTransferAssetCompany(e.target.checked)}
              className="rounded border-sky-400 text-mainetti-800 focus:ring-mainetti-800"
            />
            <span>Also transfer asset&apos;s owning company record to {selectedEmployeeCompany}</span>
          </label>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex items-center gap-3 pt-3 border-t border-gray-100">
        {asset?.employeeId && (
          <button
            type="button"
            onClick={handleUnassign}
            disabled={submitting || !user}
            className="px-4 py-2.5 bg-gray-100 hover:bg-red-50 hover:text-red-700 text-gray-700 rounded-xl text-xs font-bold transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            title="Remove assigned employee and return asset to stock"
          >
            <RotateCcw size={14} />
            <span>Return to Stock</span>
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={submitting || !selectedEmployeeId || !user}
          className="flex-1 px-5 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-mainetti-950/20 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
        >
          {submitting ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
          <span>{submitting ? "Assigning..." : "Confirm Assignment"}</span>
        </button>
      </div>
    </div>
  );
}
