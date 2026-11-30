"use client";

import { useState, useEffect, useRef } from "react";
import QRCode from "qrcode";
import { 
  Printer, 
  Download, 
  Copy, 
  Check, 
  Building2, 
  ExternalLink, 
  Tag, 
  Smartphone,
  CheckCircle2,
  FileDown,
  User,
  ShieldCheck,
  Phone,
  Mail,
  AlertCircle,
  HelpCircle
} from "lucide-react";
import Modal from "@/components/Modal";
import { useSettings } from "@/context/SettingsContext";
import { collection, getDocs } from "@/lib/data-client";
import { db } from "@/lib/firebase";

interface Asset {
  id: string;
  name: string;
  serialNumber: string;
  assetTag?: string;
  category: string;
  sisterConcern?: string;
  status: string;
  location: string;
  employeeId?: string | null;
  employee?: { name: string; email?: string; department?: string };
  purchaseDate?: string;
  warrantyExpiry?: string;
  purchaseCost?: number;
}

interface AssetQRModalProps {
  isOpen: boolean;
  onClose: () => void;
  asset: Asset | null;
}

export default function AssetQRModal({ isOpen, onClose, asset }: AssetQRModalProps) {
  const { settings, formatDate } = useSettings();
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [printSuccessMessage, setPrintSuccessMessage] = useState<string | null>(null);

  // IT Contact In-Charge Information
  const [itOfficerName, setItOfficerName] = useState("Md. Ronju Ahamed");
  const [itOfficerRole, setItOfficerRole] = useState("Lead IT Administrator");
  const [itOfficerEmail, setItOfficerEmail] = useState("ronjuahamed24@gmail.com");
  const [itOfficerPhone, setItOfficerPhone] = useState("+880 1711-234567");
  const [qrFormat, setQrFormat] = useState<"vcard" | "url">("vcard");
  const [stickerSize, setStickerSize] = useState<"72x38" | "50x30">("72x38");

  const canvasRef = useRef<HTMLCanvasElement>(null);

  const defaultCompany = settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";
  const companyName = asset?.sisterConcern || defaultCompany;

  // Scan URL
  const scanUrl = typeof window !== "undefined" && asset 
    ? `${window.location.origin}/assets/scan?id=${asset.id}` 
    : "";

  // Fetch admin/IT users from Firestore to populate IT In-Charge options
  useEffect(() => {
    async function fetchITUsers() {
      try {
        const usersSnap = await getDocs(collection(db, "users"));
        usersSnap.forEach(d => {
          const uData = d.data();
          const role = (uData.role || "").toLowerCase();
          if (role.includes("admin") || role.includes("it")) {
            if (uData.name) setItOfficerName(uData.name);
            if (uData.email) setItOfficerEmail(uData.email);
            if (uData.phone) setItOfficerPhone(uData.phone);
          }
        });
      } catch (e) {
        // Fallback default
      }
    }
    fetchITUsers();
  }, []);

  // Compute what goes inside the QR code:
  // vCard: Scanning with any phone camera immediately pops up the IT Person's contact card!
  // URL: Scanning opens the mobile IT Support web card.
  const qrContent = qrFormat === "vcard" && asset
    ? `BEGIN:VCARD
VERSION:3.0
FN:${itOfficerName}
ORG:${companyName} (IT Department)
TITLE:${itOfficerRole}
EMAIL:${itOfficerEmail}
TEL:${itOfficerPhone}
NOTE:IT Custodian for Asset: ${asset.name} (S/N: ${asset.serialNumber}). Contact for hardware/software assistance.
URL:${scanUrl}
END:VCARD`
    : scanUrl;

  // 1. Generate QR code data URL
  useEffect(() => {
    if (!asset || !qrContent) return;

    QRCode.toDataURL(qrContent, {
      width: 400,
      margin: 1,
      color: {
        dark: "#851435", // Mainetti primary burgundy
        light: "#FFFFFF"
      },
      errorCorrectionLevel: "H"
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error("QR Code error:", err));
  }, [asset, qrContent]);

  // 2. Draw full physical sticker onto HTML5 canvas with IT contact + asset info + QR code
  useEffect(() => {
    if (!asset || !qrDataUrl) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // High-DPI canvas dimensions (1000px × 540px at ~300 DPI for standard 72mm × 38mm sticker)
    canvas.width = 1000;
    canvas.height = 540;

    // Background
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Outer Border
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

    // Top Header Banner
    ctx.fillStyle = "#851435";
    ctx.fillRect(10, 10, canvas.width - 20, 68);

    // Company Name in Header
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 24px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    ctx.fillText(companyName.toUpperCase(), 30, 48);

    // Header Badge (Show Asset Tag if available)
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(canvas.width - 330, 22, 300, 42);
    ctx.fillStyle = "#851435";
    ctx.font = "900 15px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(asset.assetTag ? `TAG: ${asset.assetTag}` : "IT ASSET TAG • OFFICIAL", canvas.width - 180, 49);
    ctx.textAlign = "left";

    // Asset Name (Large & Bold)
    ctx.fillStyle = "#111827";
    ctx.font = "bold 30px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    const displayName = asset.name.length > 34 ? asset.name.substring(0, 32) + "..." : asset.name;
    ctx.fillText(displayName, 30, 122);

    // Monospace Serial Number & Asset Tag Box
    ctx.fillStyle = "#F3F4F6";
    ctx.fillRect(30, 138, 590, 44);
    ctx.strokeStyle = "#D1D5DB";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(30, 138, 590, 44);

    ctx.fillStyle = "#6B7280";
    ctx.font = "bold 16px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(asset.assetTag ? "TAG / S/N:" : "SERIAL NO (S/N):", 45, 166);

    ctx.fillStyle = "#000000";
    ctx.font = "900 20px 'Courier New', monospace, sans-serif";
    const tagSnText = asset.assetTag
      ? `${asset.assetTag} · ${asset.serialNumber || "N/A"}`
      : (asset.serialNumber || "N/A");
    ctx.fillText(tagSnText.slice(0, 30), 210, 167);

    // Text Information Lines (Manual details)
    const drawMetaRow = (label: string, value: string, y: number, isHighlight = false) => {
      ctx.fillStyle = isHighlight ? "#851435" : "#6B7280";
      ctx.font = isHighlight ? "900 17px -apple-system, BlinkMacSystemFont, sans-serif" : "bold 16px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillText(label, 30, y);

      ctx.fillStyle = isHighlight ? "#851435" : "#111827";
      ctx.font = isHighlight ? "900 18px -apple-system, BlinkMacSystemFont, sans-serif" : "bold 18px -apple-system, BlinkMacSystemFont, sans-serif";
      const truncated = value.length > 36 ? value.substring(0, 34) + "..." : value;
      ctx.fillText(truncated, 205, y);
    };

    // PROMINENT IT PERSONNEL LINE ON STICKER
    drawMetaRow("IT IN-CHARGE:", `${itOfficerName} (${itOfficerRole})`, 216, true);
    drawMetaRow("IT CONTACT:", `${itOfficerEmail} • ${itOfficerPhone}`, 250, true);

    const assignedUser = asset.employee?.name 
      ? `${asset.employee.name}${asset.employee.department ? ` (${asset.employee.department})` : ""}`
      : "In Stock / Unassigned";

    drawMetaRow("USER / STAFF:", assignedUser, 290);
    drawMetaRow("CATEGORY:", asset.category || "Hardware", 326);
    drawMetaRow("LOCATION:", asset.location || "Office Floor", 362);
    drawMetaRow("DATE & STATUS:", `${asset.purchaseDate ? formatDate(asset.purchaseDate) : "Active"} • ${asset.status}`, 398);

    // Right-side Box for QR Code
    const qrBoxX = 645;
    const qrBoxY = 95;
    const qrBoxSize = 325;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);
    ctx.strokeStyle = "#E5E7EB";
    ctx.lineWidth = 2;
    ctx.strokeRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);

    // Load QR Image onto Canvas
    const qrImg = new Image();
    qrImg.onload = () => {
      ctx.drawImage(qrImg, qrBoxX + 15, qrBoxY + 15, qrBoxSize - 30, qrBoxSize - 55);

      // Label below QR code
      ctx.fillStyle = "#851435";
      ctx.font = "900 14px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("SCAN FOR IT PERSONNEL CONTACT", qrBoxX + qrBoxSize / 2, qrBoxY + qrBoxSize - 12);
      ctx.textAlign = "left";
    };
    qrImg.src = qrDataUrl;

    // Bottom Security Strip
    ctx.fillStyle = "#111827";
    ctx.fillRect(10, canvas.height - 44, canvas.width - 20, 34);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 13px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("PROPERTY OF MAINETTI GROUP • DO NOT REMOVE • SCAN QR CODE TO CONTACT IT", canvas.width / 2, canvas.height - 22);
    ctx.textAlign = "left";

  }, [asset, qrDataUrl, companyName, formatDate, itOfficerName, itOfficerRole, itOfficerEmail, itOfficerPhone]);

  if (!asset) return null;

  // Bulletproof Hidden Iframe Print Engine
  const handlePrintSticker = () => {
    setIsPrinting(true);
    setPrintSuccessMessage(null);

    try {
      let iframe = document.getElementById("hidden-print-iframe") as HTMLIFrameElement;
      if (!iframe) {
        iframe = document.createElement("iframe");
        iframe.id = "hidden-print-iframe";
        iframe.style.position = "fixed";
        iframe.style.right = "0";
        iframe.style.bottom = "0";
        iframe.style.width = "0";
        iframe.style.height = "0";
        iframe.style.border = "0";
        document.body.appendChild(iframe);
      }

      const assignedUser = asset.employee?.name 
        ? `${asset.employee.name}${asset.employee.department ? ` (${asset.employee.department})` : ""}`
        : "In Stock / Unassigned";

      const isCompact = stickerSize === "50x30";
      const pageW = isCompact ? "50mm" : "72mm";
      const pageH = isCompact ? "30mm" : "38mm";
      const printHtml = `
        <!DOCTYPE html>
        <html>
          <head>
            <title>Asset Tag - ${asset.assetTag || asset.serialNumber}</title>
            <style>
              @page {
                size: ${pageW} ${pageH};
                margin: 0;
              }
              * {
                box-sizing: border-box;
                margin: 0;
                padding: 0;
              }
              body {
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
                background: #ffffff;
                color: #000000;
                width: ${pageW};
                height: ${pageH};
                padding: ${isCompact ? "0.8mm" : "1.2mm"};
                overflow: hidden;
              }
              .sticker {
                width: 100%;
                height: 100%;
                border: 1.2px solid #000000;
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                background: #ffffff;
              }
              .header {
                background: #851435;
                color: #ffffff;
                padding: ${isCompact ? "0.6mm 1.2mm" : "1mm 2mm"};
                display: flex;
                align-items: center;
                justify-content: space-between;
              }
              .company {
                font-size: ${isCompact ? "5.2pt" : "6.8pt"};
                font-weight: 900;
                text-transform: uppercase;
                letter-spacing: 0.3px;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                max-width: ${isCompact ? "30mm" : "44mm"};
              }
              .badge {
                font-size: ${isCompact ? "4pt" : "4.8pt"};
                font-weight: 900;
                background: #ffffff;
                color: #851435;
                padding: 1px 3px;
                border-radius: 2px;
              }
              .body-content {
                display: flex;
                flex: 1;
                padding: ${isCompact ? "0.8mm 1.2mm" : "1.2mm 2mm"};
                gap: ${isCompact ? "1.2mm" : "2mm"};
                align-items: center;
              }
              .info-col {
                flex: 1;
                min-width: 0;
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                height: 100%;
              }
              .asset-name {
                font-size: ${isCompact ? "5.8pt" : "7.2pt"};
                font-weight: 800;
                color: #000000;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
              }
              .sn-box {
                background: #f0f0f0;
                border: 0.8px solid #999999;
                padding: 0.5px 2px;
                margin: 0.4mm 0;
                font-size: ${isCompact ? "4.8pt" : "6pt"};
                font-family: monospace;
                font-weight: 800;
              }
              .it-highlight {
                font-size: ${isCompact ? "4.4pt" : "5.4pt"};
                font-weight: 900;
                color: #851435;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                line-height: 1.15;
              }
              .meta-line {
                font-size: ${isCompact ? "4.1pt" : "5pt"};
                color: #333333;
                line-height: 1.15;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
              }
              .qr-col {
                width: ${isCompact ? "16mm" : "22mm"};
                height: ${isCompact ? "16mm" : "22mm"};
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                border: 0.8px solid #cccccc;
                padding: 1px;
                background: #ffffff;
                flex-shrink: 0;
              }
              .qr-col img {
                width: ${isCompact ? "13.2mm" : "18.5mm"};
                height: ${isCompact ? "13.2mm" : "18.5mm"};
                object-fit: contain;
              }
              .qr-text {
                font-size: ${isCompact ? "2.8pt" : "3.5pt"};
                font-weight: 900;
                color: #851435;
                text-align: center;
              }
              .footer {
                background: #000000;
                color: #ffffff;
                font-size: ${isCompact ? "3.5pt" : "4.2pt"};
                font-weight: 700;
                text-align: center;
                padding: 0.8px 0;
                text-transform: uppercase;
              }
            </style>
          </head>
          <body>
            <div class="sticker">
              <div class="header">
                <div class="company">${companyName}</div>
                <div class="badge">${asset.assetTag || "IT ASSET TAG"}</div>
              </div>
              <div class="body-content">
                <div class="info-col">
                  <div class="asset-name">${asset.name}</div>
                  <div class="sn-box">${
                    asset.assetTag && asset.serialNumber
                      ? `${asset.assetTag} • S/N: ${asset.serialNumber}`
                      : asset.serialNumber
                      ? `S/N: ${asset.serialNumber}`
                      : asset.assetTag
                      ? `TAG: ${asset.assetTag}`
                      : `ID: ${asset.id.slice(0, 8).toUpperCase()}`
                  }</div>
                  <div class="it-highlight">IT In-Charge: ${itOfficerName}</div>
                  ${!isCompact ? `<div class="meta-line">IT Email: <strong>${itOfficerEmail}</strong></div>` : ""}
                  <div class="meta-line">User: <strong>${assignedUser}</strong></div>
                  <div class="meta-line">Location: <strong>${asset.location || "Office"}</strong></div>
                </div>
                <div class="qr-col">
                  <img src="${qrDataUrl}" alt="QR Code" />
                  <div class="qr-text">SCAN FOR IT CONTACT</div>
                </div>
              </div>
              <div class="footer">
                PROPERTY OF MAINETTI GROUP • SCAN FOR IT SUPPORT
              </div>
            </div>
            <script>
              window.onload = function() {
                setTimeout(function() {
                  window.focus();
                  window.print();
                }, 200);
              };
            </script>
          </body>
        </html>
      `;

      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(printHtml);
        doc.close();
      }

      setPrintSuccessMessage("প্রিন্টারে কমান্ড পাঠানো হয়েছে। পপআপ না আসলে নিচে থাকা 'Download Sticker (PNG)' দিয়ে সরাসরি প্রিন্ট করতে পারেন।");
    } catch (e: any) {
      console.error("Print error:", e);
      window.print();
    } finally {
      setTimeout(() => setIsPrinting(false), 1000);
    }
  };

  const handleDownloadFullSticker = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `STICKER_${asset.serialNumber || asset.name}_${companyName.replace(/\s+/g, "_")}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadQROnly = () => {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `QR_IT_CONTACT_${asset.serialNumber || asset.name}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyStickerToClipboard = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    try {
      canvas.toBlob((blob) => {
        if (!blob) return;
        const item = new ClipboardItem({ "image/png": blob });
        navigator.clipboard.write([item]).then(() => {
          setCopiedImage(true);
          setTimeout(() => setCopiedImage(false), 2500);
        });
      });
    } catch (err) {
      handleDownloadFullSticker();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Asset QR Code & Physical Tag Sticker"
    >
      <div className="space-y-6">
        {/* Company Subtitle */}
        <div className="p-3.5 bg-mainetti-50 border border-mainetti-200 rounded-2xl flex items-center justify-between text-xs font-bold text-mainetti-950">
          <div className="flex items-center gap-2">
            <Building2 size={16} className="text-mainetti-800" />
            <span>Company: <strong className="text-mainetti-900">{companyName}</strong></span>
          </div>
          <span className="text-[10px] bg-white px-2.5 py-1 rounded-lg text-mainetti-800 border border-mainetti-200 uppercase tracking-wider font-black">
            {asset.category}
          </span>
        </div>

        {/* IT PERSONNEL CONFIGURATION FOR THIS QR CODE */}
        <div className="p-4 bg-gray-50 border border-gray-200 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-mainetti-800 flex items-center gap-1.5">
              <User size={14} />
              আইটি দায়িত্বপ্রাপ্ত কর্মকর্তা (IT In-Charge Personnel)
            </span>
            <span className="text-[10px] text-gray-500 font-bold">
              স্ক্যান করলে এই ব্যক্তির তথ্য প্রদর্শিত হবে
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase">IT Officer Name</label>
              <input 
                type="text" 
                value={itOfficerName}
                onChange={(e) => setItOfficerName(e.target.value)}
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-xs font-bold outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase">Designation / Role</label>
              <input 
                type="text" 
                value={itOfficerRole}
                onChange={(e) => setItOfficerRole(e.target.value)}
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-xs font-bold outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase">IT Email</label>
              <input 
                type="text" 
                value={itOfficerEmail}
                onChange={(e) => setItOfficerEmail(e.target.value)}
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-xs font-bold outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase">IT Phone / Helpline</label>
              <input 
                type="text" 
                value={itOfficerPhone}
                onChange={(e) => setItOfficerPhone(e.target.value)}
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-xs font-bold outline-none focus:ring-2 focus:ring-mainetti-800"
              />
            </div>
          </div>

          {/* QR Format Selector: vCard or Web URL */}
          <div className="pt-2 border-t border-gray-200 flex items-center justify-between text-xs">
            <span className="font-bold text-gray-600">কিউআর কোড ফরম্যাট:</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setQrFormat("vcard")}
                className={`px-3 py-1 rounded-lg font-bold text-xs transition-colors cursor-pointer ${
                  qrFormat === "vcard" 
                    ? "bg-mainetti-800 text-white shadow-xs" 
                    : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-100"
                }`}
              >
                📇 সরাসরি IT Contact Card (vCard)
              </button>
              <button
                type="button"
                onClick={() => setQrFormat("url")}
                className={`px-3 py-1 rounded-lg font-bold text-xs transition-colors cursor-pointer ${
                  qrFormat === "url" 
                    ? "bg-mainetti-800 text-white shadow-xs" 
                    : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-100"
                }`}
              >
                🌐 IT Support Web Passport
              </button>
            </div>
          </div>
        </div>

        {/* Live Sticker Preview Box with manual text + QR */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-1.5">
              <Tag size={13} className="text-mainetti-800" />
              Physical Sticker Label Preview
            </span>
            <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setStickerSize("72x38")}
                className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                  stickerSize === "72x38" ? "bg-white text-mainetti-800 shadow-2xs" : "text-gray-500 hover:text-gray-800"
                }`}
              >
                72×38mm (Standard)
              </button>
              <button
                type="button"
                onClick={() => setStickerSize("50x30")}
                className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                  stickerSize === "50x30" ? "bg-white text-mainetti-800 shadow-2xs" : "text-gray-500 hover:text-gray-800"
                }`}
              >
                50×30mm (Thermal)
              </button>
            </div>
          </div>

          {/* HTML & CSS High-Fidelity Sticker Preview */}
          <div className="p-4 sm:p-5 bg-gray-100/80 rounded-2xl border border-gray-200 flex flex-col items-center justify-center">
            <div className="w-full max-w-lg bg-white border-2 border-gray-900 rounded-xl shadow-lg overflow-hidden flex flex-col justify-between">
              {/* Header Bar */}
              <div className="bg-mainetti-800 text-white px-3.5 py-2 flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider truncate max-w-[280px]">
                  {companyName}
                </span>
                <span className="text-[9px] font-black bg-white text-mainetti-800 px-2 py-0.5 rounded uppercase tracking-widest shrink-0">
                  {asset.assetTag || "IT ASSET TAG"}
                </span>
              </div>

              {/* Center Details + QR Code */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                {/* Manual Text Information Column */}
                <div className="flex-1 min-w-0 space-y-1.5">
                  <h4 className="text-sm font-black text-gray-900 truncate leading-tight">
                    {asset.name}
                  </h4>

                  {/* Serial Number & Corporate Asset Tag Box */}
                  {(asset.assetTag || asset.serialNumber) && (
                    <div className="inline-flex flex-wrap items-center gap-1.5 bg-gray-50 border border-gray-300 rounded px-2 py-0.5">
                      {asset.assetTag && (
                        <span className="text-xs font-black font-mono text-mainetti-800">
                          {asset.assetTag}
                          {asset.serialNumber ? " ·" : ""}
                        </span>
                      )}
                      {asset.serialNumber && (
                        <>
                          <span className="text-[10px] font-bold text-gray-500 uppercase">S/N:</span>
                          <span className="text-xs font-black font-mono text-black">{asset.serialNumber}</span>
                        </>
                      )}
                    </div>
                  )}

                  {/* Prominent IT Personnel Info */}
                  <div className="p-1.5 bg-mainetti-50/70 border border-mainetti-100 rounded text-[11px] space-y-0.5">
                    <p className="font-black text-mainetti-900 truncate">
                      👨‍💻 IT In-Charge: {itOfficerName}
                    </p>
                    <p className="font-bold text-mainetti-800 text-[10px] truncate">
                      ✉️ {itOfficerEmail} • 📞 {itOfficerPhone}
                    </p>
                  </div>

                  <div className="text-[10px] text-gray-600 space-y-0.5 font-bold">
                    <p className="truncate">
                      User: <span className="text-gray-900 font-semibold">{asset.employee?.name || "In Stock / Unassigned"}</span>
                    </p>
                    <p className="truncate">
                      Location: <span className="text-gray-900">{asset.location || "Office"}</span>
                    </p>
                  </div>
                </div>

                {/* Right QR Box */}
                <div className="w-28 h-28 bg-white p-1 rounded-xl border border-gray-200 shrink-0 flex flex-col items-center justify-center">
                  {qrDataUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img 
                      src={qrDataUrl} 
                      alt={`QR Code for ${asset.name}`} 
                      className="w-20 h-20 object-contain"
                    />
                  ) : (
                    <div className="w-20 h-20 animate-pulse bg-gray-100 rounded" />
                  )}
                  <span className="text-[6.5px] font-black text-mainetti-800 uppercase tracking-tighter mt-0.5 text-center">
                    SCAN FOR IT CONTACT
                  </span>
                </div>
              </div>

              {/* Bottom Warning Bar */}
              <div className="bg-gray-900 text-white text-[8px] font-bold tracking-wider text-center py-1 uppercase">
                Property of Mainetti Group • Scan QR Tag for IT Support
              </div>
            </div>
          </div>
        </div>

        {/* Hidden Canvas used for generating high-resolution PNG of the sticker */}
        <canvas ref={canvasRef} className="hidden" />

        {/* Success message or print guidance */}
        {printSuccessMessage && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-xs font-bold text-emerald-900">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span>{printSuccessMessage}</span>
          </div>
        )}

        {/* Action Buttons: Print, Download Sticker, Copy Image */}
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              onClick={handlePrintSticker}
              disabled={isPrinting}
              className="flex items-center justify-center gap-2 px-5 py-3.5 bg-mainetti-800 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-mainetti-900 transition-all shadow-lg shadow-mainetti-950/20 active:scale-95 cursor-pointer disabled:opacity-50"
            >
              <Printer size={18} />
              <span>{isPrinting ? "Opening Printer..." : "Print Sticker Label"}</span>
            </button>

            <button
              onClick={handleDownloadFullSticker}
              className="flex items-center justify-center gap-2 px-5 py-3.5 bg-gray-900 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-black transition-all shadow-md active:scale-95 cursor-pointer"
            >
              <FileDown size={18} />
              <span>Download Sticker (PNG)</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-100">
            <button
              onClick={handleCopyStickerToClipboard}
              className="flex items-center gap-1.5 px-3 py-2 bg-gray-50 border border-gray-200 hover:bg-gray-100 rounded-xl text-xs font-bold text-gray-700 transition-colors cursor-pointer"
            >
              {copiedImage ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
              <span>{copiedImage ? "Copied to Clipboard!" : "Copy Sticker Image"}</span>
            </button>

            <button
              onClick={handleDownloadQROnly}
              className="flex items-center gap-1.5 px-3 py-2 bg-gray-50 border border-gray-200 hover:bg-gray-100 rounded-xl text-xs font-bold text-gray-700 transition-colors cursor-pointer"
            >
              <Download size={14} />
              <span>QR Code Only</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
