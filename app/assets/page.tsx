"use client";

export const dynamic = "force-dynamic";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { 
  Plus, 
  Search, 
  Filter, 
  Laptop, 
  Monitor, 
  Smartphone, 
  MousePointer2, 
  Server,
  User,
  Calendar,
  MapPin,
  Pencil,
  Trash2,
  UserPlus,
  Package,
  FileSpreadsheet,
  Building2,
  AlertTriangle,
  Loader2,
  X,
  QrCode,
  Camera,
  Upload,
  Network,
  Printer,
  ArchiveRestore,
  Download,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  CheckSquare,
  Square,
  Eye
} from "lucide-react";
import QRCode from "qrcode";
import { downloadCsv } from "@/lib/google-sheets";
import Link from "next/link";
import Modal from "@/components/Modal";
import AssetForm, { SavedAssetSummary } from "@/components/AssetForm";
import AssignAssetForm from "@/components/AssignAssetForm";
import AssetQRModal from "@/components/AssetQRModal";
import BulkImportModal from "@/components/BulkImportModal";
import AssetDetailDrawer from "@/components/AssetDetailDrawer";
import TablePagination from "@/components/TablePagination";
import { useSettings } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useToast } from "@/context/ToastContext";
import { cn, matchesSisterConcern, isValidAssetSerialNumber } from "@/lib/utils";
import { collection, onSnapshot, query, orderBy, deleteDoc, doc, updateDoc, addDoc, arrayRemove, writeBatch, serverTimestamp } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";

interface Asset {
  id: string;
  name: string;
  serialNumber: string;
  assetTag?: string;
  category: string;
  sisterConcern?: string;
  status: string;
  location: string;
  employeeId: string | null;
  employee?: { name: string; sisterConcern?: string };
  purchaseDate: string;
  warrantyExpiry: string;
  purchaseCost: number;
  vendor: string;
  depreciationLife: number;
  hostName?: string;
  ipAddress?: string;
  macAddress?: string;
  rackPort?: string;
  notes?: string;
}

function AssetListContent() {
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get("search") || "";
  const { formatCurrency, formatDate, settings, activeSisterConcern, setActiveSisterConcern } = useSettings();
  const { user } = useAuth();
  const { tableDensity, setTableDensity } = useTheme();
  const { toast } = useToast();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<"add" | "edit" | "assign" | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [qrAsset, setQrAsset] = useState<Asset | null>(null);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [categoryGroupTab, setCategoryGroupTab] = useState<"all" | "computers" | "network" | "peripherals">("all");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);

  // Power UX states: Detail Drawer, Multi-select, Bulk Actions, Density & Pagination
  const [detailAsset, setDetailAsset] = useState<Asset | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatusTarget, setBulkStatusTarget] = useState("Damaged / Store");
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);
  const [isPrintingBatchQR, setIsPrintingBatchQR] = useState(false);
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    const paramSearch = searchParams.get("search");
    if (paramSearch !== null) {
      setSearchQuery(paramSearch);
    }
  }, [searchParams]);

  // Quick Status / Move to Damaged Store Modal
  const [statusTargetAsset, setStatusTargetAsset] = useState<Asset | null>(null);
  const [nextAssetStatus, setNextAssetStatus] = useState("Damaged / Store");
  const [storeLocation, setStoreLocation] = useState("IT Store Room");
  const [storeNotes, setStoreNotes] = useState("");
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  // In-app delete confirmation modal state
  const [assetToDelete, setAssetToDelete] = useState<Asset | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const defaultCompany =
    settings.sisterConcerns?.find((sc: any) => sc.isDefault)?.name ||
    settings.sisterConcerns?.[0]?.name ||
    settings.companyName ||
    "Mainetti Bangladesh Ltd.";

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoadError(null);
    const q = query(collection(db, "assets"), orderBy("name", "asc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
      setAssets(data);
      setLoadError(null);
      setLoading(false);
    }, (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, "assets");
      } catch {
        // Fallback
      }
      setLoadError(err?.message || "Could not load asset inventory. Check your database or network connection.");
      setLoading(false);
    });

    return () => unsubscribe();
  }, [user, reloadTick]);

  const confirmDelete = async () => {
    if (!assetToDelete) return;
    setIsDeleting(true);
    setDeleteError("");
    try {
      await deleteDoc(doc(db, "assets", assetToDelete.id));
      toast.info("Asset deleted", assetToDelete.name);
      setAssetToDelete(null);
    } catch (err: any) {
      toast.error("Failed to delete asset");
      try {
        handleFirestoreError(err, OperationType.DELETE, `assets/${assetToDelete.id}`);
      } catch {}
      setDeleteError(err?.message || "Failed to delete asset. Please try again.");
    } finally {
      setIsDeleting(false);
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case "Laptop": return <Laptop size={18} />;
      case "Desktop": return <Monitor size={18} />;
      case "Monitor": return <Monitor size={18} />;
      case "Mobile": return <Smartphone size={18} />;
      case "Peripheral": return <MousePointer2 size={18} />;
      case "Server": return <Server size={18} />;
      case "Network Equipment": return <Network size={18} />;
      case "Printer":
      case "Scanner": return <Printer size={18} />;
      default: return <Package size={18} />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "Deployed": return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "Purchased": return "bg-mainetti-50 text-mainetti-800 border-mainetti-200";
      case "In Repair": return "bg-amber-50 text-amber-700 border-amber-200";
      case "Damaged / Store": return "bg-rose-50 text-rose-700 border-rose-200";
      case "Archived": return "bg-gray-100 text-gray-600 border-gray-200";
      default: return "bg-gray-50 text-gray-700 border-gray-200";
    }
  };

  const openQuickStatusModal = (asset: Asset) => {
    setStatusTargetAsset(asset);
    setNextAssetStatus(asset.status === "Damaged / Store" ? "Purchased" : "Damaged / Store");
    setStoreLocation(asset.location || "IT Store Room");
    setStoreNotes(asset.notes || "");
  };

  const confirmQuickStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusTargetAsset) return;
    setIsUpdatingStatus(true);
    try {
      const shouldUnassign =
        nextAssetStatus === "Damaged / Store" ||
        nextAssetStatus === "Archived" ||
        nextAssetStatus === "Purchased";

      if (shouldUnassign && statusTargetAsset.employeeId) {
        try {
          await updateDoc(doc(db, "employees", statusTargetAsset.employeeId), {
            assets: arrayRemove(statusTargetAsset.id),
            updatedAt: serverTimestamp(),
          });
        } catch {}
      }

      await updateDoc(doc(db, "assets", statusTargetAsset.id), {
        status: nextAssetStatus,
        location: storeLocation.trim() || statusTargetAsset.location,
        notes: storeNotes.trim(),
        ...(shouldUnassign ? { employeeId: null, employee: null, assignedEmployeeName: null } : {}),
        updatedAt: serverTimestamp(),
      });

      try {
        await addDoc(collection(db, "asset_history"), {
          assetId: statusTargetAsset.id,
          asset: {
            name: statusTargetAsset.name,
            serialNumber: statusTargetAsset.serialNumber,
          },
          action: `Status updated: ${statusTargetAsset.status} -> ${nextAssetStatus}${storeNotes.trim() ? ` (${storeNotes.trim()})` : ""}`,
          timestamp: serverTimestamp(),
        });
      } catch {}

      toast.success("Asset status updated", `${statusTargetAsset.name} → ${nextAssetStatus}`);
      setStatusTargetAsset(null);
    } catch (err: any) {
      toast.error("Failed to update status");
      try {
        handleFirestoreError(err, OperationType.UPDATE, `assets/${statusTargetAsset.id}`);
      } catch {}
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Company count mapping for filter tabs
  const getCompanyCount = (companyName: string) => {
    if (companyName === "All") return assets.length;
    return assets.filter(a => matchesSisterConcern(a.sisterConcern, companyName, defaultCompany)).length;
  };

  const matchesCategoryTab = (category: string) => {
    const c = (category || "").toLowerCase();
    if (categoryGroupTab === "all") return true;
    if (categoryGroupTab === "computers") {
      return ["laptop", "desktop", "monitor", "mobile", "tablet"].includes(c);
    }
    if (categoryGroupTab === "network") {
      return ["network equipment", "server"].includes(c) || c.includes("switch") || c.includes("cisco") || c.includes("unifi");
    }
    if (categoryGroupTab === "peripherals") {
      return ["printer", "scanner", "peripheral", "other"].includes(c);
    }
    return true;
  };

  const scopedAssets = assets.filter(asset => {
    return matchesSisterConcern(asset.sisterConcern, activeSisterConcern, defaultCompany) && matchesCategoryTab(asset.category);
  });

  const statusCounts = {
    All: scopedAssets.length,
    Deployed: scopedAssets.filter(a => a.status === "Deployed").length,
    Purchased: scopedAssets.filter(a => a.status === "Purchased").length,
    "In Repair": scopedAssets.filter(a => a.status === "In Repair").length,
    "Damaged / Store": scopedAssets.filter(a => a.status === "Damaged / Store").length,
    Archived: scopedAssets.filter(a => a.status === "Archived").length,
  };

  const filteredAssets = scopedAssets.filter(asset => {
    const queryStr = searchQuery.toLowerCase();
    const assetCompany = asset.sisterConcern || defaultCompany;

    const matchesSearch = 
      asset.name?.toLowerCase().includes(queryStr) ||
      asset.serialNumber?.toLowerCase().includes(queryStr) ||
      asset.assetTag?.toLowerCase().includes(queryStr) ||
      asset.employee?.name?.toLowerCase().includes(queryStr) ||
      assetCompany.toLowerCase().includes(queryStr) ||
      asset.location?.toLowerCase().includes(queryStr) ||
      asset.category?.toLowerCase().includes(queryStr) ||
      asset.hostName?.toLowerCase().includes(queryStr) ||
      asset.ipAddress?.toLowerCase().includes(queryStr) ||
      asset.macAddress?.toLowerCase().includes(queryStr) ||
      asset.rackPort?.toLowerCase().includes(queryStr) ||
      asset.notes?.toLowerCase().includes(queryStr);

    const matchesStatus = statusFilter === "All" || asset.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, categoryGroupTab, activeSisterConcern, pageSize]);

  const totalPages = pageSize === 0 ? 1 : Math.max(1, Math.ceil(filteredAssets.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedAssets =
    pageSize === 0
      ? filteredAssets
      : filteredAssets.slice((safeCurrentPage - 1) * pageSize, safeCurrentPage * pageSize);

  const selectedAssets = assets.filter((a) => selectedIds.includes(a.id));
  const allOnPageSelected =
    paginatedAssets.length > 0 && paginatedAssets.every((a) => selectedIds.includes(a.id));

  const toggleSelectAsset = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllOnPage = () => {
    if (allOnPageSelected) {
      const pageIds = new Set(paginatedAssets.map((a) => a.id));
      setSelectedIds((prev) => prev.filter((id) => !pageIds.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...paginatedAssets.map((a) => a.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const handleBulkStatusApply = async () => {
    if (selectedAssets.length === 0) return;
    setIsBulkUpdating(true);
    try {
      const shouldUnassign =
        bulkStatusTarget === "Damaged / Store" ||
        bulkStatusTarget === "Archived" ||
        bulkStatusTarget === "Purchased";

      for (let i = 0; i < selectedAssets.length; i += 400) {
        const chunk = selectedAssets.slice(i, i + 400);
        const batch = writeBatch(db);
        chunk.forEach((asset) => {
          batch.update(doc(db, "assets", asset.id), {
            status: bulkStatusTarget,
            ...(shouldUnassign
              ? { employeeId: null, employee: null, assignedEmployeeName: null }
              : {}),
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }
      toast.success(`Updated ${selectedAssets.length} assets to "${bulkStatusTarget}"`);
      setToastMsg(`Updated ${selectedAssets.length} assets to "${bulkStatusTarget}".`);
      setTimeout(() => setToastMsg(null), 4000);
      setSelectedIds([]);
    } catch (err: any) {
      toast.error(err?.message || "Failed to update selected assets.");
      setToastMsg(err?.message || "Failed to update selected assets.");
      setTimeout(() => setToastMsg(null), 4000);
    } finally {
      setIsBulkUpdating(false);
    }
  };

  const handleBatchPrintQR = async () => {
    if (selectedAssets.length === 0) return;
    setIsPrintingBatchQR(true);
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const cardsHtml = await Promise.all(
        selectedAssets.map(async (asset) => {
          const url = `${origin}/assets/scan?id=${asset.id}`;
          const qrUrl = await QRCode.toDataURL(url, {
            width: 240,
            margin: 1,
            color: { dark: "#851435", light: "#FFFFFF" },
            errorCorrectionLevel: "M",
          });
          const comp = asset.sisterConcern || defaultCompany;
          return `
            <div class="sticker">
              <div class="header">
                <span>${comp}</span>
                <span class="tag">${asset.assetTag || "IT ASSET"}</span>
              </div>
              <div class="content">
                <div class="meta">
                  <div class="name">${asset.name}</div>
                  <div class="sn">${asset.assetTag ? `${asset.assetTag} · ` : ""}S/N: ${asset.serialNumber || "N/A"}</div>
                  <div class="line">Cat: ${asset.category || "-"}</div>
                  <div class="line">Loc: ${asset.location || "-"}</div>
                  ${asset.hostName ? `<div class="line">Host: ${asset.hostName}</div>` : ""}
                  ${asset.ipAddress ? `<div class="line">IP: ${asset.ipAddress}</div>` : ""}
                </div>
                <img class="qr" src="${qrUrl}" alt="QR" />
              </div>
            </div>
          `;
        })
      );

      let iframe = document.getElementById("hidden-batch-qr-iframe") as HTMLIFrameElement;
      if (!iframe) {
        iframe = document.createElement("iframe");
        iframe.id = "hidden-batch-qr-iframe";
        iframe.style.position = "fixed";
        iframe.style.right = "0";
        iframe.style.bottom = "0";
        iframe.style.width = "0";
        iframe.style.height = "0";
        iframe.style.border = "0";
        document.body.appendChild(iframe);
      }

      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <title>Batch Asset QR Stickers (${selectedAssets.length})</title>
            <style>
              * { box-sizing: border-box; margin: 0; padding: 0; }
              body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 8mm; background: #fff; }
              .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 5mm; }
              .sticker { border: 1.5px solid #111827; border-radius: 4px; overflow: hidden; page-break-inside: avoid; }
              .header { background: #851435; color: #fff; padding: 2mm 3mm; font-size: 8pt; font-weight: 800; display: flex; justify-content: space-between; align-items: center; }
              .tag { background: #fff; color: #851435; padding: 1px 4px; border-radius: 2px; font-size: 6.5pt; }
              .content { display: flex; align-items: center; justify-content: space-between; gap: 3mm; padding: 3mm; }
              .meta { flex: 1; min-width: 0; }
              .name { font-size: 9pt; font-weight: 800; color: #111827; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 1.5mm; }
              .sn { font-family: monospace; font-size: 8pt; font-weight: 700; background: #f3f4f6; padding: 1px 4px; border: 1px solid #d1d5db; display: inline-block; margin-bottom: 1.5mm; }
              .line { font-size: 7pt; color: #374151; line-height: 1.35; }
              .qr { width: 22mm; height: 22mm; border: 1px solid #e5e7eb; padding: 1mm; }
              @media print { body { padding: 4mm; } }
            </style>
          </head>
          <body>
            <div class="grid">${cardsHtml.join("")}</div>
            <script>
              window.onload = function() { setTimeout(function() { window.focus(); window.print(); }, 200); };
            </script>
          </body>
        </html>
      `;

      const frameDoc = iframe.contentWindow?.document;
      if (frameDoc) {
        frameDoc.open();
        frameDoc.write(html);
        frameDoc.close();
      }
      setToastMsg(`Prepared ${selectedAssets.length} QR asset labels for printing.`);
      setTimeout(() => setToastMsg(null), 4000);
    } finally {
      setIsPrintingBatchQR(false);
    }
  };

  const exportAssetRows = (list: Asset[], suffix: string) => {
    const headers = [
      "Asset Tag",
      "Asset Name",
      "Serial Number",
      "Category",
      "Sister Concern",
      "Status",
      "Location",
      "Assigned Employee",
      "Host Name",
      "IP Address",
      "MAC Address",
      "Rack / Uplink Port",
      "Vendor",
      "Purchase Cost",
      "Purchase Date",
      "Warranty Expiry",
      "Notes"
    ];
    const rows = list.map((a) => [
      a.assetTag || "",
      a.name || "",
      a.serialNumber || "",
      a.category || "",
      a.sisterConcern || defaultCompany,
      a.status || "",
      a.location || "",
      a.employee?.name || "In Stock / Unassigned",
      a.hostName || "",
      a.ipAddress || "",
      a.macAddress || "",
      a.rackPort || "",
      a.vendor || "",
      Number(a.purchaseCost || 0),
      a.purchaseDate || "",
      a.warrantyExpiry || "",
      a.notes || ""
    ]);
    const brandSlug = (settings.companyName || "Mainetti_IT").replace(/[^a-zA-Z0-9]/g, "_");
    downloadCsv(`${brandSlug}_${suffix}_${new Date().toISOString().split("T")[0]}.csv`, headers, rows);
  };

  const handleExportAssetsCsv = () => {
    exportAssetRows(filteredAssets, "Hardware_Assets");
  };

  return (
    <div className="space-y-6">
      {/* Header Section */}
      <div className="sticky-page-header flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Assets Inventory</h1>
          <p className="font-medium text-xs sm:text-sm mt-1">Manage, sync, and track your hardware resources company-wise.</p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-start sm:justify-end gap-2 shrink-0">
          <Link
            href="/assets/scan"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl font-semibold transition-all backdrop-blur-sm text-xs whitespace-nowrap shrink-0"
            title="Scan QR tag on physical asset using camera or lookup"
          >
            <Camera size={14} />
            <span>Scan Tag</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              setModalType("add");
              setSelectedAsset(null);
              setIsModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl font-bold transition-all shadow-md shadow-black/20 active:scale-95 cursor-pointer text-xs whitespace-nowrap shrink-0"
          >
            <Plus size={15} />
            <span>Add Asset</span>
          </button>
        </div>
      </div>

      {/* Data Import / Export Quick Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 px-4 py-2.5 rounded-2xl border border-gray-200/80 dark:border-slate-800 shadow-2xs">
        <span className="text-xs font-semibold text-gray-500 dark:text-slate-400">
          Spreadsheet &amp; Sync Tools
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportAssetsCsv}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-800 dark:text-slate-100 rounded-xl font-bold hover:bg-gray-100 dark:hover:bg-slate-700 transition-all text-xs whitespace-nowrap cursor-pointer"
            title="Download filtered hardware assets CSV including Asset Tag, IP, MAC, and Rack/Port"
          >
            <Download size={14} className="text-emerald-700 dark:text-emerald-400" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setIsBulkImportOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition-all text-xs whitespace-nowrap cursor-pointer"
            title="Bulk import assets from Excel or CSV spreadsheet"
          >
            <Upload size={14} className="text-mainetti-800 dark:text-rose-400" />
            <span>Bulk Import</span>
          </button>
          <Link
            href="/sheets"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300 rounded-xl font-bold hover:bg-emerald-100 dark:hover:bg-emerald-950/70 transition-all text-xs whitespace-nowrap"
            title="Export or sync assets with Google Sheets"
          >
            <FileSpreadsheet size={14} />
            <span>Google Sheets</span>
          </Link>
        </div>
      </div>

      {/* Sister Concern / Company Filter Pills */}
      <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-gray-200/80 dark:border-slate-800 shadow-xs space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-black uppercase text-gray-400 tracking-wider flex items-center gap-1.5">
            <Building2 size={13} className="text-mainetti-800 dark:text-rose-400" />
            Filter By Sister Concern / Company
          </span>
          <span className="text-xs font-bold text-gray-500 dark:text-slate-400 tabular-nums">
            Showing {filteredAssets.length} of {assets.length} Assets
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
          <button
            onClick={() => setActiveSisterConcern("All")}
            className={cn(
              "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer",
              activeSisterConcern === "All"
                ? "bg-mainetti-800 text-white shadow-sm shadow-mainetti-950/20"
                : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700"
            )}
          >
            <span>All Sister Concerns</span>
            <span className={cn(
              "px-1.5 py-0.5 rounded-md text-[10px] font-black tabular-nums",
              activeSisterConcern === "All" ? "bg-white/20 text-white" : "bg-white dark:bg-slate-900 text-gray-700 dark:text-slate-200"
            )}>
              {assets.length}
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
                    : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700"
                )}
              >
                <span>{sc.name}</span>
                <span className={cn(
                  "px-1.5 py-0.5 rounded-md text-[10px] font-black tabular-nums",
                  isSelected ? "bg-white/20 text-white" : "bg-white dark:bg-slate-900 text-gray-700 dark:text-slate-200"
                )}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Category Group Tabs + Status Filter + Search */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-gray-200/80 dark:border-slate-800 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: "all", label: "All Hardware" },
              { id: "computers", label: "Laptops & Desktops" },
              { id: "network", label: "Network (Cisco / UniFi)" },
              { id: "peripherals", label: "Printers & Peripherals" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryGroupTab(tab.id as any)}
                className={cn(
                  "px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer",
                  categoryGroupTab === tab.id
                    ? "bg-mainetti-800 text-white shadow-sm"
                    : "bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 flex-1 lg:max-w-md bg-gray-50 dark:bg-slate-800/80 px-3.5 py-2.5 rounded-xl border border-gray-200/70 dark:border-slate-700">
            <Search className="text-gray-400 shrink-0" size={18} />
            <input 
              type="text"
              placeholder="Search tag (MBD-...), name, S/N, IP, MAC..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 bg-transparent border-none focus:ring-0 text-xs sm:text-sm font-medium outline-none dark:text-white"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery("")} 
                className="text-xs font-bold text-gray-400 hover:text-gray-600 dark:hover:text-slate-200 px-1 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100 dark:border-slate-800">
          <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 mr-1">
            Status:
          </span>
          {[
            { id: "All", label: "All Statuses", count: statusCounts.All },
            { id: "Deployed", label: "Deployed", count: statusCounts.Deployed },
            { id: "Purchased", label: "In Stock", count: statusCounts.Purchased },
            { id: "In Repair", label: "In Repair", count: statusCounts["In Repair"] },
            { id: "Damaged / Store", label: "Damaged / In Store", count: statusCounts["Damaged / Store"] },
            { id: "Archived", label: "Archived", count: statusCounts.Archived },
          ].map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={cn(
                "px-3 py-1 rounded-xl text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer border",
                statusFilter === st.id
                  ? st.id === "Damaged / Store"
                    ? "bg-rose-700 text-white border-rose-700 shadow-2xs"
                    : "bg-gray-900 dark:bg-slate-700 text-white border-gray-900 dark:border-slate-600 shadow-2xs"
                  : "bg-gray-50 dark:bg-slate-800/70 text-gray-600 dark:text-slate-300 border-gray-200 dark:border-slate-700 hover:bg-gray-100 dark:hover:bg-slate-800"
              )}
            >
              <span>{st.label}</span>
              <span className={cn(
                "px-1.5 py-0.2 rounded text-[10px] font-black tabular-nums",
                statusFilter === st.id ? "bg-white/20 text-white" : "bg-white dark:bg-slate-900 text-gray-700 dark:text-slate-200"
              )}>
                {st.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Quick Move to Damaged Store / Update Status Modal */}
      <Modal
        isOpen={!!statusTargetAsset}
        onClose={() => !isUpdatingStatus && setStatusTargetAsset(null)}
        title={`Update Asset Status — ${statusTargetAsset?.name || ""}`}
      >
        {statusTargetAsset && (
          <form onSubmit={confirmQuickStatus} className="space-y-4">
            <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-2xl text-xs">
              <p className="font-bold text-gray-900">
                {statusTargetAsset.name} ({statusTargetAsset.serialNumber})
              </p>
              <p className="text-gray-500 mt-0.5">
                Current Status: <strong>{statusTargetAsset.status}</strong>
                {statusTargetAsset.employee?.name ? ` • Assigned to ${statusTargetAsset.employee.name}` : ""}
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-black text-gray-500 uppercase tracking-wider mb-1">
                New Asset Status *
              </label>
              <select
                value={nextAssetStatus}
                onChange={(e) => setNextAssetStatus(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold outline-none focus:bg-white focus:ring-2 focus:ring-mainetti-800"
              >
                <option value="Damaged / Store">Damaged / Kept in Store (Dead Stock)</option>
                <option value="In Repair">In Repair / Maintenance</option>
                <option value="Purchased">Good In Stock / Ready to Deploy</option>
                <option value="Archived">Archived / Disposed / Written Off</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-black text-gray-500 uppercase tracking-wider mb-1">
                Store / Shelf Location
              </label>
              <input
                type="text"
                list="store-locations-list"
                value={storeLocation}
                onChange={(e) => setStoreLocation(e.target.value)}
                placeholder="e.g. IT Store Room / Dead-Stock Shelf B2"
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold outline-none focus:bg-white focus:ring-2 focus:ring-mainetti-800"
              />
              <datalist id="store-locations-list">
                {Array.from(new Set(assets.map(a => a.location).filter(Boolean))).map(l => (
                  <option key={l} value={l} />
                ))}
                <option value="IT Store Room - Damaged / Dead Stock" />
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] font-black text-gray-500 uppercase tracking-wider mb-1">
                Fault / Store Reason Note
              </label>
              <textarea
                rows={2}
                value={storeNotes}
                onChange={(e) => setStoreNotes(e.target.value)}
                placeholder="e.g. Damaged after 5 years use (Motherboard dead — kept in store)"
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:bg-white focus:ring-2 focus:ring-mainetti-800"
              />
            </div>

            {statusTargetAsset.employeeId && (nextAssetStatus === "Damaged / Store" || nextAssetStatus === "Archived" || nextAssetStatus === "Purchased") && (
              <p className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                Note: This asset will be automatically unassigned from {statusTargetAsset.employee?.name || "the employee"} and logged in asset history.
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setStatusTargetAsset(null)}
                disabled={isUpdatingStatus}
                className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUpdatingStatus}
                className="px-5 py-2.5 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isUpdatingStatus && <Loader2 size={14} className="animate-spin" />}
                <span>Save Status</span>
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Confirmation Modal (Iframe Safe) */}
      <Modal
        isOpen={!!assetToDelete}
        onClose={() => !isDeleting && setAssetToDelete(null)}
        title="Delete Hardware Asset"
      >
        <div className="space-y-4">
          <div className="p-4 bg-red-50 text-red-800 rounded-2xl flex items-start gap-3 border border-red-100">
            <AlertTriangle className="text-red-600 shrink-0 mt-0.5" size={20} />
            <div className="text-xs space-y-1">
              <p className="font-bold">Are you sure you want to delete this asset?</p>
              <p className="text-red-700">
                You are about to permanently delete <strong>{assetToDelete?.name}</strong> (Serial: {assetToDelete?.serialNumber}) from <strong>{assetToDelete?.sisterConcern || defaultCompany}</strong>.
              </p>
            </div>
          </div>

          {deleteError && (
            <p className="text-xs text-red-600 font-bold">{deleteError}</p>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
            <button
              onClick={() => setAssetToDelete(null)}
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
              <span>{isDeleting ? "Deleting..." : "Yes, Delete Asset"}</span>
            </button>
          </div>
        </div>
      </Modal>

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

      {/* Toast feedback */}
      {toastMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center justify-between gap-3">
          <span>{toastMsg}</span>
          <button type="button" onClick={() => setToastMsg(null)} className="text-emerald-700 hover:text-emerald-950 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Table Toolbar: Density Toggle + Page Size + Multi-Select Bulk Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 px-4 py-3 rounded-2xl border border-gray-100 dark:border-slate-800 shadow-2xs">
        <div className="flex items-center gap-3 flex-wrap">
          {selectedIds.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-mainetti-900 dark:text-rose-300 bg-mainetti-50 dark:bg-rose-950/50 border border-mainetti-200 dark:border-rose-900 px-2.5 py-1 rounded-xl tabular-nums">
                {selectedIds.length} selected
              </span>
              <select
                value={bulkStatusTarget}
                onChange={(e) => setBulkStatusTarget(e.target.value)}
                className="px-2.5 py-1.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-gray-800 dark:text-slate-100 outline-none"
              >
                <option value="Damaged / Store">Move to Damaged / Store</option>
                <option value="In Repair">Set In Repair</option>
                <option value="Purchased">Set Good In Stock</option>
                <option value="Deployed">Set Deployed</option>
                <option value="Archived">Archive Selected</option>
              </select>
              <button
                type="button"
                onClick={handleBulkStatusApply}
                disabled={isBulkUpdating}
                className="px-3 py-1.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {isBulkUpdating ? "Updating..." : "Apply Status"}
              </button>
              <button
                type="button"
                onClick={handleBatchPrintQR}
                disabled={isPrintingBatchQR}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Printer size={13} />
                <span>{isPrintingBatchQR ? "Preparing..." : "Print QR Batch"}</span>
              </button>
              <button
                type="button"
                onClick={() => exportAssetRows(selectedAssets, "Selected_Assets")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 rounded-xl text-xs font-bold cursor-pointer"
              >
                <Download size={13} />
                <span>Export Selected</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-xs font-semibold text-gray-500 hover:text-gray-800 dark:hover:text-slate-200 px-2 cursor-pointer"
              >
                Clear
              </button>
            </div>
          ) : (
            <span className="text-xs font-medium text-gray-500 dark:text-slate-400">
              Click any asset name to inspect network specs, warranty countdown &amp; lifecycle logs.
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
          <div className="hidden md:flex items-center gap-1 p-1 bg-gray-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setTableDensity("comfortable")}
              className={cn(
                "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer",
                tableDensity === "comfortable" ? "bg-white dark:bg-slate-900 text-gray-900 dark:text-white shadow-2xs" : "text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200"
              )}
            >
              Comfortable
            </button>
            <button
              type="button"
              onClick={() => setTableDensity("compact")}
              className={cn(
                "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer",
                tableDensity === "compact" ? "bg-white dark:bg-slate-900 text-gray-900 dark:text-white shadow-2xs" : "text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200"
              )}
            >
              Compact
            </button>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-600 dark:text-slate-300">
            <SlidersHorizontal size={13} className="text-gray-400" />
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="px-2.5 py-1.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold outline-none cursor-pointer"
            >
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={75}>75 / page</option>
              <option value={100}>100 / page</option>
              <option value={0}>All ({filteredAssets.length})</option>
            </select>
          </div>
        </div>
      </div>

      {/* Asset List: Mobile Card View + Desktop Sticky Table */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-16 bg-gray-100 dark:bg-slate-900 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* Mobile Responsive Card View */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {paginatedAssets.map((asset) => {
              const company = asset.sisterConcern || defaultCompany;
              const isSelected = selectedIds.includes(asset.id);
              return (
                <div
                  key={asset.id}
                  className={cn(
                    "bg-white dark:bg-slate-900 border rounded-2xl p-4 space-y-3 shadow-2xs transition-colors",
                    isSelected ? "border-mainetti-600 bg-mainetti-50/20 dark:bg-rose-950/20" : "border-gray-200/80 dark:border-slate-800"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleSelectAsset(asset.id)}
                        className="mt-0.5 text-gray-400 hover:text-mainetti-800 cursor-pointer shrink-0"
                        aria-label="Select asset"
                      >
                        {isSelected ? <CheckSquare size={18} className="text-mainetti-800 dark:text-rose-400" /> : <Square size={18} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailAsset(asset)}
                        className="text-left min-w-0 cursor-pointer"
                      >
                        <p className="font-bold text-gray-900 dark:text-white text-sm truncate hover:text-mainetti-800 dark:hover:text-rose-400">
                          {asset.name}
                        </p>
                        <div className="text-[11px] font-mono font-semibold text-gray-500 dark:text-slate-400 mt-0.5 tabular-nums flex items-center gap-1.5 flex-wrap">
                          {asset.assetTag ? <span className="text-mainetti-800 dark:text-rose-300 font-bold">{asset.assetTag} · </span> : null}
                          {isValidAssetSerialNumber(asset.serialNumber) ? (
                            <span>S/N: {asset.serialNumber} · {asset.category}</span>
                          ) : (
                            <span>{asset.category}</span>
                          )}
                        </div>
                      </button>
                    </div>
                    <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border whitespace-nowrap ${getStatusColor(asset.status)}`}>
                      {asset.status}
                    </span>
                  </div>

                  {(asset.hostName || asset.ipAddress || asset.macAddress || asset.rackPort) && (
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                      {asset.hostName && (
                        <span className="px-2 py-0.5 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 rounded font-semibold">
                          Host: {asset.hostName}
                        </span>
                      )}
                      {asset.ipAddress && (
                        <span className="px-2 py-0.5 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-900 rounded font-semibold">
                          IP: {asset.ipAddress}
                        </span>
                      )}
                      {asset.macAddress && (
                        <span className="px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-900 rounded font-semibold">
                          MAC: {asset.macAddress}
                        </span>
                      )}
                      {asset.rackPort && (
                        <span className="px-2 py-0.5 bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 rounded font-sans font-semibold">
                          {asset.rackPort}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 text-xs text-gray-600 dark:text-slate-400 pt-2 border-t border-gray-100 dark:border-slate-800">
                    <span className="truncate"><strong>Company:</strong> {company}</span>
                    <span className="truncate text-right font-bold text-gray-900 dark:text-white tabular-nums">{formatCurrency(asset.purchaseCost || 0)}</span>
                    <span className="truncate"><strong>User:</strong> {asset.employee?.name || "In Stock"}</span>
                    <span className="truncate text-right"><strong>Loc:</strong> {asset.location}</span>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setDetailAsset(asset)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-mainetti-800 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      <Eye size={14} /> View Details
                    </button>
                    <div className="flex items-center gap-1">
                      <button onClick={() => setQrAsset(asset)} className="p-2 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg cursor-pointer" title="QR Sticker">
                        <QrCode size={16} />
                      </button>
                      <button onClick={() => { setSelectedAsset(asset); setModalType("assign"); setIsModalOpen(true); }} className="p-2 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-lg cursor-pointer" title="Assign">
                        <UserPlus size={16} />
                      </button>
                      <button onClick={() => openQuickStatusModal(asset)} className="p-2 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40 rounded-lg cursor-pointer" title="Update Status">
                        <ArchiveRestore size={16} />
                      </button>
                      <button onClick={() => { setSelectedAsset(asset); setModalType("edit"); setIsModalOpen(true); }} className="p-2 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg cursor-pointer" title="Edit">
                        <Pencil size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table with Sticky Header */}
          <div className="hidden md:block bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-950/95 backdrop-blur-xs border-b border-gray-200/80 dark:border-slate-800">
                  <tr>
                    <th className="pl-5 pr-2 py-3.5 w-10">
                      <button
                        type="button"
                        onClick={toggleSelectAllOnPage}
                        aria-label="Select all assets on page"
                        className="text-gray-400 hover:text-mainetti-800 cursor-pointer flex items-center"
                      >
                        {allOnPageSelected ? (
                          <CheckSquare size={17} className="text-mainetti-800 dark:text-rose-400" />
                        ) : (
                          <Square size={17} />
                        )}
                      </button>
                    </th>
                    <th className="px-4 py-3.5 text-[10px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-widest">Asset Details</th>
                    <th className="px-4 py-3.5 text-[10px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-widest whitespace-nowrap">Serial Number</th>
                    <th className="px-4 py-3.5 text-[10px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-widest">Sister Concern</th>
                    <th className="px-4 py-3.5 text-[10px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-widest">Category</th>
                    <th className="px-4 py-3.5 text-[10px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-widest">Status</th>
                    <th className="px-4 py-3.5 text-[10px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-widest">Assigned To</th>
                    <th className="px-4 py-3.5 text-[10px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-widest">Location</th>
                    <th className="px-4 py-3.5 text-[10px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-widest text-right">Cost</th>
                    <th className="px-5 py-3.5 text-[10px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-widest text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                  {paginatedAssets.map((asset) => {
                    const company = asset.sisterConcern || defaultCompany;
                    const isSelected = selectedIds.includes(asset.id);
                    const cellPad = tableDensity === "compact" ? "py-2.5" : "py-4";
                    return (
                      <tr
                        key={asset.id}
                        className={cn(
                          "transition-colors group",
                          isSelected ? "bg-mainetti-50/40 dark:bg-rose-950/25" : "hover:bg-gray-50/70 dark:hover:bg-slate-800/40"
                        )}
                      >
                        <td className={`pl-5 pr-2 ${cellPad} align-top`}>
                          <button
                            type="button"
                            onClick={() => toggleSelectAsset(asset.id)}
                            aria-label={`Select ${asset.name}`}
                            className="mt-1 text-gray-400 hover:text-mainetti-800 cursor-pointer flex items-center"
                          >
                            {isSelected ? (
                              <CheckSquare size={17} className="text-mainetti-800 dark:text-rose-400" />
                            ) : (
                              <Square size={17} />
                            )}
                          </button>
                        </td>
                        <td className={`px-4 ${cellPad}`}>
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 bg-gray-50 dark:bg-slate-800 rounded-xl flex items-center justify-center text-gray-500 dark:text-slate-400 group-hover:bg-mainetti-50 dark:group-hover:bg-rose-950/50 group-hover:text-mainetti-800 dark:group-hover:text-rose-400 transition-colors border border-gray-100 dark:border-slate-700 shrink-0">
                              {getCategoryIcon(asset.category)}
                            </div>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => setDetailAsset(asset)}
                                className="font-bold text-gray-900 dark:text-white hover:text-mainetti-800 dark:hover:text-rose-400 text-sm text-left cursor-pointer transition-colors"
                              >
                                {asset.name}
                              </button>
                              {asset.assetTag && (
                                <p className="text-[11px] font-mono font-semibold text-gray-500 dark:text-slate-400 mt-0.5 tabular-nums flex items-center gap-1.5 flex-wrap">
                                  <span className="px-1.5 py-0.2 bg-mainetti-50 dark:bg-rose-950/50 text-mainetti-800 dark:text-rose-300 border border-mainetti-200 dark:border-rose-900 rounded text-[10px] font-bold">
                                    {asset.assetTag}
                                  </span>
                                </p>
                              )}
                              {(asset.hostName || asset.ipAddress || asset.macAddress || asset.rackPort) && (
                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                  {asset.hostName && (
                                    <span className="px-1.5 py-0.5 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 rounded text-[10px] font-mono font-bold">
                                      Host: {asset.hostName}
                                    </span>
                                  )}
                                  {asset.ipAddress && (
                                    <span className="px-1.5 py-0.5 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-900 rounded text-[10px] font-mono font-bold tabular-nums">
                                      IP: {asset.ipAddress}
                                    </span>
                                  )}
                                  {asset.macAddress && (
                                    <span className="px-1.5 py-0.5 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-900 rounded text-[10px] font-mono font-bold tabular-nums">
                                      MAC: {asset.macAddress}
                                    </span>
                                  )}
                                  {asset.rackPort && (
                                    <span className="px-1.5 py-0.5 bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 rounded text-[10px] font-semibold">
                                      {asset.rackPort}
                                    </span>
                                  )}
                                </div>
                              )}
                              {asset.notes && tableDensity === "comfortable" && (
                                <p className="text-[10px] text-rose-700 dark:text-rose-400 font-medium mt-1 max-w-[230px] truncate" title={asset.notes}>
                                  {asset.notes}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className={`px-4 ${cellPad} whitespace-nowrap`}>
                          {isValidAssetSerialNumber(asset.serialNumber) ? (
                            <span className="inline-flex items-center px-2 py-1 rounded-lg bg-gray-50 dark:bg-slate-800 border border-gray-200/80 dark:border-slate-700 font-mono text-xs font-bold text-gray-800 dark:text-slate-100 tabular-nums">
                              {asset.serialNumber}
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-gray-400 dark:text-slate-500">—</span>
                          )}
                        </td>
                        <td className={`px-4 ${cellPad}`}>
                          <span className="text-xs font-semibold text-gray-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                            <Building2 size={13} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
                            <span>{company}</span>
                          </span>
                        </td>
                        <td className={`px-4 ${cellPad}`}>
                          <span className="text-xs font-semibold text-gray-700 dark:text-slate-300">{asset.category}</span>
                        </td>
                        <td className={`px-4 ${cellPad}`}>
                          <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider border whitespace-nowrap ${getStatusColor(asset.status)}`}>
                            {asset.status}
                          </span>
                        </td>
                        <td className={`px-4 ${cellPad}`}>
                          <div className="flex flex-col gap-0.5">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 dark:text-slate-300">
                              <User size={13} className={asset.employee?.name ? "text-mainetti-800 dark:text-rose-400 shrink-0" : "text-gray-300 dark:text-slate-600 shrink-0"} />
                              <span className={asset.employee?.name ? "text-gray-900 dark:text-white font-bold" : "text-gray-400 font-medium"}>
                                {asset.employee?.name || "In Stock"}
                              </span>
                            </div>
                            {asset.employee?.name && asset.employee?.sisterConcern && asset.employee.sisterConcern !== company && (
                              <span className="text-[10px] font-bold text-sky-700 dark:text-sky-400 pl-4.5">
                                ({asset.employee.sisterConcern})
                              </span>
                            )}
                          </div>
                        </td>
                        <td className={`px-4 ${cellPad}`}>
                          <div className="flex items-center gap-1.5 text-xs font-medium text-gray-500 dark:text-slate-400">
                            <MapPin size={13} className="text-gray-400 shrink-0" />
                            <span>{asset.location}</span>
                          </div>
                        </td>
                        <td className={`px-4 ${cellPad} text-right`}>
                          <span className="text-xs font-bold text-gray-900 dark:text-white tabular-nums">{formatCurrency(asset.purchaseCost || 0)}</span>
                        </td>
                        <td className={`px-5 ${cellPad} text-right`}>
                          <div className="flex items-center justify-end gap-0.5">
                            <button
                              onClick={() => setDetailAsset(asset)}
                              title="Quick View Asset Details"
                              className="p-1.5 text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 rounded-xl transition-all cursor-pointer"
                            >
                              <Eye size={16} />
                            </button>
                            <button 
                              onClick={() => setQrAsset(asset)}
                              title="Generate QR Code & Print Sticker Tag"
                              className="p-1.5 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-xl transition-all cursor-pointer"
                            >
                              <QrCode size={16} />
                            </button>
                            <button 
                              onClick={() => {
                                setSelectedAsset(asset);
                                setModalType("assign");
                                setIsModalOpen(true);
                              }}
                              title="Assign to Employee"
                              className="p-1.5 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-xl transition-all cursor-pointer"
                            >
                              <UserPlus size={16} />
                            </button>
                            <button 
                              onClick={() => openQuickStatusModal(asset)}
                              title="Move to Damaged Store / Update Status"
                              className="p-1.5 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40 rounded-xl transition-all cursor-pointer"
                            >
                              <ArchiveRestore size={16} />
                            </button>
                            <button 
                              onClick={() => {
                                setSelectedAsset(asset);
                                setModalType("edit");
                                setIsModalOpen(true);
                              }}
                              title="Edit Asset"
                              className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl transition-all cursor-pointer"
                            >
                              <Pencil size={16} />
                            </button>
                            <button 
                              onClick={() => setAssetToDelete(asset)}
                              title="Delete Asset"
                              className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-all cursor-pointer"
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
            {!loading && filteredAssets.length === 0 && (
              <div className="py-20 text-center text-gray-400 font-medium space-y-2">
                <Package size={36} className="mx-auto text-gray-300 dark:text-slate-700" />
                <p className="text-sm font-bold text-gray-600 dark:text-slate-300">No assets found</p>
                <p className="text-xs text-gray-400">
                  {activeSisterConcern !== "All" 
                    ? `There are no assets recorded under "${activeSisterConcern}".`
                    : "Try clearing your search query or add a new asset."}
                </p>
                {activeSisterConcern !== "All" && (
                  <button
                    onClick={() => setActiveSisterConcern("All")}
                    className="mt-2 px-4 py-1.5 bg-mainetti-50 dark:bg-rose-950/40 text-mainetti-800 dark:text-rose-300 rounded-xl text-xs font-bold hover:bg-mainetti-100 transition-colors cursor-pointer"
                  >
                    View All Companies
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Empty state for Mobile when filteredAssets === 0 */}
          {!loading && filteredAssets.length === 0 && (
            <div className="md:hidden py-16 text-center bg-white dark:bg-slate-900 rounded-2xl border border-gray-100 dark:border-slate-800 text-gray-400 font-medium space-y-2">
              <Package size={32} className="mx-auto text-gray-300 dark:text-slate-700" />
              <p className="text-sm font-bold text-gray-600 dark:text-slate-300">No assets found</p>
            </div>
          )}

          {/* Pagination Footer */}
          <TablePagination
            totalItems={filteredAssets.length}
            pageSize={pageSize}
            currentPage={safeCurrentPage}
            onPageChange={setCurrentPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setCurrentPage(1);
            }}
            itemLabel="assets"
          />
        </>
      )}

      {/* Slide-over Asset Detail Drawer */}
      <AssetDetailDrawer
        asset={detailAsset}
        onClose={() => setDetailAsset(null)}
        onOpenQR={(a) => setQrAsset(a)}
        onOpenAssign={(a) => {
          setSelectedAsset(a);
          setModalType("assign");
          setIsModalOpen(true);
        }}
        onOpenStatus={(a) => openQuickStatusModal(a)}
        onOpenEdit={(a) => {
          setSelectedAsset(a);
          setModalType("edit");
          setIsModalOpen(true);
        }}
      />

      {/* Modal for Add/Edit/Assign */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        maxWidth="2xl"
        title={
          modalType === "add"
            ? "Add New Hardware Asset"
            : modalType === "edit"
            ? `Edit Asset — ${selectedAsset?.name || ""}`
            : modalType === "assign"
            ? `Assign Asset — ${selectedAsset?.name || ""}`
            : ""
        }
        subtitle={
          modalType === "add"
            ? "Register hardware identity, procurement cost, warranty & optional network specs"
            : modalType === "edit"
            ? "Update hardware details, warranty dates, or infrastructure attributes"
            : modalType === "assign"
            ? "Allocate hardware to an employee or return it to stock"
            : undefined
        }
      >
        {modalType === "add" && (
          <AssetForm 
            initialData={{
              sisterConcern: activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany
            }}
            onSuccess={(saved?: SavedAssetSummary) => {
              setIsModalOpen(false);
              if (saved) {
                setSearchQuery("");
                setStatusFilter("All");
                setCategoryGroupTab("all");
                setCurrentPage(1);
                if (activeSisterConcern !== "All" && !matchesSisterConcern(saved.sisterConcern, activeSisterConcern, defaultCompany)) {
                  setActiveSisterConcern("All");
                }
                toast.success("Asset added", `${saved.name} (${saved.sisterConcern})`);
              }
            }}
            onCancel={() => setIsModalOpen(false)}
          />
        )}
        {modalType === "edit" && selectedAsset && (
          <AssetForm 
            assetId={selectedAsset.id}
            initialData={selectedAsset}
            onSuccess={(saved?: SavedAssetSummary) => {
              setIsModalOpen(false);
              if (saved) {
                toast.success("Asset updated", `${saved.name} (${saved.sisterConcern})`);
              }
            }}
            onCancel={() => setIsModalOpen(false)}
          />
        )}
        {modalType === "assign" && selectedAsset && (
          <AssignAssetForm 
            assetId={selectedAsset.id}
            onSuccess={() => setIsModalOpen(false)}
            onCancel={() => setIsModalOpen(false)}
          />
        )}
      </Modal>

      {/* Asset QR Code & Physical Label Sticker Modal */}
      <AssetQRModal
        isOpen={!!qrAsset}
        onClose={() => setQrAsset(null)}
        asset={qrAsset}
      />

      {/* Bulk Import CSV / Excel Modal */}
      <BulkImportModal
        isOpen={isBulkImportOpen}
        onClose={() => setIsBulkImportOpen(false)}
        defaultType="assets"
      />
    </div>
  );
}

export default function AssetList() {
  return (
    <Suspense fallback={
      <div className="py-20 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-mainetti-800" />
      </div>
    }>
      <AssetListContent />
    </Suspense>
  );
}
