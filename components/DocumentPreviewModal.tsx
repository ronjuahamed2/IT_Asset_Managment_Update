"use client";

import { useState } from "react";
import {
  X,
  Printer,
  Download,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileDown,
} from "lucide-react";
import { printHtmlDocument } from "@/lib/print-helper";

interface DocumentPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  htmlContent: string;
  downloadFileName: string;
  pdfFileName?: string;
  onGeneratePdf?: () => Blob | Promise<Blob>;
}

export default function DocumentPreviewModal({
  isOpen,
  onClose,
  title,
  subtitle,
  htmlContent,
  downloadFileName,
  pdfFileName,
  onGeneratePdf,
}: DocumentPreviewModalProps) {
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [notice, setNotice] = useState<{ type: "info" | "warn"; text: string } | null>(null);

  if (!isOpen) return null;

  const triggerBlobDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  };

  const handleDownloadPdf = async () => {
    if (!onGeneratePdf) return;
    setDownloadingPdf(true);
    setNotice(null);
    try {
      const pdfBlob = await onGeneratePdf();
      const baseName = downloadFileName.replace(/\.(html|pdf)$/i, "");
      const targetName = pdfFileName || `${baseName}.pdf`;
      triggerBlobDownload(pdfBlob, targetName);
      setNotice({
        type: "info",
        text: `PDF "${targetName}" downloaded cleanly.`,
      });
    } catch (err: any) {
      setNotice({
        type: "warn",
        text: err?.message || "Failed to generate PDF file. Please try again or use HTML download.",
      });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handlePrintNow = () => {
    setNotice(null);
    try {
      printHtmlDocument(htmlContent);
      const isEmbeddedPreview = typeof window !== "undefined" && window.self !== window.top;
      setNotice({
        type: "info",
        text: isEmbeddedPreview
          ? "Print command sent. If the preview frame blocks browser print dialogs, click 'Download PDF' to save & print directly (Print works natively on standalone IIS / browser tabs)."
          : "Print dialog triggered. If your browser blocks popups, click 'Download PDF' instead.",
      });
    } catch {
      setNotice({
        type: "warn",
        text: "Direct print was blocked by the browser. Click 'Download PDF' to download and print cleanly.",
      });
    }
  };

  const handleDownloadHtml = () => {
    const safeName = downloadFileName.endsWith(".html")
      ? downloadFileName
      : `${downloadFileName}.html`;
    const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
    triggerBlobDownload(blob, safeName);
    setNotice({
      type: "info",
      text: `Downloaded "${safeName}". Open it in any browser and press Ctrl+P to print.`,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-mainetti-800 text-white flex items-center justify-center shrink-0 shadow-xs">
              <FileText size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-slate-100 truncate">
                {title}
              </h3>
              {subtitle && (
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onGeneratePdf && (
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={downloadingPdf}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-sm disabled:opacity-50 cursor-pointer"
                title="Download A4 PDF directly"
              >
                {downloadingPdf ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />}
                <span>{downloadingPdf ? "Generating..." : "Download PDF"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrintNow}
              className="flex items-center gap-1.5 px-4 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-sm cursor-pointer"
              title="Open browser print dialog"
            >
              <Printer size={14} />
              <span>Print</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadHtml}
              className="flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              title="Download standalone HTML file"
            >
              <Download size={14} />
              <span>HTML</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="p-2 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Helpful Notice Banner */}
        {notice && (
          <div
            className={
              notice.type === "warn"
                ? "px-4 sm:px-6 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 text-xs font-bold flex items-center justify-between gap-2 shrink-0"
                : "px-4 sm:px-6 py-2 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center justify-between gap-2 shrink-0"
            }
          >
            <div className="flex items-center gap-2">
              {notice.type === "warn" ? (
                <AlertCircle size={14} className="shrink-0" />
              ) : (
                <CheckCircle2 size={14} className="shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* Paper Sheet Preview Container */}
        <div className="flex-1 bg-slate-200/80 dark:bg-slate-950 p-3 sm:p-6 overflow-auto flex justify-center">
          <div className="w-full max-w-[820px] bg-white rounded-lg shadow-xl border border-slate-300 overflow-hidden min-h-full">
            <iframe
              title={title}
              srcDoc={htmlContent}
              className="w-full h-full min-h-[760px] border-0 bg-white block"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
