"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  MessageSquare,
  X,
  Send,
  Paperclip,
  Maximize2,
  ArrowLeft,
  ShieldCheck,
  Image as ImageIcon,
  Loader2,
  CheckCheck,
  Sparkles,
  Download,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
} from "@/lib/data-client";
import { db } from "@/lib/firebase";
import {
  CompressedScreenshotResult,
  SupportMessageRecord,
  SupportThreadRecord,
  compressChatScreenshot,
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

export default function SupportChatWidget() {
  const pathname = usePathname();
  const { user, userRole, isAdmin, isAuthorized, canRead, canEdit } = useAuth();
  const { toast } = useToast();

  const isItStaff = isItDepartmentRole(userRole, isAdmin);
  const canUseChat = Boolean(user && isAuthorized && canRead("support_chat"));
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

  const [isOpen, setIsOpen] = useState(false);
  const [threads, setThreads] = useState<SupportThreadRecord[]>([]);
  const [myThread, setMyThread] = useState<SupportThreadRecord | null>(null);
  const [selectedThreadId, setSelectedThreadId] = useState<string>("");
  const [messages, setMessages] = useState<SupportMessageRecord[]>([]);

  const [draftText, setDraftText] = useState("");
  const [pendingAttachment, setPendingAttachment] =
    useState<CompressedScreenshotResult | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    name: string;
  } | null>(null);

  // IT Staff In-Drawer New Chat states
  const [isCreatingNewChat, setIsCreatingNewChat] = useState(false);
  const [newChatEmail, setNewChatEmail] = useState("");
  const [newChatName, setNewChatName] = useState("");
  const [newChatInitialText, setNewChatInitialText] = useState("");
  const [employees, setEmployees] = useState<any[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const prevUnreadRef = useRef<number | null>(null);

  const isOnFullChatPage =
    pathname === "/support-chat" || pathname.startsWith("/support-chat/");

  // Subscribe to employees for IT directory picker
  useEffect(() => {
    if (!canUseChat || !isItStaff) {
      setEmployees([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, "employees"),
      (snap) => {
        setEmployees(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      (err) => console.warn("Notice: employees snapshot:", err)
    );
    return () => unsub();
  }, [canUseChat, isItStaff]);

  // Subscribe to threads (IT gets all threads; regular users get ONLY their own 1:1 thread doc)
  useEffect(() => {
    if (!canUseChat) {
      setThreads([]);
      setMyThread(null);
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
        },
        (err) => console.warn("Notice: support_threads snapshot:", err)
      );
      return () => unsub();
    } else {
      const unsub = onSnapshot(
        doc(db, "support_threads", myThreadId),
        (snap) => {
          if (snap.exists()) {
            setMyThread({ id: snap.id, ...snap.data() } as SupportThreadRecord);
          } else {
            setMyThread(null);
          }
        },
        (err) => console.warn("Notice: support_thread doc snapshot:", err)
      );
      return () => unsub();
    }
  }, [canUseChat, isItStaff, myThreadId]);

  const totalUnread = useMemo(() => {
    if (isItStaff) {
      return threads.reduce((sum, t) => sum + Number(t.unreadByIT || 0), 0);
    }
    return Number(myThread?.unreadByUser || 0);
  }, [isItStaff, threads, myThread?.unreadByUser]);

  // Subtle toast when a new reply arrives while closed & not on /support-chat
  useEffect(() => {
    if (!canUseChat) {
      prevUnreadRef.current = null;
      return;
    }
    if (prevUnreadRef.current === null) {
      prevUnreadRef.current = totalUnread;
      return;
    }
    if (totalUnread > prevUnreadRef.current && !isOpen && !isOnFullChatPage) {
      toast.info(
        isItStaff
          ? "New IT Support chat message from a staff member."
          : "IT Support replied to your chat message."
      );
    }
    prevUnreadRef.current = totalUnread;
  }, [totalUnread, isOpen, isOnFullChatPage, canUseChat, isItStaff, toast]);

  const activeThreadId = isItStaff ? selectedThreadId : myThreadId;
  const activeThread = useMemo(() => {
    if (isItStaff) {
      return threads.find((t) => t.id === selectedThreadId) || null;
    }
    return myThread;
  }, [isItStaff, threads, selectedThreadId, myThread]);

  // Subscribe to active thread's messages ONLY when drawer is open
  useEffect(() => {
    if (!canUseChat || !isOpen || !activeThreadId) {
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
  }, [canUseChat, isOpen, activeThreadId, isItStaff]);

  // Clear unread when new message arrives while drawer is actively viewing that thread
  useEffect(() => {
    if (!isOpen || !activeThreadId) return;
    if (isItStaff && Number(activeThread?.unreadByIT || 0) > 0) {
      markSupportThreadRead(activeThreadId, "it");
    } else if (!isItStaff && Number(myThread?.unreadByUser || 0) > 0) {
      markSupportThreadRead(activeThreadId, "user");
    }
  }, [
    isOpen,
    activeThreadId,
    isItStaff,
    activeThread?.unreadByIT,
    myThread?.unreadByUser,
  ]);

  useEffect(() => {
    if (isOpen && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, isOpen, activeThreadId]);

  if (!canUseChat || isOnFullChatPage) {
    return null;
  }

  const processScreenshotFile = async (file: File) => {
    setIsCompressing(true);
    try {
      const compressed = await compressChatScreenshot(file);
      setPendingAttachment(compressed);
    } catch (err: any) {
      toast.error(err?.message || "Failed to attach screenshot.");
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
        department: isItStaff ? activeThread?.department : "",
        sisterConcern: isItStaff ? activeThread?.sisterConcern : "",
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
      toast.error(err?.message || "Could not send message.");
    } finally {
      setIsSending(false);
    }
  };

  const handleStartNewChatInDrawer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = newChatEmail.trim().toLowerCase();
    const cleanName = newChatName.trim() || cleanEmail.split("@")[0] || "Staff";
    const cleanText =
      newChatInitialText.trim() ||
      "Hello, IT Support is reaching out regarding your support inquiry.";

    if (!cleanEmail || !cleanEmail.includes("@")) {
      toast.error("Please enter a valid staff email address.");
      return;
    }

    const tId = getSupportThreadId(cleanEmail, null);
    setIsSending(true);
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
      setIsCreatingNewChat(false);
      setNewChatEmail("");
      setNewChatName("");
      setNewChatInitialText("");
      setSelectedThreadId(tId);
      toast.info(`Started conversation with ${cleanName}`);
    } catch (err: any) {
      toast.error(err?.message || "Could not start new chat.");
    } finally {
      setIsSending(false);
    }
  };

  const showConversationPane =
    (!isItStaff || Boolean(activeThread)) && !isCreatingNewChat;

  return (
    <>
      <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end">
        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="mb-3 w-[calc(100vw-2rem)] sm:w-[390px] h-[520px] max-h-[calc(100vh-7rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Drawer Header */}
              <div className="bg-mainetti-900 text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isItStaff && (activeThread || isCreatingNewChat) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedThreadId("");
                        setIsCreatingNewChat(false);
                      }}
                      className="p-1 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
                      aria-label="Back to IT Inbox"
                    >
                      <ArrowLeft size={16} />
                    </button>
                  )}
                  <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <MessageSquare size={16} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold truncate leading-tight">
                      {isItStaff
                        ? isCreatingNewChat
                          ? "New Support Chat"
                          : activeThread
                          ? activeThread.ownerName
                          : "IT Support Inbox"
                        : "IT Department Chat"}
                    </h3>
                    <p className="text-[11px] text-rose-100/80 truncate leading-tight">
                      {isItStaff
                        ? isCreatingNewChat
                          ? "Initiate chat with staff"
                          : activeThread
                          ? activeThread.ownerEmail
                          : `${threads.length} user thread${threads.length === 1 ? "" : "s"}`
                        : "Private 1:1 channel with IT Support"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isItStaff && !activeThread && !isCreatingNewChat && (
                    <button
                      type="button"
                      onClick={() => setIsCreatingNewChat(true)}
                      title="Start chat with staff"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      <UserPlus size={13} />
                      <span>+ New</span>
                    </button>
                  )}
                  <Link
                    href="/support-chat"
                    onClick={() => setIsOpen(false)}
                    title="Open Full Screen Chat"
                    className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors"
                  >
                    <Maximize2 size={15} />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label="Close Chat"
                    className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* IT Staff In-Drawer New Chat Form */}
              {isItStaff && isCreatingNewChat && (
                <form
                  onSubmit={handleStartNewChatInDrawer}
                  className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/60 dark:bg-slate-950/40"
                >
                  <div className="p-2.5 rounded-xl bg-mainetti-50/80 dark:bg-rose-950/30 border border-mainetti-100 dark:border-rose-900/40 flex items-center gap-2">
                    <UserPlus size={16} className="text-mainetti-800 dark:text-rose-300 shrink-0" />
                    <p className="text-[11px] text-slate-700 dark:text-slate-300">
                      Initiate a private support chat with any staff member.
                    </p>
                  </div>

                  {employees.length > 0 && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Select Employee (Directory)
                      </label>
                      <select
                        onChange={(e) => {
                          const val = e.target.value;
                          if (!val) return;
                          const [em, nm] = val.split("|||");
                          setNewChatEmail(em);
                          setNewChatName(nm);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none"
                      >
                        <option value="">-- Choose Employee --</option>
                        {employees.map((emp) => (
                          <option key={emp.id} value={`${emp.email}|||${emp.name}`}>
                            {emp.name} ({emp.email}) - {emp.department || "Staff"}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Staff Email *
                    </label>
                    <input
                      type="email"
                      required
                      value={newChatEmail}
                      onChange={(e) => setNewChatEmail(e.target.value)}
                      placeholder="employee@mainetti.com"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-mainetti-700"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Staff Name
                    </label>
                    <input
                      type="text"
                      value={newChatName}
                      onChange={(e) => setNewChatName(e.target.value)}
                      placeholder="Employee Name"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-mainetti-700"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Initial Message *
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={newChatInitialText}
                      onChange={(e) => setNewChatInitialText(e.target.value)}
                      placeholder="Hello, IT Support is reaching out regarding..."
                      className="w-full resize-none px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-mainetti-700"
                    />
                  </div>

                  <div className="pt-2 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsCreatingNewChat(false)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSending || !newChatEmail.trim() || !newChatInitialText.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 disabled:opacity-40 text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      {isSending ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Send size={13} />
                      )}
                      <span>Send &amp; Start Chat</span>
                    </button>
                  </div>
                </form>
              )}

              {/* IT Staff Inbox Thread Picker */}
              {isItStaff && !activeThread && !isCreatingNewChat && (
                <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {threads.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center p-6 text-center text-slate-400">
                      <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-mainetti-800 dark:text-rose-300 flex items-center justify-center mb-3">
                        <MessageSquare size={24} />
                      </div>
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        No support chats yet
                      </p>
                      <p className="text-[11px] mt-1 text-slate-500 max-w-[240px]">
                        Incoming staff messages will appear here automatically, or you can start a chat with any employee right now.
                      </p>
                      <button
                        type="button"
                        onClick={() => setIsCreatingNewChat(true)}
                        className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 text-white text-xs font-bold transition-all cursor-pointer shadow-sm active:scale-95"
                      >
                        <UserPlus size={14} />
                        <span>+ Start Chat with Staff</span>
                      </button>
                    </div>
                  ) : (
                    threads.map((t) => {
                      const unread = Number(t.unreadByIT || 0);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedThreadId(t.id)}
                          className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors flex items-start justify-between gap-2.5 cursor-pointer"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {t.ownerName}
                              </span>
                              {t.status === "Resolved" && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold">
                                  Resolved
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {t.lastMessageText || "No messages yet"}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span className="text-[10px] text-slate-400 tabular-nums">
                              {formatChatListTime(t.lastMessageAt || t.updatedAt)}
                            </span>
                            {unread > 0 && (
                              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                                {unread}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {/* Active 1:1 Conversation Feed */}
              {showConversationPane && (
                <>
                  <div
                    className={cn(
                      "flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-slate-50/70 dark:bg-slate-950/60 relative",
                      isDraggingOver && "ring-2 ring-inset ring-mainetti-600 bg-rose-50/40"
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
                      <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2">
                        <div className="w-10 h-10 rounded-2xl bg-mainetti-50 dark:bg-rose-950/60 text-mainetti-800 dark:text-rose-300 flex items-center justify-center">
                          <ShieldCheck size={20} />
                        </div>
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          Need IT assistance?
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          Messages sent here go privately to the IT Department. You can paste a screenshot with{" "}
                          <kbd className="px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-bold">
                            Ctrl+V
                          </kbd>{" "}
                          or attach an image below.
                        </p>
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isMine = isItStaff
                          ? msg.senderRole === "it"
                          : msg.senderRole === "user";
                        const safeImg = isSafeImageDataUrl(msg.attachmentDataUrl);
                        return (
                          <div
                            key={msg.id}
                            className={cn(
                              "flex flex-col max-w-[85%]",
                              isMine ? "ml-auto items-end" : "mr-auto items-start"
                            )}
                          >
                            <span className="text-[10px] font-semibold text-slate-400 mb-0.5 px-1">
                              {msg.senderRole === "it"
                                ? `${msg.senderName} · IT`
                                : msg.senderName}
                            </span>
                            <div
                              className={cn(
                                "rounded-2xl px-3 py-2 text-xs shadow-2xs space-y-1.5",
                                isMine
                                  ? "bg-mainetti-800 text-white rounded-br-sm"
                                  : "bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700 rounded-bl-sm"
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
                                  className="block rounded-xl overflow-hidden border border-black/10 dark:border-white/10 cursor-zoom-in"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={msg.attachmentDataUrl}
                                    alt={msg.attachmentName || "Error screenshot"}
                                    className="max-h-44 w-auto object-contain bg-white"
                                  />
                                </button>
                              )}
                              {msg.text && (
                                <p className="whitespace-pre-wrap break-words leading-relaxed">
                                  {msg.text}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 mt-0.5 px-1 text-[10px] text-slate-400">
                              <span>{formatChatTime(msg.createdAt)}</span>
                              {isMine && <CheckCheck size={11} className="text-mainetti-700 dark:text-rose-400" />}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Pending Screenshot Preview */}
                  {pendingAttachment && (
                    <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={pendingAttachment.dataUrl}
                          alt="Screenshot preview"
                          className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate">
                            {pendingAttachment.name}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {Math.round(pendingAttachment.sizeBytes / 1024)} KB compressed
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingAttachment(null)}
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label="Remove screenshot"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}

                  {/* Composer */}
                  {canSendChat ? (
                    <form
                      onSubmit={handleSend}
                      className="p-2.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-end gap-2 shrink-0"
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
                        title="Attach Error Screenshot"
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-mainetti-800 hover:bg-mainetti-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                      >
                        {isCompressing ? (
                          <Loader2 size={16} className="animate-spin" />
                        ) : (
                          <Paperclip size={16} />
                        )}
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
                        placeholder="Type message or Ctrl+V screenshot..."
                        className="flex-1 resize-none max-h-24 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-mainetti-700"
                      />

                      <button
                        type="submit"
                        disabled={
                          isSending ||
                          isCompressing ||
                          (!draftText.trim() && !pendingAttachment)
                        }
                        className="p-2.5 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 disabled:opacity-40 text-white transition-colors cursor-pointer shrink-0"
                        aria-label="Send message"
                      >
                        {isSending ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <Send size={15} />
                        )}
                      </button>
                    </form>
                  ) : (
                    <div className="p-2.5 border-t border-slate-200 dark:border-slate-800 text-center text-[11px] text-slate-400">
                      Read-only chat permission
                    </div>
                  )}
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Floating Launcher Button */}
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className={cn(
            "inline-flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl font-bold text-xs transition-all cursor-pointer active:scale-95",
            isOpen
              ? "bg-slate-900 text-white hover:bg-black"
              : "bg-mainetti-800 hover:bg-mainetti-900 text-white"
          )}
        >
          {isOpen ? <X size={18} /> : <MessageSquare size={18} />}
          <span>{isItStaff ? "IT Chat Inbox" : "Chat with IT"}</span>
          {totalUnread > 0 && (
            <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-red-500 text-white text-[11px] font-extrabold flex items-center justify-center tabular-nums">
              {totalUnread > 99 ? "99+" : totalUnread}
            </span>
          )}
        </button>
      </div>

      {/* Screenshot Zoom Lightbox */}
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
              className="max-w-4xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-slate-700 flex flex-col"
            >
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <ImageIcon size={15} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                    {lightboxImage.name}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={lightboxImage.url}
                    download={lightboxImage.name}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200"
                  >
                    <Download size={13} />
                    <span>Save</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setLightboxImage(null)}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
              <div className="p-3 bg-slate-950 flex items-center justify-center overflow-auto">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={lightboxImage.url}
                  alt={lightboxImage.name}
                  className="max-h-[75vh] w-auto object-contain rounded"
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
