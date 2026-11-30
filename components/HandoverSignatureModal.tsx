"use client";

import { useState, useRef, useEffect } from "react";
import { 
  PenTool, 
  Eraser, 
  Printer, 
  CheckCircle2, 
  X, 
  Loader2, 
  FileCheck2,
  ShieldCheck,
  AlertCircle
} from "lucide-react";
import { collection, addDoc, updateDoc, doc, serverTimestamp } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import DocumentPreviewModal from "@/components/DocumentPreviewModal";
import { generateHandoverSlipPdf } from "@/lib/pdf-generator";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { cn } from "@/lib/utils";

interface Asset {
  id: string;
  name: string;
  serialNumber: string;
  assetTag?: string;
  category: string;
  status: string;
  location: string;
}

interface License {
  id: string;
  name: string;
  licenseKey?: string;
  expiryDate?: string;
}

interface Employee {
  id: string;
  employeeId?: string;
  name: string;
  email: string;
  designation?: string;
  department: string;
  sisterConcern?: string;
}

interface AssignedAccessory {
  accessoryId: string;
  name: string;
  sku?: string;
  category?: string;
  quantity: number;
  notes?: string;
}

interface HandoverSignatureModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee: Employee;
  assignedDevices: Asset[];
  assignedLicenses: License[];
  assignedAccessories?: AssignedAccessory[];
  onSignedSuccess?: (signatureDataUrl: string) => void;
}

export default function HandoverSignatureModal({
  isOpen,
  onClose,
  employee,
  assignedDevices,
  assignedLicenses,
  assignedAccessories = [],
  onSignedSuccess
}: HandoverSignatureModalProps) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [isDrawing, setIsDrawing] = useState(false);
  const [hasSignature, setHasSignature] = useState(false);
  const [acknowledgerNotes, setAcknowledgerNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedSlipId, setSavedSlipId] = useState<string | null>(null);
  const [savedSignatureUrl, setSavedSignatureUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);

  const defaultCompany = settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";
  const employeeCompany = employee?.sisterConcern || defaultCompany;

  useEffect(() => {
    if (!isOpen) return;
    setHasSignature(false);
    setSavedSlipId(null);
    setSavedSignatureUrl(null);
    setError(null);
    setAcknowledgerNotes("");

    // Initialize crisp canvas context
    const timer = setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "#111827";
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    }, 50);

    return () => clearTimeout(timer);
  }, [isOpen]);

  if (!isOpen) return null;

  const getCoordinates = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    if ("touches" in e && e.touches.length > 0) {
      return {
        x: (e.touches[0].clientX - rect.left) * scaleX,
        y: (e.touches[0].clientY - rect.top) * scaleY
      };
    }
    const mouseEvent = e as React.MouseEvent;
    return {
      x: (mouseEvent.clientX - rect.left) * scaleX,
      y: (mouseEvent.clientY - rect.top) * scaleY
    };
  };

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    if ("touches" in e) {
      e.preventDefault();
    }
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const { x, y } = getCoordinates(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
    setHasSignature(true);
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return;
    if ("touches" in e) {
      e.preventDefault();
    }
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const { x, y } = getCoordinates(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    if (!isDrawing) return;
    const ctx = canvasRef.current?.getContext("2d");
    ctx?.closePath();
    setIsDrawing(false);
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
    setSavedSlipId(null);
    setSavedSignatureUrl(null);
  };

  const escapeHtml = (val: unknown) =>
    String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const safeFileSlug = (employee.name || "employee")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  const generatePrintableHtml = (sigDataUrl: string | null, slipIdOverride?: string | null) => {
    const activeSlipId = slipIdOverride ?? savedSlipId;
    const itemsRows = assignedDevices.map((d, index) => `
      <tr>
        <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">${index + 1}</td>
        <td style="padding: 8px; border: 1px solid #ddd;"><strong>${escapeHtml(d.name)}</strong>${d.assetTag ? `<div style="font-size:10px;color:#851435;font-family:monospace;">Tag: ${escapeHtml(d.assetTag)}</div>` : ""}</td>
        <td style="padding: 8px; border: 1px solid #ddd; font-family: monospace;">${escapeHtml(d.serialNumber || "N/A")}</td>
        <td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(d.category)}</td>
        <td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(d.status)}</td>
        <td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(d.location || "Office")}</td>
      </tr>
    `).join("");

    const softwareRows = assignedLicenses.map((lic, index) => `
      <tr>
        <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">${index + 1}</td>
        <td style="padding: 8px; border: 1px solid #ddd;"><strong>${escapeHtml(lic.name)}</strong></td>
        <td style="padding: 8px; border: 1px solid #ddd; font-family: monospace;">${escapeHtml(lic.licenseKey || "Standard Assigned")}</td>
        <td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(lic.expiryDate || "Perpetual / Annual")}</td>
        <td style="padding: 8px; border: 1px solid #ddd;">Active Licensed Seat</td>
      </tr>
    `).join("");

    const accessoryRows = assignedAccessories.map((acc, index) => `
      <tr>
        <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">${index + 1}</td>
        <td style="padding: 8px; border: 1px solid #ddd;"><strong>${escapeHtml(acc.name)}</strong></td>
        <td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(acc.category || "End-User Peripherals")}</td>
        <td style="padding: 8px; border: 1px solid #ddd; font-family: monospace;">${escapeHtml(acc.sku || "-")}</td>
        <td style="padding: 8px; border: 1px solid #ddd; text-align: center; font-weight: bold;">${acc.quantity}</td>
        <td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(acc.notes || "Issued")}</td>
      </tr>
    `).join("");

    const totalAccessoryUnits = assignedAccessories.reduce((sum, a) => sum + (Number(a.quantity) || 0), 0);

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Equipment Handover Form - ${escapeHtml(employee.name)}</title>
          <style>
            @page { size: A4 portrait; margin: 12mm; }
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; padding: 24px; color: #111; background: #fff; margin: 0; }
            .header { text-align: center; border-bottom: 2px solid #851435; padding-bottom: 12px; margin-bottom: 20px; }
            .title { font-size: 20px; font-weight: 900; color: #851435; text-transform: uppercase; margin: 0; }
            .subtitle { font-size: 13px; color: #555; margin-top: 4px; font-weight: bold; }
            .emp-card { background: #f9f9f9; border: 1px solid #e5e5e5; border-radius: 8px; padding: 15px; margin-bottom: 20px; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; font-size: 13px; }
            table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 12px; }
            th { background: #851435; color: white; padding: 10px; border: 1px solid #851435; text-align: left; }
            .terms { margin-top: 22px; font-size: 11px; color: #555; line-height: 1.5; background: #fcfcfc; padding: 10px; border: 1px solid #eee; border-radius: 6px; }
            .signatures { margin-top: 35px; display: flex; justify-content: space-between; align-items: flex-end; gap: 30px; }
            .sig-box { width: 240px; text-align: center; font-size: 12px; }
            .sig-img { max-height: 68px; max-width: 210px; display: block; margin: 0 auto 4px auto; }
            .sig-line { border-top: 1px solid #333; padding-top: 6px; font-weight: bold; }
            .stamp { font-size: 10px; color: #059669; font-weight: bold; margin-top: 3px; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1 class="title">${escapeHtml(employeeCompany)}</h1>
            <p class="subtitle">IT ASSET &amp; SOFTWARE HANDOVER ACKNOWLEDGEMENT SLIP</p>
            ${activeSlipId ? `<p style="font-size: 10px; color: #666; margin: 2px 0 0 0;">Digital Slip Ref: ${escapeHtml(activeSlipId)}</p>` : ""}
          </div>

          <div class="emp-card">
            <div><strong>Employee Name:</strong> ${escapeHtml(employee.name)}</div>
            <div><strong>Employee ID:</strong> ${escapeHtml(employee.employeeId || "N/A")}</div>
            <div><strong>Department:</strong> ${escapeHtml(employee.department)}</div>
            <div><strong>Designation:</strong> ${escapeHtml(employee.designation || "Staff")}</div>
            <div><strong>Email Address:</strong> ${escapeHtml(employee.email)}</div>
            <div><strong>Issue Date:</strong> ${escapeHtml(new Date().toLocaleDateString())}</div>
          </div>

          <h3 style="font-size: 14px; margin-bottom: 5px; color: #851435;">Assigned Hardware / Equipment List (${assignedDevices.length} items):</h3>
          <table>
            <thead>
              <tr>
                <th style="width: 40px; text-align: center;">#</th>
                <th>Device / Asset Name</th>
                <th>Serial Number (S/N)</th>
                <th>Category</th>
                <th>Status</th>
                <th>Location</th>
              </tr>
            </thead>
            <tbody>
              ${itemsRows.length > 0 ? itemsRows : '<tr><td colspan="6" style="text-align: center; padding: 15px; color: #888;">No hardware equipment assigned.</td></tr>'}
            </tbody>
          </table>

          ${assignedLicenses.length > 0 ? `
            <h3 style="font-size: 14px; margin-top: 20px; margin-bottom: 5px; color: #851435;">Assigned Software License Seats (${assignedLicenses.length} licenses):</h3>
            <table>
              <thead>
                <tr>
                  <th style="width: 40px; text-align: center;">#</th>
                  <th>Software Application</th>
                  <th>License Key / ID</th>
                  <th>Expiration Date</th>
                  <th>Entitlement</th>
                </tr>
              </thead>
              <tbody>
                ${softwareRows}
              </tbody>
            </table>
          ` : ""}

          ${assignedAccessories.length > 0 ? `
            <h3 style="font-size: 14px; margin-top: 20px; margin-bottom: 5px; color: #851435;">Issued Accessories &amp; Peripherals (${totalAccessoryUnits} unit${totalAccessoryUnits === 1 ? "" : "s"}):</h3>
            <table>
              <thead>
                <tr>
                  <th style="width: 40px; text-align: center;">#</th>
                  <th>Accessory / Peripheral Item</th>
                  <th>Category</th>
                  <th>SKU / Code</th>
                  <th style="width: 55px; text-align: center;">Qty</th>
                  <th>Remarks</th>
                </tr>
              </thead>
              <tbody>
                ${accessoryRows}
              </tbody>
            </table>
          ` : ""}

          <div class="terms">
            <p style="margin: 0;"><strong>Declaration:</strong> I acknowledge receipt of the company property and software credentials listed above in good working condition. I agree to use this equipment solely for company duties and return it immediately upon separation or transfer.</p>
            ${acknowledgerNotes ? `<p style="margin: 6px 0 0 0;"><strong>Notes:</strong> ${escapeHtml(acknowledgerNotes)}</p>` : ""}
          </div>

          <div class="signatures">
            <div class="sig-box">
              ${sigDataUrl ? `<img src="${sigDataUrl}" alt="Employee Digital Signature" class="sig-img" />` : `<div style="height: 65px;"></div>`}
              <div class="sig-line">
                <p style="margin: 0; font-weight: bold; font-size: 13px;">${escapeHtml(employee.name)}</p>
                Employee Signature &amp; Date
              </div>
              ${sigDataUrl ? `<div class="stamp">&#10003; Digitally Signed (${escapeHtml(new Date().toLocaleString())})</div>` : ""}
            </div>
            <div class="sig-box">
              <div style="height: 65px;"></div>
              <div class="sig-line">
                <p style="margin: 0; font-weight: bold; font-size: 13px;">${escapeHtml(user?.displayName || "IT Engineer")}</p>
                IT Department Custodian
              </div>
            </div>
          </div>
        </body>
      </html>
    `;
  };

  const handleSaveAndPrint = async () => {
    if (!hasSignature) {
      setError("Please draw the employee signature on the pad before saving.");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const canvas = canvasRef.current;
      const sigDataUrl = canvas ? canvas.toDataURL("image/png") : "";

      const slipPayload = {
        employeeId: employee.id,
        employeeCode: employee.employeeId || "N/A",
        employeeName: employee.name,
        employeeEmail: employee.email,
        department: employee.department,
        sisterConcern: employeeCompany,
        assetsCount: assignedDevices.length,
        licensesCount: assignedLicenses.length,
        accessoriesCount: assignedAccessories.reduce((sum, a) => sum + (Number(a.quantity) || 0), 0),
        assetIds: assignedDevices.map(d => d.id),
        assetSummary: assignedDevices.map(d => `${d.name} (${d.serialNumber})`),
        licenseIds: assignedLicenses.map(l => l.id),
        licenseSummary: assignedLicenses.map(l => l.name),
        accessorySummary: assignedAccessories.map(a => `${a.name} x${a.quantity}`),
        signatureDataUrl: sigDataUrl,
        signerName: employee.name,
        notes: acknowledgerNotes.trim(),
        custodianName: user?.displayName || user?.email || "IT Admin",
        signedAt: serverTimestamp(),
      };

      const docRef = await addDoc(collection(db, "handover_slips"), slipPayload);

      // Update employee record with latest signed timestamp
      try {
        await updateDoc(doc(db, "employees", employee.id), {
          lastHandoverSignedAt: serverTimestamp(),
          lastHandoverSlipId: docRef.id,
          updatedAt: serverTimestamp()
        });
      } catch {
        // Non-fatal if employee update fails
      }

      setSavedSlipId(docRef.id);
      setSavedSignatureUrl(sigDataUrl);
      if (onSignedSuccess) onSignedSuccess(sigDataUrl);

      // Open interactive preview with embedded digital signature for print or download
      setPreviewHtml(generatePrintableHtml(sigDataUrl, docRef.id));
    } catch (err: any) {
      try {
        handleFirestoreError(err, OperationType.CREATE, "handover_slips");
      } catch {}
      setError(err?.message || "Failed to save digital handover signature.");
    } finally {
      setSaving(false);
    }
  };

  const handleBlankPrint = () => {
    setPreviewHtml(generatePrintableHtml(savedSignatureUrl));
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-gray-100 space-y-5 max-h-[92vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-mainetti-50 text-mainetti-800 flex items-center justify-center">
              <PenTool size={20} />
            </div>
            <div>
              <h3 className="text-base font-black text-gray-900">Digital Handover Signature Pad</h3>
              <p className="text-xs text-gray-500 font-medium">
                {employee.name} • {assignedDevices.length} Hardware, {assignedLicenses.length} Software,{" "}
                {assignedAccessories.reduce((s, a) => s + (Number(a.quantity) || 0), 0)} Accessories
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-700 rounded-xl hover:bg-gray-100 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="p-3 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs font-bold flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {savedSlipId && (
          <div className="p-3.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-2xl text-xs font-bold flex items-center gap-2">
            <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
            <span>Digital handover slip signed & archived (Ref: {savedSlipId})!</span>
          </div>
        )}

        {/* Acknowledgment Declaration Summary */}
        <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-2xl text-xs text-gray-700 space-y-1">
          <p className="font-bold text-gray-900 flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-mainetti-800" />
            Handover Declaration ({employeeCompany})
          </p>
          <p className="text-[11px] leading-relaxed text-gray-600">
            By signing below, <strong>{employee.name}</strong> acknowledges receipt of {assignedDevices.length} hardware item(s),{" "}
            {assignedAccessories.reduce((s, a) => s + (Number(a.quantity) || 0), 0)} accessory unit(s), and{" "}
            {assignedLicenses.length} software seat(s) in good working condition.
          </p>
        </div>

        {/* Canvas Pad */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-gray-800">
              Sign inside the box below (Mouse / Touch):
            </label>
            <button
              type="button"
              onClick={clearSignature}
              className="flex items-center gap-1 text-xs font-bold text-gray-500 hover:text-red-600 transition-colors cursor-pointer"
            >
              <Eraser size={13} />
              <span>Clear Pad</span>
            </button>
          </div>

          <div className="relative border-2 border-dashed border-gray-300 hover:border-mainetti-400 rounded-2xl overflow-hidden bg-white shadow-inner">
            <canvas
              ref={canvasRef}
              width={520}
              height={180}
              onMouseDown={startDrawing}
              onMouseMove={draw}
              onMouseUp={stopDrawing}
              onMouseLeave={stopDrawing}
              onTouchStart={startDrawing}
              onTouchMove={draw}
              onTouchEnd={stopDrawing}
              className="w-full h-[180px] touch-none cursor-crosshair block"
            />
            {!hasSignature && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <span className="text-xs font-bold text-gray-300 uppercase tracking-widest">
                  Draw Employee Signature Here
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Optional Notes */}
        <div>
          <label className="text-xs font-bold text-gray-700 block mb-1">
            Handover Remarks / Condition Note (Optional)
          </label>
          <input
            type="text"
            value={acknowledgerNotes}
            onChange={(e) => setAcknowledgerNotes(e.target.value)}
            placeholder="e.g. Charger, bag, and wireless mouse included..."
            className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:bg-white focus:ring-2 focus:ring-mainetti-800"
          />
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-gray-100">
          <button
            type="button"
            onClick={handleBlankPrint}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            <Printer size={14} />
            <span>Print Blank Copy</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleSaveAndPrint}
              disabled={saving || !hasSignature}
              className={cn(
                "flex items-center gap-2 px-5 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-mainetti-950/20 disabled:opacity-50 cursor-pointer"
              )}
            >
              {saving ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <FileCheck2 size={15} />
              )}
              <span>{saving ? "Saving & Printing..." : "Save Signature & Print"}</span>
            </button>
          </div>
        </div>
      </div>

      <DocumentPreviewModal
        isOpen={!!previewHtml}
        onClose={() => setPreviewHtml(null)}
        title={`Signed Handover Slip — ${employee.name}`}
        subtitle={`${assignedDevices.length} Hardware • ${assignedAccessories.reduce((s, a) => s + (Number(a.quantity) || 0), 0)} Accessories • ${assignedLicenses.length} Software Seat(s)`}
        htmlContent={previewHtml || ""}
        downloadFileName={`handover-slip-${safeFileSlug}.html`}
        pdfFileName={`handover-slip-${safeFileSlug}.pdf`}
        onGeneratePdf={() =>
          generateHandoverSlipPdf({
            companyName: employeeCompany,
            employee,
            assignedDevices,
            assignedLicenses,
            assignedAccessories,
            custodianName: user?.displayName || "IT Engineer",
            slipId: savedSlipId,
            notes: acknowledgerNotes.trim(),
            signatureDataUrl: savedSignatureUrl,
          })
        }
      />
    </div>
  );
}
