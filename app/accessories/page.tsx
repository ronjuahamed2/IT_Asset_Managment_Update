"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Boxes,
  Plus,
  Search,
  AlertTriangle,
  PackageCheck,
  ArrowUpRight,
  RotateCcw,
  PlusCircle,
  Edit,
  Trash2,
  Download,
  History,
  CheckCircle2,
  Loader2,
  Building2,
  MapPin,
  Users,
  Minus,
} from "lucide-react";
import Card from "@/components/Card";
import Modal from "@/components/Modal";
import TablePagination, { usePagination } from "@/components/TablePagination";
import { useSettings } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  increment,
} from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { cn, matchesSisterConcern } from "@/lib/utils";

interface AccessoryItem {
  id: string;
  name: string;
  sku?: string;
  category: string;
  sisterConcern?: string;
  location: string;
  totalQty: number;
  issuedQty: number;
  minStockLevel: number;
  unitCost: number;
  vendor?: string;
  notes?: string;
}

interface AccessoryLog {
  id: string;
  accessoryId: string;
  accessoryName: string;
  action: "Issue" | "Return" | "Restock";
  quantity: number;
  issuedTo?: string;
  notes?: string;
  performedBy?: string;
  createdAt?: any;
}

const ACCESSORY_CATEGORIES = [
  "Network Accessories",
  "Cables & Patch Cords",
  "End-User Peripherals",
  "Power & Chargers",
  "SFP & Fiber Optics",
  "Storage & Media",
  "Spare Parts",
];

const emptyForm = {
  name: "",
  sku: "",
  category: "End-User Peripherals",
  sisterConcern: "",
  location: "IT Store Room",
  totalQty: "10",
  issuedQty: "0",
  minStockLevel: "5",
  unitCost: "0",
  vendor: "",
  notes: "",
};

const QUICK_PERIPHERAL_PRESETS = [
  { name: "Laptop Backpack / Bag", sku: "BAG-LTP", category: "End-User Peripherals" },
  { name: "Wireless Optical Mouse", sku: "MSE-WL", category: "End-User Peripherals" },
  { name: "USB Wired Keyboard", sku: "KBD-USB", category: "End-User Peripherals" },
  { name: "Wired Combo (Mouse + Keyboard)", sku: "CMB-KM", category: "End-User Peripherals" },
  { name: "Laptop Power Adapter / Charger", sku: "PWR-LTP", category: "Power & Chargers" },
  { name: "USB-C / HDMI Adapter", sku: "ADP-HDM", category: "Cables & Patch Cords" },
  { name: "Office Headset w/ Mic", sku: "HST-USB", category: "End-User Peripherals" },
];

export default function AccessoriesStockPage() {
  const { settings, formatCurrency, formatDate, activeSisterConcern, setActiveSisterConcern } = useSettings();
  const { user } = useAuth();

  const [items, setItems] = useState<AccessoryItem[]>([]);
  const [logs, setLogs] = useState<AccessoryLog[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [viewTab, setViewTab] = useState<
    "stock" | "peripherals" | "network" | "by_employee" | "low_stock" | "history"
  >("stock");

  // Add / Edit Modal
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AccessoryItem | null>(null);
  const [formData, setFormData] = useState(emptyForm);
  const [isSaving, setIsSaving] = useState(false);

  // Stock Movement Modal (Issue / Return / Restock)
  const [movementModal, setMovementModal] = useState<{
    item: AccessoryItem;
    action: "Issue" | "Return" | "Restock";
  } | null>(null);
  const [moveQty, setMoveQty] = useState("1");
  const [moveRecipient, setMoveRecipient] = useState("");
  const [moveEmployeeId, setMoveEmployeeId] = useState("");
  const [moveNotes, setMoveNotes] = useState("");
  const [showAlreadyHoldingMove, setShowAlreadyHoldingMove] = useState(false);
  const [isMoving, setIsMoving] = useState(false);

  // Batch Issue Modal (Give multiple items e.g. Bag + Mouse + Keyboard to 1 user at once)
  const [isBatchIssueOpen, setIsBatchIssueOpen] = useState(false);
  const [batchEmployeeId, setBatchEmployeeId] = useState("");
  const [batchRecipient, setBatchRecipient] = useState("");
  const [batchSearch, setBatchSearch] = useState("");
  const [batchQtys, setBatchQtys] = useState<Record<string, number>>({});
  const [batchNotes, setBatchNotes] = useState("");
  const [isBatchIssuing, setIsBatchIssuing] = useState(false);
  const [returningKey, setReturningKey] = useState<string | null>(null);

  // Delete & Banner
  const [deletingItem, setDeletingItem] = useState<AccessoryItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const defaultCompany =
    settings.sisterConcerns?.[0]?.name ||
    settings.companyName ||
    "Mainetti Bangladesh Ltd.";

  useEffect(() => {
    const qItems = query(collection(db, "accessories"), orderBy("name", "asc"));
    const unsubItems = onSnapshot(
      qItems,
      (snap) => {
        setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() } as AccessoryItem)));
        setLoading(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, "accessories");
        setLoading(false);
      }
    );

    const qLogs = query(collection(db, "accessory_logs"), orderBy("createdAt", "desc"));
    const unsubLogs = onSnapshot(qLogs, (snap) => {
      setLogs(snap.docs.map((d) => ({ id: d.id, ...d.data() } as AccessoryLog)));
    });

    const unsubEmps = onSnapshot(collection(db, "employees"), (snap) => {
      setEmployees(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a: any, b: any) => (a.name || "").localeCompare(b.name || ""))
      );
    });

    return () => {
      unsubItems();
      unsubLogs();
      unsubEmps();
    };
  }, []);

  const scopedItems = useMemo(() => {
    return items.filter((item) =>
      matchesSisterConcern(item.sisterConcern, activeSisterConcern, defaultCompany)
    );
  }, [items, activeSisterConcern, defaultCompany]);

  const enrichedItems = useMemo(() => {
    return scopedItems.map((item) => {
      const total = Number(item.totalQty) || 0;
      const issued = Number(item.issuedQty) || 0;
      const available = Math.max(0, total - issued);
      const minStock = Number(item.minStockLevel) || 0;
      const isLowStock = available <= minStock;
      return { ...item, total, issued, available, minStock, isLowStock };
    });
  }, [scopedItems]);

  const filteredItems = useMemo(() => {
    return enrichedItems.filter((item) => {
      if (viewTab === "low_stock" && !item.isLowStock) return false;
      if (
        viewTab === "peripherals" &&
        !["End-User Peripherals", "Power & Chargers", "Storage & Media"].includes(item.category)
      ) {
        return false;
      }
      if (
        viewTab === "network" &&
        !["Network Accessories", "Cables & Patch Cords", "SFP & Fiber Optics"].includes(item.category)
      ) {
        return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          item.name?.toLowerCase().includes(q) ||
          item.sku?.toLowerCase().includes(q) ||
          item.category?.toLowerCase().includes(q) ||
          item.location?.toLowerCase().includes(q) ||
          item.vendor?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [enrichedItems, viewTab, search]);

  const itemsPagination = usePagination(filteredItems, 25);
  const logsPagination = usePagination(logs, 25);

  // Real-time per-employee accessories summary computed from movement logs
  const employeeHoldings = useMemo(() => {
    const byEmp = new Map<
      string,
      {
        employeeId: string;
        employeeName: string;
        department: string;
        sisterConcern: string;
        items: Map<string, { accessoryId: string; accessoryName: string; category: string; quantity: number }>;
      }
    >();

    for (const log of logs) {
      const empId = (log as any).employeeId;
      if (!empId || !log.accessoryId) continue;
      const qty = Number(log.quantity) || 0;
      if (!qty) continue;
      const delta = log.action === "Return" ? -qty : log.action === "Issue" ? qty : 0;
      if (delta === 0) continue;

      const empObj = employees.find((e) => e.id === empId);
      const itemObj = items.find((i) => i.id === log.accessoryId);

      if (!byEmp.has(empId)) {
        byEmp.set(empId, {
          employeeId: empId,
          employeeName: empObj?.name || log.issuedTo || "Staff Member",
          department: empObj?.department || "",
          sisterConcern: empObj?.sisterConcern || defaultCompany,
          items: new Map(),
        });
      }

      const group = byEmp.get(empId)!;
      const existing = group.items.get(log.accessoryId) || {
        accessoryId: log.accessoryId,
        accessoryName: itemObj?.name || log.accessoryName || "Accessory",
        category: itemObj?.category || "End-User Peripherals",
        quantity: 0,
      };
      existing.quantity += delta;
      group.items.set(log.accessoryId, existing);
    }

    const q = search.toLowerCase().trim();
    return Array.from(byEmp.values())
      .map((g) => ({
        ...g,
        heldItems: Array.from(g.items.values())
          .filter((i) => i.quantity > 0)
          .sort((a, b) => a.accessoryName.localeCompare(b.accessoryName)),
      }))
      .filter((g) => g.heldItems.length > 0)
      .filter((g) => matchesSisterConcern(g.sisterConcern, activeSisterConcern, defaultCompany))
      .filter((g) => {
        if (!q) return true;
        return (
          g.employeeName.toLowerCase().includes(q) ||
          g.department.toLowerCase().includes(q) ||
          g.heldItems.some((i) => i.accessoryName.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.employeeName.localeCompare(b.employeeName));
  }, [logs, employees, items, search, activeSisterConcern, defaultCompany]);

  // Per-employee current holding quantities for the item selected in the Movement modal
  // (computed directly from logs so it's unaffected by the page search box)
  const modalItemHolderQty = useMemo(() => {
    const map = new Map<string, number>();
    if (!movementModal) return map;
    const targetId = movementModal.item.id;
    for (const log of logs) {
      const empId = (log as any).employeeId as string | undefined;
      if (log.accessoryId !== targetId || !empId) continue;
      if (log.action !== "Issue" && log.action !== "Return") continue;
      const qty = Math.max(0, Number(log.quantity) || 0);
      if (!qty) continue;
      const delta = log.action === "Issue" ? qty : -qty;
      map.set(empId, (map.get(empId) || 0) + delta);
    }
    for (const [k, v] of Array.from(map.entries())) {
      if (v <= 0) map.delete(k);
    }
    return map;
  }, [movementModal, logs]);

  const currentHoldersForModalItem = useMemo(() => {
    if (!movementModal || movementModal.action !== "Return") return [];
    const empById = new Map(employees.map((e) => [e.id, e]));
    const holders: Array<{ employeeId: string; name: string; department: string; qty: number }> = [];
    for (const [employeeId, qty] of Array.from(modalItemHolderQty.entries())) {
      const emp = empById.get(employeeId);
      holders.push({
        employeeId,
        name: emp?.name || "Staff Member",
        department: emp?.department || "",
        qty,
      });
    }
    return holders.sort((a, b) => a.name.localeCompare(b.name));
  }, [movementModal, modalItemHolderQty, employees]);

  const moveDropdownEmployees = useMemo(() => {
    if (!movementModal) return employees;
    if (movementModal.action === "Return") {
      if (modalItemHolderQty.size === 0) return employees;
      return employees.filter((em) => modalItemHolderQty.has(em.id) || em.id === moveEmployeeId);
    }
    if (movementModal.action === "Issue" && !showAlreadyHoldingMove) {
      return employees.filter((em) => !modalItemHolderQty.has(em.id) || em.id === moveEmployeeId);
    }
    return employees;
  }, [movementModal, employees, modalItemHolderQty, showAlreadyHoldingMove, moveEmployeeId]);

  const metrics = useMemo(() => {
    const totalAvailable = enrichedItems.reduce((sum, i) => sum + i.available, 0);
    const totalIssued = enrichedItems.reduce((sum, i) => sum + i.issued, 0);
    const lowStockCount = enrichedItems.filter((i) => i.isLowStock).length;
    const totalValue = enrichedItems.reduce((sum, i) => sum + i.total * (Number(i.unitCost) || 0), 0);

    return {
      skuCount: enrichedItems.length,
      totalAvailable,
      totalIssued,
      lowStockCount,
      totalValue,
    };
  }, [enrichedItems]);

  const openAdd = () => {
    setEditingItem(null);
    setFormData({
      ...emptyForm,
      sisterConcern: activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany,
    });
    setIsFormOpen(true);
  };

  const openEdit = (item: AccessoryItem) => {
    setEditingItem(item);
    setFormData({
      name: item.name || "",
      sku: item.sku || "",
      category: item.category || "Network Accessories",
      sisterConcern: item.sisterConcern || defaultCompany,
      location: item.location || "IT Store Room",
      totalQty: String(item.totalQty ?? 0),
      issuedQty: String(item.issuedQty ?? 0),
      minStockLevel: String(item.minStockLevel ?? 5),
      unitCost: String(item.unitCost ?? 0),
      vendor: item.vendor || "",
      notes: item.notes || "",
    });
    setIsFormOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) return;
    setIsSaving(true);
    setBanner(null);

    try {
      const payload = {
        name: formData.name.trim(),
        sku: formData.sku.trim(),
        category: formData.category,
        sisterConcern: formData.sisterConcern || defaultCompany,
        location: formData.location.trim() || "IT Store Room",
        totalQty: Math.max(0, parseInt(formData.totalQty) || 0),
        issuedQty: Math.max(0, parseInt(formData.issuedQty) || 0),
        minStockLevel: Math.max(0, parseInt(formData.minStockLevel) || 0),
        unitCost: Math.max(0, parseFloat(formData.unitCost) || 0),
        vendor: formData.vendor.trim(),
        notes: formData.notes.trim(),
        updatedAt: serverTimestamp(),
      };

      if (editingItem) {
        await updateDoc(doc(db, "accessories", editingItem.id), payload);
        setBanner({ type: "success", text: `Updated "${payload.name}" stock.` });
      } else {
        await addDoc(collection(db, "accessories"), {
          ...payload,
          createdAt: serverTimestamp(),
          createdBy: user?.email || "Admin",
        });
        setBanner({ type: "success", text: `Added "${payload.name}" to Accessories Stock.` });
      }
      setIsFormOpen(false);
    } catch (err: any) {
      setBanner({ type: "error", text: err?.message || "Failed to save accessory item." });
    } finally {
      setIsSaving(false);
    }
  };

  const openMovement = (item: AccessoryItem, action: "Issue" | "Return" | "Restock") => {
    setMovementModal({ item, action });
    setMoveQty("1");
    setMoveEmployeeId("");
    setMoveRecipient("");
    setMoveNotes("");
    setShowAlreadyHoldingMove(false);
  };

  const handleExecuteMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movementModal) return;
    const qty = Math.max(1, parseInt(moveQty) || 0);
    const { item, action } = movementModal;
    const currentAvailable = Math.max(0, (Number(item.totalQty) || 0) - (Number(item.issuedQty) || 0));

    if (action === "Issue" && qty > currentAvailable) {
      setBanner({
        type: "error",
        text: `Cannot issue ${qty} units — only ${currentAvailable} available in stock.`,
      });
      return;
    }
    if (action === "Return" && qty > (Number(item.issuedQty) || 0)) {
      setBanner({
        type: "error",
        text: `Cannot return ${qty} units — only ${item.issuedQty} currently issued.`,
      });
      return;
    }

    setIsMoving(true);
    setBanner(null);

    try {
      const ref = doc(db, "accessories", item.id);
      if (action === "Issue") {
        await updateDoc(ref, {
          issuedQty: increment(qty),
          updatedAt: serverTimestamp(),
        });
      } else if (action === "Return") {
        await updateDoc(ref, {
          issuedQty: increment(-qty),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          totalQty: increment(qty),
          updatedAt: serverTimestamp(),
        });
      }

      const emp = employees.find((em) => em.id === moveEmployeeId);
      const targetLabel = emp
        ? `${emp.name} (${emp.department || "Staff"})`
        : moveRecipient.trim() || (action === "Restock" ? "IT Store Room" : "Floor / Rack");

      await addDoc(collection(db, "accessory_logs"), {
        accessoryId: item.id,
        accessoryName: item.name,
        action,
        quantity: qty,
        issuedTo: targetLabel,
        employeeId: emp?.id || null,
        notes: moveNotes.trim(),
        performedBy: user?.displayName || user?.email || "Admin",
        createdAt: serverTimestamp(),
      });

      setBanner({
        type: "success",
        text: `${action}: ${qty} × ${item.name} (${targetLabel}) recorded.`,
      });
      setMovementModal(null);
    } catch (err: any) {
      setBanner({ type: "error", text: err?.message || "Stock update failed." });
    } finally {
      setIsMoving(false);
    }
  };

  const openBatchIssue = () => {
    setBatchEmployeeId("");
    setBatchRecipient("");
    setBatchSearch("");
    setBatchQtys({});
    setBatchNotes("");
    setIsBatchIssueOpen(true);
  };

  const handleConfirmBatchIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    const entries = Object.entries(batchQtys)
      .map(([id, q]) => ({ id, qty: Math.max(0, Math.floor(Number(q) || 0)) }))
      .filter((x) => x.qty > 0);

    if (entries.length === 0) {
      setBanner({ type: "error", text: "Please select at least one accessory item to issue." });
      return;
    }

    const emp = employees.find((em) => em.id === batchEmployeeId);
    if (!emp && !batchRecipient.trim()) {
      setBanner({ type: "error", text: "Please select an employee or enter a recipient/department." });
      return;
    }

    setIsBatchIssuing(true);
    setBanner(null);

    try {
      const targetLabel = emp
        ? `${emp.name} (${emp.department || "Staff"})`
        : batchRecipient.trim();
      const summary: string[] = [];

      for (const entry of entries) {
        const itemObj = items.find((i) => i.id === entry.id);
        if (!itemObj) continue;
        const avail = Math.max(0, (Number(itemObj.totalQty) || 0) - (Number(itemObj.issuedQty) || 0));
        const issueQty = Math.min(entry.qty, avail);
        if (issueQty <= 0) continue;

        await updateDoc(doc(db, "accessories", itemObj.id), {
          issuedQty: increment(issueQty),
          updatedAt: serverTimestamp(),
        });

        await addDoc(collection(db, "accessory_logs"), {
          accessoryId: itemObj.id,
          accessoryName: itemObj.name,
          action: "Issue",
          quantity: issueQty,
          issuedTo: targetLabel,
          employeeId: emp?.id || null,
          notes: batchNotes.trim() || `Batch issued to ${targetLabel}`,
          performedBy: user?.displayName || user?.email || "Admin",
          createdAt: serverTimestamp(),
        });
        summary.push(`${itemObj.name} × ${issueQty}`);
      }

      setBanner({
        type: "success",
        text: `Batch Issued to ${targetLabel}: ${summary.join(", ")}`,
      });
      setIsBatchIssueOpen(false);
    } catch (err: any) {
      setBanner({ type: "error", text: err?.message || "Batch issue failed." });
    } finally {
      setIsBatchIssuing(false);
    }
  };

  const handleQuickReturnFromHolder = async (
    employeeId: string,
    employeeName: string,
    department: string,
    accessoryId: string,
    accessoryName: string,
    returnQty: number
  ) => {
    const key = `${employeeId}:${accessoryId}`;
    setReturningKey(key);
    setBanner(null);

    try {
      const itemObj = items.find((i) => i.id === accessoryId);
      if (itemObj) {
        const safeDecrement = Math.min(returnQty, Number(itemObj.issuedQty) || 0);
        if (safeDecrement > 0) {
          await updateDoc(doc(db, "accessories", itemObj.id), {
            issuedQty: increment(-safeDecrement),
            updatedAt: serverTimestamp(),
          });
        }
      }

      await addDoc(collection(db, "accessory_logs"), {
        accessoryId,
        accessoryName,
        action: "Return",
        quantity: returnQty,
        issuedTo: department ? `${employeeName} (${department})` : employeeName,
        employeeId,
        notes: `Returned from ${employeeName} back to IT Stock`,
        performedBy: user?.displayName || user?.email || "Admin",
        createdAt: serverTimestamp(),
      });

      setBanner({
        type: "success",
        text: `Returned ${returnQty} × ${accessoryName} from ${employeeName}.`,
      });
    } catch (err: any) {
      setBanner({ type: "error", text: err?.message || "Return failed." });
    } finally {
      setReturningKey(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(db, "accessories", deletingItem.id));
      setDeletingItem(null);
      setBanner({ type: "success", text: `Deleted "${deletingItem.name}".` });
    } catch (err: any) {
      setBanner({ type: "error", text: err?.message || "Delete failed." });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "Item Name",
      "SKU / Model",
      "Category",
      "Location",
      "Total Qty",
      "Issued Qty",
      "Available Stock",
      "Min Stock Alert",
      "Unit Cost",
      "Vendor",
      "Sister Concern",
    ];
    const rows = filteredItems.map((i) => [
      i.name,
      i.sku || "",
      i.category,
      i.location,
      i.total,
      i.issued,
      i.available,
      i.minStock,
      i.unitCost || 0,
      i.vendor || "",
      i.sisterConcern || defaultCompany,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `Mainetti_Accessories_Stock_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="sticky-page-header flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Accessories &amp; Consumables Stock
          </h2>
          <p className="text-xs sm:text-sm font-medium mt-1">
            Quantity-based stock control for patch cords, SFP transceivers, PoE injectors, chargers, and peripherals.
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center justify-start xl:justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl text-xs font-semibold transition-all backdrop-blur-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={openBatchIssue}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl text-xs font-semibold transition-all backdrop-blur-sm whitespace-nowrap shrink-0 cursor-pointer"
            title="Issue multiple items (Bag, Mouse, Keyboard, etc.) to an employee in one step"
          >
            <Users size={14} />
            <span>Issue Kit</span>
          </button>

          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-black/20 active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus size={15} />
            <span>Add Accessory SKU</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={cn(
            "p-3.5 rounded-2xl border flex items-center justify-between text-xs font-bold",
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          )}
        >
          <div className="flex items-center gap-2">
            {banner.type === "success" ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            <span>{banner.text}</span>
          </div>
          <button onClick={() => setBanner(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            ✕
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <Card className="p-6 border-none shadow-sm bg-white rounded-3xl space-y-2">
          <div className="flex items-center justify-between">
            <div className="p-3 bg-mainetti-50 text-mainetti-800 rounded-2xl">
              <Boxes size={22} />
            </div>
            <span className="text-[11px] font-black text-gray-500 bg-gray-100 px-2.5 py-1 rounded-xl">
              {formatCurrency(metrics.totalValue)} Value
            </span>
          </div>
          <p className="text-xs font-black uppercase tracking-widest text-gray-400 pt-2">
            Accessory SKUs
          </p>
          <p className="text-3xl font-black text-gray-900">{metrics.skuCount}</p>
        </Card>

        <Card className="p-6 border-none shadow-sm bg-white rounded-3xl space-y-2">
          <div className="flex items-center justify-between">
            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-2xl">
              <PackageCheck size={22} />
            </div>
            <span className="text-[11px] font-black text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-xl">
              Ready to Issue
            </span>
          </div>
          <p className="text-xs font-black uppercase tracking-widest text-gray-400 pt-2">
            Units In Stock
          </p>
          <p className="text-3xl font-black text-gray-900">{metrics.totalAvailable}</p>
        </Card>

        <Card className="p-6 border-none shadow-sm bg-white rounded-3xl space-y-2">
          <div className="flex items-center justify-between">
            <div className="p-3 bg-sky-50 text-sky-600 rounded-2xl">
              <ArrowUpRight size={22} />
            </div>
            <span className="text-[11px] font-black text-sky-700 bg-sky-50 px-2.5 py-1 rounded-xl">
              Checked Out
            </span>
          </div>
          <p className="text-xs font-black uppercase tracking-widest text-gray-400 pt-2">
            Units Issued
          </p>
          <p className="text-3xl font-black text-gray-900">{metrics.totalIssued}</p>
        </Card>

        <Card className="p-6 border-none shadow-sm bg-white rounded-3xl space-y-2">
          <div className="flex items-center justify-between">
            <div
              className={cn(
                "p-3 rounded-2xl",
                metrics.lowStockCount > 0 ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-600"
              )}
            >
              <AlertTriangle size={22} />
            </div>
            <span className="text-[11px] font-black text-rose-700 bg-rose-50 px-2.5 py-1 rounded-xl">
              Reorder Needed
            </span>
          </div>
          <p className="text-xs font-black uppercase tracking-widest text-gray-400 pt-2">
            Low Stock Alerts
          </p>
          <p className="text-3xl font-black text-gray-900">{metrics.lowStockCount}</p>
        </Card>
      </div>

      {/* Main Content Card */}
      <Card className="p-5 border-none shadow-sm bg-white rounded-3xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {[
              { id: "stock", label: `All Stock (${enrichedItems.length})` },
              {
                id: "peripherals",
                label: `Bags, Mouse & Peripherals (${enrichedItems.filter((i) =>
                  ["End-User Peripherals", "Power & Chargers", "Storage & Media"].includes(i.category)
                ).length})`,
              },
              {
                id: "network",
                label: `Network Accessories (${enrichedItems.filter((i) =>
                  ["Network Accessories", "Cables & Patch Cords", "SFP & Fiber Optics"].includes(i.category)
                ).length})`,
              },
              { id: "by_employee", label: `By Employee (${employeeHoldings.length})` },
              { id: "low_stock", label: `Low Stock Alerts (${metrics.lowStockCount})` },
              { id: "history", label: `Movement Logs (${logs.length})` },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setViewTab(t.id as any)}
                className={cn(
                  "px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer",
                  viewTab === t.id
                    ? "bg-mainetti-800 text-white shadow-sm"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <div className="relative flex-1 sm:w-72">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search bag, mouse, keyboard, employee..."
                className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-2xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800 focus:bg-white"
              />
            </div>

            <div className="hidden sm:flex items-center gap-1.5 px-3 py-2 bg-gray-50 border border-gray-200 rounded-2xl">
              <Building2 size={14} className="text-mainetti-800" />
              <select
                value={activeSisterConcern}
                onChange={(e) => setActiveSisterConcern(e.target.value)}
                className="bg-transparent text-xs font-bold text-gray-800 outline-none cursor-pointer max-w-[160px]"
              >
                <option value="All">All Companies</option>
                {(settings.sisterConcerns || []).map((sc: any) => (
                  <option key={sc.id} value={sc.name}>
                    {sc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center text-gray-400 gap-2">
            <Loader2 size={28} className="animate-spin text-mainetti-800" />
            <p className="text-xs font-bold">Loading accessories stock...</p>
          </div>
        ) : viewTab === "by_employee" ? (
          employeeHoldings.length === 0 ? (
            <div className="py-14 text-center border-2 border-dashed border-gray-100 rounded-3xl space-y-2.5">
              <Users size={36} className="mx-auto text-gray-300" />
              <p className="text-sm font-black text-gray-800">No Accessories Currently Held by Employees</p>
              <p className="text-xs text-gray-500 max-w-md mx-auto">
                Click &quot;Issue Kit to Staff&quot; or use any item&apos;s Issue button and select an employee to track who holds Laptop Bags, Mice, Keyboards, or Chargers.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {employeeHoldings.map((holder) => (
                <div
                  key={holder.employeeId}
                  className="p-4 rounded-2xl border border-gray-200/80 bg-gray-50/40 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-200/60">
                    <div>
                      <h4 className="text-sm font-black text-gray-900">{holder.employeeName}</h4>
                      <p className="text-[11px] text-gray-500 font-semibold">
                        {holder.department || "Staff"} • {holder.sisterConcern}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-xl text-[11px] font-black bg-mainetti-50 text-mainetti-800 border border-mainetti-200">
                      {holder.heldItems.reduce((s, i) => s + i.quantity, 0)} Units
                    </span>
                  </div>

                  <div className="space-y-2">
                    {holder.heldItems.map((held) => {
                      const k = `${holder.employeeId}:${held.accessoryId}`;
                      const isRet = returningKey === k;
                      return (
                        <div
                          key={held.accessoryId}
                          className="flex items-center justify-between gap-2 p-2.5 bg-white rounded-xl border border-gray-100 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-gray-900 truncate">{held.accessoryName}</p>
                            <p className="text-[10px] text-gray-500">
                              {held.category} • <strong className="text-sky-700">Qty: {held.quantity}</strong>
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={isRet}
                            onClick={() =>
                              handleQuickReturnFromHolder(
                                holder.employeeId,
                                holder.employeeName,
                                holder.department,
                                held.accessoryId,
                                held.accessoryName,
                                held.quantity
                              )
                            }
                            className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 disabled:opacity-50 cursor-pointer"
                          >
                            {isRet ? <Loader2 size={11} className="animate-spin" /> : <RotateCcw size={11} />}
                            <span>{held.quantity > 1 ? `Return All (${held.quantity})` : "Return"}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : viewTab === "history" ? (
          logs.length === 0 ? (
            <div className="py-14 text-center text-xs font-bold text-gray-400">
              No issue, return, or restock movements logged yet.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs">
                    <tr className="border-b border-gray-100 text-[11px] font-black uppercase tracking-wider text-gray-400">
                      <th className="py-3 px-3">Action</th>
                      <th className="py-3 px-3">Item</th>
                      <th className="py-3 px-3">Qty</th>
                      <th className="py-3 px-3">Issued To / Source</th>
                      <th className="py-3 px-3">Notes</th>
                      <th className="py-3 px-3">Performed By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {logsPagination.paginatedItems.map((log) => (
                      <tr key={log.id} className="hover:bg-gray-50">
                        <td className="py-3 px-3">
                          <span
                            className={cn(
                              "px-2.5 py-1 rounded-xl text-[10px] font-black uppercase",
                              log.action === "Issue"
                                ? "bg-sky-50 text-sky-700"
                                : log.action === "Restock"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-700"
                            )}
                          >
                            {log.action}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-bold text-gray-900">{log.accessoryName}</td>
                        <td className="py-3 px-3 font-black">{log.quantity}</td>
                        <td className="py-3 px-3 font-medium text-gray-700">{log.issuedTo || "—"}</td>
                        <td className="py-3 px-3 text-gray-500">{log.notes || "—"}</td>
                        <td className="py-3 px-3 text-gray-500">
                          {log.performedBy} • {log.createdAt ? formatDate(log.createdAt) : "Now"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <TablePagination
                totalItems={logsPagination.totalItems}
                pageSize={logsPagination.pageSize}
                currentPage={logsPagination.currentPage}
                onPageChange={logsPagination.setCurrentPage}
                onPageSizeChange={logsPagination.setPageSize}
                itemLabel="movement logs"
              />
            </div>
          )
        ) : filteredItems.length === 0 ? (
          <div className="py-16 text-center border-2 border-dashed border-gray-100 rounded-3xl space-y-3">
            <Boxes size={40} className="mx-auto text-gray-300" />
            <div>
              <p className="text-sm font-black text-gray-800">No Accessories Stock Recorded</p>
              <p className="text-xs text-gray-500 mt-1">
                Add patch cords, SFP transceivers, PoE injectors, mice, keyboards, or laptop chargers to track quantities and low-stock alerts.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs">
                  <tr className="border-b border-gray-100 text-[11px] font-black uppercase tracking-wider text-gray-400">
                    <th className="py-3.5 px-3">Accessory Item</th>
                    <th className="py-3.5 px-3">Category &amp; Store</th>
                    <th className="py-3.5 px-3">Total / Issued</th>
                    <th className="py-3.5 px-3">Available Stock</th>
                    <th className="py-3.5 px-3">Quick Stock Actions</th>
                    <th className="py-3.5 px-3 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs">
                  {itemsPagination.paginatedItems.map((item) => (
                  <tr
                    key={item.id}
                    className={cn(
                      "hover:bg-gray-50/70 transition-colors",
                      item.isLowStock && "bg-rose-50/30"
                    )}
                  >
                    <td className="py-3.5 px-3">
                      <div className="font-bold text-gray-900">{item.name}</div>
                      <div className="text-[11px] text-gray-500 font-mono mt-0.5">
                        {item.sku ? `SKU: ${item.sku} • ` : ""}
                        {formatCurrency(item.unitCost || 0)} / unit
                      </div>
                    </td>

                    <td className="py-3.5 px-3">
                      <span className="px-2 py-0.5 bg-gray-100 text-gray-700 rounded-lg font-bold text-[11px]">
                        {item.category}
                      </span>
                      <div className="flex items-center gap-1 text-[11px] text-gray-500 mt-1">
                        <MapPin size={11} />
                        <span>{item.location}</span>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 font-bold text-gray-700">
                      <span>{item.total} Total</span>
                      <span className="text-gray-400 mx-1">•</span>
                      <span className="text-sky-700">{item.issued} Issued</span>
                    </td>

                    <td className="py-3.5 px-3">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 px-3 py-1 rounded-xl font-black text-xs border",
                          item.isLowStock
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200"
                        )}
                      >
                        {item.isLowStock && <AlertTriangle size={12} />}
                        <span>{item.available} Available</span>
                      </span>
                      <p className="text-[10px] text-gray-400 font-bold mt-1">
                        Alert threshold: &le; {item.minStock}
                      </p>
                    </td>

                    <td className="py-3.5 px-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          onClick={() => openMovement(item, "Issue")}
                          disabled={item.available <= 0}
                          className="px-2.5 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-xl text-[11px] font-bold disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowUpRight size={12} />
                          <span>Issue</span>
                        </button>
                        <button
                          onClick={() => openMovement(item, "Return")}
                          disabled={item.issued <= 0}
                          className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-[11px] font-bold disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw size={12} />
                          <span>Return</span>
                        </button>
                        <button
                          onClick={() => openMovement(item, "Restock")}
                          className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <PlusCircle size={12} />
                          <span>Restock</span>
                        </button>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => openEdit(item)}
                          className="p-2 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl cursor-pointer"
                          title="Edit Item"
                        >
                          <Edit size={15} />
                        </button>
                        <button
                          onClick={() => setDeletingItem(item)}
                          className="p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl cursor-pointer"
                          title="Delete Item"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={itemsPagination.totalItems}
            pageSize={itemsPagination.pageSize}
            currentPage={itemsPagination.currentPage}
            onPageChange={itemsPagination.setCurrentPage}
            onPageSizeChange={itemsPagination.setPageSize}
            itemLabel="accessories"
          />
          </div>
        )}
      </Card>

      {/* Add / Edit SKU Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={editingItem ? `Edit ${editingItem.name}` : "Add New Accessory SKU"}
      >
        <form onSubmit={handleSaveItem} className="space-y-4">
          {!editingItem && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-gray-400">
                Quick Common Peripherals (Click to fill):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PERIPHERAL_PRESETS.map((preset) => (
                  <button
                    key={preset.sku}
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        name: preset.name,
                        sku: preset.sku,
                        category: preset.category,
                      }))
                    }
                    className="px-2.5 py-1 bg-mainetti-50 hover:bg-mainetti-100 text-mainetti-900 border border-mainetti-200 rounded-xl text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    + {preset.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-gray-700 mb-1">Item Name *</label>
              <input
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g. Laptop Backpack / Logitech Mouse / USB Keyboard"
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Category</label>
              <select
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none"
              >
                {ACCESSORY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">SKU / Model Code</label>
              <input
                value={formData.sku}
                onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                placeholder="e.g. GLC-SX-MMD / ACC-004"
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Total Purchased Qty</label>
              <input
                type="number"
                min="0"
                value={formData.totalQty}
                onChange={(e) => setFormData({ ...formData, totalQty: e.target.value })}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Already Issued Qty</label>
              <input
                type="number"
                min="0"
                value={formData.issuedQty}
                onChange={(e) => setFormData({ ...formData, issuedQty: e.target.value })}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Low Stock Alert Threshold
              </label>
              <input
                type="number"
                min="0"
                value={formData.minStockLevel}
                onChange={(e) => setFormData({ ...formData, minStockLevel: e.target.value })}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Unit Cost</label>
              <input
                type="number"
                step="0.01"
                value={formData.unitCost}
                onChange={(e) => setFormData({ ...formData, unitCost: e.target.value })}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Storage Location</label>
              <input
                value={formData.location}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                placeholder="e.g. Dhaka IT Store Room"
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Vendor / Supplier</label>
              <input
                value={formData.vendor}
                onChange={(e) => setFormData({ ...formData, vendor: e.target.value })}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="px-4 py-2 bg-gray-100 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2 bg-mainetti-800 text-white rounded-xl text-xs font-bold disabled:opacity-50 flex items-center gap-2 cursor-pointer"
            >
              {isSaving && <Loader2 size={14} className="animate-spin" />}
              <span>{editingItem ? "Save Changes" : "Add Accessory"}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock Movement Modal */}
      <Modal
        isOpen={!!movementModal}
        onClose={() => setMovementModal(null)}
        title={
          movementModal
            ? `${movementModal.action} Stock — ${movementModal.item.name}`
            : "Update Stock"
        }
      >
        {movementModal && (
          <form onSubmit={handleExecuteMovement} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Quantity *</label>
              <input
                type="number"
                min="1"
                required
                value={moveQty}
                onChange={(e) => setMoveQty(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm font-black outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>

            {movementModal.action !== "Restock" && (
              <>
                {movementModal.action === "Return" && currentHoldersForModalItem.length > 0 && (
                  <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-1.5">
                    <p className="text-[11px] font-black text-amber-900">
                      Currently Held By (Click to select):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {currentHoldersForModalItem.map((h) => (
                        <button
                          key={h.employeeId}
                          type="button"
                          onClick={() => {
                            setMoveEmployeeId(h.employeeId);
                            setMoveQty(String(Math.min(h.qty, Math.max(1, parseInt(moveQty) || 1))));
                          }}
                          className={cn(
                            "px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer",
                            moveEmployeeId === h.employeeId
                              ? "bg-amber-700 text-white border-amber-700"
                              : "bg-white text-amber-900 border-amber-300 hover:bg-amber-100"
                          )}
                        >
                          {h.name} (Holds {h.qty})
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-bold text-gray-700">
                      Select Employee (Optional)
                    </label>
                    {movementModal.action === "Issue" && modalItemHolderQty.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowAlreadyHoldingMove((v) => !v)}
                        className="text-[10px] font-bold text-mainetti-800 hover:underline cursor-pointer"
                      >
                        {showAlreadyHoldingMove
                          ? "Hide already issued"
                          : `Show already issued (${modalItemHolderQty.size})`}
                      </button>
                    )}
                  </div>
                  <select
                    value={moveEmployeeId}
                    onChange={(e) => setMoveEmployeeId(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none"
                  >
                    <option value="">-- Or type Floor / Rack below --</option>
                    {moveDropdownEmployees.map((em) => {
                      const held = modalItemHolderQty.get(em.id) || 0;
                      return (
                        <option key={em.id} value={em.id}>
                          {em.name} ({em.department || "Staff"})
                          {held > 0 ? ` — Holds ${held}` : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {!moveEmployeeId && (
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Rack / Floor / Department
                    </label>
                    <input
                      value={moveRecipient}
                      onChange={(e) => setMoveRecipient(e.target.value)}
                      placeholder="e.g. Floor 3 Cisco Switch Rack / Accounts Dept"
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none"
                    />
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Notes</label>
              <input
                value={moveNotes}
                onChange={(e) => setMoveNotes(e.target.value)}
                placeholder="Reason or PO / ticket reference..."
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setMovementModal(null)}
                className="px-4 py-2 bg-gray-100 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isMoving}
                className="px-6 py-2 bg-mainetti-800 text-white rounded-xl text-xs font-bold disabled:opacity-50 flex items-center gap-2 cursor-pointer"
              >
                {isMoving && <Loader2 size={14} className="animate-spin" />}
                <span>Confirm {movementModal.action}</span>
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Batch Issue Accessories Kit Modal */}
      <Modal
        isOpen={isBatchIssueOpen}
        onClose={() => !isBatchIssuing && setIsBatchIssueOpen(false)}
        title="Issue Accessories Kit to Staff (Bag, Mouse, Keyboard, etc.)"
      >
        <form onSubmit={handleConfirmBatchIssue} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-gray-700 mb-1">Select Employee *</label>
              <select
                value={batchEmployeeId}
                onChange={(e) => setBatchEmployeeId(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-mainetti-800"
              >
                <option value="">-- Choose Employee --</option>
                {employees.map((em) => (
                  <option key={em.id} value={em.id}>
                    {em.name} ({em.department || "Staff"})
                  </option>
                ))}
              </select>
            </div>

            {!batchEmployeeId && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Or Department / Floor / Guest Recipient
                </label>
                <input
                  value={batchRecipient}
                  onChange={(e) => setBatchRecipient(e.target.value)}
                  placeholder="e.g. Sales Dept / Conference Room"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none"
                />
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-gray-700">
              Select Items &amp; Quantities to Issue
            </label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={batchSearch}
                onChange={(e) => setBatchSearch(e.target.value)}
                placeholder="Filter laptop bag, mouse, keyboard, charger..."
                className="w-full pl-9 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>

            <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-1">
              {enrichedItems
                .filter((i) => i.available > 0)
                .filter((i) => {
                  const q = batchSearch.toLowerCase().trim();
                  if (!q) return true;
                  return (
                    i.name.toLowerCase().includes(q) ||
                    i.category.toLowerCase().includes(q)
                  );
                })
                .map((acc) => {
                  const qty = batchQtys[acc.id] || 0;
                  const isChecked = qty > 0;
                  return (
                    <div
                      key={acc.id}
                      className={cn(
                        "flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-all",
                        isChecked
                          ? "bg-mainetti-50 border-mainetti-800"
                          : "bg-white border-gray-200"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setBatchQtys((prev) => ({
                            ...prev,
                            [acc.id]: isChecked ? 0 : 1,
                          }))
                        }
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          readOnly
                          className="rounded border-gray-300 text-mainetti-800 pointer-events-none"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-gray-900 truncate">{acc.name}</p>
                          <p className="text-[10px] text-gray-500">
                            {acc.category} • <span className="text-emerald-700 font-bold">{acc.available} available</span>
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={qty <= 0}
                          onClick={() =>
                            setBatchQtys((prev) => ({
                              ...prev,
                              [acc.id]: Math.max(0, (prev[acc.id] || 0) - 1),
                            }))
                          }
                          className="w-7 h-7 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        >
                          <Minus size={12} />
                        </button>
                        <span className="w-6 text-center text-xs font-black tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          disabled={qty >= acc.available}
                          onClick={() =>
                            setBatchQtys((prev) => ({
                              ...prev,
                              [acc.id]: Math.min(acc.available, (prev[acc.id] || 0) + 1),
                            }))
                          }
                          className="w-7 h-7 rounded-lg bg-mainetti-50 hover:bg-mainetti-100 text-mainetti-800 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Notes (Optional)</label>
            <input
              value={batchNotes}
              onChange={(e) => setBatchNotes(e.target.value)}
              placeholder="e.g. New employee laptop kit (Bag + Mouse + Keyboard)"
              className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={() => setIsBatchIssueOpen(false)}
              className="px-4 py-2 bg-gray-100 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                isBatchIssuing ||
                Object.values(batchQtys).every((q) => !q || q <= 0)
              }
              className="px-6 py-2 bg-mainetti-800 text-white rounded-xl text-xs font-bold disabled:opacity-50 flex items-center gap-2 cursor-pointer"
            >
              {isBatchIssuing && <Loader2 size={14} className="animate-spin" />}
              <span>Confirm Batch Issue</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <Modal
        isOpen={!!deletingItem}
        onClose={() => setDeletingItem(null)}
        title="Delete Accessory SKU"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-700 font-medium">
            Permanently delete <strong>{deletingItem?.name}</strong> from Accessories &amp; Stock?
          </p>
          <div className="flex justify-end gap-3">
            <button
              onClick={() => setDeletingItem(null)}
              className="px-4 py-2 bg-gray-100 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirmDelete}
              disabled={isDeleting}
              className="px-5 py-2 bg-red-600 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isDeleting ? "Deleting..." : "Confirm Delete"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
