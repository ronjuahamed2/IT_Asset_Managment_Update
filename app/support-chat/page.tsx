"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  MessageSquare,
  Send,
  Paperclip,
  Search,
  CheckCheck,
  ShieldCheck,
  Image as ImageIcon,
  X,
  Download,
  Ticket,
  Laptop,
  Building2,
  UserCheck,
  ArrowLeft,
  Loader2,
  CheckCircle2,
  Clock,
  Lock,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { useSettings } from "@/context/SettingsContext";
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "@/lib/data-client";
import { db } from "@/lib/firebase";
import {
  CompressedScreenshotResult,
  SupportMessageRecord,
  SupportThreadRecord,
  SupportThreadStatus,
  compressChatScreenshot,
  formatChatDayLabel,
  formatChatListTime,
  formatChatTime,
  getSupportOwnerKey,
  getSupportThreadId,
  isItDepartmentRole,
  isSafeImageDataUrl,
  markSupportThreadRead,
  sendSupportChatMessage,
  toChatMillis,
} from "@/lib/chat";
import { cn } from "@/lib/utils";

const QUICK_PROMPTS = [
  "Laptop / Desktop error (screenshot attached)",
  "Wi-Fi / Internet or VPN not connecting",
  "Email / Duo MFA / Password assistance",
  "Printer, scanner, or software installation help",
];

const THREAD_STATUS_OPTIONS: SupportThreadStatus[] = [
  "Open",
  "Pending IT",
  "Waiting User",
  "Resolved",
];

export default function SupportChatPage() {
  const { user, userRole, isAdmin, canEdit } = useAuth();
  const { toast } = useToast();
  const { settings } = useSettings();

  const isItStaff = isItDepartmentRole(userRole, isAdmin);
  const canSendChat = isItStaff || canEdit("support_chat");

  const userEmail = getSupportOwnerKey(user?.email, user?.uid);
  const userUid = user?.uid || "";
  const userName =
    user?.displayName ||
    (user as any)?.username ||
    userEmail.split("@")[0] ||
    "Portal User";
  const myThreadId = useMemo(
    () => getSupportThreadId(userEmail, userUid),
    [userEmail, userUid]
  );

  // Threads & messages state
  const [threads, setThreads] = useState<SupportThreadRecord[]>([]);
  const [myThread, setMyThread] = useState<SupportThreadRecord | null>(null);
  const [selectedThreadId, setSelectedThreadId] = useState<string>("");
  const [messages, setMessages] = useState<SupportMessageRecord[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(true);

  // IT Inbox filters & context
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "All" | "Unread" | "Pending IT" | "Resolved"
  >("All");
  const [employees, setEmployees] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);

  // Composer state
  const [draftText, setDraftText] = useState("");
  const [pendingAttachment, setPendingAttachment] =
    useState<CompressedScreenshotResult | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isCreatingTicket, setIsCreatingTicket] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    name: string;
  } | null>(null);

  const [isNewChatModalOpen, setIsNewChatModalOpen] = useState(false);
  const [newChatEmail, setNewChatEmail] = useState("");
  const [newChatName, setNewChatName] = useState("");
  const [newChatText, setNewChatText] = useState("");

  const handleStartNewChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = newChatEmail.trim().toLowerCase();
    const cleanName = newChatName.trim() || cleanEmail.split("@")[0] || "Staff";
    const cleanText = newChatText.trim() || "Hello, IT is reaching out regarding your support inquiry.";
    if (!cleanEmail || !cleanEmail.includes("@")) {
      toast.error("Please enter a valid staff email address.");
      return;
    }
    const tId = getSupportThreadId(cleanEmail, null);
    try {
      await sendSupportChatMessage({
        threadId: tId,
        ownerEmail: cleanEmail,
        ownerName: cleanName,
        senderUid: userUid,
        senderName: userName,
        senderEmail: userEmail,
        senderRole: "it",
        text: cleanText,
      });
      setIsNewChatModalOpen(false);
      setNewChatEmail("");
      setNewChatName("");
      setNewChatText("");
      setSelectedThreadId(tId);
      toast.info(`Started conversation with ${cleanName}`);
    } catch (err: any) {
      toast.error(err?.message || "Could not start new chat.");
    }
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // 1. Load threads strictly scoped by role
  useEffect(() => {
    if (!user) {
      setThreads([]);
      setMyThread(null);
      setLoadingThreads(false);
      return;
    }

    if (isItStaff) {
      const unsub = onSnapshot(
        collection(db, "support_threads"),
        (snapshot) => {
          const list = snapshot.docs
            .map((d) => ({ id: d.id, ...d.data() } as SupportThreadRecord))
            .sort(
              (a, b) =>
                toChatMillis(b.lastMessageAt || b.updatedAt) -
                toChatMillis(a.lastMessageAt || a.updatedAt)
            );
          setThreads(list);
          setLoadingThreads(false);
        },
        (err) => {
          console.warn("Notice: support_threads snapshot:", err);
          setLoadingThreads(false);
        }
      );
      return () => unsub();
    } else {
      // Standard user: subscribe ONLY to their own deterministic 1:1 thread doc
      const unsub = onSnapshot(
        doc(db, "support_threads", myThreadId),
        (snap) => {
          if (snap.exists()) {
            setMyThread({ id: snap.id, ...snap.data() } as SupportThreadRecord);
          } else {
            setMyThread(null);
          }
          setLoadingThreads(false);
        },
        (err) => {
          console.warn("Notice: support_thread doc snapshot:", err);
          setLoadingThreads(false);
        }
      );
      return () => unsub();
    }
  }, [user, isItStaff, myThreadId]);

  // 2. For IT staff, auto-select first thread on desktop when available
  useEffect(() => {
    if (!isItStaff) return;
    if (selectedThreadId && threads.some((t) => t.id === selectedThreadId)) {
      return;
    }
    if (typeof window !== "undefined" && window.innerWidth >= 1024 && threads.length > 0) {
      setSelectedThreadId(threads[0].id);
    }
  }, [isItStaff, threads, selectedThreadId]);

  // 3. Load employees & assets for IT context strip (only for IT staff)
  useEffect(() => {
    if (!user || !isItStaff) {
      setEmployees([]);
      setAssets([]);
      return;
    }
    const unsubEmp = onSnapshot(collection(db, "employees"), (snap) => {
      setEmployees(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    const unsubAssets = onSnapshot(collection(db, "assets"), (snap) => {
      setAssets(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => {
      unsubEmp();
      unsubAssets();
    };
  }, [user, isItStaff]);

  const activeThreadId = isItStaff ? selectedThreadId : myThreadId;
  const activeThread = useMemo(() => {
    if (isItStaff) {
      return threads.find((t) => t.id === selectedThreadId) || null;
    }
    return myThread;
  }, [isItStaff, threads, selectedThreadId, myThread]);

  // 4. Subscribe to active thread's messages
  useEffect(() => {
    if (!user || !activeThreadId) {
      setMessages([]);
      return;
    }

    const q = query(
      collection(db, "support_messages"),
      where("threadId", "==", activeThreadId)
    );

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() } as SupportMessageRecord))
          .sort((a, b) => toChatMillis(a.createdAt) - toChatMillis(b.createdAt));
        setMessages(list);
      },
      (err) => console.warn("Notice: support_messages snapshot:", err)
    );

    markSupportThreadRead(activeThreadId, isItStaff ? "it" : "user");
    return () => unsub();
  }, [user, activeThreadId, isItStaff]);

  // Clear unread counter when viewing thread while new reply arrives
  useEffect(() => {
    if (!activeThreadId) return;
    if (isItStaff && Number(activeThread?.unreadByIT || 0) > 0) {
      markSupportThreadRead(activeThreadId, "it");
    } else if (!isItStaff && Number(myThread?.unreadByUser || 0) > 0) {
      markSupportThreadRead(activeThreadId, "user");
    }
  }, [
    activeThreadId,
    isItStaff,
    activeThread?.unreadByIT,
    myThread?.unreadByUser,
  ]);

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, activeThreadId]);

  // Matched employee & assets for the currently open user thread
  const matchedEmployee = useMemo(() => {
    if (!activeThread?.ownerEmail) return null;
    const targetEmail = activeThread.ownerEmail.toLowerCase().trim();
    return (
      employees.find(
        (e) => String(e.email || "").toLowerCase().trim() === targetEmail
      ) || null
    );
  }, [employees, activeThread?.ownerEmail]);

  const matchedAssets = useMemo(() => {
    if (!matchedEmployee && !activeThread?.ownerEmail) return [];
    const targetEmail = (activeThread?.ownerEmail || "").toLowerCase().trim();
    const empId = matchedEmployee?.id;
    const empName = String(matchedEmployee?.name || "").toLowerCase().trim();
    return assets.filter((a) => {
      if (empId && a.employeeId === empId) return true;
      const assignedEmail = String(
        a.assignedToEmail || a.employeeEmail || ""
      )
        .toLowerCase()
        .trim();
      if (targetEmail && assignedEmail === targetEmail) return true;
      const assignedName = String(a.assignedTo || a.employeeName || "")
        .toLowerCase()
        .trim();
      if (empName && assignedName === empName) return true;
      return false;
    });
  }, [assets, matchedEmployee, activeThread?.ownerEmail]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return threads.filter((t) => {
      if (statusFilter === "Unread" && Number(t.unreadByIT || 0) === 0) {
        return false;
      }
      if (statusFilter === "Pending IT" && t.status !== "Pending IT" && t.status !== "Open") {
        return false;
      }
      if (statusFilter === "Resolved" && t.status !== "Resolved") {
        return false;
      }
      if (!q) return true;
      return (
        String(t.ownerName || "").toLowerCase().includes(q) ||
        String(t.ownerEmail || "").toLowerCase().includes(q) ||
        String(t.department || "").toLowerCase().includes(q) ||
        String(t.lastMessageText || "").toLowerCase().includes(q)
      );
    });
  }, [threads, searchQuery, statusFilter]);

  const totalUnreadForIT = useMemo(
    () => threads.reduce((sum, t) => sum + Number(t.unreadByIT || 0), 0),
    [threads]
  );

  // My own employee match for standard user metadata enrichment when sending
  const [myEmployeeMeta, setMyEmployeeMeta] = useState<{
    department?: string;
    sisterConcern?: string;
    employeeId?: string;
  }>({});

  useEffect(() => {
    if (!user || isItStaff || !userEmail) return;
    const q = query(
      collection(db, "employees"),
      where("email", "==", userEmail)
    );
    const unsub = onSnapshot(q, (snap) => {
      const emp = snap.docs[0]?.data() as any;
      if (emp) {
        setMyEmployeeMeta({
          department: emp.department || "",
          sisterConcern: emp.sisterConcern || "",
          employeeId: snap.docs[0].id,
        });
      }
    });
    return () => unsub();
  }, [user, isItStaff, userEmail]);

  const processScreenshotFile = async (file: File) => {
    setIsCompressing(true);
    try {
      const compressed = await compressChatScreenshot(file);
      setPendingAttachment(compressed);
    } catch (err: any) {
      toast.error(err?.message || "Could not process screenshot.");
    } finally {
      setIsCompressing(false);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          await processScreenshotFile(file);
          return;
        }
      }
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canSendChat || isSending || isCompressing) return;
    if (!draftText.trim() && !pendingAttachment) return;
    if (isItStaff && !activeThread) return;

    setIsSending(true);
    try {
      await sendSupportChatMessage({
        threadId: activeThreadId,
        ownerUid: isItStaff ? activeThread?.ownerUid : userUid,
        ownerEmail: isItStaff ? activeThread!.ownerEmail : userEmail,
        ownerName: isItStaff ? activeThread!.ownerName : userName,
        ownerUsername: isItStaff
          ? activeThread?.ownerUsername
          : (user as any)?.username || "",
        department: isItStaff
          ? activeThread?.department || matchedEmployee?.department
          : myEmployeeMeta.department,
        sisterConcern: isItStaff
          ? activeThread?.sisterConcern || matchedEmployee?.sisterConcern
          : myEmployeeMeta.sisterConcern || settings.companyName,
        employeeId: isItStaff
          ? activeThread?.employeeId || matchedEmployee?.id
          : myEmployeeMeta.employeeId,
        senderUid: userUid,
        senderName: userName,
        senderEmail: userEmail,
        senderRole: isItStaff ? "it" : "user",
        text: draftText,
        attachment: pendingAttachment,
      });
      setDraftText("");
      setPendingAttachment(null);
    } catch (err: any) {
      toast.error(err?.message || "Failed to send message.");
    } finally {
      setIsSending(false);
    }
  };

  const handleStatusChange = async (nextStatus: SupportThreadStatus) => {
    if (!isItStaff || !activeThread) return;
    try {
      await updateDoc(doc(db, "support_threads", activeThread.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      toast.info(`Chat marked as ${nextStatus}`);
    } catch (err: any) {
      toast.error(err?.message || "Could not update status.");
    }
  };

  const handleConvertToTicket = async () => {
    if (!isItStaff || !activeThread || isCreatingTicket) return;
    setIsCreatingTicket(true);
    try {
      const recentSnippet = messages
        .slice(-5)
        .map(
          (m) =>
            `[${m.senderRole === "it" ? "IT" : m.senderName}]: ${
              m.text || (m.attachmentDataUrl ? "[Error Screenshot]" : "")
            }`
        )
        .join("\n");

      const ticketNumber = `TKT-${Date.now().toString().slice(-6)}`;
      const titleBase =
        activeThread.lastMessageText?.replace(/^\[Screenshot\]\s*/, "").slice(0, 70) ||
        `Support Request from ${activeThread.ownerName}`;

      await addDoc(collection(db, "tickets"), {
        ticketNumber,
        title: titleBase,
        description: recentSnippet || activeThread.lastMessageText || "Logged from IT Support Chat",
        category: "General",
        priority: "Medium",
        status: "Open",
        requesterName: activeThread.ownerName,
        requesterEmail: activeThread.ownerEmail,
        requesterDepartment:
          matchedEmployee?.department || activeThread.department || "General",
        sisterConcern:
          matchedEmployee?.sisterConcern ||
          activeThread.sisterConcern ||
          settings.companyName ||
          "Mainetti Bangladesh Ltd.",
        assignedTo: userName,
        employeeId: matchedEmployee?.id || activeThread.employeeId || "",
        assetId: matchedAssets[0]?.id || "",
        assetName: matchedAssets[0]?.name || "",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await sendSupportChatMessage({
        threadId: activeThread.id,
        ownerUid: activeThread.ownerUid,
        ownerEmail: activeThread.ownerEmail,
        ownerName: activeThread.ownerName,
        senderUid: userUid,
        senderName: userName,
        senderEmail: userEmail,
        senderRole: "it",
        text: `A formal IT ticket (${ticketNumber}) has been created for your issue and assigned to ${userName}.`,
      });

      toast.success(`Ticket ${ticketNumber} created from chat.`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to convert chat into a ticket.");
    } finally {
      setIsCreatingTicket(false);
    }
  };

  // Group messages with day separators
  const groupedMessages = useMemo(() => {
    const out: Array<{ type: "day"; label: string; key: string } | { type: "msg"; msg: SupportMessageRecord }> = [];
    let lastDay = "";
    for (const msg of messages) {
      const dayLabel = formatChatDayLabel(msg.createdAt);
      if (dayLabel !== lastDay) {
        lastDay = dayLabel;
        out.push({ type: "day", label: dayLabel, key: `day-${dayLabel}-${msg.id}` });
      }
      out.push({ type: "msg", msg });
    }
    return out;
  }, [messages]);

  return (
    <div className="space-y-4">
      {/* Page Title Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-mainetti-800 text-white flex items-center justify-center shrink-0">
              <MessageSquare size={18} />
            </span>
            <span>
              {isItStaff ? "IT Support Chat Inbox" : "IT Department Live Chat"}
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            {isItStaff
              ? "Private support threads from staff across the portal. Only IT Department members can view and reply here."
              : "Send messages and error screenshots directly to the IT Department. Only you and IT Support can see this conversation."}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isItStaff && (
            <button
              type="button"
              onClick={() => setIsNewChatModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm"
            >
              <UserPlus size={14} />
              <span>+ New Chat</span>
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-900 text-xs font-bold">
            <Lock size={13} />
            <span>{isItStaff ? "IT Department Only" : "Private 1:1 with IT"}</span>
          </span>
          {isItStaff && totalUnreadForIT > 0 && (
            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold tabular-nums">
              {totalUnreadForIT} Unread
            </span>
          )}
        </div>
      </div>

      {/* Main Chat Container */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden flex h-[calc(100vh-14.5rem)] min-h-[520px]">
        {/* Left Thread List (STRICTLY IT DEPARTMENT ONLY) */}
        {isItStaff && (
          <div
            className={cn(
              "w-full lg:w-[340px] xl:w-[370px] border-r border-slate-200 dark:border-slate-800 flex flex-col shrink-0 bg-white dark:bg-slate-900",
              selectedThreadId ? "hidden lg:flex" : "flex"
            )}
          >
            {/* Search & Status Filters */}
            <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="relative">
                <Search
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search staff name, email, or message..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-mainetti-700"
                />
              </div>

              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {(["All", "Unread", "Pending IT", "Resolved"] as const).map(
                  (tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setStatusFilter(tab)}
                      className={cn(
                        "px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer",
                        statusFilter === tab
                          ? "bg-mainetti-800 text-white"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                      )}
                    >
                      {tab}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Thread List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {loadingThreads ? (
                <div className="p-8 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
                  <Loader2 size={15} className="animate-spin" />
                  <span>Loading user threads...</span>
                </div>
              ) : filteredThreads.length === 0 ? (
                <div className="p-8 text-center text-slate-400 space-y-2.5">
                  <MessageSquare size={28} className="mx-auto opacity-40" />
                  <div>
                    <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      No matching conversations
                    </p>
                    <p className="text-[11px] mt-0.5">
                      Staff messages sent from the portal appear here, or you can start a chat directly.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsNewChatModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 text-white text-xs font-bold transition-all cursor-pointer shadow-sm active:scale-95"
                  >
                    <UserPlus size={13} />
                    <span>+ Start Chat with Staff</span>
                  </button>
                </div>
              ) : (
                filteredThreads.map((t) => {
                  const active = t.id === selectedThreadId;
                  const unread = Number(t.unreadByIT || 0);
                  const initials = (t.ownerName || "U")
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .toUpperCase()
                    .slice(0, 2);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedThreadId(t.id)}
                      className={cn(
                        "w-full p-3.5 text-left transition-colors flex items-start gap-3 cursor-pointer",
                        active
                          ? "bg-rose-50/80 dark:bg-rose-950/35 border-l-4 border-l-mainetti-800"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      )}
                    >
                      <div className="w-10 h-10 rounded-xl bg-mainetti-100 dark:bg-rose-950 text-mainetti-900 dark:text-rose-200 font-extrabold text-xs flex items-center justify-center shrink-0">
                        {initials}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {t.ownerName}
                          </p>
                          <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                            {formatChatListTime(t.lastMessageAt || t.updatedAt)}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-slate-400 truncate">
                          {t.ownerEmail}
                          {t.department ? ` · ${t.department}` : ""}
                        </p>
                        <div className="flex items-center justify-between gap-2 mt-1">
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                            {t.lastSenderRole === "it" ? "You: " : ""}
                            {t.lastMessageText || "Conversation started"}
                          </p>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {t.status === "Resolved" && (
                              <CheckCircle2 size={13} className="text-emerald-600" />
                            )}
                            {unread > 0 && (
                              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                                {unread}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Right Conversation Pane */}
        <div
          className={cn(
            "flex-1 flex flex-col min-w-0 bg-slate-50/50 dark:bg-slate-950/40",
            isItStaff && !selectedThreadId ? "hidden lg:flex" : "flex"
          )}
        >
          {isItStaff && !activeThread ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center">
                <MessageSquare size={26} />
              </div>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Select a conversation from the left
              </p>
              <p className="text-xs max-w-sm">
                View user messages, inspect uploaded error screenshots, check assigned devices, and reply directly to that user.
              </p>
            </div>
          ) : (
            <>
              {/* Active Conversation Header */}
              <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  {isItStaff && (
                    <button
                      type="button"
                      onClick={() => setSelectedThreadId("")}
                      className="lg:hidden p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                      aria-label="Back to thread list"
                    >
                      <ArrowLeft size={16} />
                    </button>
                  )}
                  <div className="w-10 h-10 rounded-xl bg-mainetti-800 text-white font-bold text-xs flex items-center justify-center shrink-0">
                    {isItStaff ? (
                      (activeThread?.ownerName || "U").slice(0, 2).toUpperCase()
                    ) : (
                      <ShieldCheck size={18} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {isItStaff
                          ? activeThread?.ownerName
                          : "IT Support Department"}
                      </h2>
                      {(activeThread?.status || "Open") && (
                        <span
                          className={cn(
                            "px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0",
                            activeThread?.status === "Resolved"
                              ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                              : activeThread?.status === "Pending IT"
                              ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                              : "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                          )}
                        >
                          {activeThread?.status || "Ready"}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {isItStaff
                        ? `${activeThread?.ownerEmail}${
                            matchedEmployee?.department || activeThread?.department
                              ? ` · ${matchedEmployee?.department || activeThread?.department}`
                              : ""
                          }`
                        : `Signed in as ${userName} (${userEmail})`}
                    </p>
                  </div>
                </div>

                {/* IT Controls: Status + Convert to Ticket */}
                {isItStaff && activeThread && (
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={activeThread.status}
                      onChange={(e) =>
                        handleStatusChange(e.target.value as SupportThreadStatus)
                      }
                      className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                    >
                      {THREAD_STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={handleConvertToTicket}
                      disabled={isCreatingTicket}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-black dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isCreatingTicket ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Ticket size={13} />
                      )}
                      <span>Create Ticket</span>
                    </button>
                  </div>
                )}
              </div>

              {/* IT Staff Employee & Hardware Context Strip */}
              {isItStaff && (matchedEmployee || matchedAssets.length > 0) && (
                <div className="px-4 sm:px-5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                  {matchedEmployee && (
                    <span className="inline-flex items-center gap-1.5">
                      <UserCheck size={13} className="text-mainetti-700 dark:text-rose-400" />
                      <strong>{matchedEmployee.designation || "Staff"}</strong>
                      <span>· {matchedEmployee.department}</span>
                    </span>
                  )}
                  {matchedEmployee?.sisterConcern && (
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 size={13} className="text-slate-400" />
                      <span>{matchedEmployee.sisterConcern}</span>
                    </span>
                  )}
                  {matchedAssets.slice(0, 3).map((asset) => (
                    <span
                      key={asset.id}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                    >
                      <Laptop size={12} className="text-mainetti-700 dark:text-rose-400" />
                      <span className="font-semibold">{asset.name}</span>
                      {asset.serialNumber && (
                        <span className="text-slate-400">({asset.serialNumber})</span>
                      )}
                    </span>
                  ))}
                </div>
              )}

              {/* Messages Timeline */}
              <div
                className={cn(
                  "flex-1 overflow-y-auto p-4 sm:p-5 space-y-3",
                  isDraggingOver &&
                    "ring-2 ring-inset ring-mainetti-600 bg-rose-50/40 dark:bg-rose-950/20"
                )}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(true);
                }}
                onDragLeave={() => setIsDraggingOver(false)}
                onDrop={async (e) => {
                  e.preventDefault();
                  setIsDraggingOver(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file && file.type.startsWith("image/")) {
                    await processScreenshotFile(file);
                  }
                }}
              >
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-mainetti-50 dark:bg-rose-950/60 text-mainetti-800 dark:text-rose-300 flex items-center justify-center">
                      <ShieldCheck size={28} />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {isItStaff
                          ? "No messages in this thread yet"
                          : "Start a private chat with IT Support"}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        Describe your issue or paste an error screenshot directly using{" "}
                        <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-bold">
                          Ctrl+V
                        </kbd>{" "}
                        (or drag &amp; drop an image). Only the IT Department receives this message.
                      </p>
                    </div>

                    {!isItStaff && canSendChat && (
                      <div className="flex flex-wrap justify-center gap-2 pt-1">
                        {QUICK_PROMPTS.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            onClick={() => setDraftText(prompt)}
                            className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-mainetti-600 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  groupedMessages.map((item) => {
                    if (item.type === "day") {
                      return (
                        <div
                          key={item.key}
                          className="flex items-center justify-center my-2"
                        >
                          <span className="px-3 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                            {item.label}
                          </span>
                        </div>
                      );
                    }

                    const msg = item.msg;
                    const isMine = isItStaff
                      ? msg.senderRole === "it"
                      : msg.senderRole === "user";
                    const safeImg = isSafeImageDataUrl(msg.attachmentDataUrl);

                    return (
                      <div
                        key={msg.id}
                        className={cn(
                          "flex flex-col max-w-[82%] sm:max-w-[70%]",
                          isMine ? "ml-auto items-end" : "mr-auto items-start"
                        )}
                      >
                        <span className="text-[10.5px] font-semibold text-slate-400 mb-1 px-1">
                          {msg.senderRole === "it"
                            ? `${msg.senderName} · IT Department`
                            : msg.senderName}
                        </span>
                        <div
                          className={cn(
                            "rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] shadow-2xs space-y-2",
                            isMine
                              ? "bg-mainetti-800 text-white rounded-br-sm"
                              : "bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-bl-sm"
                          )}
                        >
                          {safeImg && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  url: msg.attachmentDataUrl!,
                                  name: msg.attachmentName || "error-screenshot.jpg",
                                })
                              }
                              className="block rounded-xl overflow-hidden border border-black/10 dark:border-white/10 cursor-zoom-in bg-white"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={msg.attachmentDataUrl}
                                alt={msg.attachmentName || "Error screenshot"}
                                className="max-h-72 w-auto object-contain"
                              />
                            </button>
                          )}
                          {msg.text && (
                            <p className="whitespace-pre-wrap break-words leading-relaxed">
                              {msg.text}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 mt-1 px-1 text-[10px] text-slate-400">
                          <Clock size={10} />
                          <span>{formatChatTime(msg.createdAt)}</span>
                          {isMine && (
                            <CheckCheck
                              size={12}
                              className="text-mainetti-700 dark:text-rose-400 ml-0.5"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Pending Screenshot Attachment Preview */}
              {pendingAttachment && (
                <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={pendingAttachment.dataUrl}
                      alt="Screenshot preview"
                      className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                        {pendingAttachment.name}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {pendingAttachment.width}x{pendingAttachment.height} ·{" "}
                        {Math.round(pendingAttachment.sizeBytes / 1024)} KB (auto-compressed)
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingAttachment(null)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    aria-label="Remove screenshot"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}

              {/* Message Composer */}
              {canSendChat ? (
                <form
                  onSubmit={handleSend}
                  className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-end gap-2.5 shrink-0"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) processScreenshotFile(f);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    disabled={isCompressing}
                    onClick={() => fileInputRef.current?.click()}
                    title="Upload Error Screenshot (PNG/JPG/WebP)"
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-mainetti-800 hover:bg-mainetti-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                  >
                    {isCompressing ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Paperclip size={16} />
                    )}
                    <span className="hidden sm:inline">Screenshot</span>
                  </button>

                  <textarea
                    rows={1}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    onPaste={handlePaste}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder={
                      isItStaff
                        ? `Reply to ${activeThread?.ownerName || "user"} (or paste screenshot with Ctrl+V)...`
                        : "Describe your issue or paste an error screenshot with Ctrl+V..."
                    }
                    className="flex-1 resize-none max-h-32 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-mainetti-700"
                  />

                  <button
                    type="submit"
                    disabled={
                      isSending ||
                      isCompressing ||
                      (!draftText.trim() && !pendingAttachment)
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 disabled:opacity-40 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer shrink-0 shadow-sm"
                  >
                    {isSending ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Send size={16} />
                    )}
                    <span>Send</span>
                  </button>
                </form>
              ) : (
                <div className="p-3 border-t border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
                  Your account currently has view-only chat permissions.
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Screenshot Lightbox Modal */}
      <AnimatePresence>
        {lightboxImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-5xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-slate-700 flex flex-col"
            >
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <ImageIcon size={16} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
                  <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                    {lightboxImage.name}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={lightboxImage.url}
                    download={lightboxImage.name}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200"
                  >
                    <Download size={14} />
                    <span>Download</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setLightboxImage(null)}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>
              <div className="p-4 bg-slate-950 flex items-center justify-center overflow-auto">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={lightboxImage.url}
                  alt={lightboxImage.name}
                  className="max-h-[76vh] w-auto object-contain rounded"
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* New Chat Modal for IT Staff */}
      <AnimatePresence>
        {isNewChatModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsNewChatModalOpen(false)}
            className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl space-y-5"
            >
              <div className="items-center justify-between flex">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-mainetti-50 dark:bg-rose-950 text-mainetti-800 dark:text-rose-300 flex items-center justify-center">
                    <UserPlus size={20} />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      Start Chat with User / Staff
                    </h3>
                    <p className="text-xs text-slate-500">
                      Initiate a private support conversation with any employee.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsNewChatModalOpen(false)}
                  className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleStartNewChat} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Select Employee (or enter email below)
                  </label>
                  <select
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none"
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      const [em, nm] = val.split("|||");
                      setNewChatEmail(em);
                      setNewChatName(nm);
                    }}
                  >
                    <option value="">-- Choose from Employee Directory --</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={`${emp.email}|||${emp.name}`}>
                        {emp.name} ({emp.email}) - {emp.department || "Staff"}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Staff Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={newChatEmail}
                    onChange={(e) => setNewChatEmail(e.target.value)}
                    placeholder="staff.member@mainetti.com"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-mainetti-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Staff Name
                  </label>
                  <input
                    type="text"
                    value={newChatName}
                    onChange={(e) => setNewChatName(e.target.value)}
                    placeholder="Staff Full Name"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-mainetti-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Initial Message from IT *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={newChatText}
                    onChange={(e) => setNewChatText(e.target.value)}
                    placeholder="Hello, IT Support is checking your device status..."
                    className="w-full resize-none px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-mainetti-700"
                  />
                </div>

                <div className="pt-2 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsNewChatModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Send &amp; Start Chat
                  </button>
                </div>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
