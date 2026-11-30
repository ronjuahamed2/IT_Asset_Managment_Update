"use client";

import { useState, useEffect } from "react";
import {
  Users,
  UserPlus,
  UserMinus,
  Search,
  CheckCircle,
  AlertCircle,
  Loader2,
  FileText,
  Building2,
  Filter,
  Server,
  Laptop,
  Monitor,
  Network,
  Package,
  Trash2,
} from "lucide-react";
import {
  collection,
  getDocs,
  updateDoc,
  addDoc,
  doc,
  serverTimestamp,
  getDoc,
  onSnapshot,
} from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { matchesSisterConcern } from "@/lib/utils";

export interface AssignedUserRecord {
  employeeId: string;
  name: string;
  email?: string;
  department?: string;
  assignedAt: string;
}

export interface AssignedAssetRecord {
  assetId: string;
  name: string;
  serialNumber?: string;
  assetTag?: string;
  category?: string;
  ipAddress?: string;
  location?: string;
  sisterConcern?: string;
  assignedAt: string;
}

interface AssignLicenseFormProps {
  licenseId: string;
  onSuccess: () => void;
  onCancel: () => void;
}

interface EmployeeOption {
  id: string;
  employeeId?: string;
  name: string;
  email: string;
  department: string;
  designation?: string;
  sisterConcern?: string;
}

interface AssetOption {
  id: string;
  name: string;
  serialNumber?: string;
  assetTag?: string;
  category?: string;
  status?: string;
  location?: string;
  ipAddress?: string;
  hostName?: string;
  sisterConcern?: string;
}

export default function AssignLicenseForm({
  licenseId,
  onSuccess,
  onCancel,
}: AssignLicenseFormProps) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const [license, setLicense] = useState<any>(null);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [activeSubTab, setActiveSubTab] = useState<"assign" | "view">("assign");
  const [assignMode, setAssignMode] = useState<"device" | "user">("user");
  const [modeInitialized, setModeInitialized] = useState(false);

  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("");
  const [selectedAssetId, setSelectedAssetId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [deviceCategoryFilter, setDeviceCategoryFilter] = useState<"all" | "network" | "computers">("all");
  const [filterByCompanyOnly, setFilterByCompanyOnly] = useState(false);

  const defaultCompany =
    settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";

  useEffect(() => {
    if (!licenseId) return;

    const licenseRef = doc(db, "licenses", licenseId);
    const unsubscribeLicense = onSnapshot(
      licenseRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setLicense({ id: snap.id, ...data });
          if (!modeInitialized) {
            const prefType = data.assignmentType;
            const hasAssetsOnly =
              Array.isArray(data.assignedAssets) &&
              data.assignedAssets.length > 0 &&
              (!Array.isArray(data.assignedUsers) || data.assignedUsers.length === 0);
            const looksLikeDeviceLicense =
              prefType === "device" ||
              hasAssetsOnly ||
              /firewall|fortigate|sophos|cisco|mikrotik|unifi|server|switch|router|utm|endpoint|windows server|vmware|esxi/i.test(
                String(data.name || "")
              );
            setAssignMode(looksLikeDeviceLicense ? "device" : "user");
            setModeInitialized(true);
          }
        }
        setLoading(false);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, `licenses/${licenseId}`);
        } catch {}
        setLoading(false);
      }
    );

    const fetchCandidates = async () => {
      try {
        const [empSnap, assetSnap] = await Promise.all([
          getDocs(collection(db, "employees")),
          getDocs(collection(db, "assets")),
        ]);
        setEmployees(empSnap.docs.map((d) => ({ id: d.id, ...d.data() } as EmployeeOption)));
        setAssets(assetSnap.docs.map((d) => ({ id: d.id, ...d.data() } as AssetOption)));
      } catch (err) {
        console.error("Error fetching employees/assets:", err);
      }
    };
    fetchCandidates();

    return () => unsubscribeLicense();
  }, [licenseId, modeInitialized]);

  const assignedUsers: AssignedUserRecord[] = Array.isArray(license?.assignedUsers)
    ? license.assignedUsers
    : [];
  const assignedAssets: AssignedAssetRecord[] = Array.isArray(license?.assignedAssets)
    ? license.assignedAssets
    : [];

  const totalAllocatedRecords = assignedUsers.length + assignedAssets.length;
  const maxInstallations = Number(license?.maxInstallations) || 1;
  const currentInstallations =
    totalAllocatedRecords > 0 ? totalAllocatedRecords : Number(license?.installations) || 0;

  const availableSeats = Math.max(0, maxInstallations - currentInstallations);
  const isSeatExhausted = currentInstallations >= maxInstallations;

  const licenseCompany = license?.sisterConcern || defaultCompany;
  const isEnterpriseShared = licenseCompany === "Enterprise Shared";

  // Employee candidates
  const assignedEmployeeIds = new Set(assignedUsers.map((u) => u.employeeId));
  const unassignedEmployees = employees.filter((e) => !assignedEmployeeIds.has(e.id));
  const filteredEmployees = unassignedEmployees.filter((e) => {
    const empCompany = e.sisterConcern || defaultCompany;
    if (
      filterByCompanyOnly &&
      !isEnterpriseShared &&
      !matchesSisterConcern(empCompany, licenseCompany, defaultCompany)
    ) {
      return false;
    }

    const q = searchQuery.toLowerCase();
    if (!q) return true;
    return (
      e.name?.toLowerCase().includes(q) ||
      e.email?.toLowerCase().includes(q) ||
      e.department?.toLowerCase().includes(q) ||
      e.employeeId?.toLowerCase().includes(q) ||
      empCompany.toLowerCase().includes(q)
    );
  });

  // Device / Asset candidates
  const assignedAssetIds = new Set(assignedAssets.map((a) => a.assetId));
  const unassignedAssets = assets.filter((a) => !assignedAssetIds.has(a.id));
  const filteredAssets = unassignedAssets.filter((a) => {
    const assetCompany = a.sisterConcern || defaultCompany;
    if (
      filterByCompanyOnly &&
      !isEnterpriseShared &&
      !matchesSisterConcern(assetCompany, licenseCompany, defaultCompany)
    ) {
      return false;
    }

    const cat = (a.category || "").toLowerCase();
    const nm = (a.name || "").toLowerCase();
    if (deviceCategoryFilter === "network") {
      const isNet =
        cat.includes("network") ||
        cat.includes("server") ||
        cat.includes("firewall") ||
        cat.includes("switch") ||
        cat.includes("router") ||
        /firewall|fortigate|sophos|cisco|mikrotik|unifi|switch|router|server|nas|ap\b/i.test(nm);
      if (!isNet) return false;
    } else if (deviceCategoryFilter === "computers") {
      if (!["laptop", "desktop", "monitor", "mobile", "tablet"].includes(cat)) return false;
    }

    const q = searchQuery.toLowerCase();
    if (!q) return true;
    return (
      a.name?.toLowerCase().includes(q) ||
      a.serialNumber?.toLowerCase().includes(q) ||
      a.assetTag?.toLowerCase().includes(q) ||
      a.category?.toLowerCase().includes(q) ||
      a.ipAddress?.toLowerCase().includes(q) ||
      a.hostName?.toLowerCase().includes(q) ||
      a.location?.toLowerCase().includes(q) ||
      assetCompany.toLowerCase().includes(q)
    );
  });

  const getDeviceIcon = (category?: string) => {
    const c = (category || "").toLowerCase();
    if (c.includes("network") || c.includes("firewall") || c.includes("router") || c.includes("switch")) {
      return <Network size={16} />;
    }
    if (c.includes("server")) return <Server size={16} />;
    if (c.includes("laptop")) return <Laptop size={16} />;
    if (c.includes("desktop") || c.includes("monitor")) return <Monitor size={16} />;
    return <Package size={16} />;
  };

  const handleAssignUser = async () => {
    if (!user) {
      setError("You must be logged in to assign software licenses.");
      return;
    }
    if (!selectedEmployeeId) {
      setError("Please select an employee to assign this license.");
      return;
    }
    if (isSeatExhausted) {
      setError("Cannot assign license: Maximum seat/node limit has been reached.");
      return;
    }

    const targetEmp = employees.find((e) => e.id === selectedEmployeeId);
    if (!targetEmp) {
      setError("Selected employee could not be found.");
      return;
    }

    setSubmitting(true);
    setError("");
    setSuccessMsg("");

    try {
      const newRecord: AssignedUserRecord = {
        employeeId: targetEmp.id,
        name: targetEmp.name,
        email: targetEmp.email,
        department: targetEmp.department,
        assignedAt: new Date().toISOString(),
      };

      const updatedAssignedUsers = [...assignedUsers, newRecord];
      const newInstallations = updatedAssignedUsers.length + assignedAssets.length;
      const newStatus = newInstallations > maxInstallations ? "Non-Compliant" : "Compliant";

      const licenseRef = doc(db, "licenses", licenseId);
      await updateDoc(licenseRef, {
        assignedUsers: updatedAssignedUsers,
        installations: newInstallations,
        seatsUsed: newInstallations,
        complianceStatus: newStatus,
        updatedAt: serverTimestamp(),
      });

      try {
        const empRef = doc(db, "employees", targetEmp.id);
        const empSnap = await getDoc(empRef);
        if (empSnap.exists()) {
          const empData = empSnap.data();
          const existingLicenses = Array.isArray(empData.licenses) ? empData.licenses : [];
          const updatedLicenses = [
            ...existingLicenses.filter((l: any) => l.licenseId !== licenseId),
            {
              licenseId,
              name: license?.name,
              licenseKey: license?.licenseKey,
              sisterConcern: licenseCompany,
              assignedAt: newRecord.assignedAt,
            },
          ];
          await updateDoc(empRef, {
            licenses: updatedLicenses,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (e) {
        console.warn("Notice updating employee license list:", e);
      }

      setSelectedEmployeeId("");
      setSuccessMsg(
        `Successfully assigned license to user ${targetEmp.name} (${targetEmp.sisterConcern || defaultCompany}).`
      );
    } catch (err: any) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `licenses/${licenseId}`);
      } catch {}
      setError(err?.message || "Failed to assign software license seat.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignDevice = async () => {
    if (!user) {
      setError("You must be logged in to assign device licenses.");
      return;
    }
    if (!selectedAssetId) {
      setError("Please select a hardware device (e.g. Firewall, Server, PC) to assign this license.");
      return;
    }
    if (isSeatExhausted) {
      setError("Cannot assign license: Maximum seat/device limit has been reached.");
      return;
    }

    const targetAsset = assets.find((a) => a.id === selectedAssetId);
    if (!targetAsset) {
      setError("Selected hardware device could not be found.");
      return;
    }

    setSubmitting(true);
    setError("");
    setSuccessMsg("");

    try {
      const newRecord: AssignedAssetRecord = {
        assetId: targetAsset.id,
        name: targetAsset.name,
        serialNumber: targetAsset.serialNumber || "",
        assetTag: targetAsset.assetTag || "",
        category: targetAsset.category || "Hardware",
        ipAddress: targetAsset.ipAddress || "",
        location: targetAsset.location || "",
        sisterConcern: targetAsset.sisterConcern || defaultCompany,
        assignedAt: new Date().toISOString(),
      };

      const updatedAssignedAssets = [...assignedAssets, newRecord];
      const newInstallations = assignedUsers.length + updatedAssignedAssets.length;
      const newStatus = newInstallations > maxInstallations ? "Non-Compliant" : "Compliant";
      const nextAssignmentType =
        assignedUsers.length > 0 ? "both" : license?.assignmentType || "device";

      const licenseRef = doc(db, "licenses", licenseId);
      await updateDoc(licenseRef, {
        assignedAssets: updatedAssignedAssets,
        assignmentType: nextAssignmentType,
        installations: newInstallations,
        seatsUsed: newInstallations,
        complianceStatus: newStatus,
        updatedAt: serverTimestamp(),
      });

      // Mirror license link onto asset document and log asset history
      try {
        const assetRef = doc(db, "assets", targetAsset.id);
        const assetSnap = await getDoc(assetRef);
        if (assetSnap.exists()) {
          const assetData = assetSnap.data();
          const existingLicenses = Array.isArray(assetData.assignedLicenses)
            ? assetData.assignedLicenses
            : [];
          const updatedAssetLicenses = [
            ...existingLicenses.filter((l: any) => l.licenseId !== licenseId),
            {
              licenseId,
              name: license?.name,
              licenseKey: license?.licenseKey,
              expiryDate: license?.expiryDate || "",
              assignedAt: newRecord.assignedAt,
            },
          ];
          await updateDoc(assetRef, {
            assignedLicenses: updatedAssetLicenses,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (e) {
        console.warn("Notice updating asset license reference:", e);
      }

      try {
        await addDoc(collection(db, "asset_history"), {
          assetId: targetAsset.id,
          assetName: targetAsset.name,
          asset: {
            name: targetAsset.name,
            serialNumber: targetAsset.serialNumber || "",
          },
          action: `License Assigned: ${license?.name || "Software License"}${
            license?.licenseKey ? ` (${license.licenseKey})` : ""
          }`,
          performedBy: user.email || "Admin",
          timestamp: serverTimestamp(),
        });
      } catch {}

      setSelectedAssetId("");
      setSuccessMsg(
        `Successfully linked license to device "${targetAsset.name}"${
          targetAsset.ipAddress ? ` (${targetAsset.ipAddress})` : ""
        }.`
      );
    } catch (err: any) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `licenses/${licenseId}`);
      } catch {}
      setError(err?.message || "Failed to assign license to device.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeUser = async (empId: string, empName: string) => {
    if (!user) {
      setError("You must be logged in to revoke software license seats.");
      return;
    }

    setSubmitting(true);
    setError("");
    setSuccessMsg("");

    try {
      const updatedAssignedUsers = assignedUsers.filter((u) => u.employeeId !== empId);
      const newInstallations = updatedAssignedUsers.length + assignedAssets.length;
      const newStatus = newInstallations > maxInstallations ? "Non-Compliant" : "Compliant";

      await updateDoc(doc(db, "licenses", licenseId), {
        assignedUsers: updatedAssignedUsers,
        installations: newInstallations,
        seatsUsed: newInstallations,
        complianceStatus: newStatus,
        updatedAt: serverTimestamp(),
      });

      try {
        const empRef = doc(db, "employees", empId);
        const empSnap = await getDoc(empRef);
        if (empSnap.exists()) {
          const empData = empSnap.data();
          const existingLicenses = Array.isArray(empData.licenses) ? empData.licenses : [];
          await updateDoc(empRef, {
            licenses: existingLicenses.filter((l: any) => l.licenseId !== licenseId),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (e) {
        console.warn("Notice updating employee license list on revoke:", e);
      }

      setSuccessMsg(`Revoked license assignment for user ${empName}.`);
    } catch (err: any) {
      setError(err?.message || "Failed to revoke user assignment.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeDevice = async (assetId: string, assetName: string) => {
    if (!user) {
      setError("You must be logged in to revoke device licenses.");
      return;
    }

    setSubmitting(true);
    setError("");
    setSuccessMsg("");

    try {
      const updatedAssignedAssets = assignedAssets.filter((a) => a.assetId !== assetId);
      const newInstallations = assignedUsers.length + updatedAssignedAssets.length;
      const newStatus = newInstallations > maxInstallations ? "Non-Compliant" : "Compliant";

      await updateDoc(doc(db, "licenses", licenseId), {
        assignedAssets: updatedAssignedAssets,
        installations: newInstallations,
        seatsUsed: newInstallations,
        complianceStatus: newStatus,
        updatedAt: serverTimestamp(),
      });

      try {
        const assetRef = doc(db, "assets", assetId);
        const assetSnap = await getDoc(assetRef);
        if (assetSnap.exists()) {
          const assetData = assetSnap.data();
          const existingLicenses = Array.isArray(assetData.assignedLicenses)
            ? assetData.assignedLicenses
            : [];
          await updateDoc(assetRef, {
            assignedLicenses: existingLicenses.filter((l: any) => l.licenseId !== licenseId),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (e) {
        console.warn("Notice updating asset license reference on revoke:", e);
      }

      try {
        await addDoc(collection(db, "asset_history"), {
          assetId,
          assetName,
          action: `License Revoked: ${license?.name || "Software License"}`,
          performedBy: user.email || "Admin",
          timestamp: serverTimestamp(),
        });
      } catch {}

      setSuccessMsg(`Removed license assignment from device "${assetName}".`);
    } catch (err: any) {
      setError(err?.message || "Failed to remove device assignment.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="py-12 flex flex-col items-center justify-center gap-2 text-gray-400">
        <Loader2 size={24} className="animate-spin text-mainetti-800" />
        <span className="text-xs font-semibold">Loading license details...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
      {/* License Summary Banner */}
      <div className="p-4 bg-gray-50 border border-gray-100 rounded-2xl space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold shrink-0">
              {assignMode === "device" ? <Server size={18} /> : <FileText size={18} />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-gray-900 leading-tight truncate">
                {license?.name}
              </h3>
              <p className="text-[10px] font-mono text-gray-400 uppercase tracking-widest truncate">
                {license?.licenseKey}
              </p>
            </div>
          </div>

          <div className="text-right flex flex-col items-end gap-1 shrink-0">
            <span className="px-2 py-0.5 bg-mainetti-50 text-mainetti-900 text-[10px] font-bold rounded-lg border border-mainetti-100 inline-flex items-center gap-1">
              <Building2 size={11} className="text-mainetti-800" />
              <span>{licenseCompany}</span>
            </span>
            <span
              className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border ${
                isSeatExhausted
                  ? "bg-red-50 text-red-700 border-red-200"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
              }`}
            >
              {isSeatExhausted ? "All Seats Assigned" : `${availableSeats} Left`}
            </span>
          </div>
        </div>

        {/* Usage Bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-gray-500">
            <span>
              Allocated: {currentInstallations} of {maxInstallations} ({assignedAssets.length} device
              {assignedAssets.length === 1 ? "" : "s"}, {assignedUsers.length} user
              {assignedUsers.length === 1 ? "" : "s"})
            </span>
            <span>{Math.round((currentInstallations / maxInstallations) * 100)}%</span>
          </div>
          <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 rounded-full ${
                currentInstallations > maxInstallations ? "bg-red-600" : "bg-mainetti-800"
              }`}
              style={{ width: `${Math.min(100, (currentInstallations / maxInstallations) * 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Messages */}
      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs font-bold rounded-xl flex items-center gap-2">
          <AlertCircle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-xl flex items-center gap-2">
          <CheckCircle size={15} className="shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center gap-1.5 p-1 bg-gray-100 rounded-xl">
        <button
          type="button"
          onClick={() => setActiveSubTab("assign")}
          className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeSubTab === "assign"
              ? "bg-white text-gray-900 shadow-xs"
              : "text-gray-500 hover:text-gray-800"
          }`}
        >
          {assignMode === "device" ? <Server size={14} /> : <UserPlus size={14} />}
          <span>Assign New</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab("view")}
          className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeSubTab === "view"
              ? "bg-white text-gray-900 shadow-xs"
              : "text-gray-500 hover:text-gray-800"
          }`}
        >
          <Users size={14} />
          <span>Active Allocations ({totalAllocatedRecords})</span>
        </button>
      </div>

      {/* Tab 1: Assign to Device OR User */}
      {activeSubTab === "assign" && (
        <div className="space-y-4">
          {/* Mode Switcher: Device (Firewall/Server/Hardware) vs User/Employee */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setAssignMode("device");
                setSelectedEmployeeId("");
                setSearchQuery("");
                setError("");
              }}
              className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                assignMode === "device"
                  ? "bg-sky-50 border-sky-500 text-sky-900 ring-1 ring-sky-500"
                  : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
              }`}
            >
              <Server size={15} className={assignMode === "device" ? "text-sky-700" : "text-gray-400"} />
              <span>Assign to Device / Hardware</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAssignMode("user");
                setSelectedAssetId("");
                setSearchQuery("");
                setError("");
              }}
              className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                assignMode === "user"
                  ? "bg-mainetti-50 border-mainetti-700 text-mainetti-900 ring-1 ring-mainetti-700"
                  : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
              }`}
            >
              <Users size={15} className={assignMode === "user" ? "text-mainetti-800" : "text-gray-400"} />
              <span>Assign to User / Employee</span>
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase text-gray-400 tracking-wider">
                {assignMode === "device"
                  ? "Select Hardware Device (Firewall, Server, Switch, PC)"
                  : "Select Employee Candidates"}
              </span>
              {!isEnterpriseShared && (
                <button
                  type="button"
                  onClick={() => setFilterByCompanyOnly(!filterByCompanyOnly)}
                  className="text-[11px] font-bold text-mainetti-800 hover:text-mainetti-950 flex items-center gap-1 cursor-pointer"
                >
                  <Filter size={12} />
                  <span>
                    {filterByCompanyOnly
                      ? `Only "${licenseCompany}"`
                      : "Showing ALL companies"}
                  </span>
                </button>
              )}
            </div>

            {assignMode === "device" && (
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "all", label: "All Devices" },
                  { id: "network", label: "Firewall / Network / Server" },
                  { id: "computers", label: "Laptops & Desktops" },
                ].map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setDeviceCategoryFilter(chip.id as any)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      deviceCategoryFilter === chip.id
                        ? "bg-gray-900 text-white"
                        : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            )}

            <div className="relative">
              <Search
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
                size={16}
              />
              <input
                type="text"
                placeholder={
                  assignMode === "device"
                    ? "Search device by name (e.g. Firewall), IP, Tag, S/N, or location..."
                    : "Search employee by name, ID, or department..."
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold focus:bg-white focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all"
              />
            </div>
          </div>

          {/* Candidate List */}
          {assignMode === "device" ? (
            <div className="max-h-[260px] overflow-y-auto space-y-2 pr-1">
              {filteredAssets.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-400 font-medium space-y-1.5">
                  <p>
                    {unassignedAssets.length === 0
                      ? "All hardware devices are already linked to this license."
                      : "No hardware devices match your filter/search."}
                  </p>
                  {(filterByCompanyOnly || deviceCategoryFilter !== "all") && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterByCompanyOnly(false);
                        setDeviceCategoryFilter("all");
                      }}
                      className="text-mainetti-800 font-bold underline cursor-pointer"
                    >
                      Show all devices across all companies &amp; categories
                    </button>
                  )}
                </div>
              ) : (
                filteredAssets.map((asset) => {
                  const isSelected = selectedAssetId === asset.id;
                  const assetCompany = asset.sisterConcern || defaultCompany;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => setSelectedAssetId(asset.id)}
                      className={`w-full flex items-center justify-between p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? "bg-sky-50 border-sky-600 shadow-xs ring-1 ring-sky-600"
                          : "bg-white border-gray-100 hover:border-gray-200 hover:bg-gray-50"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isSelected
                              ? "bg-sky-700 text-white"
                              : "bg-sky-50 text-sky-700 border border-sky-100"
                          }`}
                        >
                          {getDeviceIcon(asset.category)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-xs font-bold text-gray-900 truncate">{asset.name}</p>
                            {asset.assetTag && (
                              <span className="px-1.5 py-0.2 bg-mainetti-50 text-mainetti-800 rounded text-[10px] font-mono font-bold">
                                {asset.assetTag}
                              </span>
                            )}
                            {asset.ipAddress && (
                              <span className="px-1.5 py-0.2 bg-sky-100 text-sky-900 rounded text-[10px] font-mono font-bold">
                                {asset.ipAddress}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] text-gray-500 font-medium flex-wrap mt-0.5">
                            <span>{asset.category || "Hardware"}</span>
                            {asset.serialNumber && (
                              <>
                                <span>•</span>
                                <span className="font-mono">S/N: {asset.serialNumber}</span>
                              </>
                            )}
                            {asset.location && (
                              <>
                                <span>•</span>
                                <span>{asset.location}</span>
                              </>
                            )}
                            <span>•</span>
                            <span className="text-mainetti-900 font-bold">{assetCompany}</span>
                          </div>
                        </div>
                      </div>

                      {isSelected && <CheckCircle className="text-sky-700 shrink-0" size={17} />}
                    </button>
                  );
                })
              )}
            </div>
          ) : (
            <div className="max-h-[260px] overflow-y-auto space-y-2 pr-1">
              {filteredEmployees.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-400 font-medium space-y-1">
                  <p>
                    {unassignedEmployees.length === 0
                      ? "All employees have already been assigned to this software license."
                      : "No unassigned employees matching your search."}
                  </p>
                  {filterByCompanyOnly && !isEnterpriseShared && (
                    <button
                      type="button"
                      onClick={() => setFilterByCompanyOnly(false)}
                      className="text-mainetti-800 font-bold underline cursor-pointer"
                    >
                      Click to show staff from other sister concerns
                    </button>
                  )}
                </div>
              ) : (
                filteredEmployees.map((emp) => {
                  const isSelected = selectedEmployeeId === emp.id;
                  const empCompany = emp.sisterConcern || defaultCompany;
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => setSelectedEmployeeId(emp.id)}
                      className={`w-full flex items-center justify-between p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? "bg-mainetti-50 border-mainetti-800 shadow-xs ring-1 ring-mainetti-800"
                          : "bg-white border-gray-100 hover:border-gray-200 hover:bg-gray-50"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                            isSelected ? "bg-mainetti-800 text-white" : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          {emp.name.charAt(0)}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-bold text-gray-900">{emp.name}</p>
                            <span className="text-[10px] text-gray-400 font-mono">
                              ({emp.employeeId || "Staff"})
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[10px] text-gray-400 font-medium">
                            <span>{emp.department}</span>
                            <span>•</span>
                            <span className="text-mainetti-900 font-bold">{empCompany}</span>
                          </div>
                        </div>
                      </div>

                      {isSelected && (
                        <CheckCircle className="text-mainetti-800 shrink-0" size={17} />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-gray-100">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            {assignMode === "device" ? (
              <button
                type="button"
                onClick={handleAssignDevice}
                disabled={submitting || !selectedAssetId || isSeatExhausted}
                className="px-5 py-2 bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold rounded-xl transition-all shadow-sm disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
              >
                {submitting && <Loader2 size={13} className="animate-spin" />}
                <span>{submitting ? "Assigning..." : "Assign License to Device"}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleAssignUser}
                disabled={submitting || !selectedEmployeeId || isSeatExhausted}
                className="px-5 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white text-xs font-bold rounded-xl transition-all shadow-sm shadow-mainetti-950/20 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
              >
                {submitting && <Loader2 size={13} className="animate-spin" />}
                <span>{submitting ? "Assigning..." : "Assign Seat to User"}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: View Active Device & User Allocations */}
      {activeSubTab === "view" && (
        <div className="space-y-4">
          {totalAllocatedRecords === 0 ? (
            <div className="py-12 text-center text-gray-400 text-xs">
              No devices or users are currently assigned to this license.
            </div>
          ) : (
            <div className="max-h-[320px] overflow-y-auto space-y-4 pr-1">
              {/* Assigned Devices Section */}
              {assignedAssets.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] font-black uppercase tracking-wider text-sky-700 flex items-center gap-1.5">
                    <Server size={12} />
                    <span>Assigned Hardware Devices ({assignedAssets.length})</span>
                  </p>
                  {assignedAssets.map((assetRec) => (
                    <div
                      key={assetRec.assetId}
                      className="flex items-center justify-between p-3 bg-sky-50/40 border border-sky-100 rounded-xl hover:border-sky-200 transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-800 flex items-center justify-center shrink-0">
                          {getDeviceIcon(assetRec.category)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-xs font-bold text-gray-900 truncate">
                              {assetRec.name}
                            </p>
                            {assetRec.assetTag && (
                              <span className="px-1.5 py-0.2 bg-white border border-sky-200 text-sky-900 rounded text-[10px] font-mono font-bold">
                                {assetRec.assetTag}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] text-gray-500 flex-wrap">
                            <span>{assetRec.category || "Device"}</span>
                            {assetRec.ipAddress && (
                              <>
                                <span>•</span>
                                <span className="font-mono font-semibold text-sky-800">
                                  IP: {assetRec.ipAddress}
                                </span>
                              </>
                            )}
                            {assetRec.serialNumber && (
                              <>
                                <span>•</span>
                                <span className="font-mono">S/N: {assetRec.serialNumber}</span>
                              </>
                            )}
                            {assetRec.location && (
                              <>
                                <span>•</span>
                                <span>{assetRec.location}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRevokeDevice(assetRec.assetId, assetRec.name)}
                        disabled={submitting}
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all cursor-pointer shrink-0"
                        title={`Remove license from ${assetRec.name}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Assigned Users Section */}
              {assignedUsers.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] font-black uppercase tracking-wider text-mainetti-800 flex items-center gap-1.5">
                    <Users size={12} />
                    <span>Assigned Users / Employees ({assignedUsers.length})</span>
                  </p>
                  {assignedUsers.map((userRecord) => (
                    <div
                      key={userRecord.employeeId}
                      className="flex items-center justify-between p-3 bg-white border border-gray-100 rounded-xl hover:border-gray-200 transition-all"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-mainetti-50 text-mainetti-800 flex items-center justify-center font-bold text-xs">
                          {userRecord.name.charAt(0)}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-gray-900">{userRecord.name}</p>
                          <div className="flex items-center gap-2 text-[10px] text-gray-400">
                            {userRecord.email && <span>{userRecord.email}</span>}
                            {userRecord.department && (
                              <>
                                <span>•</span>
                                <span>{userRecord.department}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRevokeUser(userRecord.employeeId, userRecord.name)}
                        disabled={submitting}
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all cursor-pointer"
                        title={`Revoke seat from ${userRecord.name}`}
                      >
                        <UserMinus size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="pt-2 text-right border-t border-gray-100">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
