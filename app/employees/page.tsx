"use client";

import { useState, useEffect } from "react";
import { 
  Users, 
  Plus, 
  Search, 
  Mail,
  Building2, 
  Edit, 
  Trash2, 
  FileSpreadsheet, 
  AlertTriangle, 
  Loader2, 
  CheckCircle2, 
  MapPin, 
  Briefcase,
  Laptop,
  Eye,
  ExternalLink,
  Upload,
  UserX,
  UserCheck,
  Contact,
  Download,
  Smartphone,
  PhoneCall,
  Boxes,
  Printer,
} from "lucide-react";
import Link from "next/link";
import Modal from "@/components/Modal";
import EmployeeForm, { SavedEmployeeSummary } from "@/components/EmployeeForm";
import EmployeeDeviceModal from "@/components/EmployeeDeviceModal";
import BulkImportModal from "@/components/BulkImportModal";
import ExportContactsModal from "@/components/ExportContactsModal";
import TablePagination, { usePagination } from "@/components/TablePagination";
import EmployeeAvatar from "@/components/EmployeeAvatar";
import SimOperatorLogo from "@/components/SimOperatorLogo";
import { downloadVCardFile, isScientificPhoneNotation, normalizePhoneNumber } from "@/lib/vcard";
import { printHtmlDocument } from "@/lib/print-helper";
import { cn, matchesSisterConcern } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { useToast } from "@/context/ToastContext";
import { collection, onSnapshot, query, orderBy, deleteDoc, doc, updateDoc, addDoc, getDocs, where, arrayRemove, serverTimestamp } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";

interface Employee {
  id: string;
  employeeId?: string;
  name: string;
  photoUrl?: string;
  email: string;
  phone?: string;
  nid?: string;
  passportNumber?: string;
  designation?: string;
  previousDesignation?: string;
  previousLineManager?: string;
  sisterConcern?: string;
  department: string;
  location?: string;
  lineManagerName?: string;
  lineManagerId?: string | null;
  status: string;
  joiningDate?: string;
  inactiveDate?: string;
  offboardingNote?: string;
  assets?: any[];
}

interface Asset {
  id: string;
  name: string;
  serialNumber: string;
  category: string;
  sisterConcern?: string;
  status: string;
  location: string;
  employeeId?: string | null;
  employee?: { name: string; email?: string; department?: string };
  assignedEmployeeName?: string;
  purchaseDate?: string;
  assignedAt?: any;
  createdAt?: any;
  warrantyExpiry?: string;
  purchaseCost?: number;
  vendor?: string;
}

interface SimCardRecord {
  id: string;
  mobileNumber: string;
  operator?: string;
  creditLimit?: number;
  status?: string;
  sisterConcern?: string;
  employeeId?: string | null;
  employeeName?: string;
  employeeEmail?: string;
  department?: string;
  designation?: string;
  createdAt?: any;
  updatedAt?: any;
}

interface AccessoryLogRecord {
  id: string;
  accessoryId: string;
  action: "Issue" | "Return" | "Restock";
  quantity: number;
  employeeId?: string | null;
}

export default function EmployeeList() {
  const { user, canEdit, canView } = useAuth();
  const canEditEmployees = canEdit("employees");
  const canViewEmployees = canView("employees");
  const { settings, activeSisterConcern, setActiveSisterConcern } = useSettings();
  const { toast } = useToast();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [simCards, setSimCards] = useState<SimCardRecord[]>([]);
  const [accessoryLogs, setAccessoryLogs] = useState<AccessoryLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | "Active" | "On Leave" | "Inactive">("All");
  
  // Modals
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [selectedEmployeeIdForDevices, setSelectedEmployeeIdForDevices] = useState<string | null>(null);
  const [openAssignOnOpen, setOpenAssignOnOpen] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState<"hardware" | "accessories" | "software" | "sim">("hardware");
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [isExportContactsOpen, setIsExportContactsOpen] = useState(false);
  const [printEmployeeReport, setPrintEmployeeReport] = useState<Employee | null>(null);

  const selectedEmployeeForDevices = selectedEmployeeIdForDevices
    ? employees.find((e) => e.id === selectedEmployeeIdForDevices) || null
    : null;

  const openEmployeeDeviceModal = (
    employee: Employee,
    openAssign = false,
    tab: "hardware" | "accessories" | "software" | "sim" = "hardware"
  ) => {
    setOpenAssignOnOpen(openAssign);
    setModalInitialTab(tab);
    setSelectedEmployeeIdForDevices(employee.id);
  };

  // Quick Status / Offboard Modal
  const [statusTargetEmp, setStatusTargetEmp] = useState<Employee | null>(null);
  const [offboardNote, setOffboardNote] = useState("");
  const [returnAssignedDevices, setReturnAssignedDevices] = useState(true);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  // In-app delete confirmation modal state
  const [employeeToDelete, setEmployeeToDelete] = useState<Employee | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const defaultCompany =
    settings.sisterConcerns?.find((sc) => sc.isDefault)?.name ||
    settings.sisterConcerns?.[0]?.name ||
    settings.companyName ||
    "Mainetti Bangladesh Ltd.";

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoadError(null);

    // Subscribe to employees
    const qEmployees = query(collection(db, "employees"), orderBy("name", "asc"));
    const unsubscribeEmployees = onSnapshot(qEmployees, (snapshot) => {
      const data = snapshot.docs.map(docSnap => ({ 
        id: docSnap.id, 
        ...docSnap.data(),
        assets: docSnap.data().assets || []
      } as any));
      setEmployees(data);
      setLoadError(null);
      setLoading(false);
    }, (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, "employees");
      } catch {}
      setLoadError(err?.message || "Could not load employee records. Check your database or network connection.");
      setLoading(false);
    });

    // Subscribe to assets in real-time to compute exact live device allocation
    const qAssets = query(collection(db, "assets"), orderBy("name", "asc"));
    const unsubscribeAssets = onSnapshot(qAssets, (snapshot) => {
      const data = snapshot.docs.map(docSnap => ({
        id: docSnap.id,
        ...docSnap.data()
      } as Asset));
      setAssets(data);
    }, (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, "assets");
      } catch {}
    });

    // Subscribe to SIM cards in real-time to display official SIM badges & include in .vcf export
    const unsubscribeSims = onSnapshot(collection(db, "sim_cards"), (snapshot) => {
      setSimCards(
        snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        } as SimCardRecord))
      );
    });

    // Subscribe to accessory logs to compute live accessory holdings per employee
    const unsubscribeAccLogs = onSnapshot(collection(db, "accessory_logs"), (snapshot) => {
      setAccessoryLogs(
        snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        } as AccessoryLogRecord))
      );
    });

    return () => {
      unsubscribeEmployees();
      unsubscribeAssets();
      unsubscribeSims();
      unsubscribeAccLogs();
    };
  }, [user, reloadTick]);

  // Real-time bidirectional asset allocation calculator
  const getAssignedAssetsForEmployee = (emp: Employee) => {
    const empNameLower = (emp.name || "").trim().toLowerCase();
    return assets.filter(a => {
      if (a.employeeId) {
        return a.employeeId === emp.id;
      }
      const matchName = Boolean(
        empNameLower &&
        a.employee?.name &&
        a.employee.name.trim().toLowerCase() === empNameLower
      );
      const matchAssignedName = Boolean(
        empNameLower &&
        a.assignedEmployeeName &&
        a.assignedEmployeeName.trim().toLowerCase() === empNameLower
      );
      const matchInArray =
        a.status === "Deployed" &&
        Array.isArray(emp.assets) &&
        emp.assets.includes(a.id);
      return matchName || matchAssignedName || matchInArray;
    });
  };

  const confirmDelete = async () => {
    if (!employeeToDelete) return;
    setIsDeleting(true);
    setDeleteError("");
    try {
      await deleteDoc(doc(db, "employees", employeeToDelete.id));
      setEmployeeToDelete(null);
    } catch (error: any) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `employees/${employeeToDelete.id}`);
      } catch {}
      setDeleteError(error?.message || "Failed to delete employee profile. Please try again.");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleEdit = (employee: Employee) => {
    setEditingEmployee(employee);
    setIsModalOpen(true);
  };

  const openStatusToggleModal = (employee: Employee) => {
    setStatusTargetEmp(employee);
    setOffboardNote(employee.offboardingNote || "");
    setReturnAssignedDevices(true);
  };

  const confirmStatusChange = async () => {
    if (!statusTargetEmp) return;
    setIsUpdatingStatus(true);
    const nextStatus = statusTargetEmp.status === "Inactive" ? "Active" : "Inactive";
    try {
      await updateDoc(doc(db, "employees", statusTargetEmp.id), {
        status: nextStatus,
        inactiveDate: nextStatus === "Inactive" ? new Date().toISOString() : null,
        offboardingNote: nextStatus === "Inactive" ? offboardNote.trim() : "",
        updatedAt: serverTimestamp(),
      });

      // Optionally unassign & return all currently held hardware back to IT Stock
      if (nextStatus === "Inactive" && returnAssignedDevices) {
        const assigned = getAssignedAssetsForEmployee(statusTargetEmp);
        for (const asset of assigned) {
          await updateDoc(doc(db, "assets", asset.id), {
            employeeId: null,
            employee: null,
            assignedEmployeeName: null,
            assignedAt: null,
            status: "Purchased",
            updatedAt: serverTimestamp(),
          });
          await updateDoc(doc(db, "employees", statusTargetEmp.id), {
            assets: arrayRemove(asset.id),
            updatedAt: serverTimestamp(),
          });
          try {
            await addDoc(collection(db, "asset_history"), {
              assetId: asset.id,
              asset: {
                name: asset.name,
                serialNumber: asset.serialNumber,
              },
              employeeId: statusTargetEmp.id,
              employee: { name: statusTargetEmp.name },
              action: `Returned to stock upon ${statusTargetEmp.name} becoming Inactive`,
              timestamp: serverTimestamp(),
            });
          } catch {}
        }
      }

      // Sync employeeStatus on linked email/security accounts so VPN/Duo alerts update automatically
      try {
        const emailSnapById = await getDocs(
          query(collection(db, "email_accounts"), where("employeeId", "==", statusTargetEmp.id))
        );
        for (const d of emailSnapById.docs) {
          await updateDoc(doc(db, "email_accounts", d.id), {
            employeeStatus: nextStatus,
            updatedAt: serverTimestamp(),
          });
        }
        if (statusTargetEmp.email) {
          const emailSnapByAddr = await getDocs(
            query(collection(db, "email_accounts"), where("email", "==", statusTargetEmp.email))
          );
          for (const d of emailSnapByAddr.docs) {
            await updateDoc(doc(db, "email_accounts", d.id), {
              employeeStatus: nextStatus,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch {}

      setStatusTargetEmp(null);
    } catch (error: any) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `employees/${statusTargetEmp.id}`);
      } catch {}
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Company count mapping for filter tabs
  const getCompanyCount = (companyName: string) => {
    if (companyName === "All") return employees.length;
    return employees.filter(e => matchesSisterConcern(e.sisterConcern, companyName, defaultCompany)).length;
  };

  const companyScopedEmployees = employees.filter(e =>
    matchesSisterConcern(e.sisterConcern, activeSisterConcern, defaultCompany)
  );

  const activeCount = companyScopedEmployees.filter(e => e.status === "Active").length;
  const onLeaveCount = companyScopedEmployees.filter(e => e.status === "On Leave").length;
  const inactiveCount = companyScopedEmployees.filter(e => e.status === "Inactive").length;

  const getAssignedSimsForEmployee = (emp: Employee) =>
    simCards.filter((s) => s.employeeId === emp.id && s.status === "Active");

  const getHeldAccessoryUnitsForEmployee = (empId: string) => {
    const map = new Map<string, number>();
    for (const log of accessoryLogs) {
      if (log.employeeId !== empId || !log.accessoryId) continue;
      const qty = Number(log.quantity) || 0;
      if (log.action === "Issue") {
        map.set(log.accessoryId, (map.get(log.accessoryId) || 0) + qty);
      } else if (log.action === "Return") {
        map.set(log.accessoryId, (map.get(log.accessoryId) || 0) - qty);
      }
    }
    let total = 0;
    map.forEach((v) => {
      if (v > 0) total += v;
    });
    return total;
  };

  const filteredEmployees = companyScopedEmployees.filter(e => {
    const q = search.toLowerCase();
    const empCompany = e.sisterConcern || defaultCompany;
    const empSimNumbers = getAssignedSimsForEmployee(e)
      .map((s) => s.mobileNumber || "")
      .join(" ")
      .toLowerCase();

    const matchesSearch = 
      e.name?.toLowerCase().includes(q) || 
      e.email?.toLowerCase().includes(q) ||
      (e.phone || "").toLowerCase().includes(q) ||
      empSimNumbers.includes(q) ||
      (e.employeeId || "").toLowerCase().includes(q) ||
      (e.designation || "").toLowerCase().includes(q) ||
      (e.lineManagerName || "").toLowerCase().includes(q) ||
      empCompany.toLowerCase().includes(q) ||
      e.department?.toLowerCase().includes(q);

    const matchesStatus =
      statusFilter === "All" || e.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const {
    pageSize: empPageSize,
    setPageSize: setEmpPageSize,
    currentPage: empPage,
    setCurrentPage: setEmpPage,
    paginatedItems: paginatedEmployees,
  } = usePagination(filteredEmployees, 25);

  return (
    <div className="space-y-8">
      {/* Header Section */}
      <div className="sticky-page-header flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">Employees Directory</h2>
          <p className="text-xs sm:text-sm font-medium mt-1">Manage company-wise staff, departments, and assigned IT resources.</p>
        </div>
        <div className="flex flex-wrap lg:flex-nowrap items-center justify-start xl:justify-end gap-2 shrink-0">
          {canViewEmployees && (
            <button
              type="button"
              onClick={() => setIsExportContactsOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl font-semibold transition-all backdrop-blur-sm text-xs whitespace-nowrap shrink-0 cursor-pointer"
              title="Export staff & corporate SIM contacts as .vcf for Android & iPhone"
            >
              <Contact size={14} />
              <span>Export .vcf</span>
            </button>
          )}
          {canEditEmployees && (
            <>
              <button
                type="button"
                onClick={() => setIsBulkImportOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl font-semibold transition-all backdrop-blur-sm text-xs whitespace-nowrap shrink-0 cursor-pointer"
                title="Bulk import employees from Excel or CSV spreadsheet"
              >
                <Upload size={14} />
                <span>Bulk Import</span>
              </button>
              <Link
                href="/sheets"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl font-semibold transition-all backdrop-blur-sm text-xs whitespace-nowrap shrink-0"
                title="Export or sync staff list with Google Sheets"
              >
                <FileSpreadsheet size={14} />
                <span>Google Sheets</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setEditingEmployee(null);
                  setIsModalOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl font-bold transition-all shadow-md shadow-black/20 active:scale-95 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus size={15} />
                <span>Add Employee</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sister Concern / Company Filter Pills */}
      <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-3xl border border-gray-100 dark:border-slate-800 shadow-xs space-y-2 text-gray-900 dark:text-white">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-black uppercase text-gray-400 tracking-wider flex items-center gap-1.5">
            <Building2 size={13} className="text-mainetti-800" />
            Filter By Sister Concern / Company
          </span>
          <span className="text-xs font-bold text-gray-500">
            Showing {filteredEmployees.length} of {employees.length} Employees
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
              {employees.length}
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

      {loadError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2.5 text-red-800 font-bold">
            <AlertTriangle size={18} className="text-red-600 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setReloadTick((t) => t + 1);
            }}
            className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Add / Edit Employee Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingEmployee(null);
        }}
        maxWidth="2xl"
        title={editingEmployee ? `Edit Employee — ${editingEmployee.name}` : "Add New Employee"}
        subtitle={
          editingEmployee
            ? "Update staff contact details, placement, corporate SIM, or status"
            : "Create an employee record with optional Corporate SIM tracking"
        }
      >
        <EmployeeForm 
          initialData={editingEmployee || {
            sisterConcern: activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany
          }}
          employeeId={editingEmployee?.id}
          onSuccess={(saved?: SavedEmployeeSummary) => {
            setIsModalOpen(false);
            setEditingEmployee(null);
            if (saved) {
              if (!saved.isEdit) {
                setSearch("");
                setStatusFilter("All");
                if (activeSisterConcern !== "All" && !matchesSisterConcern(saved.sisterConcern, activeSisterConcern, defaultCompany)) {
                  setActiveSisterConcern("All");
                }
                toast.success("Employee added", `${saved.name} (${saved.sisterConcern})`);
              } else {
                toast.success("Employee updated", `${saved.name} (${saved.sisterConcern})`);
              }
            }
          }}
          onCancel={() => {
            setIsModalOpen(false);
            setEditingEmployee(null);
          }}
        />
      </Modal>

      {/* Delete Confirmation Modal (Iframe Safe) */}
      <Modal
        isOpen={!!employeeToDelete}
        onClose={() => !isDeleting && setEmployeeToDelete(null)}
        title="Delete Employee Profile"
      >
        <div className="space-y-4">
          <div className="p-4 bg-red-50 text-red-800 rounded-2xl flex items-start gap-3 border border-red-100">
            <AlertTriangle className="text-red-600 shrink-0 mt-0.5" size={20} />
            <div className="text-xs space-y-1">
              <p className="font-bold">Are you sure you want to delete this employee?</p>
              <p className="text-red-700">
                You are about to permanently delete <strong>{employeeToDelete?.name}</strong> ({employeeToDelete?.employeeId}) from <strong>{employeeToDelete?.sisterConcern || defaultCompany}</strong>.
              </p>
            </div>
          </div>

          {deleteError && (
            <p className="text-xs text-red-600 font-bold">{deleteError}</p>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
            <button
              onClick={() => setEmployeeToDelete(null)}
              disabled={isDeleting}
              className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={confirmDelete}
              disabled={isDeleting}
              className="px-5 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition-colors flex items-center gap-2 cursor-pointer shadow-sm shadow-red-900/20 disabled:opacity-50"
            >
              {isDeleting && <Loader2 size={14} className="animate-spin" />}
              <span>{isDeleting ? "Deleting..." : "Yes, Delete Employee"}</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Status Filter Tabs + Search Input Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-gray-100 dark:border-slate-800 shadow-xs text-gray-900 dark:text-white">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "All", label: "All Staff", count: companyScopedEmployees.length },
            { id: "Active", label: "Active", count: activeCount },
            { id: "On Leave", label: "On Leave", count: onLeaveCount },
            { id: "Inactive", label: "Inactive / Left", count: inactiveCount },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as any)}
              className={cn(
                "px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer",
                statusFilter === tab.id
                  ? tab.id === "Inactive"
                    ? "bg-rose-700 text-white shadow-sm"
                    : "bg-mainetti-800 text-white shadow-sm"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "px-1.5 py-0.5 rounded-md text-[10px] font-black",
                  statusFilter === tab.id ? "bg-white/20 text-white" : "bg-white text-gray-700"
                )}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 flex-1 lg:max-w-md bg-gray-50 px-3.5 py-2.5 rounded-xl border border-gray-200/70">
          <Search className="text-gray-400 shrink-0" size={18} />
          <input
            type="text"
            placeholder="Search by name, email, employee ID, or department..."
            className="flex-1 bg-transparent border-none focus:ring-0 text-xs sm:text-sm font-medium outline-none"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button 
              onClick={() => setSearch("")} 
              className="text-xs font-bold text-gray-400 hover:text-gray-600 px-1 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Quick Deactivate / Reactivate Employee Modal */}
      <Modal
        isOpen={!!statusTargetEmp}
        onClose={() => !isUpdatingStatus && setStatusTargetEmp(null)}
        title={statusTargetEmp?.status === "Inactive" ? "Reactivate Employee" : "Mark Employee as Inactive"}
      >
        {statusTargetEmp && (
          <div className="space-y-4">
            {statusTargetEmp.status === "Inactive" ? (
              <div className="p-4 bg-emerald-50 text-emerald-900 rounded-2xl border border-emerald-200 text-xs space-y-1">
                <p className="font-bold">Reactivate {statusTargetEmp.name}?</p>
                <p className="text-emerald-700">
                  This will restore <strong>{statusTargetEmp.name}</strong> ({statusTargetEmp.employeeId || statusTargetEmp.email}) to <strong>Active</strong> status so hardware and licenses can be assigned again.
                </p>
              </div>
            ) : (
              <>
                <div className="p-4 bg-rose-50 text-rose-900 rounded-2xl border border-rose-200 text-xs space-y-1">
                  <p className="font-bold">Offboard / Mark {statusTargetEmp.name} as Inactive?</p>
                  <p className="text-rose-700">
                    The employee profile will stay permanently in your records with <strong>Inactive</strong> status (for audit history), and linked email/VPN accounts will be flagged for review.
                  </p>
                </div>

                {getAssignedAssetsForEmployee(statusTargetEmp).length > 0 && (
                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl space-y-2">
                    <p className="text-xs font-black text-amber-900">
                      {getAssignedAssetsForEmployee(statusTargetEmp).length} Hardware Asset(s) Currently Assigned
                    </p>
                    <ul className="text-[11px] text-amber-800 space-y-1 list-disc pl-4">
                      {getAssignedAssetsForEmployee(statusTargetEmp).map(a => (
                        <li key={a.id}>
                          {a.name} ({a.serialNumber})
                        </li>
                      ))}
                    </ul>
                    <label className="flex items-center gap-2 pt-1 text-xs font-bold text-amber-950 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={returnAssignedDevices}
                        onChange={(e) => setReturnAssignedDevices(e.target.checked)}
                        className="rounded border-amber-400 text-mainetti-800 focus:ring-mainetti-800"
                      />
                      <span>Automatically return assigned devices to IT Stock (Purchased)</span>
                    </label>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-black text-gray-500 uppercase tracking-wider mb-1">
                    Exit / Offboarding Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={offboardNote}
                    onChange={(e) => setOffboardNote(e.target.value)}
                    placeholder="e.g. Resigned on 14 Nov — Laptop returned to IT"
                    className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold outline-none focus:bg-white focus:ring-2 focus:ring-mainetti-800"
                  />
                </div>
              </>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setStatusTargetEmp(null)}
                disabled={isUpdatingStatus}
                className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmStatusChange}
                disabled={isUpdatingStatus}
                className={cn(
                  "px-5 py-2.5 rounded-xl text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50",
                  statusTargetEmp.status === "Inactive"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-rose-700 hover:bg-rose-800"
                )}
              >
                {isUpdatingStatus && <Loader2 size={14} className="animate-spin" />}
                <span>
                  {statusTargetEmp.status === "Inactive" ? "Confirm Reactivate" : "Mark as Inactive"}
                </span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Employee List Table */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-16 bg-gray-100 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-800/95 backdrop-blur-xs">
                <tr className="border-b border-gray-100 dark:border-slate-800 text-gray-400 dark:text-slate-400">
                  <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest">Employee Details</th>
                  <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest">Sister Concern / Company</th>
                  <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest">Department & Role</th>
                  <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest">Status</th>
                  <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest">Assigned Hardware Assets</th>
                  <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-slate-800 text-gray-900 dark:text-slate-100">
                {paginatedEmployees.map((employee) => {
                  const company = employee.sisterConcern || defaultCompany;
                  const assignedAssets = getAssignedAssetsForEmployee(employee);
                  const empSims = getAssignedSimsForEmployee(employee);
                  const heldAccUnits = getHeldAccessoryUnitsForEmployee(employee.id);
                  const hasVCardPhone =
                    empSims.some((s) => Boolean(normalizePhoneNumber(s.mobileNumber))) ||
                    Boolean(normalizePhoneNumber(employee.phone));

                  return (
                    <tr key={employee.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors group">
                      {/* Employee Details - Clicking opens assigned devices modal */}
                      <td className="px-6 py-4">
                        <div 
                          onClick={() => {
                            if (canViewEmployees) {
                              openEmployeeDeviceModal(employee, canEditEmployees && assignedAssets.length === 0);
                            }
                          }}
                          className={cn("flex items-center gap-3", canViewEmployees && "cursor-pointer")}
                          title={canViewEmployees ? "Click to view assigned hardware devices" : undefined}
                        >
                          <EmployeeAvatar
                            name={employee.name}
                            photoUrl={employee.photoUrl}
                            size="md"
                            className="group-hover:border-mainetti-400 transition-colors"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 dark:text-white text-sm group-hover:text-mainetti-800 dark:group-hover:text-rose-400 transition-colors truncate">
                              {employee.name}
                            </p>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                              <Mail size={12} className="shrink-0" />
                              <span className="truncate">{employee.email}</span>
                            </div>
                            {(empSims.length > 0 || employee.phone) && (
                              <div
                                className="flex flex-wrap items-center gap-1.5 mt-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {empSims.map((sim) => (
                                  <a
                                    key={sim.id}
                                    href={`tel:${normalizePhoneNumber(sim.mobileNumber)}`}
                                    className="inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-md bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-[10px] font-mono font-bold tabular-nums transition-colors"
                                    title={`Call ${sim.mobileNumber} (${sim.operator || "SIM"} · Limit: ${settings.currency || "BDT"} ${(Number(sim.creditLimit) || 0).toLocaleString()})`}
                                  >
                                    <SimOperatorLogo operator={sim.operator} variant="icon" size="xs" />
                                    <span>{sim.mobileNumber}</span>
                                  </a>
                                ))}
                                {employee.phone && !empSims.some((s) => s.mobileNumber === employee.phone) && (
                                  isScientificPhoneNotation(employee.phone) ? (
                                    <button
                                      type="button"
                                      onClick={() => setIsBulkImportOpen(true)}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[10px] font-mono font-bold transition-colors cursor-pointer"
                                      title="Number corrupted by Excel CSV (8.80E+12). Click to re-upload your original .xlsx Excel file."
                                    >
                                      <AlertTriangle size={10} />
                                      <span>{employee.phone} (Re-upload .xlsx)</span>
                                    </button>
                                  ) : (
                                    <a
                                      href={`tel:${normalizePhoneNumber(employee.phone)}`}
                                      className="inline-flex items-center gap-1 text-[10px] font-mono text-gray-600 hover:text-mainetti-800 tabular-nums transition-colors"
                                      title={`Call ${employee.phone}`}
                                    >
                                      <PhoneCall size={10} />
                                      {employee.phone}
                                    </a>
                                  )
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Sister Concern */}
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-1 items-start">
                          <span className="px-2.5 py-1 bg-mainetti-50 text-mainetti-900 text-xs font-bold rounded-xl border border-mainetti-100 inline-flex items-center gap-1.5">
                            <Building2 size={12} className="text-mainetti-800 shrink-0" />
                            <span>{company}</span>
                          </span>
                          {employee.location && (
                            <span className="text-[11px] text-gray-400 font-medium flex items-center gap-1">
                              <MapPin size={11} /> {employee.location}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Department & Role */}
                      <td className="px-6 py-4">
                        <div className="flex flex-col">
                          <span className="text-xs font-bold text-gray-800 dark:text-slate-100">{employee.department}</span>
                          <span className="text-[11px] text-gray-400 font-medium">{employee.designation || "Staff"}</span>
                          {employee.lineManagerName && (
                            <span className="text-[11px] text-mainetti-800 dark:text-rose-300 font-semibold mt-0.5">
                              Reports to: {employee.lineManagerName}
                            </span>
                          )}
                          {employee.employeeId && (
                            <span className="text-[10px] text-gray-400 font-mono mt-0.5">ID: {employee.employeeId}</span>
                          )}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-6 py-4">
                        <div className="flex flex-col items-start gap-1">
                          <span className={cn(
                            "px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-widest inline-block",
                            employee.status === "Active" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : 
                            employee.status === "On Leave" ? "bg-amber-50 text-amber-700 border border-amber-200" : 
                            "bg-rose-50 text-rose-700 border border-rose-200"
                          )}>
                            {employee.status}
                          </span>
                          {employee.status === "Inactive" && (employee.offboardingNote || employee.inactiveDate) && (
                            <span className="text-[10px] text-gray-400 font-medium max-w-[160px] truncate" title={employee.offboardingNote || ""}>
                              {employee.offboardingNote || `Left: ${new Date(employee.inactiveDate!).toLocaleDateString()}`}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Assigned Assets Interactive Buttons */}
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {canViewEmployees ? (
                            <button
                              type="button"
                              onClick={() => openEmployeeDeviceModal(employee, canEditEmployees && assignedAssets.length === 0)}
                              className={cn(
                                "flex items-center gap-2 px-3 py-1.5 rounded-xl font-bold text-xs transition-all border cursor-pointer",
                                assignedAssets.length > 0
                                  ? "bg-mainetti-50 hover:bg-mainetti-100 text-mainetti-900 border-mainetti-200 shadow-2xs"
                                  : "bg-gray-50 hover:bg-gray-100 text-gray-500 border-gray-200"
                              )}
                              title="View assigned hardware devices"
                            >
                              <Laptop size={14} className={assignedAssets.length > 0 ? "text-mainetti-800" : "text-gray-400"} />
                              <span>
                                {assignedAssets.length} {assignedAssets.length === 1 ? "Device" : "Devices"}
                              </span>
                              {assignedAssets.length > 0 && (
                                <span className="text-[10px] font-black text-mainetti-800 underline">
                                  View ↗
                                </span>
                              )}
                            </button>
                          ) : (
                            <span className="flex items-center gap-2 px-3 py-1.5 rounded-xl font-semibold text-xs bg-gray-50 text-gray-500 border border-gray-200">
                              <Laptop size={14} className="text-gray-400" />
                              <span>
                                {assignedAssets.length} {assignedAssets.length === 1 ? "Device" : "Devices"}
                              </span>
                            </span>
                          )}

                          {canViewEmployees && heldAccUnits > 0 && (
                            <button
                              type="button"
                              onClick={() => openEmployeeDeviceModal(employee, false, "accessories")}
                              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl font-bold text-xs bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 transition-all shadow-2xs cursor-pointer"
                              title="View or return issued accessories (Laptop Bag, Mouse, Keyboard, etc.)"
                            >
                              <Boxes size={13} className="text-amber-700" />
                              <span>{heldAccUnits} Acc.</span>
                            </button>
                          )}

                          {canEditEmployees && (
                            <button
                              type="button"
                              onClick={() => openEmployeeDeviceModal(employee, true)}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl font-bold text-xs bg-mainetti-800 hover:bg-mainetti-900 text-white transition-all shadow-2xs cursor-pointer"
                              title="Assign hardware asset directly to this employee"
                            >
                              <Plus size={13} />
                              <span>Assign</span>
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {canViewEmployees && hasVCardPhone && (
                            <button
                              type="button"
                              onClick={() => {
                                const phones = [
                                  ...empSims.map((s) => ({
                                    number: s.mobileNumber,
                                    label: "Work SIM" as const,
                                  })),
                                  ...(employee.phone
                                    ? [{ number: employee.phone, label: "Mobile" as const }]
                                    : []),
                                ];
                                const primarySim = empSims[0];
                                const saved = downloadVCardFile(
                                  [
                                    {
                                      id: employee.id,
                                      fullName: employee.name,
                                      phoneNumbers: phones,
                                      email: employee.email,
                                      organization: company,
                                      department: employee.department,
                                      designation: employee.designation,
                                      employeeCode: employee.employeeId,
                                      operator: primarySim?.operator,
                                      creditLimit: primarySim
                                        ? Number(primarySim.creditLimit) || 0
                                        : undefined,
                                      currency: settings.currency || "BDT",
                                    },
                                  ],
                                  `${employee.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.vcf`
                                );
                                if (saved > 0) {
                                  toast.success(
                                    "Contact downloaded (.vcf)",
                                    `${employee.name} saved for Android / iPhone.`
                                  );
                                }
                              }}
                              title="Download Contact (.vcf) for Android & iPhone"
                              className="p-2 text-sky-700 hover:text-sky-900 hover:bg-sky-50 rounded-xl transition-all cursor-pointer"
                            >
                              <Download size={16} />
                            </button>
                          )}
                          {canViewEmployees && (
                            <>
                              <button 
                                type="button"
                                onClick={() => openEmployeeDeviceModal(employee, canEditEmployees)}
                                title={canEditEmployees ? "Assign Hardware Asset / Manage Devices" : "View Assigned Devices"}
                                className="p-2 text-gray-400 hover:text-mainetti-800 hover:bg-mainetti-50 rounded-xl transition-all cursor-pointer"
                              >
                                <Laptop size={16} />
                              </button>
                              <button 
                                type="button"
                                onClick={() => setPrintEmployeeReport(employee)}
                                title="Print Asset & Custody Assignment Statement"
                                className="p-2 text-purple-600 hover:text-purple-800 hover:bg-purple-50 dark:hover:bg-purple-950/40 rounded-xl transition-all cursor-pointer"
                              >
                                <Printer size={16} />
                              </button>
                            </>
                          )}
                          {canEditEmployees && (
                            <>
                              <button 
                                onClick={() => openStatusToggleModal(employee)}
                                title={employee.status === "Inactive" ? "Reactivate Employee" : "Mark Inactive / Resigned"}
                                className={cn(
                                  "p-2 rounded-xl transition-all cursor-pointer",
                                  employee.status === "Inactive"
                                    ? "text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                                    : "text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                                )}
                              >
                                {employee.status === "Inactive" ? <UserCheck size={16} /> : <UserX size={16} />}
                              </button>
                              <button 
                                onClick={() => handleEdit(employee)}
                                title="Edit Employee"
                                className="p-2 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl transition-all cursor-pointer"
                              >
                                <Edit size={16} />
                              </button>
                              <button 
                                onClick={() => setEmployeeToDelete(employee)}
                                title="Delete Employee"
                                className="p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-all cursor-pointer"
                              >
                                <Trash2 size={16} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!loading && filteredEmployees.length === 0 && (
            <div className="py-20 text-center text-gray-400 font-medium space-y-2">
              <Users size={36} className="mx-auto text-gray-300" />
              <p className="text-sm font-bold text-gray-600">No employees found</p>
              <p className="text-xs text-gray-400">
                {activeSisterConcern !== "All" 
                  ? `There are no employees registered under "${activeSisterConcern}".`
                  : "Try clearing your search query or add a new employee."}
              </p>
              {activeSisterConcern !== "All" && (
                <button
                  onClick={() => setActiveSisterConcern("All")}
                  className="mt-2 px-4 py-1.5 bg-mainetti-50 text-mainetti-800 rounded-xl text-xs font-bold hover:bg-mainetti-100 transition-colors cursor-pointer"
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
          totalItems={filteredEmployees.length}
          pageSize={empPageSize}
          currentPage={empPage}
          onPageChange={setEmpPage}
          onPageSizeChange={setEmpPageSize}
          itemLabel="employees"
        />
      )}

      {/* Employee Device Allocation & Assigned Devices Modal */}
      {selectedEmployeeForDevices && (
        <EmployeeDeviceModal
          isOpen={!!selectedEmployeeForDevices}
          onClose={() => {
            setSelectedEmployeeIdForDevices(null);
            setOpenAssignOnOpen(false);
            setModalInitialTab("hardware");
          }}
          employee={selectedEmployeeForDevices}
          assets={assets}
          initialShowAssign={openAssignOnOpen}
          initialTab={modalInitialTab}
        />
      )}

      {/* Bulk Import CSV / Excel Modal */}
      <BulkImportModal
        isOpen={isBulkImportOpen}
        onClose={() => setIsBulkImportOpen(false)}
        defaultType="employees"
      />

      {/* Export Staff & Corporate SIM Contacts (.vcf for Android & iPhone) */}
      <ExportContactsModal
        isOpen={isExportContactsOpen}
        onClose={() => setIsExportContactsOpen(false)}
        simCards={simCards}
        employees={employees}
        defaultSource="employees"
      />

      {/* Print Employee Asset & Custody Assignment Statement Modal */}
      {printEmployeeReport && (() => {
        const statementAssets = getAssignedAssetsForEmployee(printEmployeeReport);
        const statementSims = getAssignedSimsForEmployee(printEmployeeReport);
        const statementCompany = printEmployeeReport.sisterConcern || defaultCompany;
        const generatedDateStr = new Date().toLocaleDateString();

        const formatStatementDate = (primary: unknown, secondary?: unknown, tertiary?: unknown): string => {
          const candidates = [primary, secondary, tertiary];
          for (const raw of candidates) {
            if (!raw) continue;
            try {
              const d =
                typeof raw === "string"
                  ? new Date(raw)
                  : (raw as any)?.seconds
                  ? new Date((raw as any).seconds * 1000)
                  : new Date(raw as any);
              if (!isNaN(d.getTime())) return d.toLocaleDateString();
            } catch {}
          }
          return generatedDateStr;
        };

        const escapeHtml = (val: unknown): string =>
          String(val ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");

        const handlePrintStatement = () => {
          const assetRowsHtml = statementAssets
            .map((a, idx) => {
              const dt = formatStatementDate(a.assignedAt, a.purchaseDate, a.createdAt);
              return `
                <tr>
                  <td style="text-align:center;color:#64748b;font-weight:700;">${idx + 1}</td>
                  <td style="font-weight:600;">${escapeHtml(a.category || "Hardware")}</td>
                  <td style="font-weight:700;color:#0f172a;">${escapeHtml(a.name)}</td>
                  <td style="font-family:monospace;">${escapeHtml(a.serialNumber || "—")}</td>
                  <td style="font-family:monospace;color:#851435;font-weight:700;">${escapeHtml(dt)}</td>
                  <td><span class="status-pill">${escapeHtml(a.status || "Deployed")}</span></td>
                </tr>
              `;
            })
            .join("");

          const simRowsHtml = statementSims
            .map((s, idx) => {
              const dt = formatStatementDate(s.createdAt, s.updatedAt);
              const limitText = `${settings.currency || "BDT"} ${(Number(s.creditLimit) || 1000).toLocaleString()}`;
              return `
                <tr>
                  <td style="text-align:center;color:#64748b;font-weight:700;">${idx + 1}</td>
                  <td style="font-family:monospace;font-weight:700;color:#0f172a;">${escapeHtml(s.mobileNumber)}</td>
                  <td>${escapeHtml(s.operator || "—")}</td>
                  <td style="font-family:monospace;color:#851435;font-weight:700;">${escapeHtml(dt)}</td>
                  <td style="font-family:monospace;font-weight:600;">${escapeHtml(limitText)}</td>
                </tr>
              `;
            })
            .join("");

          const html = `
            <!DOCTYPE html>
            <html>
              <head>
                <meta charset="utf-8" />
                <title>Asset &amp; Custody Assignment Statement - ${escapeHtml(printEmployeeReport.name)}</title>
                <style>
                  @page { size: A4 portrait; margin: 12mm; }
                  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
                  html, body {
                    margin: 0;
                    padding: 0;
                    width: 100%;
                    background: #ffffff;
                    color: #0f172a;
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                    font-size: 11.5px;
                    line-height: 1.45;
                  }
                  .a4-sheet {
                    width: 100%;
                    min-height: calc(297mm - 24mm);
                    display: flex;
                    flex-direction: column;
                    justify-content: space-between;
                  }
                  .sheet-main {
                    flex: 1 0 auto;
                  }
                  .doc-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-end;
                    border-bottom: 2.5px solid #851435;
                    padding-bottom: 12px;
                    margin-bottom: 16px;
                  }
                  .company-name {
                    font-size: 20px;
                    font-weight: 900;
                    color: #851435;
                    letter-spacing: -0.02em;
                    margin: 0;
                    text-transform: uppercase;
                  }
                  .doc-subtitle {
                    font-size: 11.5px;
                    font-weight: 700;
                    color: #475569;
                    margin: 3px 0 0 0;
                    text-transform: uppercase;
                    letter-spacing: 0.04em;
                  }
                  .doc-meta {
                    text-align: right;
                  }
                  .doc-meta-date {
                    font-family: monospace;
                    font-size: 11px;
                    color: #475569;
                    margin: 0;
                  }
                  .doc-meta-dept {
                    font-size: 11px;
                    font-weight: 800;
                    color: #851435;
                    margin: 2px 0 0 0;
                  }
                  .profile-card {
                    background: #f8fafc;
                    border: 1px solid #cbd5e1;
                    border-radius: 8px;
                    padding: 14px 16px;
                    margin-bottom: 18px;
                    display: grid;
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                    gap: 12px 16px;
                    page-break-inside: avoid;
                  }
                  .field-label {
                    display: block;
                    font-size: 9px;
                    font-weight: 800;
                    text-transform: uppercase;
                    letter-spacing: 0.06em;
                    color: #64748b;
                    margin-bottom: 2px;
                  }
                  .field-value {
                    font-size: 12px;
                    font-weight: 700;
                    color: #0f172a;
                    word-break: break-word;
                  }
                  .section-block {
                    margin-bottom: 18px;
                  }
                  .section-title {
                    font-size: 11px;
                    font-weight: 800;
                    text-transform: uppercase;
                    letter-spacing: 0.05em;
                    color: #851435;
                    margin: 0 0 8px 0;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                  }
                  table {
                    width: 100%;
                    border-collapse: collapse;
                    font-size: 11px;
                    border: 1px solid #cbd5e1;
                  }
                  thead {
                    display: table-header-group;
                  }
                  tr {
                    page-break-inside: avoid;
                  }
                  th {
                    background: #851435;
                    color: #ffffff;
                    font-size: 9.5px;
                    font-weight: 800;
                    text-transform: uppercase;
                    letter-spacing: 0.04em;
                    padding: 8px 10px;
                    text-align: left;
                    border: 1px solid #851435;
                  }
                  td {
                    padding: 8px 10px;
                    border: 1px solid #e2e8f0;
                    vertical-align: middle;
                  }
                  tbody tr:nth-child(even) {
                    background: #f8fafc;
                  }
                  .empty-box {
                    padding: 14px;
                    text-align: center;
                    color: #64748b;
                    font-style: italic;
                    background: #f8fafc;
                    border: 1px dashed #cbd5e1;
                    border-radius: 6px;
                  }
                  .status-pill {
                    display: inline-block;
                    padding: 2px 7px;
                    border-radius: 4px;
                    font-size: 9.5px;
                    font-weight: 700;
                    background: #ecfdf5;
                    color: #047857;
                    border: 1px solid #a7f3d0;
                  }
                  .sheet-footer {
                    margin-top: auto;
                    padding-top: 20px;
                    page-break-inside: avoid;
                  }
                  .declaration-box {
                    background: #f8fafc;
                    border: 1px solid #e2e8f0;
                    border-left: 3px solid #851435;
                    border-radius: 6px;
                    padding: 10px 12px;
                    font-size: 10.5px;
                    color: #334155;
                    margin-bottom: 36px;
                  }
                  .signatures {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 48px;
                    padding-top: 16px;
                  }
                  .sig-col {
                    text-align: center;
                  }
                  .sig-line {
                    border-top: 1.5px solid #334155;
                    padding-top: 6px;
                    margin-top: 32px;
                    font-weight: 800;
                    font-size: 11.5px;
                    color: #0f172a;
                  }
                  .sig-sub {
                    font-size: 9.5px;
                    color: #64748b;
                    margin-top: 2px;
                  }
                </style>
              </head>
              <body>
                <div class="a4-sheet">
                  <div class="sheet-main">
                    <div class="doc-header">
                      <div>
                        <h1 class="company-name">${escapeHtml(statementCompany)}</h1>
                        <p class="doc-subtitle">Employee Asset Custody &amp; Assignment Statement</p>
                      </div>
                      <div class="doc-meta">
                        <p class="doc-meta-date">Generated: ${escapeHtml(generatedDateStr)}</p>
                        <p class="doc-meta-dept">Information Technology Department</p>
                      </div>
                    </div>

                    <div class="profile-card">
                      <div>
                        <span class="field-label">Employee Name</span>
                        <div class="field-value">${escapeHtml(printEmployeeReport.name)}</div>
                      </div>
                      <div>
                        <span class="field-label">Employee / Badge ID</span>
                        <div class="field-value" style="font-family:monospace;">${escapeHtml(printEmployeeReport.employeeId || "—")}</div>
                      </div>
                      <div>
                        <span class="field-label">Designation &amp; Dept</span>
                        <div class="field-value">${escapeHtml(printEmployeeReport.designation || "Staff")} &middot; ${escapeHtml(printEmployeeReport.department || "General")}</div>
                      </div>
                      <div>
                        <span class="field-label">Sister Concern</span>
                        <div class="field-value">${escapeHtml(statementCompany)}</div>
                      </div>
                      <div>
                        <span class="field-label">Email Address</span>
                        <div class="field-value" style="font-weight:600;">${escapeHtml(printEmployeeReport.email || "—")}</div>
                      </div>
                      <div>
                        <span class="field-label">Phone Number</span>
                        <div class="field-value" style="font-family:monospace;">${escapeHtml(printEmployeeReport.phone || "—")}</div>
                      </div>
                      ${printEmployeeReport.location ? `
                        <div>
                          <span class="field-label">Work Location</span>
                          <div class="field-value">${escapeHtml(printEmployeeReport.location)}</div>
                        </div>
                      ` : ""}
                      ${printEmployeeReport.lineManagerName ? `
                        <div>
                          <span class="field-label">Line Manager</span>
                          <div class="field-value">${escapeHtml(printEmployeeReport.lineManagerName)}</div>
                        </div>
                      ` : ""}
                      <div>
                        <span class="field-label">Employment Status</span>
                        <div class="field-value">${escapeHtml(printEmployeeReport.status || "Active")}</div>
                      </div>
                    </div>

                    <div class="section-block">
                      <h3 class="section-title">
                        <span>Assigned Hardware Assets (${statementAssets.length})</span>
                      </h3>
                      ${
                        statementAssets.length === 0
                          ? `<div class="empty-box">No hardware assets currently assigned.</div>`
                          : `<table>
                              <thead>
                                <tr>
                                  <th style="width:36px;text-align:center;">#</th>
                                  <th>Category</th>
                                  <th>Asset Name &amp; Model</th>
                                  <th>Serial Number</th>
                                  <th>Assigned Date</th>
                                  <th>Status</th>
                                </tr>
                              </thead>
                              <tbody>${assetRowsHtml}</tbody>
                            </table>`
                      }
                    </div>

                    <div class="section-block">
                      <h3 class="section-title">
                        <span>Assigned Corporate SIM Cards (${statementSims.length})</span>
                      </h3>
                      ${
                        statementSims.length === 0
                          ? `<div class="empty-box">No corporate SIM cards assigned.</div>`
                          : `<table>
                              <thead>
                                <tr>
                                  <th style="width:36px;text-align:center;">#</th>
                                  <th>Mobile Number</th>
                                  <th>Operator</th>
                                  <th>Assigned Date</th>
                                  <th>Credit Limit</th>
                                </tr>
                              </thead>
                              <tbody>${simRowsHtml}</tbody>
                            </table>`
                      }
                    </div>
                  </div>

                  <div class="sheet-footer">
                    <div class="declaration-box">
                      <strong>Custody Declaration:</strong> I hereby acknowledge receipt and custody of the company IT assets and corporate SIM resources listed above in good working condition. I agree to safeguard all assigned property and return it promptly to the IT Department upon role transfer, clearance, or separation.
                    </div>
                    <div class="signatures">
                      <div class="sig-col">
                        <div class="sig-line">Employee Signature &amp; Date</div>
                        <div class="sig-sub">${escapeHtml(printEmployeeReport.name)} (${escapeHtml(printEmployeeReport.employeeId || "Staff")})</div>
                      </div>
                      <div class="sig-col">
                        <div class="sig-line">IT Authorized Signatory &amp; Seal</div>
                        <div class="sig-sub">${escapeHtml(statementCompany)} &mdash; Information Technology Department</div>
                      </div>
                    </div>
                  </div>
                </div>
              </body>
            </html>
          `;

          printHtmlDocument(html);
        };

        return (
          <Modal
            isOpen={true}
            onClose={() => setPrintEmployeeReport(null)}
            title={`Asset & Custody Assignment Statement — ${printEmployeeReport.name}`}
            subtitle="A4 Portrait Print Preview (210mm × 297mm)"
            maxWidth="4xl"
          >
            <div className="space-y-5">
              {/* A4 Sheet Preview Container */}
              <div className="bg-white text-slate-900 border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8 space-y-6 text-xs mx-auto w-full">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b-2 border-mainetti-800 pb-4">
                  <div>
                    <h2 className="text-xl font-black text-mainetti-800 uppercase tracking-tight">{statementCompany}</h2>
                    <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mt-0.5">
                      Employee Asset Custody &amp; Assignment Statement
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="font-mono text-xs text-slate-500">Generated: {generatedDateStr}</p>
                    <p className="text-[11px] font-extrabold text-mainetti-800">Information Technology Department</p>
                  </div>
                </div>

                {/* Employee Profile Box */}
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Employee Name</span>
                    <p className="font-bold text-slate-900 text-sm mt-0.5">{printEmployeeReport.name}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Employee / Badge ID</span>
                    <p className="font-mono font-bold text-slate-900 text-sm mt-0.5">{printEmployeeReport.employeeId || "—"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Designation &amp; Dept</span>
                    <p className="font-semibold text-slate-800 mt-0.5">
                      {printEmployeeReport.designation || "Staff"} · {printEmployeeReport.department || "General"}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Sister Concern</span>
                    <p className="font-semibold text-slate-800 mt-0.5">{statementCompany}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Email Address</span>
                    <p className="font-medium text-slate-800 mt-0.5 break-all">{printEmployeeReport.email || "—"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Phone Number</span>
                    <p className="font-medium font-mono text-slate-800 mt-0.5">{printEmployeeReport.phone || "—"}</p>
                  </div>
                  {printEmployeeReport.location && (
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Work Location</span>
                      <p className="font-semibold text-slate-800 mt-0.5">{printEmployeeReport.location}</p>
                    </div>
                  )}
                  {printEmployeeReport.lineManagerName && (
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Line Manager</span>
                      <p className="font-semibold text-slate-800 mt-0.5">{printEmployeeReport.lineManagerName}</p>
                    </div>
                  )}
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Employment Status</span>
                    <p className="font-semibold text-slate-800 mt-0.5">{printEmployeeReport.status || "Active"}</p>
                  </div>
                </div>

                {/* Assigned Hardware Assets */}
                <div className="space-y-2">
                  <h3 className="font-extrabold text-mainetti-800 uppercase tracking-wide text-[11px]">
                    Assigned Hardware Assets ({statementAssets.length})
                  </h3>
                  {statementAssets.length === 0 ? (
                    <p className="text-slate-400 italic p-3 bg-slate-50 border border-dashed border-slate-200 rounded-xl text-center">
                      No hardware assets currently assigned.
                    </p>
                  ) : (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-mainetti-800 text-white text-[10px] font-bold uppercase">
                            <th className="p-2.5 text-center w-10">#</th>
                            <th className="p-2.5">Category</th>
                            <th className="p-2.5">Asset Name &amp; Model</th>
                            <th className="p-2.5">Serial Number</th>
                            <th className="p-2.5">Assigned Date</th>
                            <th className="p-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {statementAssets.map((a, idx) => (
                            <tr key={a.id} className={idx % 2 === 1 ? "bg-slate-50/70" : "bg-white"}>
                              <td className="p-2.5 text-center font-bold text-slate-400">{idx + 1}</td>
                              <td className="p-2.5 font-semibold text-slate-700">{a.category || "Hardware"}</td>
                              <td className="p-2.5 font-bold text-slate-900">{a.name}</td>
                              <td className="p-2.5 font-mono text-slate-700">{a.serialNumber || "—"}</td>
                              <td className="p-2.5 font-mono text-mainetti-800 font-bold">
                                {formatStatementDate(a.assignedAt, a.purchaseDate, a.createdAt)}
                              </td>
                              <td className="p-2.5 font-semibold text-emerald-700">{a.status || "Deployed"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Assigned SIM Cards */}
                <div className="space-y-2">
                  <h3 className="font-extrabold text-mainetti-800 uppercase tracking-wide text-[11px]">
                    Assigned Corporate SIM Cards ({statementSims.length})
                  </h3>
                  {statementSims.length === 0 ? (
                    <p className="text-slate-400 italic p-3 bg-slate-50 border border-dashed border-slate-200 rounded-xl text-center">
                      No corporate SIM cards assigned.
                    </p>
                  ) : (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-mainetti-800 text-white text-[10px] font-bold uppercase">
                            <th className="p-2.5 text-center w-10">#</th>
                            <th className="p-2.5">Mobile Number</th>
                            <th className="p-2.5">Operator</th>
                            <th className="p-2.5">Assigned Date</th>
                            <th className="p-2.5">Credit Limit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {statementSims.map((s, idx) => (
                            <tr key={s.id} className={idx % 2 === 1 ? "bg-slate-50/70" : "bg-white"}>
                              <td className="p-2.5 text-center font-bold text-slate-400">{idx + 1}</td>
                              <td className="p-2.5 font-mono font-bold text-slate-900">{s.mobileNumber}</td>
                              <td className="p-2.5 text-slate-700">{s.operator || "—"}</td>
                              <td className="p-2.5 font-mono text-mainetti-800 font-bold">
                                {formatStatementDate(s.createdAt, s.updatedAt)}
                              </td>
                              <td className="p-2.5 font-mono text-slate-700">
                                {settings.currency || "BDT"} {(Number(s.creditLimit) || 1000).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Declaration & Sign-off Preview */}
                <div className="pt-4 space-y-6 border-t border-slate-200">
                  <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 border-l-4 border-l-mainetti-800 rounded-lg p-3">
                    <strong>Custody Declaration:</strong> I hereby acknowledge receipt and custody of the company IT assets and corporate SIM resources listed above in good working condition. I agree to safeguard all assigned property and return it promptly to the IT Department upon role transfer, clearance, or separation.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pt-4">
                    <div className="text-center">
                      <div className="border-b border-slate-400 pb-6 mb-2" />
                      <p className="font-bold text-slate-800">Employee Signature &amp; Date</p>
                      <p className="text-[10px] text-slate-500">
                        {printEmployeeReport.name} ({printEmployeeReport.employeeId || "Staff"})
                      </p>
                    </div>
                    <div className="text-center">
                      <div className="border-b border-slate-400 pb-6 mb-2" />
                      <p className="font-bold text-slate-800">IT Authorized Signatory &amp; Seal</p>
                      <p className="text-[10px] text-slate-500">{statementCompany} — Information Technology Department</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Print & Close Actions */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setPrintEmployeeReport(null)}
                  className="px-4 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-200 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handlePrintStatement}
                  className="inline-flex items-center gap-1.5 px-6 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer shadow-md"
                >
                  <Printer size={15} />
                  <span>Print A4 Statement</span>
                </button>
              </div>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
}
