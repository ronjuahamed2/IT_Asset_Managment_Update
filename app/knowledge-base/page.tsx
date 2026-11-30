"use client";

export const dynamic = "force-dynamic";

import { useState, useEffect, useMemo, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  BookOpen,
  Upload,
  FileText,
  FileSpreadsheet,
  Search,
  Download,
  Eye,
  Trash2,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Loader2,
  X,
  ExternalLink,
  CheckCircle2,
  Clock,
  FolderOpen,
  Sparkles,
} from "lucide-react";
import Modal from "@/components/Modal";
import { db } from "@/lib/firebase";
import {
  collection,
  onSnapshot,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  doc,
  serverTimestamp,
} from "@/lib/data-client";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { useToast } from "@/context/ToastContext";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { cn, matchesSisterConcern } from "@/lib/utils";

const KB_CATEGORIES = [
  "IT Guides",
  "Network & VPN",
  "Email & Security",
  "Hardware & Printers",
  "ERP & Software",
  "Policies & SOP",
  "General",
] as const;

type KbCategory = (typeof KB_CATEGORIES)[number];

interface KnowledgeArticle {
  id: string;
  title: string;
  category: KbCategory;
  description?: string;
  contentNotes?: string;
  fileName?: string;
  fileType?: string;
  fileExtension?: string;
  fileSize?: number;
  chunkCount?: number;
  externalUrl?: string;
  sisterConcern?: string;
  uploadedBy?: string;
  isPinned?: boolean;
  viewCount?: number;
  createdAt?: any;
  updatedAt?: any;
}

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB
const CHUNK_CHAR_SIZE = 500_000; // ~500 KB base64 chars per Firestore chunk doc

function parseAnyDate(val: any): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === "object" && typeof val.toDate === "function") {
    const d = val.toDate();
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === "object" && typeof val.seconds === "number") {
    const d = new Date(val.seconds * 1000);
    return isNaN(d.getTime()) ? null : d;
  }
  const parsed = new Date(val);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function detectExtension(fileName: string): string {
  const parts = fileName.split(".");
  if (parts.length < 2) return "FILE";
  return parts[parts.length - 1].toUpperCase().slice(0, 10);
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Failed to read selected file"));
    reader.readAsDataURL(file);
  });
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binaryStr = atob(base64);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || "application/octet-stream" });
}

function KnowledgeBaseContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, canEdit } = useAuth();
  const { settings, formatDate, activeSisterConcern } = useSettings();
  const { toast } = useToast();

  const canEditKb = canEdit("knowledge_base");

  const defaultCompany =
    settings.sisterConcerns?.find((sc) => sc.isDefault)?.name ||
    settings.sisterConcerns?.[0]?.name ||
    settings.companyName ||
    "Mainetti Bangladesh Ltd.";

  const [articles, setArticles] = useState<KnowledgeArticle[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [selectedFormat, setSelectedFormat] = useState<string>("All");

  // Create / Edit Modal state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingArticle, setEditingArticle] = useState<KnowledgeArticle | null>(null);
  const [titleInput, setTitleInput] = useState("");
  const [categoryInput, setCategoryInput] = useState<KbCategory>("IT Guides");
  const [descriptionInput, setDescriptionInput] = useState("");
  const [contentNotesInput, setContentNotesInput] = useState("");
  const [externalUrlInput, setExternalUrlInput] = useState("");
  const [sisterConcernInput, setSisterConcernInput] = useState("");
  const [isPinnedInput, setIsPinnedInput] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Preview / Download Modal state
  const [previewArticle, setPreviewArticle] = useState<KnowledgeArticle | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const handledQueryRef = useRef<string>("");

  // Live Firestore subscription
  useEffect(() => {
    setLoading(true);
    const unsub = onSnapshot(
      collection(db, "knowledge_base"),
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as KnowledgeArticle[];
        setArticles(list);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.GET, "knowledge_base");
      }
    );
    return () => unsub();
  }, []);

  // Revoke object URL on preview close or unmount
  useEffect(() => {
    return () => {
      if (previewBlobUrl) {
        URL.revokeObjectURL(previewBlobUrl);
      }
    };
  }, [previewBlobUrl]);

  // Handle deep links from dashboard (?upload=1 or ?open=<id>)
  useEffect(() => {
    const uploadFlag = searchParams.get("upload");
    const openId = searchParams.get("open");
    const key = `${uploadFlag || ""}|${openId || ""}`;
    if (!uploadFlag && !openId) return;
    if (handledQueryRef.current === key) return;

    if (uploadFlag === "1" && canEditKb) {
      handledQueryRef.current = key;
      openCreateModal();
      router.replace("/knowledge-base");
      return;
    }

    if (openId && !loading && articles.length > 0) {
      const target = articles.find((a) => a.id === openId);
      if (target) {
        handledQueryRef.current = key;
        handleOpenPreview(target);
        router.replace("/knowledge-base");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, articles, loading, canEditKb]);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return articles
      .filter((a) =>
        matchesSisterConcern(a.sisterConcern, activeSisterConcern, defaultCompany)
      )
      .filter((a) => selectedCategory === "All" || a.category === selectedCategory)
      .filter((a) => {
        if (selectedFormat === "All") return true;
        const ext = (a.fileExtension || "").toUpperCase();
        if (selectedFormat === "PDF") return ext === "PDF";
        if (selectedFormat === "DOC") return ext === "DOC" || ext === "DOCX";
        if (selectedFormat === "GUIDE") return !a.fileName || ext === "LINK" || ext === "TXT";
        return true;
      })
      .filter((a) => {
        if (!q) return true;
        const hay = `${a.title || ""} ${a.category || ""} ${a.description || ""} ${a.fileName || ""} ${a.uploadedBy || ""}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
          return a.isPinned ? -1 : 1;
        }
        const da = parseAnyDate(a.createdAt)?.getTime() || 0;
        const dbTime = parseAnyDate(b.createdAt)?.getTime() || 0;
        return dbTime - da;
      });
  }, [
    articles,
    activeSisterConcern,
    defaultCompany,
    selectedCategory,
    selectedFormat,
    searchQuery,
  ]);

  const stats = useMemo(() => {
    const scoped = articles.filter((a) =>
      matchesSisterConcern(a.sisterConcern, activeSisterConcern, defaultCompany)
    );
    const pdfCount = scoped.filter(
      (a) => (a.fileExtension || "").toUpperCase() === "PDF"
    ).length;
    const docCount = scoped.filter((a) => {
      const ext = (a.fileExtension || "").toUpperCase();
      return ext === "DOC" || ext === "DOCX";
    }).length;
    const pinnedCount = scoped.filter((a) => a.isPinned).length;
    return {
      total: scoped.length,
      pdfCount,
      docCount,
      pinnedCount,
    };
  }, [articles, activeSisterConcern, defaultCompany]);

  const openCreateModal = () => {
    setEditingArticle(null);
    setTitleInput("");
    setCategoryInput("IT Guides");
    setDescriptionInput("");
    setContentNotesInput("");
    setExternalUrlInput("");
    setSisterConcernInput(
      activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany
    );
    setIsPinnedInput(true);
    setSelectedFile(null);
    setUploadStatusText("");
    setIsFormOpen(true);
  };

  const openEditModal = (article: KnowledgeArticle) => {
    setEditingArticle(article);
    setTitleInput(article.title || "");
    setCategoryInput(article.category || "IT Guides");
    setDescriptionInput(article.description || "");
    setContentNotesInput(article.contentNotes || "");
    setExternalUrlInput(article.externalUrl || "");
    setSisterConcernInput(article.sisterConcern || defaultCompany);
    setIsPinnedInput(Boolean(article.isPinned));
    setSelectedFile(null);
    setUploadStatusText("");
    setIsFormOpen(true);
  };

  const handleFilePicked = (file: File | null) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      toast.error("File size exceeds 8 MB limit. Please upload a smaller PDF or DOC file.");
      return;
    }
    setSelectedFile(file);
    if (!titleInput.trim()) {
      const baseName = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim();
      setTitleInput(baseName);
    }
  };

  const deleteExistingChunks = async (articleId: string) => {
    try {
      const snap = await getDocs(collection(db, "knowledge_base", articleId, "chunks"));
      for (const chunkDoc of snap.docs) {
        await deleteDoc(doc(db, "knowledge_base", articleId, "chunks", chunkDoc.id));
      }
    } catch (err) {
      console.warn("Cleanup chunks warning:", err);
    }
  };

  const handleSaveArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleInput.trim()) {
      toast.error("Please enter a tutorial title");
      return;
    }

    setSaving(true);
    setUploadStatusText("Preparing tutorial metadata...");

    try {
      let fileName = editingArticle?.fileName || "";
      let fileType = editingArticle?.fileType || "";
      let fileExtension = editingArticle?.fileExtension || (externalUrlInput.trim() ? "LINK" : "");
      let fileSize = editingArticle?.fileSize || 0;
      let chunkCount = editingArticle?.chunkCount || 0;
      let encodedChunks: string[] = [];

      if (selectedFile) {
        setUploadStatusText("Encoding document for secure storage...");
        const b64 = await readFileAsBase64(selectedFile);
        for (let i = 0; i < b64.length; i += CHUNK_CHAR_SIZE) {
          encodedChunks.push(b64.slice(i, i + CHUNK_CHAR_SIZE));
        }
        fileName = selectedFile.name.slice(0, 255);
        fileType = selectedFile.type || "application/octet-stream";
        fileExtension = detectExtension(selectedFile.name);
        fileSize = Math.round(selectedFile.size);
        chunkCount = encodedChunks.length;
      }

      const payload: Record<string, any> = {
        title: titleInput.trim().slice(0, 200),
        category: categoryInput,
        description: descriptionInput.trim().slice(0, 2000),
        contentNotes: contentNotesInput.trim().slice(0, 15000),
        fileName,
        fileType,
        fileExtension,
        fileSize,
        chunkCount,
        externalUrl: externalUrlInput.trim().slice(0, 1000),
        sisterConcern: sisterConcernInput || defaultCompany,
        uploadedBy:
          editingArticle?.uploadedBy ||
          user?.displayName ||
          user?.email ||
          "IT Admin",
        isPinned: Boolean(isPinnedInput),
        viewCount: editingArticle?.viewCount || 0,
        updatedAt: serverTimestamp(),
      };

      let articleId = editingArticle?.id || "";

      if (editingArticle) {
        await updateDoc(doc(db, "knowledge_base", editingArticle.id), payload);
      } else {
        const createdRef = await addDoc(collection(db, "knowledge_base"), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        articleId = createdRef.id;
      }

      if (selectedFile && articleId) {
        if (editingArticle && (editingArticle.chunkCount || 0) > 0) {
          setUploadStatusText("Replacing previous document...");
          await deleteExistingChunks(articleId);
        }

        for (let i = 0; i < encodedChunks.length; i++) {
          setUploadStatusText(
            `Uploading file part ${i + 1} of ${encodedChunks.length}...`
          );
          await setDoc(
            doc(db, "knowledge_base", articleId, "chunks", `chunk_${i}`),
            {
              index: i,
              data: encodedChunks[i],
            }
          );
        }
      }

      toast.success(
        editingArticle
          ? "Tutorial updated successfully"
          : "Tutorial uploaded to Knowledge Base"
      );
      setIsFormOpen(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, "knowledge_base");
      toast.error("Failed to save tutorial. Please check file size or try again.");
    } finally {
      setSaving(false);
      setUploadStatusText("");
    }
  };

  const fetchArticleBlob = async (article: KnowledgeArticle): Promise<Blob | null> => {
    if (!article.chunkCount || article.chunkCount <= 0) return null;
    const snap = await getDocs(
      collection(db, "knowledge_base", article.id, "chunks")
    );
    const ordered = snap.docs
      .map((d) => d.data() as { index: number; data: string })
      .sort((a, b) => Number(a.index) - Number(b.index));

    if (ordered.length === 0) return null;
    const combinedBase64 = ordered.map((c) => c.data).join("");
    return base64ToBlob(
      combinedBase64,
      article.fileType ||
        (article.fileExtension === "PDF"
          ? "application/pdf"
          : "application/octet-stream")
    );
  };

  const handleOpenPreview = async (article: KnowledgeArticle) => {
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
    setPreviewArticle(article);

    // Increment view count quietly
    try {
      await updateDoc(doc(db, "knowledge_base", article.id), {
        title: article.title,
        category: article.category,
        viewCount: (Number(article.viewCount) || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    } catch {}

    if (
      article.chunkCount &&
      article.chunkCount > 0 &&
      (article.fileExtension || "").toUpperCase() === "PDF"
    ) {
      setPreviewLoading(true);
      try {
        const blob = await fetchArticleBlob(article);
        if (blob) {
          const url = URL.createObjectURL(blob);
          setPreviewBlobUrl(url);
        }
      } catch (err) {
        console.error("Failed to load PDF preview:", err);
        toast.error("Could not load PDF preview. Try downloading the file.");
      } finally {
        setPreviewLoading(false);
      }
    }
  };

  const handleDownloadArticle = async (article: KnowledgeArticle) => {
    if (!article.chunkCount || article.chunkCount <= 0) {
      toast.info("This guide has no uploaded file attachment.");
      return;
    }

    setDownloadingId(article.id);
    try {
      const blob = await fetchArticleBlob(article);
      if (!blob) {
        toast.error("Document data not found.");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = article.fileName || `${article.title}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      toast.success(`Downloaded ${article.fileName || article.title}`);
    } catch (err) {
      console.error("Download error:", err);
      toast.error("Failed to download document.");
    } finally {
      setDownloadingId(null);
    }
  };

  const handleTogglePin = async (article: KnowledgeArticle) => {
    if (!canEditKb) return;
    try {
      const nextPin = !article.isPinned;
      await updateDoc(doc(db, "knowledge_base", article.id), {
        title: article.title,
        category: article.category,
        isPinned: nextPin,
        updatedAt: serverTimestamp(),
      });
      toast.success(
        nextPin ? "Pinned to Dashboard Knowledge Base" : "Unpinned from Dashboard"
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, "knowledge_base");
      toast.error("Could not update pin status");
    }
  };

  const handleDeleteArticle = async (article: KnowledgeArticle) => {
    if (!canEditKb) return;
    setDeletingId(article.id);
    try {
      if (article.chunkCount && article.chunkCount > 0) {
        await deleteExistingChunks(article.id);
      }
      await deleteDoc(doc(db, "knowledge_base", article.id));
      toast.success("Tutorial removed from Knowledge Base");
      if (previewArticle?.id === article.id) {
        setPreviewArticle(null);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, "knowledge_base");
      toast.error("Failed to delete tutorial");
    } finally {
      setDeletingId(null);
    }
  };

  const isRecentTutorial = (createdAt: any) => {
    const dt = parseAnyDate(createdAt);
    if (!dt) return false;
    return Date.now() - dt.getTime() <= 7 * 24 * 60 * 60 * 1000;
  };

  const getFileBadgeStyle = (ext?: string) => {
    const upper = (ext || "").toUpperCase();
    if (upper === "PDF") {
      return "text-[#b91c1c] dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900/60";
    }
    if (upper === "DOC" || upper === "DOCX") {
      return "text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-900/60";
    }
    return "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900/60";
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Unified Dark Navy Header Banner */}
      <div className="sticky-page-header flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <BookOpen size={26} />
            <span>Knowledge Base &amp; Tutorials</span>
          </h1>
          <p className="text-xs sm:text-sm font-medium mt-1">
            Central library for IT tutorials, PDF guides, Word SOP documents, and step-by-step manuals.
          </p>
        </div>

        {canEditKb && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl font-bold text-xs sm:text-sm shadow-lg transition-all active:scale-95 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Upload size={16} />
            <span>Upload Tutorial (PDF / DOC)</span>
          </button>
        )}
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Total Tutorials
          </p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {stats.total}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Published in library
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            PDF Manuals
          </p>
          <p className="text-2xl font-bold text-[#851435] dark:text-rose-400 mt-1 tabular-nums">
            {stats.pdfCount}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            In-app readable PDFs
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Word Docs (.doc / .docx)
          </p>
          <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1 tabular-nums">
            {stats.docCount}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Downloadable SOP files
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Pinned on Dashboard
          </p>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
            {stats.pinnedCount}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Featured right-panel shortcuts
          </p>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tutorials by title, topic, file name, or uploader..."
              className="w-full pl-10 pr-9 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#851435]/30"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-bold shrink-0 self-start">
            {[
              { id: "All", label: "All Files" },
              { id: "PDF", label: "PDF" },
              { id: "DOC", label: "Word DOC" },
              { id: "GUIDE", label: "Guides / Links" },
            ].map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                onClick={() => setSelectedFormat(fmt.id)}
                className={cn(
                  "px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap",
                  selectedFormat === fmt.id
                    ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                )}
              >
                {fmt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Category Filter Strip */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
          {["All", ...KB_CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border",
                selectedCategory === cat
                  ? "bg-[#0B2239] text-white border-[#0B2239]"
                  : "bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700 hover:border-slate-300"
              )}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Tutorials Library Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-44 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
      ) : filteredArticles.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-[#851435] dark:text-rose-400 flex items-center justify-center">
            <FolderOpen size={26} />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            No Tutorials Uploaded Yet
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Upload your PDF guides, Word (.doc/.docx) manuals, or IT SOP tutorials here. Pinned and recent tutorials will automatically appear on the Dashboard right panel.
          </p>
          {canEditKb && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              <Plus size={15} />
              <span>Upload First Tutorial</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredArticles.map((article) => {
            const uploadedDt = parseAnyDate(article.createdAt);
            const isNew = isRecentTutorial(article.createdAt);
            const hasFile = Boolean(article.chunkCount && article.chunkCount > 0);
            const ext = (article.fileExtension || (article.externalUrl ? "LINK" : "GUIDE")).toUpperCase();

            return (
              <motion.article
                key={article.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Top Meta Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={cn(
                          "px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-md border",
                          getFileBadgeStyle(ext)
                        )}
                      >
                        {ext}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {article.category}
                      </span>
                      {isNew && (
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                          · New
                        </span>
                      )}
                    </div>

                    {article.isPinned && (
                      <Pin
                        size={14}
                        className="text-[#851435] dark:text-rose-400 shrink-0"
                        aria-label="Pinned to Dashboard"
                      />
                    )}
                  </div>

                  {/* Title & Description */}
                  <div>
                    <h3
                      onClick={() => handleOpenPreview(article)}
                      className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug hover:text-[#851435] dark:hover:text-rose-400 transition-colors cursor-pointer line-clamp-2"
                    >
                      {article.title}
                    </h3>
                    {article.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 line-clamp-2 leading-relaxed">
                        {article.description}
                      </p>
                    )}
                  </div>

                  {/* File Attachment Metadata */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                    {article.fileName && (
                      <span className="inline-flex items-center gap-1 font-medium truncate max-w-[200px]">
                        <FileText size={12} className="shrink-0" />
                        <span className="truncate">{article.fileName}</span>
                      </span>
                    )}
                    {article.fileSize ? (
                      <span className="tabular-nums">
                        {formatFileSize(article.fileSize)}
                      </span>
                    ) : null}
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock size={12} />
                      {uploadedDt ? formatDate(uploadedDt) : "Recent"}
                    </span>
                  </div>
                </div>

                {/* Action Footer */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenPreview(article)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B2239] hover:bg-[#133354] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Eye size={13} />
                      <span>{ext === "PDF" && hasFile ? "Read PDF" : "Open"}</span>
                    </button>

                    {hasFile && (
                      <button
                        type="button"
                        onClick={() => handleDownloadArticle(article)}
                        disabled={downloadingId === article.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {downloadingId === article.id ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Download size={13} />
                        )}
                        <span>Download</span>
                      </button>
                    )}
                  </div>

                  {canEditKb && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleTogglePin(article)}
                        title={
                          article.isPinned
                            ? "Unpin from Dashboard"
                            : "Pin to Dashboard right panel"
                        }
                        className="p-1.5 rounded-lg text-slate-400 hover:text-[#851435] hover:bg-rose-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        {article.isPinned ? (
                          <PinOff size={14} />
                        ) : (
                          <Pin size={14} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(article)}
                        title="Edit Tutorial"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteArticle(article)}
                        disabled={deletingId === article.id}
                        title="Delete Tutorial"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {deletingId === article.id ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Trash2 size={14} />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {/* Upload / Edit Tutorial Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => !saving && setIsFormOpen(false)}
        maxWidth="2xl"
        title={editingArticle ? "Edit Knowledge Base Tutorial" : "Upload New Tutorial"}
        subtitle="Upload PDF, Word (.doc/.docx), or SOP guides — pinned items show on the Dashboard"
      >
        <form onSubmit={handleSaveArticle} className="space-y-4">
          {/* File Dropzone */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
              Attach Document (PDF, DOC, DOCX, PPTX, TXT — Max 8 MB)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.md,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
              className="hidden"
            />
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const dropped = e.dataTransfer.files?.[0] || null;
                handleFilePicked(dropped);
              }}
              className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#851435] dark:hover:border-rose-400 rounded-xl p-5 text-center cursor-pointer transition-colors bg-slate-50/70 dark:bg-slate-900/50"
            >
              {selectedFile ? (
                <div className="flex items-center justify-center gap-3 text-left">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <CheckCircle2 size={20} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {selectedFile.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {detectExtension(selectedFile.name)} · {formatFileSize(selectedFile.size)} (Click to replace)
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Upload
                    size={22}
                    className="mx-auto text-[#851435] dark:text-rose-400"
                  />
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Click to select or drag &amp; drop a PDF / Word file
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {editingArticle?.fileName
                      ? `Current attachment: ${editingArticle.fileName} (${formatFileSize(editingArticle.fileSize)})`
                      : "Supports .pdf, .doc, .docx, .pptx, .txt up to 8 MB"}
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Tutorial Title *
              </label>
              <input
                required
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder="e.g. How to Connect FortiClient VPN (Windows 11)"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#851435]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Category *
              </label>
              <select
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value as KbCategory)}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#851435]"
              >
                {KB_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Sister Concern Scope
              </label>
              <select
                value={sisterConcernInput}
                onChange={(e) => setSisterConcernInput(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#851435]"
              >
                {(settings.sisterConcerns || []).map((sc) => (
                  <option key={sc.id} value={sc.name}>
                    {sc.name}
                  </option>
                ))}
                {(!settings.sisterConcerns || settings.sisterConcerns.length === 0) && (
                  <option value={defaultCompany}>{defaultCompany}</option>
                )}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Short Summary
            </label>
            <input
              type="text"
              value={descriptionInput}
              onChange={(e) => setDescriptionInput(e.target.value)}
              placeholder="Brief overview shown in the Knowledge Base card & dashboard shortcut"
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#851435]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Quick Steps / Guide Notes (Optional)
            </label>
            <textarea
              rows={3}
              value={contentNotesInput}
              onChange={(e) => setContentNotesInput(e.target.value)}
              placeholder="Optional step-by-step instructions or troubleshooting checklist..."
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#851435]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              External Document Link (Optional — Google Drive / SharePoint)
            </label>
            <input
              type="url"
              value={externalUrlInput}
              onChange={(e) => setExternalUrlInput(e.target.value)}
              placeholder="https://..."
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#851435]"
            />
          </div>

          <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isPinnedInput}
              onChange={(e) => setIsPinnedInput(e.target.checked)}
              className="w-4 h-4 rounded accent-[#851435]"
            />
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Sparkles size={13} className="text-[#851435] dark:text-rose-400" />
              Pin shortcut to Dashboard right-side Knowledge Base panel
            </span>
          </label>

          {uploadStatusText && (
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center gap-2">
              <Loader2 size={14} className="animate-spin shrink-0" />
              <span>{uploadStatusText}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              disabled={saving}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-[#851435] hover:bg-[#6d102b] text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              <span>{editingArticle ? "Save Changes" : "Publish Tutorial"}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* In-App Tutorial & PDF Preview Modal */}
      <Modal
        isOpen={Boolean(previewArticle)}
        onClose={() => {
          setPreviewArticle(null);
          if (previewBlobUrl) {
            URL.revokeObjectURL(previewBlobUrl);
            setPreviewBlobUrl(null);
          }
        }}
        maxWidth="4xl"
        title={previewArticle?.title || "Tutorial Preview"}
        subtitle={
          previewArticle
            ? `${previewArticle.category}${previewArticle.fileName ? ` · ${previewArticle.fileName}` : ""}${previewArticle.fileSize ? ` (${formatFileSize(previewArticle.fileSize)})` : ""}`
            : undefined
        }
      >
        {previewArticle && (
          <div className="space-y-4">
            {previewArticle.description && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {previewArticle.description}
              </p>
            )}

            {/* Embedded PDF Viewer */}
            {(previewArticle.fileExtension || "").toUpperCase() === "PDF" &&
              Boolean(previewArticle.chunkCount && previewArticle.chunkCount > 0) && (
                <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950">
                  {previewLoading ? (
                    <div className="h-[55vh] flex flex-col items-center justify-center gap-2 text-xs font-semibold text-slate-500">
                      <Loader2 size={24} className="animate-spin text-[#851435]" />
                      <span>Loading PDF document...</span>
                    </div>
                  ) : previewBlobUrl ? (
                    <iframe
                      src={previewBlobUrl}
                      title={previewArticle.title}
                      className="w-full h-[60vh] bg-white"
                    />
                  ) : (
                    <div className="h-36 flex items-center justify-center text-xs text-slate-500">
                      PDF preview unavailable — use the Download button below.
                    </div>
                  )}
                </div>
              )}

            {/* Non-PDF Document Callout (DOC / DOCX / PPTX) */}
            {(previewArticle.fileExtension || "").toUpperCase() !== "PDF" &&
              Boolean(previewArticle.chunkCount && previewArticle.chunkCount > 0) && (
                <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                      <FileSpreadsheet size={20} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {previewArticle.fileName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {previewArticle.fileExtension} Document ·{" "}
                        {formatFileSize(previewArticle.fileSize)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadArticle(previewArticle)}
                    disabled={downloadingId === previewArticle.id}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl text-xs font-bold cursor-pointer shrink-0"
                  >
                    {downloadingId === previewArticle.id ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Download size={14} />
                    )}
                    <span>Download File</span>
                  </button>
                </div>
              )}

            {/* Written Guide Notes */}
            {previewArticle.contentNotes && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Step-by-Step Guide &amp; Notes
                </p>
                <div className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {previewArticle.contentNotes}
                </div>
              </div>
            )}

            {/* Modal Action Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Uploaded by{" "}
                <strong className="text-slate-800 dark:text-slate-200">
                  {previewArticle.uploadedBy || "IT Team"}
                </strong>
                {previewArticle.viewCount
                  ? ` · ${previewArticle.viewCount} views`
                  : ""}
              </div>

              <div className="flex items-center gap-2">
                {previewArticle.externalUrl && (
                  <a
                    href={previewArticle.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <ExternalLink size={14} />
                    <span>Open External Link</span>
                  </a>
                )}

                {Boolean(previewArticle.chunkCount && previewArticle.chunkCount > 0) && (
                  <button
                    type="button"
                    onClick={() => handleDownloadArticle(previewArticle)}
                    disabled={downloadingId === previewArticle.id}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#851435] hover:bg-[#6d102b] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {downloadingId === previewArticle.id ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Download size={14} />
                    )}
                    <span>Download</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function KnowledgeBasePage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-20">
          <Loader2 size={24} className="animate-spin text-[#851435]" />
        </div>
      }
    >
      <KnowledgeBaseContent />
    </Suspense>
  );
}
