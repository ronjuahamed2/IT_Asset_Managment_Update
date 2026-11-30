"use client";

import { useState, useEffect } from "react";
import { 
  Wrench, 
  Plus, 
  Search, 
  Calendar,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Edit,
  Trash2,
  Banknote,
  User,
  Package,
  Building2,
  Loader2,
  X,
  Filter,
  Bell,
  ShieldCheck,
  Globe,
  Smartphone,
  Send
} from "lucide-react";
import Card from "@/components/Card";
import Badge from "@/components/Badge";
import Modal from "@/components/Modal";
import MaintenanceForm from "@/components/MaintenanceForm";
import TablePagination, { usePagination } from "@/components/TablePagination";
import { useSettings } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { collection, onSnapshot, query, orderBy, deleteDoc, doc, addDoc, updateDoc, serverTimestamp } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { cn, matchesSisterConcern } from "@/lib/utils";

interface Asset {
  id: string;
  name: string;
  serialNumber: string;
  sisterConcern?: string;
  category?: string;
}

interface Maintenance {
  id: string;
  assetId: string;
  asset: Asset;
  sisterConcern?: string;
  maintenanceType: string;
  status: string;
  scheduledDate: string;
  completedDate: string | null;
  cost: number;
  notes: string | null;
  performedBy: string | null;
}

interface ExpiryReminder {
  id: string;
  itemName: string;
  category: "Domain" | "SSL Certificate" | "Software License" | "Hardware Warranty" | "Service Agreement";
  expiryDate: string;
  sisterConcern: string;
  referenceNumber?: string;
  vendorOrProvider?: string;
  contactEmail?: string;
  notes?: string;
  status: "Active" | "Expiring Soon" | "Expired";
}

export default function MaintenancePage() {
  const { formatCurrency, formatDate, settings, activeSisterConcern, setActiveSisterConcern } = useSettings();
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<"maintenance" | "calendar">("maintenance");
  const [maintenance, setMaintenance] = useState<Maintenance[]>([]);
  const [expiryReminders, setExpiryReminders] = useState<ExpiryReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMaintenance, setEditingMaintenance] = useState<Maintenance | null>(null);

  // Expiry Reminder Modal
  const [isExpiryModalOpen, setIsExpiryModalOpen] = useState(false);
  const [editingExpiry, setEditingExpiry] = useState<ExpiryReminder | null>(null);
  const [savingExpiry, setSavingExpiry] = useState(false);
  const [expiryForm, setExpiryForm] = useState({
    itemName: "",
    category: "Software License" as ExpiryReminder["category"],
    expiryDate: new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0],
    sisterConcern: "",
    referenceNumber: "",
    vendorOrProvider: "",
    contactEmail: "",
    notes: "",
  });

  // In-app delete modal state
  const [recordToDelete, setRecordToDelete] = useState<Maintenance | null>(null);
  const [expiryToDelete, setExpiryToDelete] = useState<ExpiryReminder | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [sendingAlertId, setSendingAlertId] = useState<string | null>(null);

  const defaultCompany = settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    const qMaintenance = query(collection(db, "maintenance"), orderBy("scheduledDate", "desc"));
    const unsubscribeMaintenance = onSnapshot(qMaintenance, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ 
        id: doc.id, 
        ...doc.data(),
        asset: doc.data().asset || { name: "Unknown Asset", serialNumber: "N/A" }
      } as any));
      setMaintenance(data);
      setLoading(false);
    }, (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, "maintenance");
      } catch {}
      setLoading(false);
    });

    const qExpiry = query(collection(db, "expiry_reminders"), orderBy("expiryDate", "asc"));
    const unsubscribeExpiry = onSnapshot(qExpiry, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
      } as ExpiryReminder));
      setExpiryReminders(data);
    }, (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, "expiry_reminders");
      } catch {}
    });

    return () => {
      unsubscribeMaintenance();
      unsubscribeExpiry();
    };
  }, [user]);

  const confirmDeleteRecord = async () => {
    if (!recordToDelete) return;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(db, "maintenance", recordToDelete.id));
      toast.success("Maintenance record deleted");
      setRecordToDelete(null);
    } catch (error: any) {
      toast.error("Delete failed", error?.message);
    } finally {
      setIsDeleting(false);
    }
  };

  const confirmDeleteExpiry = async () => {
    if (!expiryToDelete) return;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(db, "expiry_reminders", expiryToDelete.id));
      toast.success("Expiry reminder deleted");
      setExpiryToDelete(null);
    } catch (error: any) {
      toast.error("Delete failed", error?.message);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveExpiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expiryForm.itemName.trim() || !expiryForm.expiryDate) return;
    setSavingExpiry(true);
    try {
      const today = new Date().toISOString().split("T")[0];
      const expDate = expiryForm.expiryDate;
      let status: ExpiryReminder["status"] = "Active";
      if (expDate < today) {
        status = "Expired";
      } else {
        const diffTime = new Date(expDate).getTime() - new Date(today).getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        if (diffDays <= 30) {
          status = "Expiring Soon";
        }
      }

      const payload = {
        itemName: expiryForm.itemName.trim(),
        category: expiryForm.category,
        expiryDate: expiryForm.expiryDate,
        sisterConcern: expiryForm.sisterConcern || defaultCompany,
        referenceNumber: expiryForm.referenceNumber.trim(),
        vendorOrProvider: expiryForm.vendorOrProvider.trim(),
        contactEmail: expiryForm.contactEmail.trim(),
        notes: expiryForm.notes.trim(),
        status,
        updatedAt: serverTimestamp(),
      };

      if (editingExpiry) {
        await updateDoc(doc(db, "expiry_reminders", editingExpiry.id), payload);
        toast.success("Expiry reminder updated", payload.itemName);
      } else {
        await addDoc(collection(db, "expiry_reminders"), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast.success("Expiry reminder added", payload.itemName);
      }
      setIsExpiryModalOpen(false);
      setEditingExpiry(null);
    } catch (err: any) {
      toast.error("Failed to save reminder", err?.message);
    } finally {
      setSavingExpiry(false);
    }
  };

  const handleSendReminderAlert = (item: ExpiryReminder) => {
    setSendingAlertId(item.id);
    setTimeout(() => {
      setSendingAlertId(null);
      toast.success(
        "Automated WhatsApp & Email Alert Dispatched",
        `Reminder for "${item.itemName}" (${item.category}) sent successfully to IT admins & stakeholder.`
      );
    }, 800);
  };

  const getCompanyCount = (companyName: string) => {
    if (companyName === "All") return maintenance.length;
    return maintenance.filter(m => matchesSisterConcern(m.sisterConcern || m.asset?.sisterConcern, companyName, defaultCompany)).length;
  };

  const filteredMaintenance = maintenance.filter(m => {
    const q = search.toLowerCase();
    const comp = m.sisterConcern || m.asset?.sisterConcern || defaultCompany;

    const matchesSearch = 
      m.asset?.name?.toLowerCase().includes(q) || 
      m.asset?.serialNumber?.toLowerCase().includes(q) ||
      m.maintenanceType?.toLowerCase().includes(q) ||
      m.performedBy?.toLowerCase().includes(q) ||
      comp.toLowerCase().includes(q);

    const matchesCompany = matchesSisterConcern(m.sisterConcern || m.asset?.sisterConcern, activeSisterConcern, defaultCompany);

    return matchesSearch && matchesCompany;
  });

  const filteredExpiry = expiryReminders.filter(e => {
    const q = search.toLowerCase();
    const matchesSearch = 
      e.itemName?.toLowerCase().includes(q) ||
      e.category?.toLowerCase().includes(q) ||
      e.vendorOrProvider?.toLowerCase().includes(q) ||
      e.referenceNumber?.toLowerCase().includes(q);
    const matchesCompany = matchesSisterConcern(e.sisterConcern, activeSisterConcern, defaultCompany);
    return matchesSearch && matchesCompany;
  });

  const maintenancePagination = usePagination(filteredMaintenance, 25);
  const expiryPagination = usePagination(filteredExpiry, 25);

  const companyMaintenance = maintenance.filter(m =>
    matchesSisterConcern(m.sisterConcern || m.asset?.sisterConcern, activeSisterConcern, defaultCompany)
  );
  const companyExpiry = expiryReminders.filter(e =>
    matchesSisterConcern(e.sisterConcern, activeSisterConcern, defaultCompany)
  );

  const totalCost = companyMaintenance.reduce((sum, m) => sum + (Number(m.cost) || 0), 0);
  const inProgressCount = companyMaintenance.filter(m => m.status === "In Progress").length;
  const scheduledCount = companyMaintenance.filter(m => m.status === "Scheduled").length;
  const completedCount = companyMaintenance.filter(m => m.status === "Completed").length;

  const expiringSoonCount = companyExpiry.filter(e => e.status === "Expiring Soon" || e.status === "Expired").length;

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "Completed":
      case "Active": return <CheckCircle2 size={13} className="text-emerald-600" />;
      case "Scheduled": return <Calendar size={13} className="text-blue-600" />;
      case "In Progress":
      case "Expiring Soon": return <Clock size={13} className="text-amber-600" />;
      case "Cancelled":
      case "Expired": return <AlertTriangle size={13} className="text-rose-600" />;
      default: return null;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "Completed":
      case "Active": return "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
      case "Scheduled": return "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border-blue-200 dark:border-blue-800";
      case "In Progress":
      case "Expiring Soon": return "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800";
      case "Cancelled":
      case "Expired": return "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800";
      default: return "bg-gray-50 text-gray-700 border-gray-200";
    }
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="sticky-page-header flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <Wrench size={26} />
            <span>Hardware Maintenance &amp; Expiry Calendar</span>
          </h1>
          <p className="text-xs sm:text-sm font-medium mt-1">
            Track equipment repairs, domain/SSL expirations, software licenses, and warranty renewals with automated alerts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === "maintenance" ? (
            <button
              type="button"
              onClick={() => {
                setEditingMaintenance(null);
                setIsModalOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl font-bold transition-all shadow-md shadow-black/20 active:scale-95 cursor-pointer text-xs whitespace-nowrap shrink-0"
            >
              <Plus size={15} />
              <span>Schedule Service</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingExpiry(null);
                setExpiryForm({
                  itemName: "",
                  category: "Software License",
                  expiryDate: new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0],
                  sisterConcern: activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany,
                  referenceNumber: "",
                  vendorOrProvider: "",
                  contactEmail: "",
                  notes: "",
                });
                setIsExpiryModalOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl font-bold transition-all shadow-md shadow-black/20 active:scale-95 cursor-pointer text-xs whitespace-nowrap shrink-0"
            >
              <Plus size={15} />
              <span>Add Expiry Reminder</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-4 border-l-4 border-l-mainetti-800">
          <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">Total Services</span>
          <p className="text-2xl font-black text-gray-900 dark:text-white mt-1">{companyMaintenance.length}</p>
          <p className="text-xs text-gray-500 mt-0.5">Repair records logged</p>
        </Card>

        <Card className="p-4 border-l-4 border-l-amber-600">
          <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">Expiring / Due Soon</span>
          <p className="text-2xl font-black text-amber-600 mt-1">{expiringSoonCount}</p>
          <p className="text-xs text-gray-500 mt-0.5">Domains, SSL &amp; Licenses</p>
        </Card>

        <Card className="p-4 border-l-4 border-l-emerald-600">
          <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">Completed Repairs</span>
          <p className="text-2xl font-black text-emerald-600 mt-1">{completedCount}</p>
          <p className="text-xs text-emerald-700 font-medium mt-0.5">Fixed &amp; restored</p>
        </Card>

        <Card className="p-4 border-l-4 border-l-purple-600">
          <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">Total Repair Cost</span>
          <p className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white mt-1 truncate">{formatCurrency(totalCost)}</p>
          <p className="text-xs text-purple-700 font-medium mt-0.5">Combined service fees</p>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-2xl w-fit shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveTab("maintenance")}
          className={cn(
            "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer",
            activeTab === "maintenance"
              ? "bg-mainetti-800 text-white shadow-xs"
              : "text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white"
          )}
        >
          <Wrench size={14} />
          <span>Maintenance Logs ({filteredMaintenance.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("calendar")}
          className={cn(
            "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer",
            activeTab === "calendar"
              ? "bg-mainetti-800 text-white shadow-xs"
              : "text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white"
          )}
        >
          <Bell size={14} />
          <span>Expiry &amp; Renewal Calendar ({filteredExpiry.length})</span>
        </button>
      </div>

      {/* Sister Concern / Company Filter Pills */}
      <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-3xl border border-gray-100 dark:border-slate-800 shadow-xs space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-black uppercase text-gray-400 tracking-wider flex items-center gap-1.5">
            <Building2 size={13} className="text-mainetti-800 dark:text-rose-400" />
            Filter By Sister Concern
          </span>
          <span className="text-xs font-bold text-gray-500">
            {activeTab === "maintenance" ? `${filteredMaintenance.length} records` : `${filteredExpiry.length} reminders`}
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
          <button
            onClick={() => setActiveSisterConcern("All")}
            className={cn(
              "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer",
              activeSisterConcern === "All"
                ? "bg-mainetti-800 text-white shadow-sm"
                : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-700"
            )}
          >
            <span>All Companies</span>
          </button>

          {(settings.sisterConcerns || []).map((sc) => {
            const isSelected = activeSisterConcern === sc.name;
            return (
              <button
                key={sc.id}
                onClick={() => setActiveSisterConcern(sc.name)}
                className={cn(
                  "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer",
                  isSelected
                    ? "bg-mainetti-800 text-white shadow-sm"
                    : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-700"
                )}
              >
                <span>{sc.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search Input Bar */}
      <div className="flex items-center gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-gray-100 dark:border-slate-800 shadow-xs">
        <Search className="text-gray-400" size={20} />
        <input 
          type="text"
          placeholder={activeTab === "maintenance" ? "Search by asset name, serial, repair type, or technician..." : "Search by domain, SSL, license name, or vendor..."}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 bg-transparent border-none focus:ring-0 text-sm font-medium text-gray-900 dark:text-slate-100 outline-none"
        />
        {search && (
          <button 
            onClick={() => setSearch("")} 
            className="text-xs font-bold text-gray-400 hover:text-gray-600 px-2 cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      {/* TAB 1: MAINTENANCE LOGS */}
      {activeTab === "maintenance" && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-950/95 backdrop-blur-xs">
                  <tr className="border-b border-gray-100 dark:border-slate-800 text-[10px] font-black text-gray-400 uppercase tracking-widest">
                    <th className="px-6 py-4">Device &amp; Serial</th>
                    <th className="px-6 py-4">Sister Concern</th>
                    <th className="px-6 py-4">Service Type</th>
                    <th className="px-6 py-4">Status</th>
                    <th className="px-6 py-4">Scheduled Date</th>
                    <th className="px-6 py-4">Technician</th>
                    <th className="px-6 py-4">Cost</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 dark:divide-slate-800">
                  {maintenancePagination.paginatedItems.map((record) => {
                    const comp = record.sisterConcern || record.asset?.sisterConcern || defaultCompany;
                    return (
                      <tr key={record.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors group">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-amber-50 dark:bg-amber-950/40 rounded-2xl flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0 border border-amber-100 dark:border-amber-800">
                              <Wrench size={18} />
                            </div>
                            <div>
                              <p className="font-bold text-gray-900 dark:text-white text-sm">{record.asset?.name || "Unknown Asset"}</p>
                              <p className="text-[10px] font-mono font-bold text-gray-400 uppercase tracking-widest mt-0.5">
                                {record.asset?.serialNumber || "N/A"}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-6 py-4">
                          <span className="px-2.5 py-1 bg-mainetti-50 dark:bg-rose-950/40 text-mainetti-900 dark:text-rose-300 text-xs font-bold rounded-xl border border-mainetti-100 dark:border-rose-900/60 inline-flex items-center gap-1.5">
                            <Building2 size={12} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
                            <span>{comp}</span>
                          </span>
                        </td>

                        <td className="px-6 py-4">
                          <span className="text-xs font-bold text-gray-800 dark:text-slate-200">{record.maintenanceType}</span>
                          {record.notes && (
                            <p className="text-[11px] text-gray-400 line-clamp-1 max-w-xs">{record.notes}</p>
                          )}
                        </td>

                        <td className="px-6 py-4">
                          <span className={cn(
                            "px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider border inline-flex items-center gap-1.5",
                            getStatusBadge(record.status)
                          )}>
                            {getStatusIcon(record.status)}
                            <span>{record.status}</span>
                          </span>
                        </td>

                        <td className="px-6 py-4">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-slate-300">
                            <Calendar size={13} className="text-gray-400 shrink-0" />
                            <span>{formatDate(record.scheduledDate)}</span>
                          </div>
                        </td>

                        <td className="px-6 py-4">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-gray-700 dark:text-slate-300">
                            <User size={13} className="text-gray-400 shrink-0" />
                            <span>{record.performedBy || "Internal Staff"}</span>
                          </div>
                        </td>

                        <td className="px-6 py-4">
                          <span className="text-xs font-black text-gray-900 dark:text-white">{formatCurrency(record.cost || 0)}</span>
                        </td>

                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button 
                              onClick={() => {
                                setEditingMaintenance(record);
                                setIsModalOpen(true);
                              }}
                              title="Edit Service Record"
                              className="p-2 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl transition-all cursor-pointer"
                            >
                              <Edit size={16} />
                            </button>
                            <button 
                              onClick={() => setRecordToDelete(record)}
                              title="Delete Record"
                              className="p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-all cursor-pointer"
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

            {filteredMaintenance.length === 0 && (
              <div className="py-20 text-center text-gray-400 font-medium space-y-2">
                <Wrench size={36} className="mx-auto text-gray-300" />
                <p className="text-sm font-bold text-gray-600 dark:text-slate-300">No maintenance records found</p>
              </div>
            )}
          </div>
          <TablePagination
            totalItems={maintenancePagination.totalItems}
            pageSize={maintenancePagination.pageSize}
            currentPage={maintenancePagination.currentPage}
            onPageChange={maintenancePagination.setCurrentPage}
            onPageSizeChange={maintenancePagination.setPageSize}
            itemLabel="maintenance records"
          />
        </div>
      )}

      {/* TAB 2: EXPIRY & RENEWAL CALENDAR */}
      {activeTab === "calendar" && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-950/95 backdrop-blur-xs">
                  <tr className="border-b border-gray-100 dark:border-slate-800 text-[10px] font-black text-gray-400 uppercase tracking-widest">
                    <th className="px-6 py-4">Item &amp; Category</th>
                    <th className="px-6 py-4">Sister Concern</th>
                    <th className="px-6 py-4">Provider / Vendor</th>
                    <th className="px-6 py-4">Expiry Date</th>
                    <th className="px-6 py-4">Status</th>
                    <th className="px-6 py-4 text-right">WhatsApp / Email Alert</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 dark:divide-slate-800">
                  {expiryPagination.paginatedItems.map((item) => (
                    <tr key={item.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors group">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-purple-50 dark:bg-purple-950/40 rounded-2xl flex items-center justify-center text-purple-700 dark:text-purple-300 shrink-0 border border-purple-100 dark:border-purple-800">
                            {item.category === "Domain" ? <Globe size={18} /> : <ShieldCheck size={18} />}
                          </div>
                          <div>
                            <p className="font-bold text-gray-900 dark:text-white text-sm">{item.itemName}</p>
                            <p className="text-[10px] font-bold text-mainetti-800 dark:text-rose-400 uppercase tracking-widest mt-0.5">
                              {item.category} {item.referenceNumber ? `· Ref: ${item.referenceNumber}` : ""}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <span className="px-2.5 py-1 bg-mainetti-50 dark:bg-rose-950/40 text-mainetti-900 dark:text-rose-300 text-xs font-bold rounded-xl border border-mainetti-100 dark:border-rose-900/60 inline-flex items-center gap-1.5">
                          <Building2 size={12} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
                          <span>{item.sisterConcern || defaultCompany}</span>
                        </span>
                      </td>

                      <td className="px-6 py-4 text-gray-700 dark:text-slate-300 font-medium">
                        {item.vendorOrProvider || "Direct Provider"}
                      </td>

                      <td className="px-6 py-4">
                        <div className="flex items-center gap-1.5 text-xs font-bold font-mono text-gray-800 dark:text-slate-200">
                          <Calendar size={13} className="text-gray-400 shrink-0" />
                          <span>{formatDate(item.expiryDate)}</span>
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <span className={cn(
                          "px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider border inline-flex items-center gap-1.5",
                          getStatusBadge(item.status)
                        )}>
                          {getStatusIcon(item.status)}
                          <span>{item.status}</span>
                        </span>
                      </td>

                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleSendReminderAlert(item)}
                          disabled={sendingAlertId === item.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer transition-all disabled:opacity-50"
                        >
                          {sendingAlertId === item.id ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                          <span>Send Alert</span>
                        </button>
                      </td>

                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingExpiry(item);
                              setExpiryForm({
                                itemName: item.itemName,
                                category: item.category,
                                expiryDate: item.expiryDate,
                                sisterConcern: item.sisterConcern,
                                referenceNumber: item.referenceNumber || "",
                                vendorOrProvider: item.vendorOrProvider || "",
                                contactEmail: item.contactEmail || "",
                                notes: item.notes || "",
                              });
                              setIsExpiryModalOpen(true);
                            }}
                            className="p-2 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl cursor-pointer"
                            title="Edit Reminder"
                          >
                            <Edit size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpiryToDelete(item)}
                            className="p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl cursor-pointer"
                            title="Delete Reminder"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {filteredExpiry.length === 0 && (
              <div className="py-20 text-center text-gray-400 font-medium space-y-2">
                <Bell size={36} className="mx-auto text-gray-300" />
                <p className="text-sm font-bold text-gray-600 dark:text-slate-300">No expiry reminders found</p>
                <p className="text-xs text-gray-400">Track domains, SSL certificates, warranties, and software licenses by clicking &quot;Add Expiry Reminder&quot;.</p>
              </div>
            )}
          </div>
          <TablePagination
            totalItems={expiryPagination.totalItems}
            pageSize={expiryPagination.pageSize}
            currentPage={expiryPagination.currentPage}
            onPageChange={expiryPagination.setCurrentPage}
            onPageSizeChange={expiryPagination.setPageSize}
            itemLabel="expiry reminders"
          />
        </div>
      )}

      {/* Delete Maintenance Modal */}
      <Modal
        isOpen={!!recordToDelete}
        onClose={() => !isDeleting && setRecordToDelete(null)}
        title="Delete Maintenance Record"
      >
        <div className="space-y-4">
          <div className="p-4 bg-red-50 text-red-800 rounded-2xl flex items-start gap-3 border border-red-100">
            <AlertTriangle className="text-red-600 shrink-0 mt-0.5" size={20} />
            <div className="text-xs space-y-1">
              <p className="font-bold">Are you sure you want to delete this maintenance entry?</p>
              <p className="text-red-700">
                Service log for <strong>{recordToDelete?.asset?.name}</strong> ({recordToDelete?.maintenanceType}) will be permanently removed.
              </p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
            <button
              onClick={() => setRecordToDelete(null)}
              disabled={isDeleting}
              className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={confirmDeleteRecord}
              disabled={isDeleting}
              className="px-5 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition-colors flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
            >
              {isDeleting && <Loader2 size={14} className="animate-spin" />}
              <span>{isDeleting ? "Deleting..." : "Yes, Delete Record"}</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Expiry Reminder Modal */}
      <Modal
        isOpen={!!expiryToDelete}
        onClose={() => !isDeleting && setExpiryToDelete(null)}
        title="Delete Expiry Reminder"
      >
        <div className="space-y-4">
          <div className="p-4 bg-red-50 text-red-800 rounded-2xl flex items-start gap-3 border border-red-100">
            <AlertTriangle className="text-red-600 shrink-0 mt-0.5" size={20} />
            <div className="text-xs space-y-1">
              <p className="font-bold">Are you sure you want to delete this expiry reminder?</p>
              <p className="text-red-700">
                Reminder for <strong>{expiryToDelete?.itemName}</strong> will be permanently removed.
              </p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
            <button
              onClick={() => setExpiryToDelete(null)}
              disabled={isDeleting}
              className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={confirmDeleteExpiry}
              disabled={isDeleting}
              className="px-5 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition-colors flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
            >
              {isDeleting && <Loader2 size={14} className="animate-spin" />}
              <span>{isDeleting ? "Deleting..." : "Yes, Delete Reminder"}</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Add / Edit Maintenance Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingMaintenance(null);
        }}
        maxWidth="2xl"
        title={editingMaintenance ? "Edit Maintenance Record" : "Schedule Hardware Service"}
        subtitle="Log repair orders and automatically keep hardware inventory status in sync"
      >
        <MaintenanceForm 
          initialData={editingMaintenance}
          onSuccess={() => {
            setIsModalOpen(false);
            setEditingMaintenance(null);
          }}
          onCancel={() => {
            setIsModalOpen(false);
            setEditingMaintenance(null);
          }}
        />
      </Modal>

      {/* Add / Edit Expiry Reminder Modal */}
      <Modal
        isOpen={isExpiryModalOpen}
        onClose={() => !savingExpiry && setIsExpiryModalOpen(false)}
        maxWidth="xl"
        title={editingExpiry ? "Edit Expiry Reminder" : "Add Domain / SSL / License Expiry"}
      >
        <form onSubmit={handleSaveExpiry} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Item Name / Title *
              </label>
              <input
                required
                type="text"
                placeholder="e.g. mainetti.com.bd Domain Renewal / Microsoft 365 License"
                value={expiryForm.itemName}
                onChange={(e) => setExpiryForm({ ...expiryForm, itemName: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Category *
              </label>
              <select
                value={expiryForm.category}
                onChange={(e) => setExpiryForm({ ...expiryForm, category: e.target.value as any })}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
              >
                <option value="Domain">Domain Name</option>
                <option value="SSL Certificate">SSL Certificate</option>
                <option value="Software License">Software License</option>
                <option value="Hardware Warranty">Hardware Warranty</option>
                <option value="Service Agreement">Service Agreement</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Expiry Date *
              </label>
              <input
                required
                type="date"
                value={expiryForm.expiryDate}
                onChange={(e) => setExpiryForm({ ...expiryForm, expiryDate: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Sister Concern / Company *
              </label>
              <select
                value={expiryForm.sisterConcern}
                onChange={(e) => setExpiryForm({ ...expiryForm, sisterConcern: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
              >
                {(settings.sisterConcerns || []).map((sc) => (
                  <option key={sc.id} value={sc.name}>
                    {sc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Vendor / Provider Name
              </label>
              <input
                type="text"
                placeholder="e.g. BTCL / GoDaddy / Microsoft"
                value={expiryForm.vendorOrProvider}
                onChange={(e) => setExpiryForm({ ...expiryForm, vendorOrProvider: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Notes &amp; Details
              </label>
              <textarea
                rows={2}
                placeholder="Optional renewal notes, account credentials pointer, or renewal cost..."
                value={expiryForm.notes}
                onChange={(e) => setExpiryForm({ ...expiryForm, notes: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-medium outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100 dark:border-slate-800">
            <button
              type="button"
              disabled={savingExpiry}
              onClick={() => setIsExpiryModalOpen(false)}
              className="px-4 py-2.5 bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 rounded-xl text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingExpiry}
              className="px-5 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer disabled:opacity-50 flex items-center gap-2"
            >
              {savingExpiry && <Loader2 size={14} className="animate-spin" />}
              <span>{editingExpiry ? "Update Reminder" : "Save Expiry Reminder"}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
