"use client";

import { useState, useEffect } from "react";
import { 
  FileText, 
  Plus, 
  Search, 
  Calendar,
  CreditCard,
  CheckCircle,
  AlertCircle,
  Edit,
  Trash2,
  Users,
  UserPlus,
  Loader2,
  ShieldAlert,
  Building2,
  AlertTriangle,
  X,
  Server
} from "lucide-react";
import Card from "@/components/Card";
import Badge from "@/components/Badge";
import Modal from "@/components/Modal";
import LicenseForm from "@/components/LicenseForm";
import AssignLicenseForm from "@/components/AssignLicenseForm";
import TablePagination, { usePagination } from "@/components/TablePagination";
import { useSettings } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";
import { collection, onSnapshot, query, orderBy, deleteDoc, doc } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { cn, matchesSisterConcern } from "@/lib/utils";

interface AssignedUser {
  employeeId: string;
  name: string;
  email?: string;
  department?: string;
  assignedAt?: string;
}

interface AssignedAsset {
  assetId: string;
  name: string;
  serialNumber?: string;
  assetTag?: string;
  category?: string;
  ipAddress?: string;
  location?: string;
  assignedAt?: string;
}

interface License {
  id: string;
  name: string;
  licenseKey: string;
  sisterConcern?: string;
  assignmentType?: "user" | "device" | "both";
  expiryDate: string;
  complianceStatus: string;
  cost: number;
  installations: number;
  maxInstallations: number;
  assignedUsers?: AssignedUser[];
  assignedAssets?: AssignedAsset[];
}

export default function SoftwareLicenses() {
  const { formatCurrency, formatDate, settings, activeSisterConcern, setActiveSisterConcern } = useSettings();
  const { user } = useAuth();
  
  const [licenses, setLicenses] = useState<License[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  
  // Modals state
  const [isAddEditModalOpen, setIsAddEditModalOpen] = useState(false);
  const [editingLicense, setEditingLicense] = useState<License | null>(null);

  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [selectedLicenseForAssign, setSelectedLicenseForAssign] = useState<License | null>(null);

  const [deletingLicense, setDeletingLicense] = useState<License | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const defaultCompany = settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    const q = query(collection(db, "licenses"), orderBy("updatedAt", "desc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ 
        id: doc.id, 
        ...doc.data(),
        assignedUsers: Array.isArray(doc.data().assignedUsers) ? doc.data().assignedUsers : [],
        assignedAssets: Array.isArray(doc.data().assignedAssets) ? doc.data().assignedAssets : [],
      } as any));
      setLicenses(data);
      setLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.GET, "licenses");
      setLoading(false);
    });

    return () => unsubscribe();
  }, [user]);

  const handleConfirmDelete = async () => {
    if (!deletingLicense) return;
    setIsDeleting(true);
    setActionError(null);

    try {
      await deleteDoc(doc(db, "licenses", deletingLicense.id));
      setDeletingLicense(null);
    } catch (error: any) {
      handleFirestoreError(error, OperationType.DELETE, `licenses/${deletingLicense.id}`);
      setActionError(error?.message || "Failed to delete software license.");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleEdit = (license: License) => {
    setEditingLicense(license);
    setIsAddEditModalOpen(true);
  };

  const handleOpenAssign = (license: License) => {
    setSelectedLicenseForAssign(license);
    setIsAssignModalOpen(true);
  };

  // Company count mapping for filter tabs
  const getCompanyCount = (companyName: string) => {
    if (companyName === "All") return licenses.length;
    return licenses.filter(l => {
      const comp = l.sisterConcern || defaultCompany;
      return matchesSisterConcern(comp, companyName, defaultCompany) || comp === "Enterprise Shared";
    }).length;
  };

  const filteredLicenses = licenses.filter(l => {
    const q = search.toLowerCase();
    const licenseCompany = l.sisterConcern || defaultCompany;

    const matchesSearch = 
      l.name?.toLowerCase().includes(q) || 
      l.licenseKey?.toLowerCase().includes(q) ||
      licenseCompany.toLowerCase().includes(q) ||
      l.assignedUsers?.some(u => u.name?.toLowerCase().includes(q) || u.department?.toLowerCase().includes(q)) ||
      l.assignedAssets?.some(
        a =>
          a.name?.toLowerCase().includes(q) ||
          a.serialNumber?.toLowerCase().includes(q) ||
          a.assetTag?.toLowerCase().includes(q) ||
          a.ipAddress?.toLowerCase().includes(q)
      );

    const matchesCompany = 
      matchesSisterConcern(licenseCompany, activeSisterConcern, defaultCompany) || 
      licenseCompany === "Enterprise Shared";

    return matchesSearch && matchesCompany;
  });

  const {
    pageSize: licPageSize,
    setPageSize: setLicPageSize,
    currentPage: licPage,
    setCurrentPage: setLicPage,
    paginatedItems: paginatedLicenses,
  } = usePagination(filteredLicenses, 25);

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <div className="sticky-page-header flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <FileText size={25} />
            <span>Software &amp; Device Licenses</span>
          </h2>
          <p className="text-xs sm:text-sm font-medium mt-1">
            Track company-wise subscriptions, license keys, seat allocations, and user or hardware device assignments.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingLicense(null);
            setIsAddEditModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl font-bold text-xs transition-all shadow-md shadow-black/20 active:scale-95 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus size={15} />
          <span>Add License</span>
        </button>
      </div>

      {actionError && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 text-xs font-bold rounded-2xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} className="text-red-600 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button onClick={() => setActionError(null)} className="text-red-500 hover:text-red-800">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Sister Concern / Company Filter Pills */}
      <div className="bg-white p-3.5 sm:p-4 rounded-3xl border border-gray-100 shadow-xs space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-black uppercase text-gray-400 tracking-wider flex items-center gap-1.5">
            <Building2 size={13} className="text-mainetti-800" />
            Filter By Sister Concern / Company
          </span>
          <span className="text-xs font-bold text-gray-500">
            Showing {filteredLicenses.length} of {licenses.length} Licenses
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
          <button
            onClick={() => setActiveSisterConcern("All")}
            className={cn(
              "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer",
              activeSisterConcern === "All"
                ? "bg-mainetti-800 text-white shadow-sm shadow-mainetti-950/20"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            )}
          >
            <span>All Sister Concerns</span>
            <span className={cn(
              "px-1.5 py-0.5 rounded-md text-[10px] font-black",
              activeSisterConcern === "All" ? "bg-white/20 text-white" : "bg-white text-gray-700"
            )}>
              {licenses.length}
            </span>
          </button>

          {(settings.sisterConcerns || []).map((sc) => {
            const count = getCompanyCount(sc.name);
            const isSelected = activeSisterConcern === sc.name;
            return (
              <button
                key={sc.id}
                onClick={() => setActiveSisterConcern(sc.name)}
                className={cn(
                  "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer",
                  isSelected
                    ? "bg-mainetti-800 text-white shadow-sm shadow-mainetti-950/20"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                )}
              >
                <span>{sc.name}</span>
                <span className={cn(
                  "px-1.5 py-0.5 rounded-md text-[10px] font-black",
                  isSelected ? "bg-white/20 text-white" : "bg-white text-gray-700"
                )}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search Input Bar */}
      <div className="flex items-center gap-3 bg-white p-4 rounded-2xl border border-gray-100 shadow-xs">
        <Search className="text-gray-400" size={20} />
        <input 
          type="text"
          placeholder="Search by software/firewall license, key, company, assigned device, or user..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 bg-transparent border-none focus:ring-0 text-sm font-medium outline-none"
        />
        {search && (
          <button 
            onClick={() => setSearch("")} 
            className="text-xs font-bold text-gray-400 hover:text-gray-600 px-2"
          >
            Clear
          </button>
        )}
      </div>

      {/* Delete Confirmation Modal (Iframe Safe) */}
      <Modal
        isOpen={!!deletingLicense}
        onClose={() => !isDeleting && setDeletingLicense(null)}
        title="Delete Software License"
      >
        <div className="space-y-4">
          <div className="p-4 bg-red-50 text-red-800 rounded-2xl flex items-start gap-3 border border-red-100">
            <AlertTriangle className="text-red-600 shrink-0 mt-0.5" size={20} />
            <div className="text-xs space-y-1">
              <p className="font-bold">Are you sure you want to permanently delete this software license?</p>
              <p className="text-red-700">
                You are about to delete <strong>{deletingLicense?.name}</strong> ({deletingLicense?.licenseKey}) assigned under <strong>{deletingLicense?.sisterConcern || defaultCompany}</strong>.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
            <button
              onClick={() => setDeletingLicense(null)}
              disabled={isDeleting}
              className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirmDelete}
              disabled={isDeleting}
              className="px-5 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition-colors flex items-center gap-2 cursor-pointer shadow-sm shadow-red-900/20 disabled:opacity-50"
            >
              {isDeleting && <Loader2 size={14} className="animate-spin" />}
              <span>{isDeleting ? "Deleting..." : "Yes, Delete License"}</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Main License Table */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-16 bg-gray-100 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="bg-white border border-gray-100 rounded-3xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-900/95 backdrop-blur-xs">
                <tr className="border-b border-gray-100">
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Software & Key</th>
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Sister Concern / Company</th>
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Compliance</th>
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Seat Usage</th>
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Assigned To</th>
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Annual Cost</th>
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Expiry Date</th>
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {paginatedLicenses.map((license) => {
                  const usersList = license.assignedUsers || [];
                  const assetsList = license.assignedAssets || [];
                  const totalLinked = usersList.length + assetsList.length;
                  const assignedCount = totalLinked > 0 ? totalLinked : (license.installations || 0);
                  const maxCount = license.maxInstallations || 1;
                  const percentage = Math.round((assignedCount / maxCount) * 100);
                  const isOverLimit = assignedCount > maxCount;
                  const company = license.sisterConcern || defaultCompany;
                  const isDeviceLicense =
                    license.assignmentType === "device" ||
                    (assetsList.length > 0 && usersList.length === 0);

                  return (
                    <tr key={license.id} className="hover:bg-gray-50/50 transition-colors group">
                      {/* Software Details */}
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className={cn(
                            "w-10 h-10 rounded-2xl flex items-center justify-center transition-colors shrink-0 border",
                            isDeviceLicense
                              ? "bg-sky-50 text-sky-700 border-sky-100 group-hover:bg-sky-100"
                              : "bg-purple-50 text-purple-600 border-purple-100 group-hover:bg-purple-100"
                          )}>
                            {isDeviceLicense ? <Server size={20} /> : <FileText size={20} />}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="font-bold text-gray-900 text-sm truncate">{license.name}</p>
                              {isDeviceLicense && (
                                <span className="px-1.5 py-0.2 bg-sky-50 text-sky-800 border border-sky-200 rounded text-[9px] font-black uppercase tracking-wider shrink-0">
                                  Device
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] font-mono font-bold text-gray-400 uppercase tracking-widest truncate">{license.licenseKey}</p>
                          </div>
                        </div>
                      </td>

                      {/* Sister Concern Column */}
                      <td className="px-6 py-4">
                        <span className={cn(
                          "px-2.5 py-1 text-xs font-bold rounded-xl border inline-flex items-center gap-1.5",
                          company === "Enterprise Shared" 
                            ? "bg-purple-50 text-purple-900 border-purple-200"
                            : "bg-mainetti-50 text-mainetti-900 border-mainetti-100"
                        )}>
                          <Building2 size={12} className="text-mainetti-800 shrink-0" />
                          <span>{company}</span>
                        </span>
                      </td>

                      {/* Compliance Status */}
                      <td className="px-6 py-4">
                        <Badge variant={isOverLimit || license.complianceStatus === 'Non-Compliant' ? 'warning' : 'success'}>
                          {isOverLimit ? 'Seat Limit Exceeded' : (license.complianceStatus || 'Compliant')}
                        </Badge>
                      </td>

                      {/* Seat Usage Bar */}
                      <td className="px-6 py-4">
                        <div className="space-y-1 w-28">
                          <div className="flex items-center justify-between text-[10px] font-bold text-gray-500">
                            <span>{percentage}%</span>
                            <span>{assignedCount}/{maxCount}</span>
                          </div>
                          <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                            <div 
                              className={`h-full transition-all duration-500 rounded-full ${
                                isOverLimit ? 'bg-red-500' : 'bg-mainetti-800'
                              }`}
                              style={{ width: `${Math.min(100, percentage)}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Assigned Devices / Users Column */}
                      <td className="px-6 py-4">
                        {totalLinked > 0 ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {assetsList.length > 0 && (
                              <button
                                type="button"
                                onClick={() => handleOpenAssign(license)}
                                className="flex items-center gap-1.5 px-2.5 py-1 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 rounded-xl text-xs font-bold transition-all cursor-pointer max-w-[190px]"
                                title={assetsList.map((a) => `${a.name}${a.ipAddress ? ` (${a.ipAddress})` : ""}`).join(", ")}
                              >
                                <Server size={13} className="shrink-0 text-sky-700" />
                                <span className="truncate">
                                  {assetsList.length === 1
                                    ? assetsList[0].name
                                    : `${assetsList.length} Devices`}
                                </span>
                              </button>
                            )}
                            {usersList.length > 0 && (
                              <button
                                type="button"
                                onClick={() => handleOpenAssign(license)}
                                className="flex items-center gap-1.5 px-2.5 py-1 bg-mainetti-50 hover:bg-mainetti-100 text-mainetti-800 border border-mainetti-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
                                title="Click to view and manage assigned users"
                              >
                                <Users size={13} className="shrink-0 text-mainetti-800" />
                                <span>{usersList.length} {usersList.length === 1 ? "User" : "Users"}</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenAssign(license)}
                            className="flex items-center gap-1 px-2.5 py-1 bg-gray-50 hover:bg-gray-100 text-gray-600 border border-gray-200 rounded-xl text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap"
                            title="Assign hardware device or employee to this license"
                          >
                            {isDeviceLicense ? <Server size={12} /> : <UserPlus size={12} />}
                            <span>{isDeviceLicense ? "+ Assign Device" : "+ Assign User / Device"}</span>
                          </button>
                        )}
                      </td>

                      {/* Cost */}
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-1 text-xs font-black text-gray-900">
                          <CreditCard size={13} className="text-gray-400" />
                          <span>{formatCurrency(license.cost || 0)}</span>
                        </div>
                      </td>

                      {/* Expiry Date */}
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-1 text-xs font-medium text-gray-600">
                          <Calendar size={13} className="text-gray-400" />
                          <span>{formatDate(license.expiryDate)}</span>
                        </div>
                      </td>

                      {/* Actions: Assign Device/User, Edit, Delete */}
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button 
                            type="button"
                            onClick={() => handleOpenAssign(license)}
                            className="p-2 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-xl transition-all cursor-pointer"
                            title="Assign Hardware Device or Employee to License"
                          >
                            {isDeviceLicense ? <Server size={16} /> : <UserPlus size={16} />}
                          </button>

                          <button 
                            type="button"
                            onClick={() => handleEdit(license)}
                            className="p-2 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl transition-all cursor-pointer"
                            title="Edit License Information"
                          >
                            <Edit size={16} />
                          </button>

                          <button 
                            type="button"
                            onClick={() => setDeletingLicense(license)}
                            className="p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-all cursor-pointer"
                            title="Delete License"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!loading && filteredLicenses.length === 0 && (
            <div className="py-20 text-center text-gray-400 font-medium space-y-2">
              <FileText size={36} className="mx-auto text-gray-300" />
              <p className="text-sm font-bold text-gray-600">No software licenses found</p>
              <p className="text-xs text-gray-400">
                {activeSisterConcern !== "All" 
                  ? `There are no software licenses registered under "${activeSisterConcern}".`
                  : "Try clearing your search query or add a new software license."}
              </p>
              {activeSisterConcern !== "All" && (
                <button
                  onClick={() => setActiveSisterConcern("All")}
                  className="mt-2 px-4 py-1.5 bg-mainetti-50 text-mainetti-800 rounded-xl text-xs font-bold hover:bg-mainetti-100 transition-colors"
                >
                  View All Companies
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {!loading && (
        <TablePagination
          totalItems={filteredLicenses.length}
          pageSize={licPageSize}
          currentPage={licPage}
          onPageChange={setLicPage}
          onPageSizeChange={setLicPageSize}
          itemLabel="licenses"
        />
      )}

      {/* Modal 1: Add / Edit License Form */}
      <Modal
        isOpen={isAddEditModalOpen}
        onClose={() => {
          setIsAddEditModalOpen(false);
          setEditingLicense(null);
        }}
        maxWidth="2xl"
        title={editingLicense ? `Edit License — ${editingLicense.name}` : "Add Software or Device License"}
        subtitle="Configure user seats or hardware nodes, renewal schedule, and compliance limits"
      >
        <LicenseForm 
          initialData={editingLicense || {
            sisterConcern: activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany
          }}
          licenseId={editingLicense?.id}
          onSuccess={() => {
            setIsAddEditModalOpen(false);
            setEditingLicense(null);
          }}
          onCancel={() => {
            setIsAddEditModalOpen(false);
            setEditingLicense(null);
          }}
        />
      </Modal>

      {/* Modal 2: Assign Devices / Users To License */}
      <Modal
        isOpen={isAssignModalOpen}
        onClose={() => {
          setIsAssignModalOpen(false);
          setSelectedLicenseForAssign(null);
        }}
        title={selectedLicenseForAssign ? `Manage Allocation (Device / User) — ${selectedLicenseForAssign.name}` : "Assign License"}
      >
        {selectedLicenseForAssign && (
          <AssignLicenseForm
            licenseId={selectedLicenseForAssign.id}
            onSuccess={() => {
              setIsAssignModalOpen(false);
              setSelectedLicenseForAssign(null);
            }}
            onCancel={() => {
              setIsAssignModalOpen(false);
              setSelectedLicenseForAssign(null);
            }}
          />
        )}
      </Modal>
    </div>
  );
}
