"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Smartphone,
  Plus,
  Search,
  Download,
  Pencil,
  Trash2,
  Building2,
  UserCheck,
  UserX,
  AlertTriangle,
  CheckCircle2,
  Receipt,
  CreditCard,
  Copy,
  Check,
  Contact,
  FileSpreadsheet,
  ArrowRightLeft,
  Loader2,
  Filter,
  RefreshCw,
  PhoneCall,
  History,
} from "lucide-react";
import Modal from "@/components/Modal";
import ExportContactsModal from "@/components/ExportContactsModal";
import TablePagination, { usePagination } from "@/components/TablePagination";
import { db } from "@/lib/firebase";
import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  writeBatch,
  serverTimestamp,
} from "@/lib/data-client";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { useToast } from "@/context/ToastContext";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { downloadCsv } from "@/lib/google-sheets";
import {
  canonicalPhoneKey,
  detectBdOperator,
  downloadVCardFile,
  normalizePhoneNumber,
} from "@/lib/vcard";
import { cn, matchesSisterConcern } from "@/lib/utils";
import SimOperatorLogo from "@/components/SimOperatorLogo";

interface SimCard {
  id: string;
  mobileNumber: string;
  operator: "Grameenphone" | "Robi" | "Banglalink" | "Airtel" | "Teletalk";
  simSerial?: string;
  planType: "Postpaid" | "Prepaid" | "Corporate Bundle";
  packageName?: string;
  creditLimit: number;
  status: "Active" | "In Stock" | "Suspended" | "Lost / Replaced" | "Returned";
  sisterConcern?: string;
  employeeId?: string | null;
  employeeName?: string;
  employeeEmail?: string;
  department?: string;
  designation?: string;
  issuedDate?: string;
  returnedDate?: string;
  notes?: string;
  limitHistory?: Array<{ oldLimit: number; newLimit: number; changedAt: string; changedBy: string; notes?: string }>;
  createdAt?: any;
  updatedAt?: any;
}

interface SimBill {
  id: string;
  simId: string;
  mobileNumber: string;
  operator?: string;
  employeeId?: string | null;
  employeeName?: string;
  sisterConcern?: string;
  billingMonth: string; // YYYY-MM
  creditLimit: number;
  billedAmount: number;
  excessAmount: number;
  excessHandling:
    | "Within Limit"
    | "Pending Review"
    | "Employee Deduction"
    | "Company Approved";
  paymentStatus: "Paid" | "Unpaid" | "Deducted";
  invoiceNo?: string;
  notes?: string;
  createdAt?: any;
  updatedAt?: any;
}

interface EmployeeRecord {
  id: string;
  employeeId?: string;
  name: string;
  email: string;
  phone?: string;
  designation?: string;
  department: string;
  sisterConcern?: string;
  status: string;
}

const OPERATORS: SimCard["operator"][] = [
  "Grameenphone",
  "Robi",
  "Banglalink",
  "Airtel",
  "Teletalk",
];

const PLAN_TYPES: SimCard["planType"][] = [
  "Postpaid",
  "Prepaid",
  "Corporate Bundle",
];

const SIM_STATUSES: SimCard["status"][] = [
  "Active",
  "In Stock",
  "Suspended",
  "Lost / Replaced",
  "Returned",
];

const getCurrentMonthKey = () => new Date().toISOString().slice(0, 7);

const formatDateInput = (val?: string | Date | null) => {
  if (!val) return "";
  const d = new Date(val);
  if (isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
};

export default function SimCardsPage() {
  const { user } = useAuth();
  const { settings, formatCurrency, activeSisterConcern, setActiveSisterConcern } =
    useSettings();
  const { toast } = useToast();

  const defaultCompany =
    settings.sisterConcerns?.find((sc) => sc.isDefault)?.name ||
    settings.sisterConcerns?.[0]?.name ||
    settings.companyName ||
    "Mainetti Bangladesh Ltd.";

  // Live Collections
  const [simCards, setSimCards] = useState<SimCard[]>([]);
  const [simBills, setSimBills] = useState<SimBill[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Filters & Navigation
  const [activeTab, setActiveTab] = useState<"registry" | "billing">("registry");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | SimCard["status"]>("All");
  const [operatorFilter, setOperatorFilter] = useState<"All" | SimCard["operator"]>("All");
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey());
  const [overLimitOnly, setOverLimitOnly] = useState(false);

  // Multi-select for Bulk .vcf Export
  const [selectedSimIds, setSelectedSimIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modals
  const [isSimModalOpen, setIsSimModalOpen] = useState(false);
  const [editingSim, setEditingSim] = useState<SimCard | null>(null);
  const [savingSim, setSavingSim] = useState(false);
  const [simFormError, setSimFormError] = useState("");

  // Assign / Return SIM Modal
  const [assignTargetSim, setAssignTargetSim] = useState<SimCard | null>(null);
  const [assignEmployeeId, setAssignEmployeeId] = useState("");
  const [assignEmployeeSearch, setAssignEmployeeSearch] = useState("");
  const [assigningSim, setAssigningSim] = useState(false);

  // Bill Entry / Edit Modal
  const [isBillModalOpen, setIsBillModalOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<SimBill | null>(null);
  const [billForm, setBillForm] = useState({
    simId: "",
    billingMonth: getCurrentMonthKey(),
    billedAmount: "",
    excessHandling: "Within Limit" as SimBill["excessHandling"],
    paymentStatus: "Unpaid" as SimBill["paymentStatus"],
    invoiceNo: "",
    notes: "",
  });
  const [savingBill, setSavingBill] = useState(false);
  const [billFormError, setBillFormError] = useState("");

  // Delete Modals
  const [deleteTarget, setDeleteTarget] = useState<
    { type: "sim"; item: SimCard } | { type: "bill"; item: SimBill } | null
  >(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Contact .vcf Export Modal
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [historySim, setHistorySim] = useState<SimCard | null>(null);

  // One-click Import from Existing Employee Phone Numbers Modal
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [syncBulkLimit, setSyncBulkLimit] = useState("1000");
  const [syncBulkPlan, setSyncBulkPlan] = useState<SimCard["planType"]>("Postpaid");
  const [syncRows, setSyncRows] = useState<
    Record<string, { selected: boolean; creditLimit: string; operator: SimCard["operator"] }>
  >({});
  const [isSyncingEmployees, setIsSyncingEmployees] = useState(false);
  const [autoFilledFromName, setAutoFilledFromName] = useState("");

  // SIM Form controlled state
  const [simForm, setSimForm] = useState({
    mobileNumber: "",
    operator: "Grameenphone" as SimCard["operator"],
    simSerial: "",
    planType: "Postpaid" as SimCard["planType"],
    packageName: "",
    creditLimit: "1000",
    status: "Active" as SimCard["status"],
    sisterConcern: defaultCompany,
    employeeId: "",
    issuedDate: formatDateInput(new Date()),
    notes: "",
  });

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoadError(null);

    const unsubSims = onSnapshot(
      collection(db, "sim_cards"),
      (snapshot) => {
        const rows = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
          creditLimit: Number(d.data().creditLimit) || 0,
        })) as SimCard[];
        rows.sort((a, b) => (a.mobileNumber || "").localeCompare(b.mobileNumber || ""));
        setSimCards(rows);
        setLoadError(null);
        setLoading(false);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, "sim_cards");
        } catch {}
        setLoadError(err?.message || "Failed to load corporate SIM cards.");
        setLoading(false);
      }
    );

    const unsubBills = onSnapshot(
      collection(db, "sim_bills"),
      (snapshot) => {
        const rows = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
          creditLimit: Number(d.data().creditLimit) || 0,
          billedAmount: Number(d.data().billedAmount) || 0,
          excessAmount: Number(d.data().excessAmount) || 0,
        })) as SimBill[];
        rows.sort((a, b) =>
          (b.billingMonth || "").localeCompare(a.billingMonth || "")
        );
        setSimBills(rows);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, "sim_bills");
        } catch {}
      }
    );

    const unsubEmps = onSnapshot(
      collection(db, "employees"),
      (snapshot) => {
        const rows = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as EmployeeRecord[];
        rows.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        setEmployees(rows);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, "employees");
        } catch {}
      }
    );

    return () => {
      unsubSims();
      unsubBills();
      unsubEmps();
    };
  }, [user, reloadTick]);

  const employeeById = useMemo(() => {
    const map = new Map<string, EmployeeRecord>();
    for (const e of employees) map.set(e.id, e);
    return map;
  }, [employees]);

  // Company-scoped records
  const companySims = useMemo(() => {
    return simCards.filter((s) =>
      matchesSisterConcern(s.sisterConcern, activeSisterConcern, defaultCompany)
    );
  }, [simCards, activeSisterConcern, defaultCompany]);

  const companyBills = useMemo(() => {
    return simBills.filter((b) =>
      matchesSisterConcern(b.sisterConcern, activeSisterConcern, defaultCompany)
    );
  }, [simBills, activeSisterConcern, defaultCompany]);

  // Latest bill map for selectedMonth keyed by simId
  const selectedMonthBillBySimId = useMemo(() => {
    const map = new Map<string, SimBill>();
    for (const b of companyBills) {
      if (b.billingMonth === selectedMonth) {
        map.set(b.simId, b);
      }
    }
    return map;
  }, [companyBills, selectedMonth]);

  // Filtered SIM table
  const filteredSims = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companySims.filter((s) => {
      if (statusFilter !== "All" && s.status !== statusFilter) return false;
      if (operatorFilter !== "All" && s.operator !== operatorFilter) return false;
      if (!q) return true;
      const linkedEmp = s.employeeId ? employeeById.get(s.employeeId) : undefined;
      return (
        (s.mobileNumber || "").toLowerCase().includes(q) ||
        (s.operator || "").toLowerCase().includes(q) ||
        (s.simSerial || "").toLowerCase().includes(q) ||
        (s.packageName || "").toLowerCase().includes(q) ||
        (s.employeeName || linkedEmp?.name || "").toLowerCase().includes(q) ||
        (linkedEmp?.employeeId || "").toLowerCase().includes(q) ||
        (s.department || linkedEmp?.department || "").toLowerCase().includes(q) ||
        (s.sisterConcern || "").toLowerCase().includes(q)
      );
    });
  }, [companySims, statusFilter, operatorFilter, search, employeeById]);

  // Filtered Monthly Bills table
  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companyBills.filter((b) => {
      if (selectedMonth && b.billingMonth !== selectedMonth) return false;
      if (overLimitOnly && b.excessAmount <= 0) return false;
      if (!q) return true;
      return (
        (b.mobileNumber || "").toLowerCase().includes(q) ||
        (b.employeeName || "").toLowerCase().includes(q) ||
        (b.operator || "").toLowerCase().includes(q) ||
        (b.invoiceNo || "").toLowerCase().includes(q) ||
        (b.sisterConcern || "").toLowerCase().includes(q)
      );
    });
  }, [companyBills, selectedMonth, overLimitOnly, search]);

  const {
    pageSize: simPageSize,
    setPageSize: setSimPageSize,
    currentPage: simPage,
    setCurrentPage: setSimPage,
    paginatedItems: paginatedSims,
  } = usePagination(filteredSims, 25);

  const {
    pageSize: billPageSize,
    setPageSize: setBillPageSize,
    currentPage: billPage,
    setCurrentPage: setBillPage,
    paginatedItems: paginatedBills,
  } = usePagination(filteredBills, 25);

  // KPI Metrics (scoped to sister concern)
  const kpis = useMemo(() => {
    const activeSims = companySims.filter((s) => s.status === "Active");
    const inStockSims = companySims.filter((s) => s.status === "In Stock");
    const creditPool = activeSims.reduce((sum, s) => sum + (Number(s.creditLimit) || 0), 0);

    const monthBills = companyBills.filter((b) => b.billingMonth === selectedMonth);
    const totalBilled = monthBills.reduce((sum, b) => sum + (Number(b.billedAmount) || 0), 0);
    const totalExcess = monthBills.reduce((sum, b) => sum + (Number(b.excessAmount) || 0), 0);
    const overLimitCount = monthBills.filter((b) => (Number(b.excessAmount) || 0) > 0).length;

    const inactiveHolderCount = activeSims.filter((s) => {
      if (!s.employeeId) return false;
      const emp = employeeById.get(s.employeeId);
      return emp?.status === "Inactive";
    }).length;

    const poolUtilization =
      creditPool > 0 ? Math.round((totalBilled / creditPool) * 100) : 0;

    return {
      totalSims: companySims.length,
      activeCount: activeSims.length,
      inStockCount: inStockSims.length,
      creditPool,
      totalBilled,
      totalExcess,
      overLimitCount,
      inactiveHolderCount,
      poolUtilization,
      monthBillsCount: monthBills.length,
    };
  }, [companySims, companyBills, selectedMonth, employeeById]);

  const getCompanyCount = (companyName: string) => {
    if (companyName === "All") return simCards.length;
    return simCards.filter((s) => matchesSisterConcern(s.sisterConcern, companyName, defaultCompany)).length;
  };

  // Employees who already have a mobile number saved in Employees Directory but are not yet tracked in sim_cards
  const existingSimPhoneKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const s of simCards) {
      const key = canonicalPhoneKey(s.mobileNumber);
      if (key) keys.add(key);
    }
    return keys;
  }, [simCards]);

  const unsyncedPhoneEmployees = useMemo(() => {
    return employees.filter((e) => {
      if (!matchesSisterConcern(e.sisterConcern, activeSisterConcern, defaultCompany)) return false;
      const key = canonicalPhoneKey(e.phone);
      if (!key || key.length < 7) return false;
      return !existingSimPhoneKeys.has(key);
    });
  }, [employees, activeSisterConcern, defaultCompany, existingSimPhoneKeys]);

  const openSyncEmployeesModal = () => {
    const initial: Record<
      string,
      { selected: boolean; creditLimit: string; operator: SimCard["operator"] }
    > = {};
    for (const emp of unsyncedPhoneEmployees) {
      initial[emp.id] = {
        selected: emp.status !== "Inactive",
        creditLimit: syncBulkLimit || "1000",
        operator: detectBdOperator(emp.phone),
      };
    }
    setSyncRows(initial);
    setIsSyncModalOpen(true);
  };

  const applyBulkLimitToSyncRows = (limitVal: string) => {
    setSyncBulkLimit(limitVal);
    setSyncRows((prev) => {
      const next = { ...prev };
      for (const id of Object.keys(next)) {
        next[id] = { ...next[id], creditLimit: limitVal };
      }
      return next;
    });
  };

  const handleConfirmSyncEmployees = async () => {
    if (!user) return;
    const toImport = unsyncedPhoneEmployees.filter((e) => syncRows[e.id]?.selected);
    if (toImport.length === 0) return;

    setIsSyncingEmployees(true);
    try {
      const batch = writeBatch(db);
      for (const emp of toImport) {
        const cfg = syncRows[emp.id];
        const newRef = doc(collection(db, "sim_cards"));
        batch.set(newRef, {
          mobileNumber: (emp.phone || "").trim(),
          operator: cfg?.operator || detectBdOperator(emp.phone),
          simSerial: "",
          planType: syncBulkPlan,
          packageName: "",
          creditLimit: Math.max(0, Number(cfg?.creditLimit) || 0),
          status: emp.status === "Inactive" ? "Returned" : "Active",
          sisterConcern: emp.sisterConcern || defaultCompany,
          employeeId: emp.id,
          employeeName: emp.name,
          employeeEmail: emp.email || "",
          department: emp.department || "",
          designation: emp.designation || "",
          issuedDate: new Date().toISOString(),
          returnedDate: null,
          notes: "Auto-imported from Employee Directory mobile number",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      toast.success(
        "Employee numbers synced",
        `${toImport.length} corporate SIM & credit limit record(s) created.`
      );
      setIsSyncModalOpen(false);
    } catch (err: any) {
      toast.error("Sync failed", err?.message || "Could not import employee numbers.");
    } finally {
      setIsSyncingEmployees(false);
    }
  };

  // Exclude employees who already hold an active/assigned SIM card
  // (keeps the currently assigned employee visible when editing an existing SIM)
  const assignedSimEmployeeIds = useMemo(() => {
    const set = new Set<string>();
    simCards.forEach((s) => {
      if (editingSim && s.id === editingSim.id) return;
      if (
        s.employeeId &&
        s.status !== "In Stock" &&
        s.status !== "Returned" &&
        s.status !== "Lost / Replaced"
      ) {
        set.add(s.employeeId);
      }
    });
    return set;
  }, [simCards, editingSim]);

  const availableSimEmployees = useMemo(() => {
    return employees.filter(
      (emp) => !assignedSimEmployeeIds.has(emp.id) || emp.id === simForm.employeeId
    );
  }, [employees, assignedSimEmployeeIds, simForm.employeeId]);

  // Modal Open Helpers
  const openAddSimModal = () => {
    setEditingSim(null);
    setSimFormError("");
    setAutoFilledFromName("");
    setSimForm({
      mobileNumber: "",
      operator: "Grameenphone",
      simSerial: "",
      planType: "Postpaid",
      packageName: "",
      creditLimit: "1000",
      status: "Active",
      sisterConcern: activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany,
      employeeId: "",
      issuedDate: formatDateInput(new Date()),
      notes: "",
    });
    setIsSimModalOpen(true);
  };

  const openEditSimModal = (sim: SimCard) => {
    setEditingSim(sim);
    setSimFormError("");
    setAutoFilledFromName("");
    setSimForm({
      mobileNumber: sim.mobileNumber || "",
      operator: sim.operator || "Grameenphone",
      simSerial: sim.simSerial || "",
      planType: sim.planType || "Postpaid",
      packageName: sim.packageName || "",
      creditLimit: String(sim.creditLimit ?? 0),
      status: sim.status || "Active",
      sisterConcern: sim.sisterConcern || defaultCompany,
      employeeId: sim.employeeId || "",
      issuedDate: formatDateInput(sim.issuedDate) || formatDateInput(new Date()),
      notes: sim.notes || "",
    });
    setIsSimModalOpen(true);
  };

  const handleSaveSim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSimFormError("");

    const normalizedNum = normalizePhoneNumber(simForm.mobileNumber);
    if (!normalizedNum || normalizedNum.length < 7) {
      setSimFormError("Please enter a valid mobile number (e.g. 01711-000000 or +8801711000000).");
      return;
    }

    const creditNum = Math.max(0, Number(simForm.creditLimit) || 0);

    // Prevent duplicate mobile number
    const duplicate = simCards.find(
      (s) =>
        s.id !== editingSim?.id &&
        normalizePhoneNumber(s.mobileNumber).replace(/^\+88/, "") ===
          normalizedNum.replace(/^\+88/, "")
    );
    if (duplicate) {
      setSimFormError(
        `Mobile number ${simForm.mobileNumber} is already registered (${duplicate.operator}${duplicate.employeeName ? ` — ${duplicate.employeeName}` : ""}).`
      );
      return;
    }

    const chosenEmp = simForm.employeeId ? employeeById.get(simForm.employeeId) : undefined;
    const isUnassigned = !chosenEmp;
    const resolvedStatus: SimCard["status"] =
      isUnassigned && simForm.status === "Active" ? "In Stock" : simForm.status;

    setSavingSim(true);
    try {
      const existingHistory = editingSim?.limitHistory || [];
      const limitChanged = editingSim && creditNum !== editingSim.creditLimit;
      const updatedHistory = limitChanged
        ? [
            ...existingHistory,
            {
              oldLimit: editingSim.creditLimit,
              newLimit: creditNum,
              changedAt: new Date().toISOString(),
              changedBy: user?.email || "Admin",
              notes: `Credit limit updated from ${editingSim.creditLimit} to ${creditNum} BDT`,
            },
          ]
        : existingHistory;

      const payload = {
        mobileNumber: simForm.mobileNumber.trim(),
        operator: simForm.operator,
        simSerial: simForm.simSerial.trim(),
        planType: simForm.planType,
        packageName: simForm.packageName.trim(),
        creditLimit: creditNum,
        limitHistory: updatedHistory,
        status: resolvedStatus,
        sisterConcern: chosenEmp?.sisterConcern || simForm.sisterConcern || defaultCompany,
        employeeId: chosenEmp ? chosenEmp.id : null,
        employeeName: chosenEmp ? chosenEmp.name : "",
        employeeEmail: chosenEmp ? chosenEmp.email : "",
        department: chosenEmp ? chosenEmp.department : "",
        designation: chosenEmp ? chosenEmp.designation || "" : "",
        issuedDate: chosenEmp ? simForm.issuedDate || new Date().toISOString() : null,
        returnedDate:
          resolvedStatus === "In Stock" || resolvedStatus === "Returned"
            ? new Date().toISOString()
            : null,
        notes: simForm.notes.trim(),
        updatedAt: serverTimestamp(),
      };

      if (editingSim) {
        await updateDoc(doc(db, "sim_cards", editingSim.id), payload);
        toast.success("SIM updated", `${payload.mobileNumber} saved.`);
      } else {
        await addDoc(collection(db, "sim_cards"), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        if (activeSisterConcern !== "All" && !matchesSisterConcern(payload.sisterConcern, activeSisterConcern, defaultCompany)) {
          setActiveSisterConcern("All");
        }
        toast.success(
          "SIM added",
          `${payload.mobileNumber} (${formatCurrency(creditNum)} limit)`
        );
      }
      setIsSimModalOpen(false);
      setEditingSim(null);
    } catch (err: any) {
      try {
        handleFirestoreError(
          err,
          editingSim ? OperationType.UPDATE : OperationType.CREATE,
          editingSim ? `sim_cards/${editingSim.id}` : "sim_cards"
        );
      } catch {}
      setSimFormError(err?.message || "Failed to save SIM record.");
    } finally {
      setSavingSim(false);
    }
  };

  // Assign / Return SIM Flow
  const openAssignModal = (sim: SimCard) => {
    setAssignTargetSim(sim);
    setAssignEmployeeId(sim.employeeId || "");
    setAssignEmployeeSearch("");
  };

  const handleAssignSubmit = async (returnToStock = false) => {
    if (!assignTargetSim || !user) return;
    setAssigningSim(true);
    try {
      const targetEmp = returnToStock
        ? undefined
        : employees.find((e) => e.id === assignEmployeeId);

      await updateDoc(doc(db, "sim_cards", assignTargetSim.id), {
        employeeId: targetEmp ? targetEmp.id : null,
        employeeName: targetEmp ? targetEmp.name : "",
        employeeEmail: targetEmp ? targetEmp.email : "",
        department: targetEmp ? targetEmp.department : "",
        designation: targetEmp ? targetEmp.designation || "" : "",
        sisterConcern: targetEmp?.sisterConcern || assignTargetSim.sisterConcern || defaultCompany,
        status: targetEmp ? "Active" : "In Stock",
        issuedDate: targetEmp ? new Date().toISOString() : assignTargetSim.issuedDate || null,
        returnedDate: targetEmp ? null : new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });

      toast.success(
        targetEmp ? "SIM Assigned" : "SIM Returned to Stock",
        targetEmp
          ? `${assignTargetSim.mobileNumber} assigned to ${targetEmp.name}.`
          : `${assignTargetSim.mobileNumber} is now In Stock.`
      );
      setAssignTargetSim(null);
    } catch (err: any) {
      toast.error("Update failed", err?.message || "Could not update SIM assignment.");
    } finally {
      setAssigningSim(false);
    }
  };

  // Monthly Bill Entry / Edit Flow
  const openBillModal = (sim?: SimCard, existingBill?: SimBill) => {
    setBillFormError("");
    if (existingBill) {
      setEditingBill(existingBill);
      setBillForm({
        simId: existingBill.simId,
        billingMonth: existingBill.billingMonth || selectedMonth,
        billedAmount: String(existingBill.billedAmount ?? 0),
        excessHandling: existingBill.excessHandling || "Within Limit",
        paymentStatus: existingBill.paymentStatus || "Unpaid",
        invoiceNo: existingBill.invoiceNo || "",
        notes: existingBill.notes || "",
      });
    } else {
      const targetSim = sim || companySims[0];
      const existingForMonth = targetSim
        ? simBills.find(
            (b) => b.simId === targetSim.id && b.billingMonth === selectedMonth
          )
        : undefined;
      if (existingForMonth) {
        setEditingBill(existingForMonth);
        setBillForm({
          simId: existingForMonth.simId,
          billingMonth: existingForMonth.billingMonth,
          billedAmount: String(existingForMonth.billedAmount ?? 0),
          excessHandling: existingForMonth.excessHandling || "Within Limit",
          paymentStatus: existingForMonth.paymentStatus || "Unpaid",
          invoiceNo: existingForMonth.invoiceNo || "",
          notes: existingForMonth.notes || "",
        });
      } else {
        setEditingBill(null);
        setBillForm({
          simId: targetSim?.id || "",
          billingMonth: selectedMonth || getCurrentMonthKey(),
          billedAmount: "",
          excessHandling: "Within Limit",
          paymentStatus: "Unpaid",
          invoiceNo: "",
          notes: "",
        });
      }
    }
    setIsBillModalOpen(true);
  };

  const selectedBillSim = useMemo(
    () => simCards.find((s) => s.id === billForm.simId) || null,
    [simCards, billForm.simId]
  );

  const computedBillExcess = useMemo(() => {
    if (!selectedBillSim) return 0;
    const billed = Number(billForm.billedAmount) || 0;
    const limit = Number(selectedBillSim.creditLimit) || 0;
    return Math.max(0, billed - limit);
  }, [selectedBillSim, billForm.billedAmount]);

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBillFormError("");

    const sim = simCards.find((s) => s.id === billForm.simId);
    if (!sim) {
      setBillFormError("Please select a corporate SIM card.");
      return;
    }
    if (!billForm.billingMonth) {
      setBillFormError("Please select the billing month.");
      return;
    }

    const billedAmount = Math.max(0, Number(billForm.billedAmount) || 0);
    const creditLimit = Number(sim.creditLimit) || 0;
    const excessAmount = Math.max(0, billedAmount - creditLimit);
    const resolvedExcessHandling: SimBill["excessHandling"] =
      excessAmount === 0
        ? "Within Limit"
        : billForm.excessHandling === "Within Limit"
        ? "Pending Review"
        : billForm.excessHandling;

    setSavingBill(true);
    try {
      const payload = {
        simId: sim.id,
        mobileNumber: sim.mobileNumber,
        operator: sim.operator,
        employeeId: sim.employeeId || null,
        employeeName: sim.employeeName || "Unassigned / Stock",
        sisterConcern: sim.sisterConcern || defaultCompany,
        billingMonth: billForm.billingMonth,
        creditLimit,
        billedAmount,
        excessAmount,
        excessHandling: resolvedExcessHandling,
        paymentStatus: billForm.paymentStatus,
        invoiceNo: billForm.invoiceNo.trim(),
        notes: billForm.notes.trim(),
        updatedAt: serverTimestamp(),
      };

      if (editingBill) {
        await updateDoc(doc(db, "sim_bills", editingBill.id), payload);
        toast.success("Monthly bill updated", `${sim.mobileNumber} (${billForm.billingMonth})`);
      } else {
        await addDoc(collection(db, "sim_bills"), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast.success(
          excessAmount > 0 ? "Over-limit bill recorded" : "Monthly bill recorded",
          `${sim.mobileNumber} • ${formatCurrency(billedAmount)}`
        );
      }

      setSelectedMonth(billForm.billingMonth);
      setIsBillModalOpen(false);
      setEditingBill(null);
    } catch (err: any) {
      setBillFormError(err?.message || "Failed to save monthly bill.");
    } finally {
      setSavingBill(false);
    }
  };

  const handleQuickMarkBillStatus = async (
    bill: SimBill,
    nextPayment: SimBill["paymentStatus"],
    nextHandling?: SimBill["excessHandling"]
  ) => {
    try {
      await updateDoc(doc(db, "sim_bills", bill.id), {
        paymentStatus: nextPayment,
        ...(nextHandling ? { excessHandling: nextHandling } : {}),
        updatedAt: serverTimestamp(),
      });
      toast.success("Bill status updated", `${bill.mobileNumber} marked ${nextPayment}.`);
    } catch (err: any) {
      toast.error("Failed to update bill", err?.message || "Try again.");
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      if (deleteTarget.type === "sim") {
        // Delete child bills cleanly too in case Firestore doesn't cascade automatically
        const childBills = simBills.filter((b) => b.simId === deleteTarget.item.id);
        for (const cb of childBills) {
          await deleteDoc(doc(db, "sim_bills", cb.id));
        }
        await deleteDoc(doc(db, "sim_cards", deleteTarget.item.id));
        setSelectedSimIds((prev) => prev.filter((id) => id !== deleteTarget.item.id));
        toast.success("SIM deleted", `${deleteTarget.item.mobileNumber} removed.`);
      } else {
        await deleteDoc(doc(db, "sim_bills", deleteTarget.item.id));
        toast.success("Bill record deleted", `${deleteTarget.item.mobileNumber} (${deleteTarget.item.billingMonth})`);
      }
      setDeleteTarget(null);
    } catch (err: any) {
      toast.error("Delete failed", err?.message || "Could not delete record.");
    } finally {
      setIsDeleting(false);
    }
  };

  // Single-row .vcf Download
  const handleDownloadSingleVcf = (sim: SimCard) => {
    const linkedEmp = sim.employeeId ? employeeById.get(sim.employeeId) : undefined;
    const fullName =
      sim.employeeName?.trim() ||
      linkedEmp?.name?.trim() ||
      `SIM ${sim.mobileNumber}`;
    const phones: Array<{ number: string; label: "Work SIM" | "Mobile" }> = [
      { number: sim.mobileNumber, label: "Work SIM" },
    ];
    if (linkedEmp?.phone && normalizePhoneNumber(linkedEmp.phone)) {
      phones.push({ number: linkedEmp.phone, label: "Mobile" });
    }

    const slug = fullName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const count = downloadVCardFile(
      [
        {
          id: sim.id,
          fullName,
          phoneNumbers: phones,
          email: sim.employeeEmail || linkedEmp?.email || "",
          organization: sim.sisterConcern || defaultCompany,
          department: sim.department || linkedEmp?.department || "",
          designation: sim.designation || linkedEmp?.designation || "",
          employeeCode: linkedEmp?.employeeId || "",
          operator: sim.operator,
          creditLimit: Number(sim.creditLimit) || 0,
          currency: settings.currency || "BDT",
        },
      ],
      `${slug}-${normalizePhoneNumber(sim.mobileNumber)}.vcf`
    );
    if (count > 0) {
      toast.success("Contact downloaded (.vcf)", `${fullName} saved for Android & iPhone.`);
    }
  };

  const handleCopyNumber = (id: string, num: string) => {
    navigator.clipboard.writeText(num);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const allFilteredSelected =
    filteredSims.length > 0 &&
    filteredSims.every((s) => selectedSimIds.includes(s.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const visibleIds = new Set(filteredSims.map((s) => s.id));
      setSelectedSimIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      const merged = new Set([...selectedSimIds, ...filteredSims.map((s) => s.id)]);
      setSelectedSimIds(Array.from(merged));
    }
  };

  const toggleSelectSim = (id: string) => {
    setSelectedSimIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleExportSimsCsv = () => {
    const headers = [
      "Mobile Number",
      "Operator",
      "Plan Type",
      "Package",
      "SIM Serial / ICCID",
      "Sister Concern",
      "Employee Name",
      "Department",
      "Designation",
      "Monthly Credit Limit",
      `Billed (${selectedMonth})`,
      `Excess (${selectedMonth})`,
      "Status",
      "Issued Date",
    ];
    const rows = filteredSims.map((s) => {
      const bill = selectedMonthBillBySimId.get(s.id);
      return [
        s.mobileNumber,
        s.operator,
        s.planType,
        s.packageName || "",
        s.simSerial || "",
        s.sisterConcern || defaultCompany,
        s.employeeName || "In Stock",
        s.department || "",
        s.designation || "",
        Number(s.creditLimit) || 0,
        bill ? bill.billedAmount : 0,
        bill ? bill.excessAmount : 0,
        s.status,
        formatDateInput(s.issuedDate),
      ];
    });
    downloadCsv(
      `mainetti-corporate-sims-${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows
    );
    toast.success("SIM Registry CSV exported", `${rows.length} record(s) exported.`);
  };

  const handleExportBillsCsv = () => {
    const headers = [
      "Month",
      "Mobile Number",
      "Operator",
      "Employee Name",
      "Sister Concern",
      "Credit Limit",
      "Billed Amount",
      "Over-Limit Excess",
      "Excess Handling",
      "Payment Status",
      "Invoice No",
      "Notes",
    ];
    const rows = filteredBills.map((b) => [
      b.billingMonth,
      b.mobileNumber,
      b.operator || "",
      b.employeeName || "Unassigned",
      b.sisterConcern || defaultCompany,
      Number(b.creditLimit) || 0,
      Number(b.billedAmount) || 0,
      Number(b.excessAmount) || 0,
      b.excessHandling,
      b.paymentStatus,
      b.invoiceNo || "",
      b.notes || "",
    ]);
    downloadCsv(
      `mainetti-sim-bills-${selectedMonth || "all"}.csv`,
      headers,
      rows
    );
    toast.success("Monthly Billing CSV exported", `${rows.length} bill(s) exported.`);
  };

  const filteredAssignEmployees = useMemo(() => {
    const q = assignEmployeeSearch.trim().toLowerCase();
    return employees.filter((e) => {
      if (!q) return true;
      return (
        (e.name || "").toLowerCase().includes(q) ||
        (e.employeeId || "").toLowerCase().includes(q) ||
        (e.department || "").toLowerCase().includes(q) ||
        (e.sisterConcern || "").toLowerCase().includes(q)
      );
    });
  }, [employees, assignEmployeeSearch]);

  const getOperatorBadgeClass = (op: string) => {
    switch (op) {
      case "Grameenphone":
        return "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800";
      case "Robi":
        return "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
      case "Banglalink":
        return "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
      case "Airtel":
        return "bg-red-50 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800";
      default:
        return "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Bar */}
      <div className="sticky-page-header flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <Smartphone size={26} />
            <span>Corporate SIM &amp; Credit Limits</span>
          </h1>
          <p className="text-xs sm:text-sm font-medium mt-1">
            Manage employee mobile numbers, monthly credit limits, over-limit deductions, and export contacts (.vcf) for Android &amp; iPhone.
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center justify-start xl:justify-end gap-2 shrink-0">
          {unsyncedPhoneEmployees.length > 0 && (
            <button
              type="button"
              onClick={openSyncEmployeesModal}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl text-xs font-semibold transition-all backdrop-blur-sm whitespace-nowrap shrink-0 cursor-pointer"
              title="Pull phone numbers already saved in Employee Directory without re-typing"
            >
              <RefreshCw size={14} />
              <span>Sync Numbers ({unsyncedPhoneEmployees.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExportModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl text-xs font-semibold transition-all backdrop-blur-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Contact size={14} />
            <span>
              Export .vcf
              {selectedSimIds.length > 0 ? ` (${selectedSimIds.length})` : ""}
            </span>
          </button>

          <button
            type="button"
            onClick={openAddSimModal}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-black/20 active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus size={15} />
            <span>Add SIM</span>
          </button>
        </div>
      </div>

      {/* Auto-detect existing Employee phone numbers banner */}
      {unsyncedPhoneEmployees.length > 0 && (
        <div className="p-3.5 sm:p-4 rounded-2xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-sky-950 dark:text-sky-100">
            <Smartphone size={17} className="text-sky-700 dark:text-sky-300 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                {unsyncedPhoneEmployees.length} employee mobile number(s) already exist in Employee Directory
              </p>
              <p className="text-[11px] text-sky-800 dark:text-sky-300 mt-0.5">
                No need to re-type them — click once to import those numbers and assign their monthly credit limits.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openSyncEmployeesModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors"
          >
            <RefreshCw size={13} />
            <span>Import &amp; Set Limits</span>
          </button>
        </div>
      )}

      {/* Sister Concern Filter Bar */}
      <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-gray-100 dark:border-slate-800 shadow-xs space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase text-gray-400 tracking-wider flex items-center gap-1.5">
            <Building2 size={13} className="text-mainetti-800 dark:text-rose-400" />
            Filter By Sister Concern / Company
          </span>
          <span className="text-xs font-semibold text-gray-500 dark:text-slate-400 tabular-nums">
            Showing {companySims.length} of {simCards.length} SIMs
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveSisterConcern("All")}
            className={cn(
              "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer",
              activeSisterConcern === "All"
                ? "bg-mainetti-800 text-white shadow-sm shadow-mainetti-950/20"
                : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-700"
            )}
          >
            <span>All Sister Concerns</span>
            <span
              className={cn(
                "px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums",
                activeSisterConcern === "All"
                  ? "bg-white/20 text-white"
                  : "bg-white dark:bg-slate-700 text-gray-700 dark:text-slate-200"
              )}
            >
              {simCards.length}
            </span>
          </button>

          {(settings.sisterConcerns || []).map((sc) => {
            const count = getCompanyCount(sc.name);
            const isSelected = activeSisterConcern === sc.name;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => setActiveSisterConcern(sc.name)}
                className={cn(
                  "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer",
                  isSelected
                    ? "bg-mainetti-800 text-white shadow-sm shadow-mainetti-950/20"
                    : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-700"
                )}
              >
                <span>{sc.name}</span>
                <span
                  className={cn(
                    "px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums",
                    isSelected
                      ? "bg-white/20 text-white"
                      : "bg-white dark:bg-slate-700 text-gray-700 dark:text-slate-200"
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
              Corporate SIM Pool
            </span>
            <Smartphone size={17} className="text-mainetti-800 dark:text-rose-400" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2 tabular-nums">
            {kpis.totalSims}
          </p>
          <p className="text-xs text-gray-500 dark:text-slate-400 mt-1 tabular-nums">
            <span className="text-emerald-600 font-semibold">{kpis.activeCount} Active</span> ·{" "}
            <span>{kpis.inStockCount} In Stock</span>
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
              Monthly Credit Budget
            </span>
            <CreditCard size={17} className="text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2 tabular-nums">
            {formatCurrency(kpis.creditPool)}
          </p>
          <p className="text-xs text-gray-500 dark:text-slate-400 mt-1 tabular-nums">
            Allocated across {kpis.activeCount} active SIM(s)
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
              Billed ({selectedMonth})
            </span>
            <Receipt size={17} className="text-sky-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2 tabular-nums">
            {formatCurrency(kpis.totalBilled)}
          </p>
          <p className="text-xs text-gray-500 dark:text-slate-400 mt-1 tabular-nums">
            {kpis.monthBillsCount} bill(s) · {kpis.poolUtilization}% of limit pool
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
              Over-Limit &amp; Risks
            </span>
            <AlertTriangle
              size={17}
              className={
                kpis.overLimitCount > 0 || kpis.inactiveHolderCount > 0
                  ? "text-red-600"
                  : "text-emerald-600"
              }
            />
          </div>
          <p
            className={cn(
              "text-2xl font-bold mt-2 tabular-nums",
              kpis.overLimitCount > 0 ? "text-red-600 dark:text-red-400" : "text-gray-900 dark:text-white"
            )}
          >
            {formatCurrency(kpis.totalExcess)}
          </p>
          <p className="text-xs text-gray-500 dark:text-slate-400 mt-1 tabular-nums">
            {kpis.overLimitCount} over-limit · {kpis.inactiveHolderCount} inactive holder(s)
          </p>
        </div>
      </div>

      {loadError && (
        <div className="p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-2xl flex items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 text-red-800 dark:text-red-300 font-bold">
            <AlertTriangle size={16} />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setReloadTick((t) => t + 1);
            }}
            className="px-3.5 py-1.5 bg-red-600 text-white rounded-xl font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Workspace Tabs + Search / Month Controls */}
      <div className="bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex p-1 bg-gray-100 dark:bg-slate-800 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setActiveTab("registry")}
              className={cn(
                "px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-2",
                activeTab === "registry"
                  ? "bg-white dark:bg-slate-900 text-mainetti-800 dark:text-rose-300 shadow-2xs"
                  : "text-gray-600 dark:text-slate-400 hover:text-gray-900"
              )}
            >
              <Smartphone size={15} />
              <span>SIM Registry &amp; Credit Limits ({companySims.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("billing")}
              className={cn(
                "px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-2",
                activeTab === "billing"
                  ? "bg-white dark:bg-slate-900 text-mainetti-800 dark:text-rose-300 shadow-2xs"
                  : "text-gray-600 dark:text-slate-400 hover:text-gray-900"
              )}
            >
              <Receipt size={15} />
              <span>
                Monthly Billing &amp; Over-Limit ({kpis.monthBillsCount})
              </span>
              {kpis.overLimitCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300 tabular-nums">
                  {kpis.overLimitCount}
                </span>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 flex-1 lg:justify-end">
            <div className="flex items-center gap-2 bg-gray-50 dark:bg-slate-800 px-3 py-2 rounded-xl border border-gray-200 dark:border-slate-700 flex-1 sm:max-w-xs">
              <Search size={15} className="text-gray-400 shrink-0" />
              <input
                type="text"
                placeholder="Search number, staff name, dept..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="bg-transparent border-none outline-none text-xs font-medium text-gray-800 dark:text-slate-100 w-full"
              />
            </div>

            {activeTab === "registry" ? (
              <>
                <select
                  value={operatorFilter}
                  onChange={(e) => setOperatorFilter(e.target.value as any)}
                  className="px-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-gray-700 dark:text-slate-200 outline-none"
                >
                  <option value="All">All Operators</option>
                  {OPERATORS.map((op) => (
                    <option key={op} value={op}>
                      {op}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleExportSimsCsv}
                  disabled={filteredSims.length === 0}
                  className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs font-bold hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                >
                  <FileSpreadsheet size={14} />
                  <span>CSV</span>
                </button>
              </>
            ) : (
              <>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="px-3 py-1.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-gray-800 dark:text-slate-100 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setOverLimitOnly(!overLimitOnly)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer",
                    overLimitOnly
                      ? "bg-red-600 text-white border-red-600"
                      : "bg-gray-50 dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-200"
                  )}
                >
                  <Filter size={13} />
                  <span>Over-Limit Only</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportBillsCsv}
                  disabled={filteredBills.length === 0}
                  className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs font-bold hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                >
                  <FileSpreadsheet size={14} />
                  <span>Billing CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => openBillModal()}
                  disabled={companySims.length === 0}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Record Bill</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Registry Status Pills */}
        {activeTab === "registry" && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["All", ...SIM_STATUSES] as const).map((st) => {
                const count =
                  st === "All"
                    ? companySims.length
                    : companySims.filter((s) => s.status === st).length;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={cn(
                      "px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5",
                      statusFilter === st
                        ? "bg-mainetti-800 text-white"
                        : "bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-300 hover:bg-gray-200"
                    )}
                  >
                    <span>{st}</span>
                    <span className="text-[10px] opacity-80 tabular-nums">{count}</span>
                  </button>
                );
              })}
            </div>

            {selectedSimIds.length > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-mainetti-800 dark:text-rose-300 tabular-nums">
                  {selectedSimIds.length} SIM(s) selected
                </span>
                <button
                  type="button"
                  onClick={() => setIsExportModalOpen(true)}
                  className="px-3 py-1 bg-mainetti-800 text-white rounded-lg font-bold hover:bg-mainetti-900 cursor-pointer"
                >
                  Export Selected .vcf
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSimIds([])}
                  className="px-2 py-1 text-gray-500 hover:text-gray-700 font-semibold cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Content Table */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-14 bg-gray-100 dark:bg-slate-800 rounded-2xl animate-pulse"
            />
          ))}
        </div>
      ) : activeTab === "registry" ? (
        <div className="bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-800/95 backdrop-blur-xs">
                <tr className="border-b border-gray-200/80 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
                  <th className="pl-4 pr-2 py-3.5 w-10">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAllFiltered}
                      title="Select all visible SIMs"
                      className="rounded border-gray-300 text-mainetti-800 focus:ring-mainetti-800 cursor-pointer"
                    />
                  </th>
                  <th className="px-4 py-3.5">Mobile Number</th>
                  <th className="px-4 py-3.5">Operator &amp; Plan</th>
                  <th className="px-4 py-3.5">Assigned Employee</th>
                  <th className="px-4 py-3.5">Sister Concern</th>
                  <th className="px-4 py-3.5 text-right">Credit Limit</th>
                  <th className="px-4 py-3.5">{selectedMonth} Bill</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-slate-800 text-xs">
                {paginatedSims.map((sim) => {
                  const linkedEmp = sim.employeeId
                    ? employeeById.get(sim.employeeId)
                    : undefined;
                  const isInactiveHolder =
                    sim.status === "Active" && linkedEmp?.status === "Inactive";
                  const monthBill = selectedMonthBillBySimId.get(sim.id);
                  const isOver = monthBill && monthBill.excessAmount > 0;
                  const isChecked = selectedSimIds.includes(sim.id);

                  return (
                    <tr
                      key={sim.id}
                      className="hover:bg-gray-50/60 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="pl-4 pr-2 py-3.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectSim(sim.id)}
                          className="rounded border-gray-300 text-mainetti-800 focus:ring-mainetti-800 cursor-pointer"
                        />
                      </td>

                      {/* Mobile Number */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`tel:${normalizePhoneNumber(sim.mobileNumber)}`}
                            title={`Call ${sim.mobileNumber}`}
                            className="inline-flex items-center gap-1 font-mono font-bold text-sm text-gray-900 dark:text-white hover:text-mainetti-800 dark:hover:text-rose-300 tabular-nums transition-colors"
                          >
                            <PhoneCall size={12} className="text-emerald-600 shrink-0" />
                            <span>{sim.mobileNumber}</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyNumber(sim.id, sim.mobileNumber)}
                            title="Copy mobile number"
                            className="p-1 text-gray-400 hover:text-mainetti-800 cursor-pointer"
                          >
                            {copiedId === sim.id ? (
                              <Check size={13} className="text-emerald-600" />
                            ) : (
                              <Copy size={13} />
                            )}
                          </button>
                        </div>
                        {sim.simSerial && (
                          <p className="text-[11px] font-mono text-gray-400 mt-0.5">
                            ICCID: {sim.simSerial}
                          </p>
                        )}
                      </td>

                      {/* Operator & Plan */}
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col items-start gap-1">
                          <SimOperatorLogo operator={sim.operator} variant="badge" size="sm" />
                          <span className="text-[11px] text-gray-500 dark:text-slate-400">
                            {sim.planType}
                            {sim.packageName ? ` · ${sim.packageName}` : ""}
                          </span>
                        </div>
                      </td>

                      {/* Assigned Employee */}
                      <td className="px-4 py-3.5">
                        {sim.employeeName ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-gray-900 dark:text-white">
                                {sim.employeeName}
                              </span>
                              {linkedEmp?.employeeId && (
                                <span className="text-[10px] font-mono text-gray-500 bg-gray-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                                  {linkedEmp.employeeId}
                                </span>
                              )}
                              {isInactiveHolder && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-red-50 text-red-700 border border-red-200 px-1.5 py-0.5 rounded">
                                  <UserX size={10} /> Staff Inactive
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-gray-500 dark:text-slate-400">
                              {[sim.designation || linkedEmp?.designation, sim.department || linkedEmp?.department]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openAssignModal(sim)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-mainetti-800 dark:text-rose-300 bg-mainetti-50 dark:bg-rose-950/30 hover:bg-mainetti-100 px-2.5 py-1 rounded-lg border border-mainetti-200 dark:border-rose-800 cursor-pointer"
                          >
                            <UserCheck size={12} /> Assign Staff
                          </button>
                        )}
                      </td>

                      {/* Sister Concern */}
                      <td className="px-4 py-3.5 text-gray-700 dark:text-slate-300 font-medium">
                        {sim.sisterConcern || defaultCompany}
                      </td>

                      {/* Credit Limit */}
                      <td className="px-4 py-3.5 text-right font-mono font-bold text-gray-900 dark:text-white tabular-nums">
                        {formatCurrency(sim.creditLimit)}
                      </td>

                      {/* Selected Month Bill Snapshot */}
                      <td className="px-4 py-3.5">
                        {monthBill ? (
                          <div className="space-y-0.5 tabular-nums">
                            <span
                              className={cn(
                                "font-mono font-bold",
                                isOver ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"
                              )}
                            >
                              {formatCurrency(monthBill.billedAmount)}
                            </span>
                            {isOver ? (
                              <p className="text-[10px] font-bold text-red-600 dark:text-red-400">
                                Over +{formatCurrency(monthBill.excessAmount)}
                              </p>
                            ) : (
                              <p className="text-[10px] text-emerald-600 font-semibold">
                                Within limit
                              </p>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openBillModal(sim)}
                            className="text-[11px] font-semibold text-gray-500 hover:text-mainetti-800 underline cursor-pointer"
                          >
                            + Log Bill
                          </button>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3.5">
                        <span
                          className={cn(
                            "px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border",
                            sim.status === "Active"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800"
                              : sim.status === "In Stock"
                              ? "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/30 dark:text-sky-300 dark:border-sky-800"
                              : sim.status === "Suspended"
                              ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800"
                              : "bg-gray-100 text-gray-600 border-gray-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                          )}
                        >
                          {sim.status}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleDownloadSingleVcf(sim)}
                            title="Download single contact (.vcf for Android & iPhone)"
                            className="p-1.5 text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 rounded-lg transition-colors cursor-pointer"
                          >
                            <Download size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => openBillModal(sim)}
                            title="Log / Edit Monthly Bill"
                            className="p-1.5 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg transition-colors cursor-pointer"
                          >
                            <Receipt size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => openAssignModal(sim)}
                            title="Assign, Reassign, or Return SIM"
                            className="p-1.5 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-lg transition-colors cursor-pointer"
                          >
                            <ArrowRightLeft size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setHistorySim(sim)}
                            title="View Limit Change History & Billing Timeline"
                            className="p-1.5 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40 rounded-lg transition-colors cursor-pointer"
                          >
                            <History size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditSimModal(sim)}
                            title="Edit SIM & Credit Limit"
                            className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg transition-colors cursor-pointer"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: "sim", item: sim })}
                            title="Delete SIM"
                            className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {filteredSims.length === 0 && (
            <div className="py-16 text-center space-y-2.5 px-4">
              <Smartphone size={36} className="mx-auto text-gray-300 dark:text-slate-600" />
              <p className="text-sm font-bold text-gray-700 dark:text-slate-200">
                No corporate SIM records found
              </p>
              <p className="text-xs text-gray-500 dark:text-slate-400 max-w-md mx-auto">
                Add employee SIM numbers with monthly credit limits to track monthly bills, handle deductions, and export contacts (.vcf) directly to Android &amp; iPhone.
              </p>
              <button
                type="button"
                onClick={openAddSimModal}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                <Plus size={14} /> Add First Corporate SIM
              </button>
            </div>
          )}
          <div className="p-3 border-t border-gray-100 dark:border-slate-800">
            <TablePagination
              totalItems={filteredSims.length}
              pageSize={simPageSize}
              currentPage={simPage}
              onPageChange={setSimPage}
              onPageSizeChange={setSimPageSize}
              itemLabel="SIM cards"
              className="border-0 shadow-none p-0 bg-transparent dark:bg-transparent"
            />
          </div>
        </div>
      ) : (
        /* TAB 2: Monthly Billing & Over-Limit Tracker */
        <div className="bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-800/95 backdrop-blur-xs">
                <tr className="border-b border-gray-200/80 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
                  <th className="px-5 py-3.5">Month</th>
                  <th className="px-4 py-3.5">Mobile Number</th>
                  <th className="px-4 py-3.5">Employee &amp; Company</th>
                  <th className="px-4 py-3.5 text-right">Credit Limit</th>
                  <th className="px-4 py-3.5 text-right">Billed Amount</th>
                  <th className="px-4 py-3.5 text-right">Over-Limit Excess</th>
                  <th className="px-4 py-3.5">Handling Policy</th>
                  <th className="px-4 py-3.5">Payment</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-slate-800 text-xs">
                {paginatedBills.map((bill) => {
                  const isOver = bill.excessAmount > 0;
                  return (
                    <tr
                      key={bill.id}
                      className="hover:bg-gray-50/60 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-5 py-3.5 font-mono font-semibold text-gray-700 dark:text-slate-300 tabular-nums">
                        {bill.billingMonth}
                      </td>
                      <td className="px-4 py-3.5">
                        <a
                          href={`tel:${normalizePhoneNumber(bill.mobileNumber)}`}
                          title={`Call ${bill.mobileNumber}`}
                          className="font-mono font-bold text-gray-900 dark:text-white hover:text-mainetti-800 tabular-nums inline-flex items-center gap-1"
                        >
                          <PhoneCall size={11} className="text-emerald-600 shrink-0" />
                          <span>{bill.mobileNumber}</span>
                        </a>
                        {bill.operator && (
                          <div className="mt-1">
                            <SimOperatorLogo operator={bill.operator} variant="badge" size="xs" />
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-gray-900 dark:text-white">
                          {bill.employeeName || "Unassigned"}
                        </p>
                        <p className="text-[11px] text-gray-500 dark:text-slate-400">
                          {bill.sisterConcern || defaultCompany}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-gray-600 dark:text-slate-300 tabular-nums">
                        {formatCurrency(bill.creditLimit)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-bold text-gray-900 dark:text-white tabular-nums">
                        {formatCurrency(bill.billedAmount)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums">
                        {isOver ? (
                          <span className="text-red-600 dark:text-red-400">
                            +{formatCurrency(bill.excessAmount)}
                          </span>
                        ) : (
                          <span className="text-emerald-600 font-semibold">Within Limit</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={cn(
                            "px-2 py-0.5 rounded-md text-[10px] font-bold border",
                            bill.excessHandling === "Employee Deduction"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : bill.excessHandling === "Pending Review"
                              ? "bg-red-50 text-red-700 border-red-200"
                              : bill.excessHandling === "Company Approved"
                              ? "bg-sky-50 text-sky-700 border-sky-200"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          )}
                        >
                          {bill.excessHandling}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleQuickMarkBillStatus(
                              bill,
                              bill.paymentStatus === "Paid" ? "Unpaid" : "Paid"
                            )
                          }
                          title="Click to toggle Paid / Unpaid"
                          className={cn(
                            "px-2.5 py-1 rounded-md text-[10px] font-bold border cursor-pointer transition-colors",
                            bill.paymentStatus === "Paid"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : bill.paymentStatus === "Deducted"
                              ? "bg-purple-50 text-purple-700 border-purple-200"
                              : "bg-gray-100 text-gray-700 border-gray-200 hover:bg-gray-200"
                          )}
                        >
                          {bill.paymentStatus}
                        </button>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openBillModal(undefined, bill)}
                            title="Edit Bill"
                            className="p-1.5 text-gray-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: "bill", item: bill })}
                            title="Delete Bill"
                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {filteredBills.length === 0 && (
            <div className="py-16 text-center space-y-2.5 px-4">
              <Receipt size={36} className="mx-auto text-gray-300 dark:text-slate-600" />
              <p className="text-sm font-bold text-gray-700 dark:text-slate-200">
                No SIM bills logged for {selectedMonth}
              </p>
              <p className="text-xs text-gray-500 dark:text-slate-400 max-w-md mx-auto">
                Record monthly carrier invoices per SIM to automatically detect amounts exceeding each employee&apos;s monthly credit limit.
              </p>
              <button
                type="button"
                onClick={() => openBillModal()}
                disabled={companySims.length === 0}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                <Plus size={14} /> Log First Bill ({selectedMonth})
              </button>
            </div>
          )}
          <div className="p-3 border-t border-gray-100 dark:border-slate-800">
            <TablePagination
              totalItems={filteredBills.length}
              pageSize={billPageSize}
              currentPage={billPage}
              onPageChange={setBillPage}
              onPageSizeChange={setBillPageSize}
              itemLabel="bills"
              className="border-0 shadow-none p-0 bg-transparent dark:bg-transparent"
            />
          </div>
        </div>
      )}

      {/* Add / Edit Corporate SIM Modal */}
      <Modal
        isOpen={isSimModalOpen}
        onClose={() => !savingSim && setIsSimModalOpen(false)}
        title={editingSim ? `Edit SIM — ${editingSim.mobileNumber}` : "Add Corporate SIM Card"}
        maxWidth="lg"
      >
        <form onSubmit={handleSaveSim} className="space-y-4">
          {simFormError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-center gap-2">
              <AlertTriangle size={15} className="shrink-0" />
              <span>{simFormError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500">
                  Employee (Auto-fills saved mobile number)
                </label>
                {assignedSimEmployeeIds.size > 0 && (
                  <span className="text-[10px] font-semibold text-gray-400">
                    {availableSimEmployees.length} unassigned · {assignedSimEmployeeIds.size} already assigned
                  </span>
                )}
              </div>
              <select
                value={simForm.employeeId}
                onChange={(e) => {
                  const empId = e.target.value;
                  const emp = employeeById.get(empId);
                  const savedPhone = emp?.phone?.trim() || "";
                  const shouldAutoFillNumber =
                    Boolean(savedPhone) &&
                    (!editingSim || !simForm.mobileNumber || Boolean(autoFilledFromName));

                  setAutoFilledFromName(shouldAutoFillNumber && emp ? emp.name : "");
                  setSimForm((f) => ({
                    ...f,
                    employeeId: empId,
                    mobileNumber: shouldAutoFillNumber ? savedPhone : f.mobileNumber,
                    operator: shouldAutoFillNumber
                      ? detectBdOperator(savedPhone)
                      : f.operator,
                    sisterConcern: emp?.sisterConcern || f.sisterConcern,
                    status: empId ? "Active" : "In Stock",
                  }));
                }}
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-mainetti-800"
              >
                <option value="">-- Unassigned (Keep In Stock) --</option>
                {availableSimEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                    {emp.employeeId ? ` (${emp.employeeId})` : ""}
                    {emp.phone ? ` — ${emp.phone}` : ""} — {emp.department}
                    {emp.status === "Inactive" ? " [Inactive]" : ""}
                  </option>
                ))}
              </select>
              {autoFilledFromName && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold mt-1 flex items-center gap-1">
                  <CheckCircle2 size={12} />
                  <span>
                    Number &amp; operator auto-filled from {autoFilledFromName}&apos;s profile
                  </span>
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Mobile Number *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. 01711-000000 or +88017..."
                value={simForm.mobileNumber}
                onChange={(e) => {
                  const val = e.target.value;
                  setAutoFilledFromName("");
                  setSimForm((f) => ({
                    ...f,
                    mobileNumber: val,
                    operator:
                      !editingSim && normalizePhoneNumber(val).length >= 3
                        ? detectBdOperator(val)
                        : f.operator,
                  }));
                }}
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Telecom Operator *
              </label>
              <select
                value={simForm.operator}
                onChange={(e) =>
                  setSimForm((f) => ({ ...f, operator: e.target.value as any }))
                }
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-mainetti-800"
              >
                {OPERATORS.map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Monthly Credit Limit ({settings.currency || "BDT"}) *
              </label>
              <input
                type="number"
                min="0"
                step="50"
                required
                value={simForm.creditLimit}
                onChange={(e) =>
                  setSimForm((f) => ({ ...f, creditLimit: e.target.value }))
                }
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Plan Type
              </label>
              <select
                value={simForm.planType}
                onChange={(e) =>
                  setSimForm((f) => ({ ...f, planType: e.target.value as any }))
                }
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-mainetti-800"
              >
                {PLAN_TYPES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Sister Concern / Company
              </label>
              <select
                value={simForm.sisterConcern}
                onChange={(e) =>
                  setSimForm((f) => ({ ...f, sisterConcern: e.target.value }))
                }
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-mainetti-800"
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
                SIM Status
              </label>
              <select
                value={simForm.status}
                onChange={(e) =>
                  setSimForm((f) => ({ ...f, status: e.target.value as any }))
                }
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-mainetti-800"
              >
                {SIM_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Package / Bundle Name
              </label>
              <input
                type="text"
                placeholder="e.g. Corp 15GB + 500 Min"
                value={simForm.packageName}
                onChange={(e) =>
                  setSimForm((f) => ({ ...f, packageName: e.target.value }))
                }
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                SIM Serial / ICCID (Optional)
              </label>
              <input
                type="text"
                placeholder="19-digit ICCID or SIM card serial"
                value={simForm.simSerial}
                onChange={(e) =>
                  setSimForm((f) => ({ ...f, simSerial: e.target.value }))
                }
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-mono outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Issue Date
              </label>
              <input
                type="date"
                value={simForm.issuedDate}
                onChange={(e) =>
                  setSimForm((f) => ({ ...f, issuedDate: e.target.value }))
                }
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
              Notes / PUK / Remarks
            </label>
            <textarea
              rows={2}
              placeholder="Optional PUK code, roaming permission, or approval note..."
              value={simForm.notes}
              onChange={(e) =>
                setSimForm((f) => ({ ...f, notes: e.target.value }))
              }
              className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-gray-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setIsSimModalOpen(false)}
              disabled={savingSim}
              className="px-4 py-2 rounded-xl border border-gray-200 dark:border-slate-700 text-xs font-bold text-gray-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingSim}
              className="px-5 py-2 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {savingSim && <Loader2 size={14} className="animate-spin" />}
              <span>{editingSim ? "Save Changes" : "Add SIM Card"}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Assign / Reassign / Return SIM Modal */}
      <Modal
        isOpen={!!assignTargetSim}
        onClose={() => !assigningSim && setAssignTargetSim(null)}
        title={`Assign / Return SIM — ${assignTargetSim?.mobileNumber || ""}`}
      >
        {assignTargetSim && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-xs flex items-center justify-between">
              <div>
                <p className="font-bold text-gray-900 dark:text-white">
                  {assignTargetSim.operator} · {assignTargetSim.planType}
                </p>
                <p className="text-gray-500">
                  Credit Limit: <strong>{formatCurrency(assignTargetSim.creditLimit)}</strong>
                </p>
              </div>
              {assignTargetSim.employeeName && (
                <button
                  type="button"
                  onClick={() => handleAssignSubmit(true)}
                  disabled={assigningSim}
                  className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-xs font-bold cursor-pointer"
                >
                  Return SIM to Stock
                </button>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                Search &amp; Pick Employee
              </label>
              <input
                type="text"
                placeholder="Type employee name, ID, or department..."
                value={assignEmployeeSearch}
                onChange={(e) => setAssignEmployeeSearch(e.target.value)}
                className="w-full px-3.5 py-2 mb-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
              />
              <div className="max-h-52 overflow-y-auto border border-gray-200 dark:border-slate-700 rounded-xl divide-y divide-gray-100 dark:divide-slate-800">
                {filteredAssignEmployees.map((emp) => {
                  const isSel = assignEmployeeId === emp.id;
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => setAssignEmployeeId(emp.id)}
                      className={cn(
                        "w-full px-3.5 py-2.5 text-left flex items-center justify-between text-xs cursor-pointer transition-colors",
                        isSel
                          ? "bg-mainetti-50 dark:bg-rose-950/30 font-bold"
                          : "hover:bg-gray-50 dark:hover:bg-slate-800"
                      )}
                    >
                      <div>
                        <p className="text-gray-900 dark:text-white font-semibold">
                          {emp.name}{" "}
                          {emp.employeeId && (
                            <span className="font-mono text-[10px] text-gray-500">
                              ({emp.employeeId})
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-gray-500">
                          {emp.department} · {emp.sisterConcern || defaultCompany}
                        </p>
                      </div>
                      {isSel && <CheckCircle2 size={16} className="text-mainetti-800 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-gray-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setAssignTargetSim(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!assignEmployeeId || assigningSim}
                onClick={() => handleAssignSubmit(false)}
                className="px-5 py-2 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {assigningSim && <Loader2 size={14} className="animate-spin" />}
                <span>Assign SIM</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Record / Edit Monthly Bill Modal */}
      <Modal
        isOpen={isBillModalOpen}
        onClose={() => !savingBill && setIsBillModalOpen(false)}
        title={editingBill ? `Edit Monthly Bill (${editingBill.billingMonth})` : "Log Monthly SIM Bill"}
      >
        <form onSubmit={handleSaveBill} className="space-y-4">
          {billFormError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700">
              {billFormError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Corporate SIM Card *
              </label>
              <select
                required
                disabled={Boolean(editingBill)}
                value={billForm.simId}
                onChange={(e) =>
                  setBillForm((f) => ({ ...f, simId: e.target.value }))
                }
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-mainetti-800"
              >
                <option value="">-- Select Corporate SIM --</option>
                {simCards.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.mobileNumber} ({s.operator}) —{" "}
                    {s.employeeName || "In Stock"} [Limit: {formatCurrency(s.creditLimit)}]
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Billing Month *
              </label>
              <input
                type="month"
                required
                value={billForm.billingMonth}
                onChange={(e) =>
                  setBillForm((f) => ({ ...f, billingMonth: e.target.value }))
                }
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Billed Amount ({settings.currency || "BDT"}) *
              </label>
              <input
                type="number"
                min="0"
                step="1"
                required
                placeholder="e.g. 1250"
                value={billForm.billedAmount}
                onChange={(e) => {
                  const val = e.target.value;
                  const billed = Number(val) || 0;
                  const limit = Number(selectedBillSim?.creditLimit) || 0;
                  setBillForm((f) => ({
                    ...f,
                    billedAmount: val,
                    excessHandling:
                      billed > limit
                        ? f.excessHandling === "Within Limit"
                          ? "Employee Deduction"
                          : f.excessHandling
                        : "Within Limit",
                  }));
                }}
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>
          </div>

          {selectedBillSim && (
            <div
              className={cn(
                "p-3 rounded-xl border text-xs flex items-center justify-between tabular-nums",
                computedBillExcess > 0
                  ? "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300"
                  : "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"
              )}
            >
              <span>
                Monthly Credit Limit:{" "}
                <strong>{formatCurrency(selectedBillSim.creditLimit)}</strong>
              </span>
              <span className="font-bold">
                {computedBillExcess > 0
                  ? `Over Limit: +${formatCurrency(computedBillExcess)}`
                  : "Within Credit Limit"}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Excess Handling Policy
              </label>
              <select
                value={billForm.excessHandling}
                onChange={(e) =>
                  setBillForm((f) => ({ ...f, excessHandling: e.target.value as any }))
                }
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
              >
                <option value="Within Limit">Within Limit</option>
                <option value="Employee Deduction">Employee Deduction (Payroll)</option>
                <option value="Company Approved">Company Approved (Official Roaming/Duty)</option>
                <option value="Pending Review">Pending Review</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Payment Status
              </label>
              <select
                value={billForm.paymentStatus}
                onChange={(e) =>
                  setBillForm((f) => ({ ...f, paymentStatus: e.target.value as any }))
                }
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
              >
                <option value="Unpaid">Unpaid</option>
                <option value="Paid">Paid</option>
                <option value="Deducted">Deducted</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Carrier Invoice No. (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. GP-INV-2026-11"
                value={billForm.invoiceNo}
                onChange={(e) =>
                  setBillForm((f) => ({ ...f, invoiceNo: e.target.value }))
                }
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-mono outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Remarks
              </label>
              <input
                type="text"
                placeholder="Optional note"
                value={billForm.notes}
                onChange={(e) =>
                  setBillForm((f) => ({ ...f, notes: e.target.value }))
                }
                className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-medium outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-gray-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setIsBillModalOpen(false)}
              disabled={savingBill}
              className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingBill}
              className="px-5 py-2 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {savingBill && <Loader2 size={14} className="animate-spin" />}
              <span>{editingBill ? "Update Bill" : "Save Monthly Bill"}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deleteTarget}
        onClose={() => !isDeleting && setDeleteTarget(null)}
        title={deleteTarget?.type === "sim" ? "Delete Corporate SIM" : "Delete Monthly Bill"}
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="p-4 bg-red-50 border border-red-100 rounded-xl text-xs text-red-800 flex items-start gap-2.5">
              <AlertTriangle size={18} className="text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Confirm permanent deletion</p>
                <p className="mt-0.5">
                  {deleteTarget.type === "sim"
                    ? `Delete SIM ${deleteTarget.item.mobileNumber} (${deleteTarget.item.operator}) and its linked monthly bill history?`
                    : `Delete ${deleteTarget.item.billingMonth} bill record for ${deleteTarget.item.mobileNumber}?`}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isDeleting && <Loader2 size={14} className="animate-spin" />}
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* One-Click Import Employee Phone Numbers Modal */}
      <Modal
        isOpen={isSyncModalOpen}
        onClose={() => !isSyncingEmployees && setIsSyncModalOpen(false)}
        title="Import Existing Employee Phone Numbers"
        maxWidth="2xl"
      >
        <div className="space-y-4">
          <p className="text-xs text-gray-600 dark:text-slate-300">
            These employees already have mobile numbers saved in <strong>Employees Directory</strong>. Select who gets a monthly credit limit to track billing without re-typing any phone numbers.
          </p>

          {/* Bulk Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-gray-50 dark:bg-slate-800/70 border border-gray-200 dark:border-slate-700 rounded-2xl">
            <div>
              <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                Default Credit Limit ({settings.currency || "BDT"})
              </label>
              <input
                type="number"
                min="0"
                step="50"
                value={syncBulkLimit}
                onChange={(e) => applyBulkLimitToSyncRows(e.target.value)}
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-mono font-bold outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                Default Plan Type
              </label>
              <select
                value={syncBulkPlan}
                onChange={(e) => setSyncBulkPlan(e.target.value as any)}
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
              >
                {PLAN_TYPES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end justify-between sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const allSelected = unsyncedPhoneEmployees.every((e) => syncRows[e.id]?.selected);
                  setSyncRows((prev) => {
                    const next = { ...prev };
                    for (const emp of unsyncedPhoneEmployees) {
                      next[emp.id] = {
                        selected: !allSelected,
                        creditLimit: prev[emp.id]?.creditLimit ?? syncBulkLimit,
                        operator: prev[emp.id]?.operator ?? detectBdOperator(emp.phone),
                      };
                    }
                    return next;
                  });
                }}
                className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold text-gray-700 dark:text-slate-200 hover:bg-gray-100 cursor-pointer"
              >
                Toggle All ({unsyncedPhoneEmployees.length})
              </button>
            </div>
          </div>

          {/* Employee Phone List */}
          <div className="max-h-72 overflow-y-auto border border-gray-200 dark:border-slate-700 rounded-2xl divide-y divide-gray-100 dark:divide-slate-800">
            {unsyncedPhoneEmployees.map((emp) => {
              const row = syncRows[emp.id] || {
                selected: true,
                creditLimit: syncBulkLimit,
                operator: detectBdOperator(emp.phone),
              };
              return (
                <div
                  key={emp.id}
                  className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-gray-50/70 dark:hover:bg-slate-800/40"
                >
                  <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={row.selected}
                      onChange={(e) =>
                        setSyncRows((prev) => ({
                          ...prev,
                          [emp.id]: { ...row, selected: e.target.checked },
                        }))
                      }
                      className="mt-0.5 rounded border-gray-300 text-mainetti-800 focus:ring-mainetti-800"
                    />
                    <div className="min-w-0">
                      <p className="font-bold text-gray-900 dark:text-white truncate">
                        {emp.name}{" "}
                        <span className="font-mono text-mainetti-800 dark:text-rose-300 ml-1">
                          {emp.phone}
                        </span>
                      </p>
                      <p className="text-[11px] text-gray-500 truncate">
                        {[emp.department, emp.sisterConcern || defaultCompany].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </label>

                  <div className="flex items-center gap-2 shrink-0 pl-6 sm:pl-0">
                    <select
                      value={row.operator}
                      onChange={(e) =>
                        setSyncRows((prev) => ({
                          ...prev,
                          [emp.id]: { ...row, operator: e.target.value as any },
                        }))
                      }
                      className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg text-[11px] font-semibold outline-none"
                    >
                      {OPERATORS.map((op) => (
                        <option key={op} value={op}>
                          {op}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="50"
                      value={row.creditLimit}
                      onChange={(e) =>
                        setSyncRows((prev) => ({
                          ...prev,
                          [emp.id]: { ...row, creditLimit: e.target.value },
                        }))
                      }
                      aria-label={`Credit limit for ${emp.name}`}
                      className="w-24 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg text-xs font-mono font-bold text-right outline-none"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-gray-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setIsSyncModalOpen(false)}
              disabled={isSyncingEmployees}
              className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmSyncEmployees}
              disabled={
                isSyncingEmployees ||
                unsyncedPhoneEmployees.filter((e) => syncRows[e.id]?.selected).length === 0
              }
              className="px-5 py-2 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {isSyncingEmployees && <Loader2 size={14} className="animate-spin" />}
              <span>
                Import &amp; Set Limits (
                {unsyncedPhoneEmployees.filter((e) => syncRows[e.id]?.selected).length})
              </span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Limit History & Billing Audit Timeline Modal */}
      {historySim && (
        <Modal
          isOpen={true}
          onClose={() => setHistorySim(null)}
          title={`SIM Limit & Billing History — ${historySim.mobileNumber}`}
        >
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl space-y-1">
              <p className="font-bold text-slate-900 dark:text-white text-sm">
                {historySim.employeeName ? `Assigned to: ${historySim.employeeName} (${historySim.department || "General"})` : "Status: In Stock / Unassigned"}
              </p>
              <p className="text-gray-500 dark:text-slate-400">
                Current Credit Limit: <strong className="text-mainetti-800 dark:text-rose-400 font-mono text-sm">{formatCurrency(historySim.creditLimit)}</strong> | Operator: {historySim.operator}
              </p>
            </div>

            <div>
              <h4 className="font-bold text-gray-800 dark:text-slate-200 uppercase tracking-wide text-[11px] mb-2">
                Credit Limit Change History
              </h4>
              {(!historySim.limitHistory || historySim.limitHistory.length === 0) ? (
                <p className="text-gray-400 italic p-3 bg-gray-50 dark:bg-slate-800/50 rounded-xl text-center">
                  No previous credit limit changes recorded. Current limit is initial or unmodified.
                </p>
              ) : (
                <div className="space-y-2">
                  {historySim.limitHistory.map((h, i) => (
                    <div key={i} className="flex items-center justify-between p-2.5 bg-gray-50 dark:bg-slate-800 rounded-xl border border-gray-100 dark:border-slate-700">
                      <div>
                        <p className="font-bold text-gray-900 dark:text-white">
                          Changed: <span className="text-rose-600 dark:text-rose-400 font-mono">{formatCurrency(h.oldLimit)}</span> &rarr; <span className="text-emerald-600 dark:text-emerald-400 font-mono">{formatCurrency(h.newLimit)}</span>
                        </p>
                        <p className="text-[10px] text-gray-400">By {h.changedBy || "Admin"} on {new Date(h.changedAt).toLocaleString()}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="font-bold text-gray-800 dark:text-slate-200 uppercase tracking-wide text-[11px] mb-2">
                Monthly Billing &amp; Limit Snapshots
              </h4>
              {simBills.filter(b => b.simId === historySim.id).length === 0 ? (
                <p className="text-gray-400 italic p-3 bg-gray-50 dark:bg-slate-800/50 rounded-xl text-center">
                  No monthly bills logged for this SIM yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {simBills.filter(b => b.simId === historySim.id).map((b) => (
                    <div key={b.id} className="flex items-center justify-between p-2.5 bg-gray-50 dark:bg-slate-800 rounded-xl border border-gray-100 dark:border-slate-700">
                      <div>
                        <p className="font-bold text-gray-900 dark:text-white">Month: {b.billingMonth}</p>
                        <p className="text-[10px] text-gray-500">Active Limit: {formatCurrency(b.creditLimit)} | Billed: {formatCurrency(b.billedAmount)}</p>
                      </div>
                      <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-bold", b.excessAmount > 0 ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800")}>
                        {b.excessAmount > 0 ? `Excess: ${formatCurrency(b.excessAmount)}` : "Within Limit"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setHistorySim(null)}
                className="px-4 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Close Timeline
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Export Contacts (.vcf for Android & iPhone) Modal */}
      <ExportContactsModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        simCards={simCards}
        employees={employees}
        selectedSimIds={selectedSimIds}
        defaultSource={selectedSimIds.length > 0 ? "sims" : "combined"}
      />
    </div>
  );
}
