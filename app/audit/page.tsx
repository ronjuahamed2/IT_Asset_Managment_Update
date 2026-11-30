"use client";

import { useState, useEffect, useRef } from "react";
import { 
  CheckCircle2, 
  AlertTriangle, 
  Camera, 
  Search, 
  Package, 
  Building2, 
  User, 
  MapPin, 
  Printer, 
  RotateCcw, 
  Loader2, 
  Calendar, 
  ShieldCheck, 
  FileText,
  Clock,
  ArrowRight,
  Filter,
  Check,
  X
} from "lucide-react";
import { 
  collection, 
  onSnapshot, 
  query, 
  orderBy, 
  doc, 
  updateDoc, 
  addDoc, 
  serverTimestamp, 
  Timestamp 
} from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { cn, matchesSisterConcern } from "@/lib/utils";
import { printHtmlDocument } from "@/lib/print-helper";
import { Html5QrcodeScanner } from "html5-qrcode";
import TablePagination, { usePagination } from "@/components/TablePagination";

interface Asset {
  id: string;
  name: string;
  serialNumber: string;
  category: string;
  sisterConcern?: string;
  status: string;
  location: string;
  employeeId?: string | null;
  employee?: { name: string; department?: string };
  lastAuditedAt?: any;
  auditedBy?: string;
  auditCondition?: string;
  purchaseCost?: number;
}

export default function PhysicalAuditPage() {
  const { user } = useAuth();
  const { settings, formatCurrency, formatDate, activeSisterConcern, setActiveSisterConcern } = useSettings();
  
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const [scannedAsset, setScannedAsset] = useState<Asset | null>(null);
  const [auditCondition, setAuditCondition] = useState<string>("Good / Operational");
  const [auditNotes, setAuditNotes] = useState("");
  const [auditLocation, setAuditLocation] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationSuccess, setVerificationSuccess] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  
  // Camera scanner state
  const [isCameraActive, setIsCameraActive] = useState(false);
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);
  
  // Filter tab: "scan" | "pending" | "verified"
  const [activeTab, setActiveTab] = useState<"scan" | "pending" | "verified">("scan");

  const defaultCompany = settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";

  // Subscribe to all assets in real-time
  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    const q = query(collection(db, "assets"), orderBy("name", "asc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Asset));
      setAssets(data);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [user]);

  // Handle camera scanner initialization
  useEffect(() => {
    if (isCameraActive) {
      const scanner = new Html5QrcodeScanner(
        "audit-qr-reader",
        { fps: 10, qrbox: { width: 250, height: 250 } },
        false
      );

      scanner.render(
        (decodedText) => {
          handleScanResult(decodedText);
          scanner.clear();
          setIsCameraActive(false);
        },
        () => {
          // ignore frame scan errors
        }
      );

      scannerRef.current = scanner;

      return () => {
        try {
          scanner.clear();
        } catch {}
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCameraActive]);

  // Scan handler
  const handleScanResult = (value: string) => {
    const term = value.trim().toLowerCase();
    if (!term) return;
    setScanError(null);

    // Search by exact serial, ID, or partial
    const found = assets.find(a => 
      a.serialNumber.toLowerCase() === term ||
      a.id.toLowerCase() === term ||
      a.name.toLowerCase().includes(term)
    );

    if (found) {
      setScannedAsset(found);
      setAuditLocation(found.location || "");
      setAuditCondition("Good / Operational");
      setAuditNotes("");
      setVerificationSuccess(null);
      setScanError(null);
    } else {
      setScanError(`No asset found matching serial or code: "${value}"`);
    }
  };

  const handleManualSearch = (e: React.FormEvent) => {
    e.preventDefault();
    handleScanResult(searchInput);
  };

  // Check if audited in the last 30 days
  const isAuditedRecent = (asset: Asset) => {
    if (!asset.lastAuditedAt) return false;
    let auditDate: Date;
    if (typeof asset.lastAuditedAt?.toDate === "function") {
      auditDate = asset.lastAuditedAt.toDate();
    } else if (typeof asset.lastAuditedAt?.seconds === "number") {
      auditDate = new Date(asset.lastAuditedAt.seconds * 1000);
    } else {
      auditDate = new Date(asset.lastAuditedAt);
    }
    if (isNaN(auditDate.getTime())) return false;
    const daysSince = (Date.now() - auditDate.getTime()) / (1000 * 60 * 60 * 24);
    return daysSince <= 30;
  };

  // Filtered by sister concern
  const companyAssets = assets.filter(a =>
    matchesSisterConcern(a.sisterConcern, activeSisterConcern, defaultCompany)
  );

  const verifiedAssets = companyAssets.filter(a => isAuditedRecent(a));
  const pendingAssets = companyAssets.filter(a => !isAuditedRecent(a));

  const pendingPagination = usePagination(pendingAssets, 25);
  const verifiedPagination = usePagination(verifiedAssets, 25);

  // Perform Physical Audit Verification
  const handleVerifyAsset = async () => {
    if (!scannedAsset || !user) return;
    setIsVerifying(true);

    try {
      const assetRef = doc(db, "assets", scannedAsset.id);
      
      await updateDoc(assetRef, {
        lastAuditedAt: serverTimestamp(),
        auditedBy: user.displayName || user.email || "Audit Inspector",
        auditCondition: auditCondition,
        auditNotes: auditNotes,
        location: auditLocation || scannedAsset.location,
        updatedAt: serverTimestamp()
      });

      // Log in audit trail
      await addDoc(collection(db, "asset_audits"), {
        assetId: scannedAsset.id,
        assetName: scannedAsset.name,
        serialNumber: scannedAsset.serialNumber,
        sisterConcern: scannedAsset.sisterConcern || defaultCompany,
        condition: auditCondition,
        location: auditLocation || scannedAsset.location,
        notes: auditNotes,
        auditedBy: user.displayName || user.email || "Audit Inspector",
        timestamp: serverTimestamp()
      });

      setVerificationSuccess(`Successfully verified ${scannedAsset.name} (${scannedAsset.serialNumber})!`);
      setScannedAsset(null);
      setSearchInput("");
    } catch (err: any) {
      setScanError("Failed to record audit verification: " + (err?.message || "Unknown error"));
    } finally {
      setIsVerifying(false);
    }
  };

  // Print Physical Audit Variance Report (iframe-safe)
  const handlePrintAuditReport = () => {
    const rows = pendingAssets.map((a, i) => `
      <tr>
        <td style="padding: 6px; border: 1px solid #ddd; text-align: center;">${i + 1}</td>
        <td style="padding: 6px; border: 1px solid #ddd;"><strong>${a.name}</strong></td>
        <td style="padding: 6px; border: 1px solid #ddd; font-family: monospace;">${a.serialNumber}</td>
        <td style="padding: 6px; border: 1px solid #ddd;">${a.category}</td>
        <td style="padding: 6px; border: 1px solid #ddd;">${a.location}</td>
        <td style="padding: 6px; border: 1px solid #ddd;">${a.employee?.name || "Unassigned"}</td>
        <td style="padding: 6px; border: 1px solid #ddd; color: #b91c1c; font-weight: bold;">MISSING / UNVERIFIED</td>
      </tr>
    `).join("");

    printHtmlDocument(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Physical IT Asset Audit & Variance Report</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 25px; color: #111; }
            .header { text-align: center; border-bottom: 2px solid #851435; padding-bottom: 10px; margin-bottom: 20px; }
            .title { font-size: 20px; font-weight: 900; color: #851435; margin: 0; }
            .stats { display: flex; justify-content: space-between; background: #f9f9f9; padding: 12px; border: 1px solid #e5e5e5; border-radius: 6px; margin-bottom: 20px; font-size: 13px; }
            table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 10px; }
            th { background: #851435; color: white; padding: 8px; border: 1px solid #851435; text-align: left; }
            .signatures { margin-top: 60px; display: flex; justify-content: space-between; font-size: 12px; font-weight: bold; }
            .sig-line { width: 220px; border-top: 1px solid #333; text-align: center; padding-top: 5px; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1 class="title">${activeSisterConcern !== "All" ? activeSisterConcern : (settings.companyName || "Mainetti IT").toUpperCase()}</h1>
            <p style="margin: 4px 0; font-size: 13px; font-weight: bold;">PHYSICAL ASSET VERIFICATION & VARIANCE AUDIT REPORT</p>
            <p style="margin: 0; font-size: 11px; color: #666;">Generated on: ${new Date().toLocaleString()} by ${user?.displayName || "IT Auditor"}</p>
          </div>

          <div class="stats">
            <div>Total Inventory: <strong>${companyAssets.length}</strong></div>
            <div>Physically Verified: <strong style="color: green;">${verifiedAssets.length}</strong></div>
            <div>Unverified / Discrepancy: <strong style="color: red;">${pendingAssets.length}</strong></div>
            <div>Audit Completion: <strong>${companyAssets.length > 0 ? Math.round((verifiedAssets.length / companyAssets.length) * 100) : 0}%</strong></div>
          </div>

          <h3>Unverified / Variance Assets List (${pendingAssets.length} items):</h3>
          <table>
            <thead>
              <tr>
                <th style="width: 30px; text-align: center;">#</th>
                <th>Asset Name</th>
                <th>Serial Number</th>
                <th>Category</th>
                <th>Expected Location</th>
                <th>Assigned Staff</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${rows.length > 0 ? rows : '<tr><td colspan="7" style="text-align: center; padding: 20px;">All assets have been physically verified! No variances.</td></tr>'}
            </tbody>
          </table>

          <div class="signatures">
            <div class="sig-line">Physical Audit Officer</div>
            <div class="sig-line">Head of IT Infrastructure</div>
            <div class="sig-line">Internal Audit Department</div>
          </div>
        </body>
      </html>
    `);
  };

  const auditCompletionPct = companyAssets.length > 0 
    ? Math.round((verifiedAssets.length / companyAssets.length) * 100) 
    : 0;

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <div className="sticky-page-header flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Physical Asset Audit</h1>
          <p className="font-medium text-xs sm:text-sm mt-1">
            Live floor mode — scan physical QR tags or barcodes to verify assets, record condition, and track missing equipment.
          </p>
        </div>

        <div className="flex items-center justify-start sm:justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePrintAuditReport}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl font-semibold transition-all backdrop-blur-sm text-xs whitespace-nowrap shrink-0 cursor-pointer"
            title="Print physical asset audit variance report"
          >
            <Printer size={14} />
            <span>Audit Variance Report</span>
          </button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-white rounded-3xl border border-gray-100 shadow-xs space-y-1">
          <span className="text-[10px] font-black uppercase tracking-widest text-gray-400">Total Assets Under Audit</span>
          <p className="text-3xl font-black text-gray-900">{companyAssets.length}</p>
          <p className="text-xs text-gray-500 font-medium">Recorded in active company</p>
        </div>

        <div className="p-5 bg-white rounded-3xl border border-gray-100 shadow-xs space-y-1">
          <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600">Verified in Last 30 Days</span>
          <p className="text-3xl font-black text-emerald-600">{verifiedAssets.length}</p>
          <div className="w-full bg-gray-100 rounded-full h-1.5 mt-2">
            <div 
              className="bg-emerald-500 h-1.5 rounded-full transition-all duration-500"
              style={{ width: `${auditCompletionPct}%` }}
            />
          </div>
        </div>

        <div className="p-5 bg-white rounded-3xl border border-gray-100 shadow-xs space-y-1">
          <span className="text-[10px] font-black uppercase tracking-widest text-red-600">Unverified / Overdue</span>
          <p className="text-3xl font-black text-red-600">{pendingAssets.length}</p>
          <p className="text-xs text-red-600/80 font-medium">Pending floor inspection</p>
        </div>

        <div className="p-5 bg-gradient-to-br from-mainetti-800 to-mainetti-950 text-white rounded-3xl shadow-md space-y-1">
          <span className="text-[10px] font-black uppercase tracking-widest text-rose-200">Audit Progress</span>
          <p className="text-3xl font-black">{auditCompletionPct}%</p>
          <p className="text-xs text-rose-100/80 font-medium">
            {verifiedAssets.length} of {companyAssets.length} verified
          </p>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex p-1 bg-gray-100 rounded-2xl max-w-md">
        <button
          onClick={() => setActiveTab("scan")}
          className={cn(
            "flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
            activeTab === "scan" ? "bg-white text-mainetti-800 shadow-sm" : "text-gray-600 hover:text-gray-900"
          )}
        >
          <Camera size={14} />
          <span>Scan & Verify Asset</span>
        </button>
        <button
          onClick={() => setActiveTab("pending")}
          className={cn(
            "flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
            activeTab === "pending" ? "bg-white text-mainetti-800 shadow-sm" : "text-gray-600 hover:text-gray-900"
          )}
        >
          <AlertTriangle size={14} className="text-red-500" />
          <span>Pending Floor Check ({pendingAssets.length})</span>
        </button>
        <button
          onClick={() => setActiveTab("verified")}
          className={cn(
            "flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
            activeTab === "verified" ? "bg-white text-mainetti-800 shadow-sm" : "text-gray-600 hover:text-gray-900"
          )}
        >
          <CheckCircle2 size={14} className="text-emerald-500" />
          <span>Verified ({verifiedAssets.length})</span>
        </button>
      </div>

      {/* Tab 1: Scan & Verify */}
      {activeTab === "scan" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Scanner & Lookup Panel */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-xs space-y-4">
              <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
                <Camera size={18} className="text-mainetti-800" />
                <span>Barcode / QR Tag Input</span>
              </h3>

              {/* Camera Scanner Toggle */}
              <div>
                {isCameraActive ? (
                  <div className="space-y-3">
                    <div id="audit-qr-reader" className="overflow-hidden rounded-2xl border border-gray-200"></div>
                    <button
                      onClick={() => setIsCameraActive(false)}
                      className="w-full py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                    >
                      Close Camera Scanner
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setIsCameraActive(true)}
                    className="w-full py-3 bg-mainetti-50 hover:bg-mainetti-100 text-mainetti-800 border border-mainetti-200 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-2xs"
                  >
                    <Camera size={16} />
                    <span>Open Camera Live Scanner</span>
                  </button>
                )}
              </div>

              <div className="relative flex items-center">
                <div className="flex-grow border-t border-gray-200"></div>
                <span className="flex-shrink mx-4 text-[10px] font-black uppercase tracking-widest text-gray-400">OR USB / Manual Input</span>
                <div className="flex-grow border-t border-gray-200"></div>
              </div>

              {/* Handheld Barcode Scanner Input */}
              <form onSubmit={handleManualSearch} className="space-y-3">
                <div className="relative">
                  <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Scan barcode or type serial number..."
                    autoFocus
                    className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-2xl text-xs font-bold outline-none focus:bg-white focus:ring-2 focus:ring-mainetti-800 font-mono"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!searchInput.trim()}
                  className="w-full py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer shadow-sm"
                >
                  Locate Asset Record
                </button>
              </form>

              {verificationSuccess && (
                <div className="p-3.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-2xl text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
                  <span>{verificationSuccess}</span>
                </div>
              )}

              {scanError && (
                <div className="p-3.5 bg-red-50 text-red-800 border border-red-200 rounded-2xl text-xs font-bold flex items-center gap-2">
                  <AlertTriangle size={16} className="shrink-0 text-red-600" />
                  <span>{scanError}</span>
                </div>
              )}
            </div>
          </div>

          {/* Asset Audit Verification Card */}
          <div className="lg:col-span-7">
            {scannedAsset ? (
              <div className="bg-white p-6 sm:p-7 rounded-3xl border border-gray-200 shadow-md space-y-6 animate-in fade-in">
                {/* Header info */}
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-gray-100">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 bg-mainetti-50 text-mainetti-800 rounded-2xl flex items-center justify-center font-bold">
                      <Package size={24} />
                    </div>
                    <div>
                      <h3 className="text-lg font-black text-gray-900">{scannedAsset.name}</h3>
                      <p className="text-xs font-mono font-bold text-gray-500 mt-0.5">
                        SN: {scannedAsset.serialNumber} • Category: {scannedAsset.category}
                      </p>
                    </div>
                  </div>
                  <button 
                    onClick={() => setScannedAsset(null)}
                    className="p-1.5 text-gray-400 hover:text-gray-700 rounded-xl"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Current Asset Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-gray-50 p-4 rounded-2xl">
                  <div>
                    <span className="text-gray-400 font-medium">Company:</span>
                    <p className="font-bold text-gray-900 mt-0.5">{scannedAsset.sisterConcern || defaultCompany}</p>
                  </div>
                  <div>
                    <span className="text-gray-400 font-medium">Assigned Custodian:</span>
                    <p className="font-bold text-gray-900 mt-0.5">{scannedAsset.employee?.name || "In Stock / Unassigned"}</p>
                  </div>
                  <div>
                    <span className="text-gray-400 font-medium">Recorded Location:</span>
                    <p className="font-bold text-gray-900 mt-0.5">{scannedAsset.location || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-gray-400 font-medium">Last Audited:</span>
                    <p className="font-bold text-gray-900 mt-0.5">
                      {scannedAsset.lastAuditedAt ? formatDate(scannedAsset.lastAuditedAt) : "Never Audited"}
                    </p>
                  </div>
                </div>

                {/* Audit Form: Condition & Notes */}
                <div className="space-y-4">
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1.5">
                      Physical Condition Assessment *
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {[
                        "Good / Operational",
                        "Fair / Normal Wear",
                        "Needs Maintenance",
                        "Damaged / Defective",
                        "Wrong Location",
                        "Flag as Missing"
                      ].map(cond => (
                        <button
                          key={cond}
                          type="button"
                          onClick={() => setAuditCondition(cond)}
                          className={cn(
                            "p-2.5 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer",
                            auditCondition === cond
                              ? "bg-mainetti-800 text-white border-mainetti-800 shadow-xs"
                              : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                          )}
                        >
                          {cond}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">
                      Confirmed Physical Location
                    </label>
                    <input
                      type="text"
                      value={auditLocation}
                      onChange={(e) => setAuditLocation(e.target.value)}
                      placeholder="e.g. Floor 2 IT Room, Executive Office..."
                      className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:bg-white focus:ring-2 focus:ring-mainetti-800"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">
                      Inspector Remarks / Notes
                    </label>
                    <textarea
                      rows={2}
                      value={auditNotes}
                      onChange={(e) => setAuditNotes(e.target.value)}
                      placeholder="e.g. Physical QR sticker verified, screen clean, battery healthy..."
                      className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:bg-white focus:ring-2 focus:ring-mainetti-800"
                    />
                  </div>
                </div>

                {/* Submit Verification Button */}
                <button
                  type="button"
                  onClick={handleVerifyAsset}
                  disabled={isVerifying}
                  className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-bold text-xs uppercase tracking-wider transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isVerifying ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={16} />
                  )}
                  <span>Confirm & Mark as Verified</span>
                </button>
              </div>
            ) : (
              <div className="bg-gray-50/70 border-2 border-dashed border-gray-200 rounded-3xl p-12 text-center space-y-3">
                <div className="w-14 h-14 bg-white rounded-2xl flex items-center justify-center text-gray-300 mx-auto shadow-2xs">
                  <Package size={28} />
                </div>
                <h4 className="text-base font-bold text-gray-700">No Asset Selected</h4>
                <p className="text-xs text-gray-400 max-w-sm mx-auto">
                  Scan an asset tag using the camera, USB barcode scanner, or search by serial number to review and verify equipment.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Pending Floor Check */}
      {activeTab === "pending" && (
        <div className="space-y-4">
        <div className="bg-white border border-gray-100 rounded-3xl overflow-hidden shadow-xs">
          <div className="p-4 bg-red-50/50 border-b border-red-100 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-red-800">
              <AlertTriangle size={16} className="text-red-600" />
              <span>{pendingAssets.length} Assets Pending Physical Audit (Over 30 Days or Never Audited)</span>
            </div>
            <button
              onClick={handlePrintAuditReport}
              className="text-xs font-bold text-mainetti-800 hover:underline flex items-center gap-1"
            >
              <Printer size={13} />
              <span>Print Variance Sheet</span>
            </button>
          </div>

          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-gray-50/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-gray-100 text-gray-400 uppercase font-black text-[10px] tracking-wider sticky top-0 z-10">
                <tr>
                  <th className="px-6 py-4">Asset Details</th>
                  <th className="px-6 py-4">Serial Number</th>
                  <th className="px-6 py-4">Company</th>
                  <th className="px-6 py-4">Location</th>
                  <th className="px-6 py-4">Assigned To</th>
                  <th className="px-6 py-4">Last Audited</th>
                  <th className="px-6 py-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {pendingPagination.paginatedItems.map(asset => (
                  <tr key={asset.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 font-bold text-gray-900">{asset.name}</td>
                    <td className="px-6 py-4 font-mono font-bold text-gray-600">{asset.serialNumber}</td>
                    <td className="px-6 py-4 text-gray-700">{asset.sisterConcern || defaultCompany}</td>
                    <td className="px-6 py-4 text-gray-500">{asset.location}</td>
                    <td className="px-6 py-4 font-medium text-gray-800">{asset.employee?.name || "In Stock"}</td>
                    <td className="px-6 py-4 text-red-600 font-bold">
                      {asset.lastAuditedAt ? formatDate(asset.lastAuditedAt) : "Never"}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => {
                          setScannedAsset(asset);
                          setAuditLocation(asset.location || "");
                          setActiveTab("scan");
                        }}
                        className="px-3 py-1 bg-mainetti-800 text-white rounded-lg text-[11px] font-bold hover:bg-mainetti-900 transition-colors"
                      >
                        Verify Now
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <TablePagination
          totalItems={pendingPagination.totalItems}
          pageSize={pendingPagination.pageSize}
          currentPage={pendingPagination.currentPage}
          onPageChange={pendingPagination.setCurrentPage}
          onPageSizeChange={pendingPagination.setPageSize}
          itemLabel="pending assets"
        />
        </div>
      )}

      {/* Tab 3: Verified Assets */}
      {activeTab === "verified" && (
        <div className="space-y-4">
        <div className="bg-white border border-gray-100 rounded-3xl overflow-hidden shadow-xs">
          <div className="p-4 bg-emerald-50/50 border-b border-emerald-100 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
              <CheckCircle2 size={16} className="text-emerald-600" />
              <span>{verifiedAssets.length} Assets Verified & In Good Standing</span>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-gray-50/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-gray-100 text-gray-400 uppercase font-black text-[10px] tracking-wider sticky top-0 z-10">
                <tr>
                  <th className="px-6 py-4">Asset Details</th>
                  <th className="px-6 py-4">Serial Number</th>
                  <th className="px-6 py-4">Company</th>
                  <th className="px-6 py-4">Condition</th>
                  <th className="px-6 py-4">Audited Date</th>
                  <th className="px-6 py-4">Auditor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {verifiedPagination.paginatedItems.map(asset => (
                  <tr key={asset.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 font-bold text-gray-900">{asset.name}</td>
                    <td className="px-6 py-4 font-mono font-bold text-gray-600">{asset.serialNumber}</td>
                    <td className="px-6 py-4 text-gray-700">{asset.sisterConcern || defaultCompany}</td>
                    <td className="px-6 py-4">
                      <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 font-bold rounded-md">
                        {asset.auditCondition || "Operational"}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-gray-700 font-medium">
                      {formatDate(asset.lastAuditedAt)}
                    </td>
                    <td className="px-6 py-4 text-gray-500 font-medium">
                      {asset.auditedBy || "IT Staff"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <TablePagination
          totalItems={verifiedPagination.totalItems}
          pageSize={verifiedPagination.pageSize}
          currentPage={verifiedPagination.currentPage}
          onPageChange={verifiedPagination.setCurrentPage}
          onPageSizeChange={verifiedPagination.setPageSize}
          itemLabel="verified assets"
        />
        </div>
      )}
    </div>
  );
}
