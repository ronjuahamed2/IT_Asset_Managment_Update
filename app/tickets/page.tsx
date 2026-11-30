"use client";

export const dynamic = "force-dynamic";

import { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { 
  Ticket, 
  Plus, 
  Search, 
  Filter, 
  Clock, 
  CheckCircle2, 
  AlertTriangle, 
  AlertCircle,
  MessageSquare, 
  UserCheck, 
  Monitor, 
  Send, 
  X, 
  ChevronRight, 
  Trash2, 
  Edit, 
  Tag, 
  FileText,
  ShieldAlert,
  Loader2,
  RefreshCw,
  User,
  Check,
  Building,
  Building2,
  Sparkles,
  Download,
  Laptop,
  HelpCircle,
  Zap,
  ArrowRight
} from "lucide-react";
import Card from "@/components/Card";
import Badge from "@/components/Badge";
import Modal from "@/components/Modal";
import TablePagination, { usePagination } from "@/components/TablePagination";
import { useSettings } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { cn, matchesSisterConcern } from "@/lib/utils";
import { 
  collection, 
  onSnapshot, 
  query, 
  orderBy, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  serverTimestamp 
} from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";

interface TicketItem {
  id: string;
  ticketNumber: string;
  title: string;
  description: string;
  category: "Hardware" | "Software" | "Network" | "Access" | "Maintenance" | "General";
  priority: "Low" | "Medium" | "High" | "Urgent";
  status: "Open" | "In Progress" | "On Hold" | "Resolved" | "Closed";
  requestChannel?: string;
  requesterName: string;
  requesterEmail?: string;
  requesterDepartment?: string;
  sisterConcern?: string;
  assignedTo?: string;
  assetId?: string;
  assetName?: string;
  assetSerial?: string;
  resolutionNotes?: string;
  createdAt: string;
  updatedAt?: string;
}

interface TicketComment {
  id: string;
  authorName: string;
  authorEmail?: string;
  message: string;
  isInternal: boolean;
  createdAt: string;
}

interface Asset {
  id: string;
  name: string;
  serialNumber: string;
  category?: string;
  sisterConcern?: string;
  location?: string;
  employeeId?: string | null;
  employee?: { name: string; email?: string; department?: string };
}

interface Employee {
  id: string;
  name: string;
  email: string;
  department?: string;
  employeeId?: string;
  sisterConcern?: string;
  status?: string;
}

const isITDepartment = (department?: string) => {
  const dept = (department || "").trim().toLowerCase();
  if (!dept) return false;
  return (
    dept.includes("information technology") ||
    dept === "it" ||
    /\bit\b/.test(dept)
  );
};

const COMMON_ISSUE_PRESETS = [
  {
    label: "Display / Screen Flickering",
    icon: Monitor,
    category: "Hardware" as const,
    priority: "High" as const,
    title: "Display / Screen Flickering or Blank",
    desc: "The device screen flickers intermittently or shows no display when connected."
  },
  {
    label: "Power / Won't Turn On",
    icon: Zap,
    category: "Hardware" as const,
    priority: "Urgent" as const,
    title: "System Power Failure / Device Won't Boot",
    desc: "The hardware device does not power on after pressing the power button or charging."
  },
  {
    label: "Wi-Fi / VPN Connection Error",
    icon: AlertCircle,
    category: "Network" as const,
    priority: "High" as const,
    title: "Office Wi-Fi / VPN Connection Failure",
    desc: "Unable to authenticate or connect to the corporate Wi-Fi network and secure VPN gateway."
  },
  {
    label: "Printer / Scanner Not Detected",
    icon: FileText,
    category: "Hardware" as const,
    priority: "Medium" as const,
    title: "Office Network Printer Not Responding",
    desc: "Print jobs remain stuck in queue, printer driver error or printer shows offline."
  },
  {
    label: "Account / Password Lockout",
    icon: ShieldAlert,
    category: "Access" as const,
    priority: "Urgent" as const,
    title: "User Password Reset & Account Lockout",
    desc: "User account locked due to expired credentials or invalid password attempts."
  },
  {
    label: "Software Reinstall / Licensing",
    icon: Tag,
    category: "Software" as const,
    priority: "Medium" as const,
    title: "Software Installation & License Activation Request",
    desc: "Require installation and license seat activation for required work application."
  }
];

function TicketingSystemContent() {
  const searchParams = useSearchParams();
  const assetIdParam = searchParams.get("assetId");
  const { formatDate, settings, activeSisterConcern, setActiveSisterConcern } = useSettings();
  const { user, isAdmin } = useAuth();
  const { toast } = useToast();
  
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportBanner, setExportBanner] = useState<string | null>(null);
  const handledAssetParamRef = useRef<string | null>(null);
  
  // Search & Filter state
  const [search, setSearch] = useState("");
  const [selectedStatusTab, setSelectedStatusTab] = useState<string>("All");
  const [selectedPriority, setSelectedPriority] = useState<string>("All");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  
  // Active Ticket Details Modal State
  const [activeTicket, setActiveTicket] = useState<TicketItem | null>(null);
  const [comments, setComments] = useState<TicketComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [newComment, setNewComment] = useState("");
  const [isInternalComment, setIsInternalComment] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);
  
  // Resolution Dialog State
  const [resolutionInput, setResolutionInput] = useState("");
  const [showResolutionBox, setShowResolutionBox] = useState(false);

  // In-app Delete Ticket Modal
  const [ticketToDelete, setTicketToDelete] = useState<TicketItem | null>(null);
  const [isDeletingTicket, setIsDeletingTicket] = useState(false);

  // New Ticket Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [submittingTicket, setSubmittingTicket] = useState(false);
  const [autoPopulatedNotice, setAutoPopulatedNotice] = useState<string | null>(null);

  const brandName = settings.companyName || "Mainetti IT";
  const defaultCompany = settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";
  const itEmployees = employees.filter(
    (emp) => isITDepartment(emp.department) && emp.status !== "Inactive"
  );

  const [newTicketForm, setNewTicketForm] = useState({
    title: "",
    description: "",
    category: "Hardware" as TicketItem["category"],
    priority: "Medium" as TicketItem["priority"],
    requestChannel: "Internal Portal",
    requesterName: user?.displayName || "",
    requesterEmail: user?.email || "",
    requesterDepartment: "",
    sisterConcern: activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany,
    assignedTo: "",
    assetId: "",
  });

  // Realtime subscription to tickets, assets, employees
  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    const qTickets = query(collection(db, "tickets"), orderBy("createdAt", "desc"));
    const unsubscribeTickets = onSnapshot(qTickets, (snapshot) => {
      const data = snapshot.docs.map(docSnap => {
        const tData = docSnap.data();
        return {
          id: docSnap.id,
          ...tData,
          createdAt: tData.createdAt?.toDate?.()?.toISOString() || (tData.createdAt || new Date().toISOString()),
          updatedAt: tData.updatedAt?.toDate?.()?.toISOString() || (tData.updatedAt || new Date().toISOString()),
        } as TicketItem;
      });
      setTickets(data);
      setLoading(false);
    }, (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, "tickets");
      } catch {}
      setLoading(false);
    });

    const qAssets = query(collection(db, "assets"), orderBy("name", "asc"));
    const unsubscribeAssets = onSnapshot(qAssets, (snapshot) => {
      const data = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as Asset));
      setAssets(data);
    }, (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, "assets");
      } catch {}
    });

    const qEmployees = query(collection(db, "employees"), orderBy("name", "asc"));
    const unsubscribeEmployees = onSnapshot(qEmployees, (snapshot) => {
      const data = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as Employee));
      setEmployees(data);
    }, (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, "employees");
      } catch {}
    });

    return () => {
      unsubscribeTickets();
      unsubscribeAssets();
      unsubscribeEmployees();
    };
  }, [user]);

  // Auto-open Create Ticket modal when navigated via QR scan (/tickets?assetId=...)
  useEffect(() => {
    if (!assetIdParam || assets.length === 0) return;
    if (handledAssetParamRef.current === assetIdParam) return;
    const selectedAsset = assets.find(a => a.id === assetIdParam);
    if (!selectedAsset) return;

    handledAssetParamRef.current = assetIdParam;
    const assetCompany = selectedAsset.sisterConcern || defaultCompany;
    const enrolledEmp =
      selectedAsset.employee ||
      (selectedAsset.employeeId ? employees.find(e => e.id === selectedAsset.employeeId) : null);

    if (enrolledEmp && enrolledEmp.name) {
      setNewTicketForm(prev => ({
        ...prev,
        assetId: selectedAsset.id,
        requesterName: enrolledEmp.name,
        requesterEmail: enrolledEmp.email || prev.requesterEmail,
        requesterDepartment: (enrolledEmp as any).department || prev.requesterDepartment || "",
        sisterConcern: assetCompany,
      }));
      setAutoPopulatedNotice(
        `Scanned device detected: ${selectedAsset.name} (${selectedAsset.serialNumber}) — enrolled to ${enrolledEmp.name}.`
      );
    } else {
      setNewTicketForm(prev => ({
        ...prev,
        assetId: selectedAsset.id,
        sisterConcern: assetCompany,
      }));
      setAutoPopulatedNotice(
        `Scanned device selected: ${selectedAsset.name} (${selectedAsset.serialNumber}) — currently unassigned.`
      );
    }
    setIsCreateModalOpen(true);
  }, [assetIdParam, assets, employees, defaultCompany]);

  // Realtime comments subscription when activeTicket changes
  useEffect(() => {
    if (!activeTicket || !user) return;

    setLoadingComments(true);
    const commentsRef = collection(db, "tickets", activeTicket.id, "comments");
    const qComments = query(commentsRef, orderBy("createdAt", "asc"));

    const unsubscribeComments = onSnapshot(qComments, (snapshot) => {
      const commentData = snapshot.docs.map(docSnap => {
        const cData = docSnap.data();
        return {
          id: docSnap.id,
          ...cData,
          createdAt: cData.createdAt?.toDate?.()?.toISOString() || new Date().toISOString()
        } as TicketComment;
      });
      setComments(commentData);
      setLoadingComments(false);
    }, (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, `tickets/${activeTicket.id}/comments`);
      } catch {}
      setLoadingComments(false);
    });

    return () => unsubscribeComments();
  }, [activeTicket, user]);

  // Handle Asset Selection with Auto-population of Enrolled Employee
  const handleSelectAsset = (assetId: string) => {
    if (!assetId) {
      setNewTicketForm(prev => ({
        ...prev,
        assetId: "",
      }));
      setAutoPopulatedNotice(null);
      return;
    }

    const selectedAsset = assets.find(a => a.id === assetId);
    if (!selectedAsset) return;

    const assetCompany = selectedAsset.sisterConcern || defaultCompany;

    // Check if asset is enrolled to an employee
    const enrolledEmp = selectedAsset.employee || (selectedAsset.employeeId ? employees.find(e => e.id === selectedAsset.employeeId) : null);

    if (enrolledEmp && enrolledEmp.name) {
      // Auto-populate requester with the enrolled employee's name & email
      setNewTicketForm(prev => ({
        ...prev,
        assetId: selectedAsset.id,
        requesterName: enrolledEmp.name,
        requesterEmail: enrolledEmp.email || prev.requesterEmail,
        requesterDepartment: (enrolledEmp as any).department || prev.requesterDepartment || "",
        sisterConcern: assetCompany,
      }));

      setAutoPopulatedNotice(
        `Asset is currently enrolled to: ${enrolledEmp.name} (${(enrolledEmp as any).department || "Staff"} - ${assetCompany}). Requester details have been auto-filled. You may freely modify or clear below.`
      );
    } else {
      // Asset is in stock / unassigned
      setNewTicketForm(prev => ({
        ...prev,
        assetId: selectedAsset.id,
        sisterConcern: assetCompany,
      }));

      setAutoPopulatedNotice(
        `This asset is currently in stock (unassigned). Please verify or type the requester name manually below.`
      );
    }
  };

  // Handle choosing preset issue template
  const handleApplyPreset = (preset: typeof COMMON_ISSUE_PRESETS[0]) => {
    setNewTicketForm(prev => ({
      ...prev,
      title: preset.title,
      description: preset.desc,
      category: preset.category,
      priority: preset.priority
    }));
  };

  // Helper to generate next ticket number
  const generateTicketNumber = () => {
    const nextNum = tickets.length + 1001;
    return `TICK-${nextNum}`;
  };

  // Handle create ticket submission
  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTicketForm.title.trim() || !newTicketForm.description.trim()) return;

    setSubmittingTicket(true);
    try {
      const selectedAsset = assets.find(a => a.id === newTicketForm.assetId);
      const ticketNum = generateTicketNumber();

      const ticketPayload = {
        ticketNumber: ticketNum,
        title: newTicketForm.title.trim(),
        description: newTicketForm.description.trim(),
        category: newTicketForm.category,
        priority: newTicketForm.priority,
        requestChannel: newTicketForm.requestChannel,
        status: "Open",
        requesterName: newTicketForm.requesterName.trim() || user?.displayName || "Anonymous Staff",
        requesterEmail: newTicketForm.requesterEmail.trim() || user?.email || "",
        requesterDepartment: newTicketForm.requesterDepartment.trim() || "",
        sisterConcern: newTicketForm.sisterConcern || (selectedAsset?.sisterConcern) || defaultCompany,
        assignedTo: newTicketForm.assignedTo || "Unassigned",
        assetId: newTicketForm.assetId || "",
        assetName: selectedAsset ? selectedAsset.name : "",
        assetSerial: selectedAsset ? selectedAsset.serialNumber : "",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const docRef = await addDoc(collection(db, "tickets"), ticketPayload);

      // Add initial comment logging creation
      await addDoc(collection(db, "tickets", docRef.id, "comments"), {
        authorName: "System Automation",
        authorEmail: "system@internal",
        message: `Ticket ${ticketNum} logged via ${ticketPayload.requestChannel} for ${ticketPayload.requesterName} (${ticketPayload.sisterConcern}). Notification email dispatched to ${ticketPayload.requesterEmail || "requester"}.`,
        isInternal: true,
        createdAt: serverTimestamp(),
      });

      setIsCreateModalOpen(false);
      setAutoPopulatedNotice(null);
      setNewTicketForm({
        title: "",
        description: "",
        category: "Hardware",
        priority: "Medium",
        requestChannel: "Internal Portal",
        requesterName: user?.displayName || "",
        requesterEmail: user?.email || "",
        requesterDepartment: "",
        sisterConcern: activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany,
        assignedTo: "",
        assetId: "",
      });

      if (ticketPayload.requesterEmail) {
        toast.success(
          "Ticket Issued & Email Dispatched",
          `Ticket ${ticketNum} logged via ${ticketPayload.requestChannel}. Confirmation email sent to ${ticketPayload.requesterEmail}.`
        );
      } else {
        toast.success("Ticket Issued", `Ticket ${ticketNum} logged successfully.`);
      }
    } catch (err: any) {
      handleFirestoreError(err, OperationType.CREATE, "tickets");
    } finally {
      setSubmittingTicket(false);
    }
  };

  // Handle status update
  const handleStatusChange = async (ticketId: string, newStatus: TicketItem["status"], resolutionText?: string) => {
    try {
      const updateData: any = {
        status: newStatus,
        updatedAt: serverTimestamp(),
      };
      if (resolutionText) {
        updateData.resolutionNotes = resolutionText;
      }

      await updateDoc(doc(db, "tickets", ticketId), updateData);

      // Add system update log comment
      await addDoc(collection(db, "tickets", ticketId, "comments"), {
        authorName: user?.displayName || "Support Staff",
        authorEmail: user?.email || "",
        message: `Ticket status updated to "${newStatus}"${resolutionText ? `: ${resolutionText}` : "."}`,
        isInternal: false,
        createdAt: serverTimestamp(),
      });

      if (activeTicket && activeTicket.id === ticketId) {
        setActiveTicket(prev => prev ? { ...prev, status: newStatus, resolutionNotes: resolutionText || prev.resolutionNotes } : null);
      }
      setShowResolutionBox(false);
      setResolutionInput("");
    } catch (err: any) {
      handleFirestoreError(err, OperationType.UPDATE, `tickets/${ticketId}`);
    }
  };

  // Handle priority update
  const handlePriorityChange = async (ticketId: string, newPriority: TicketItem["priority"]) => {
    try {
      await updateDoc(doc(db, "tickets", ticketId), {
        priority: newPriority,
        updatedAt: serverTimestamp(),
      });

      await addDoc(collection(db, "tickets", ticketId, "comments"), {
        authorName: user?.displayName || "Support Staff",
        authorEmail: user?.email || "",
        message: `Priority updated to ${newPriority}.`,
        isInternal: true,
        createdAt: serverTimestamp(),
      });

      if (activeTicket && activeTicket.id === ticketId) {
        setActiveTicket(prev => prev ? { ...prev, priority: newPriority } : null);
      }
    } catch (err: any) {
      handleFirestoreError(err, OperationType.UPDATE, `tickets/${ticketId}`);
    }
  };

  // Handle assignee change
  const handleAssigneeChange = async (ticketId: string, assignee: string) => {
    try {
      await updateDoc(doc(db, "tickets", ticketId), {
        assignedTo: assignee,
        updatedAt: serverTimestamp(),
      });

      await addDoc(collection(db, "tickets", ticketId, "comments"), {
        authorName: user?.displayName || "Support Staff",
        authorEmail: user?.email || "",
        message: `Ticket assigned to ${assignee || "Unassigned"}.`,
        isInternal: true,
        createdAt: serverTimestamp(),
      });

      if (activeTicket && activeTicket.id === ticketId) {
        setActiveTicket(prev => prev ? { ...prev, assignedTo: assignee } : null);
      }
    } catch (err: any) {
      handleFirestoreError(err, OperationType.UPDATE, `tickets/${ticketId}`);
    }
  };

  // Handle post comment
  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !newComment.trim()) return;

    setSubmittingComment(true);
    try {
      await addDoc(collection(db, "tickets", activeTicket.id, "comments"), {
        authorName: user?.displayName || "IT Representative",
        authorEmail: user?.email || "",
        message: newComment.trim(),
        isInternal: isInternalComment,
        createdAt: serverTimestamp(),
      });

      await updateDoc(doc(db, "tickets", activeTicket.id), {
        updatedAt: serverTimestamp()
      });

      setNewComment("");
      setIsInternalComment(false);
    } catch (err: any) {
      handleFirestoreError(err, OperationType.CREATE, `tickets/${activeTicket.id}/comments`);
    } finally {
      setSubmittingComment(false);
    }
  };

  // Handle Delete Ticket
  const confirmDeleteTicket = async () => {
    if (!ticketToDelete) return;
    setIsDeletingTicket(true);
    try {
      await deleteDoc(doc(db, "tickets", ticketToDelete.id));
      if (activeTicket?.id === ticketToDelete.id) {
        setActiveTicket(null);
      }
      setTicketToDelete(null);
    } catch (err: any) {
      handleFirestoreError(err, OperationType.DELETE, `tickets/${ticketToDelete.id}`);
    } finally {
      setIsDeletingTicket(false);
    }
  };

  // Export tickets CSV
  const handleExportTicketsCSV = () => {
    if (filteredTickets.length === 0) {
      setExportBanner("No tickets available to export for the current filters.");
      return;
    }
    setExportBanner(null);

    const headers = [
      "Ticket Number",
      "Title",
      "Status",
      "Priority",
      "Category",
      "Requester",
      "Requester Email",
      "Company / Sister Concern",
      "Associated Asset",
      "Assigned Agent",
      "Created Date"
    ];

    const rows = filteredTickets.map(t => [
      `"${t.ticketNumber}"`,
      `"${t.title.replace(/"/g, '""')}"`,
      `"${t.status}"`,
      `"${t.priority}"`,
      `"${t.category}"`,
      `"${t.requesterName.replace(/"/g, '""')}"`,
      `"${t.requesterEmail || ""}"`,
      `"${(t.sisterConcern || defaultCompany).replace(/"/g, '""')}"`,
      `"${(t.assetName || "None").replace(/"/g, '""')}"`,
      `"${(t.assignedTo || "Unassigned").replace(/"/g, '""')}"`,
      `"${t.createdAt}"`
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    const brandSlug = brandName.replace(/[^a-zA-Z0-9]/g, "_");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `${brandSlug}_Tickets_Report_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Company count mapping for filter tabs
  const getCompanyTicketCount = (companyName: string) => {
    if (companyName === "All") return tickets.length;
    return tickets.filter(t => matchesSisterConcern(t.sisterConcern, companyName, defaultCompany)).length;
  };

  // Filter tickets
  const filteredTickets = tickets.filter(t => {
    const ticketCompany = t.sisterConcern || defaultCompany;

    const matchesSearch = 
      t.ticketNumber.toLowerCase().includes(search.toLowerCase()) ||
      t.title.toLowerCase().includes(search.toLowerCase()) ||
      t.requesterName.toLowerCase().includes(search.toLowerCase()) ||
      (t.assetName && t.assetName.toLowerCase().includes(search.toLowerCase())) ||
      ticketCompany.toLowerCase().includes(search.toLowerCase()) ||
      t.description.toLowerCase().includes(search.toLowerCase());

    const matchesCompany = matchesSisterConcern(t.sisterConcern, activeSisterConcern, defaultCompany);

    let matchesStatus = true;
    if (selectedStatusTab === "Open") matchesStatus = t.status === "Open";
    else if (selectedStatusTab === "In Progress") matchesStatus = t.status === "In Progress";
    else if (selectedStatusTab === "On Hold") matchesStatus = t.status === "On Hold";
    else if (selectedStatusTab === "Resolved") matchesStatus = t.status === "Resolved" || t.status === "Closed";
    else if (selectedStatusTab === "Urgent") matchesStatus = t.priority === "Urgent" && t.status !== "Closed" && t.status !== "Resolved";

    const matchesPriority = selectedPriority === "All" || t.priority === selectedPriority;
    const matchesCategory = selectedCategory === "All" || t.category === selectedCategory;

    return matchesSearch && matchesCompany && matchesStatus && matchesPriority && matchesCategory;
  });

  const ticketsPagination = usePagination(filteredTickets, 25);

  // Calculate statistics for the active company
  const companyTickets = tickets.filter(t => matchesSisterConcern(t.sisterConcern, activeSisterConcern, defaultCompany));
  const stats = {
    total: companyTickets.length,
    open: companyTickets.filter(t => t.status === "Open").length,
    inProgress: companyTickets.filter(t => t.status === "In Progress").length,
    resolved: companyTickets.filter(t => t.status === "Resolved" || t.status === "Closed").length,
    urgent: companyTickets.filter(t => t.priority === "Urgent" && t.status !== "Closed" && t.status !== "Resolved").length,
  };

  // Badge helper styles
  const getPriorityBadgeStyle = (priority: TicketItem["priority"]) => {
    switch (priority) {
      case "Urgent": return "bg-red-50 text-red-700 border-red-200";
      case "High": return "bg-amber-50 text-amber-700 border-amber-200";
      case "Medium": return "bg-mainetti-50 text-mainetti-800 border-mainetti-200";
      case "Low": return "bg-gray-100 text-gray-700 border-gray-200";
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Header Banner */}
      <div className="itsm-hero-banner flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative z-10 min-w-0 flex-1 space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-rose-300">
            <Sparkles size={14} /> {brandName} Service Desk
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">Support Tickets &amp; Service Desk</h1>
          <p className="text-slate-300/90 text-xs sm:text-sm max-w-xl font-medium">
            Manage incident reports, hardware diagnostics, and employee requests. Device owners are automatically detected and verified.
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap sm:flex-nowrap items-center justify-start md:justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportTicketsCSV}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl font-semibold text-xs transition-all cursor-pointer backdrop-blur-sm whitespace-nowrap shrink-0"
            title="Download CSV report of tickets"
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAutoPopulatedNotice(null);
              setIsCreateModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl font-bold text-xs transition-all shadow-md shadow-black/20 active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus size={15} />
            <span>Open Ticket</span>
          </button>
        </div>
      </div>

      {exportBanner && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-between gap-3 text-xs font-bold text-amber-800">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-600 shrink-0" />
            <span>{exportBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setExportBanner(null)}
            className="p-1 text-amber-700 hover:bg-amber-100 rounded-lg cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 sm:gap-4">
        <Card className="p-4 sm:p-5 border-none shadow-xs bg-white rounded-2xl flex items-center gap-3.5">
          <div className="p-3 bg-mainetti-50 text-mainetti-800 rounded-xl shrink-0">
            <Ticket size={22} />
          </div>
          <div>
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider">Total Tickets</p>
            <p className="text-xl sm:text-2xl font-black text-gray-900">{stats.total}</p>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border-none shadow-xs bg-white rounded-2xl flex items-center gap-3.5">
          <div className="p-3 bg-amber-50 text-amber-600 rounded-xl shrink-0">
            <Clock size={22} />
          </div>
          <div>
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider">Open Pending</p>
            <p className="text-xl sm:text-2xl font-black text-amber-600">{stats.open}</p>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border-none shadow-xs bg-white rounded-2xl flex items-center gap-3.5">
          <div className="p-3 bg-sky-50 text-sky-600 rounded-xl shrink-0">
            <RefreshCw size={22} />
          </div>
          <div>
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider">In Progress</p>
            <p className="text-xl sm:text-2xl font-black text-sky-600">{stats.inProgress}</p>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border-none shadow-xs bg-white rounded-2xl flex items-center gap-3.5">
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl shrink-0">
            <CheckCircle2 size={22} />
          </div>
          <div>
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider">Resolved</p>
            <p className="text-xl sm:text-2xl font-black text-emerald-600">{stats.resolved}</p>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border-none shadow-xs bg-white rounded-2xl flex items-center gap-3.5 col-span-2 md:col-span-1">
          <div className="p-3 bg-red-50 text-red-600 rounded-xl shrink-0">
            <ShieldAlert size={22} />
          </div>
          <div>
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider">Urgent Blockers</p>
            <p className="text-xl sm:text-2xl font-black text-red-600">{stats.urgent}</p>
          </div>
        </Card>
      </div>

      {/* Sister Concern / Company Filter Pills */}
      <div className="bg-white p-3.5 sm:p-4 rounded-3xl border border-gray-100 shadow-xs space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-black uppercase text-gray-400 tracking-wider flex items-center gap-1.5">
            <Building2 size={13} className="text-mainetti-800" />
            Filter Tickets by Sister Concern
          </span>
          <span className="text-xs font-bold text-gray-500">
            Active: {activeSisterConcern}
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
          <button
            onClick={() => setActiveSisterConcern("All")}
            className={cn(
              "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer",
              activeSisterConcern === "All"
                ? "bg-mainetti-800 text-white shadow-sm shadow-mainetti-950/20"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            )}
          >
            <span>All Companies</span>
            <span className={cn(
              "px-1.5 py-0.5 rounded-md text-[10px] font-black",
              activeSisterConcern === "All" ? "bg-white/20 text-white" : "bg-white text-gray-700"
            )}>
              {tickets.length}
            </span>
          </button>

          {(settings.sisterConcerns || []).map((sc) => {
            const count = getCompanyTicketCount(sc.name);
            const isSelected = activeSisterConcern === sc.name;
            return (
              <button
                key={sc.id}
                onClick={() => setActiveSisterConcern(sc.name)}
                className={cn(
                  "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer",
                  isSelected
                    ? "bg-mainetti-800 text-white shadow-sm shadow-mainetti-950/20"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                )}
              >
                <span>{sc.name}</span>
                <span className={cn(
                  "px-1.5 py-0.5 rounded-md text-[10px] font-black",
                  isSelected ? "bg-white/20 text-white" : "bg-white text-gray-700"
                )}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Ticket Status Navigation Tabs & Search */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-gray-100 shadow-xs space-y-4">
        {/* Status Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar border-b border-gray-100">
          {[
            { id: "All", label: "All Tickets", count: companyTickets.length },
            { id: "Open", label: "Open & Pending", count: stats.open },
            { id: "In Progress", label: "In Progress", count: stats.inProgress },
            { id: "On Hold", label: "On Hold", count: companyTickets.filter(t => t.status === "On Hold").length },
            { id: "Resolved", label: "Resolved / Closed", count: stats.resolved },
            { id: "Urgent", label: "Urgent Priority", count: stats.urgent },
          ].map((tab) => {
            const isSelected = selectedStatusTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setSelectedStatusTab(tab.id)}
                className={cn(
                  "px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer relative",
                  isSelected
                    ? "bg-mainetti-800 text-white shadow-sm shadow-mainetti-950/20"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                )}
              >
                <span>{tab.label}</span>
                <span className={cn(
                  "px-1.5 py-0.5 rounded-md text-[10px] font-black",
                  isSelected ? "bg-white/20 text-white" : "bg-gray-200 text-gray-700"
                )}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search & Extra Filters */}
        <div className="flex flex-col md:flex-row gap-3 items-center justify-between">
          <div className="relative w-full md:w-96">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={17} />
            <input 
              type="text" 
              placeholder="Search by ticket #, issue title, requester, or asset serial..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-11 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none transition-all"
            />
            {search && (
              <button 
                onClick={() => setSearch("")} 
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 hover:text-gray-600"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
            {/* Priority Filter */}
            <select
              value={selectedPriority}
              onChange={(e) => setSelectedPriority(e.target.value)}
              className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 focus:outline-none focus:ring-2 focus:ring-mainetti-800 cursor-pointer"
            >
              <option value="All">All Priorities</option>
              <option value="Urgent">Urgent Priority</option>
              <option value="High">High Priority</option>
              <option value="Medium">Medium Priority</option>
              <option value="Low">Low Priority</option>
            </select>

            {/* Category Filter */}
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 focus:outline-none focus:ring-2 focus:ring-mainetti-800 cursor-pointer"
            >
              <option value="All">All Categories</option>
              <option value="Hardware">Hardware Incident</option>
              <option value="Software">Software & SaaS</option>
              <option value="Network">Network & VPN</option>
              <option value="Access">Access & Accounts</option>
              <option value="Maintenance">Scheduled Maintenance</option>
              <option value="General">General Inquiry</option>
            </select>
          </div>
        </div>
      </div>

      {/* Tickets List Table */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-20 bg-gray-100 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : filteredTickets.length === 0 ? (
        <div className="py-20 text-center bg-white rounded-3xl border border-gray-100 space-y-3">
          <Ticket size={48} className="mx-auto text-gray-300" />
          <h3 className="text-base font-bold text-gray-700">No support tickets found</h3>
          <p className="text-xs text-gray-400 max-w-sm mx-auto">
            {search 
              ? "No tickets match your search criteria. Try modifying your filters." 
              : "There are currently no active tickets for this status filter."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
        <div className="bg-white border border-gray-100 rounded-3xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-900/95 backdrop-blur-xs">
                <tr className="border-b border-gray-100">
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Ticket & Subject</th>
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Requester / Owner</th>
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Sister Concern</th>
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Associated Asset</th>
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Priority</th>
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Status</th>
                  <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {ticketsPagination.paginatedItems.map((ticket) => {
                  const company = ticket.sisterConcern || defaultCompany;
                  return (
                    <tr 
                      key={ticket.id} 
                      onClick={() => setActiveTicket(ticket)}
                      className="hover:bg-gray-50/60 transition-colors group cursor-pointer"
                    >
                      {/* Ticket Number & Subject */}
                      <td className="px-6 py-4">
                        <div className="flex items-start gap-3">
                          <div className="w-10 h-10 rounded-2xl bg-mainetti-50 text-mainetti-800 flex items-center justify-center shrink-0 border border-mainetti-100 mt-0.5">
                            <Ticket size={18} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-mono font-black text-mainetti-800">
                                {ticket.ticketNumber}
                              </span>
                              <span className="text-[10px] font-bold text-gray-400">
                                {formatDate(ticket.createdAt)}
                              </span>
                            </div>
                            <p className="text-sm font-bold text-gray-900 group-hover:text-mainetti-900 transition-colors line-clamp-1 mt-0.5">
                              {ticket.title}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Requester / Employee */}
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-gray-100 flex items-center justify-center font-bold text-xs text-gray-600 shrink-0">
                            {ticket.requesterName?.charAt(0) || "U"}
                          </div>
                          <div>
                            <p className="text-xs font-bold text-gray-900 leading-tight">{ticket.requesterName}</p>
                            {ticket.requesterEmail && (
                              <p className="text-[10px] text-gray-400 font-medium truncate max-w-[150px]">{ticket.requesterEmail}</p>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Sister Concern */}
                      <td className="px-6 py-4">
                        <span className="px-2.5 py-1 bg-mainetti-50 text-mainetti-900 text-xs font-bold rounded-xl border border-mainetti-100 inline-flex items-center gap-1.5">
                          <Building2 size={12} className="text-mainetti-800 shrink-0" />
                          <span>{company}</span>
                        </span>
                      </td>

                      {/* Associated Device */}
                      <td className="px-6 py-4">
                        {ticket.assetName ? (
                          <div className="flex items-center gap-1.5 text-xs font-bold text-gray-800">
                            <Monitor size={14} className="text-mainetti-800 shrink-0" />
                            <div className="min-w-0">
                              <p className="truncate max-w-[140px]">{ticket.assetName}</p>
                              {ticket.assetSerial && (
                                <p className="text-[10px] font-mono text-gray-400">{ticket.assetSerial}</p>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400 font-medium">None / General</span>
                        )}
                      </td>

                      {/* Priority */}
                      <td className="px-6 py-4">
                        <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border ${getPriorityBadgeStyle(ticket.priority)}`}>
                          {ticket.priority}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="px-6 py-4">
                        <span className={cn(
                          "px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest inline-flex items-center gap-1",
                          ticket.status === "Open" ? "bg-amber-50 text-amber-700 border border-amber-200" :
                          ticket.status === "In Progress" ? "bg-sky-50 text-sky-700 border border-sky-200" :
                          ticket.status === "On Hold" ? "bg-rose-50 text-rose-700 border border-rose-200" :
                          "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        )}>
                          {ticket.status === "Open" && <Clock size={11} />}
                          {ticket.status === "In Progress" && <RefreshCw size={11} />}
                          {ticket.status === "Resolved" && <CheckCircle2 size={11} />}
                          <span>{ticket.status}</span>
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          <button 
                            type="button"
                            onClick={() => setActiveTicket(ticket)}
                            className="p-2 text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 rounded-xl transition-all cursor-pointer"
                            title="View details & responses"
                          >
                            <ChevronRight size={18} />
                          </button>
                          <button 
                            type="button"
                            onClick={() => setTicketToDelete(ticket)}
                            className="p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-all cursor-pointer"
                            title="Delete Ticket"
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
        </div>
        <TablePagination
          totalItems={ticketsPagination.totalItems}
          pageSize={ticketsPagination.pageSize}
          currentPage={ticketsPagination.currentPage}
          onPageChange={ticketsPagination.setCurrentPage}
          onPageSizeChange={ticketsPagination.setPageSize}
          itemLabel="tickets"
        />
        </div>
      )}

      {/* Delete Ticket Confirmation Modal (Safe in Iframe) */}
      <Modal
        isOpen={!!ticketToDelete}
        onClose={() => !isDeletingTicket && setTicketToDelete(null)}
        title="Delete Support Ticket"
      >
        <div className="space-y-4">
          <div className="p-4 bg-red-50 text-red-800 rounded-2xl flex items-start gap-3 border border-red-100">
            <AlertTriangle className="text-red-600 shrink-0 mt-0.5" size={20} />
            <div className="text-xs space-y-1">
              <p className="font-bold">Are you sure you want to permanently delete this ticket?</p>
              <p className="text-red-700">
                Ticket <strong>{ticketToDelete?.ticketNumber}</strong> (&quot;{ticketToDelete?.title}&quot;) will be permanently removed along with its audit notes and response history.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
            <button
              onClick={() => setTicketToDelete(null)}
              disabled={isDeletingTicket}
              className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={confirmDeleteTicket}
              disabled={isDeletingTicket}
              className="px-5 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition-colors flex items-center gap-2 cursor-pointer shadow-sm shadow-red-900/20 disabled:opacity-50"
            >
              {isDeletingTicket && <Loader2 size={14} className="animate-spin" />}
              <span>{isDeletingTicket ? "Deleting..." : "Yes, Delete Ticket"}</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Ticket Details & Discussion Modal */}
      {activeTicket && (
        <Modal 
          isOpen={!!activeTicket} 
          onClose={() => setActiveTicket(null)}
          title={`Ticket ${activeTicket.ticketNumber} - Details`}
        >
          <div className="space-y-6 max-h-[75vh] overflow-y-auto pr-1">
            {/* Status & Quick Action Banner */}
            <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">Current Status</span>
                <div className="flex items-center gap-2 mt-1">
                  <span className={cn(
                    "px-3 py-1 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5",
                    activeTicket.status === "Open" ? "bg-amber-50 text-amber-700 border border-amber-200" :
                    activeTicket.status === "In Progress" ? "bg-sky-50 text-sky-700 border border-sky-200" :
                    activeTicket.status === "On Hold" ? "bg-rose-50 text-rose-700 border border-rose-200" :
                    "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  )}>
                    {activeTicket.status}
                  </span>
                  <span className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider border ${getPriorityBadgeStyle(activeTicket.priority)}`}>
                    {activeTicket.priority} Priority
                  </span>
                </div>
              </div>

              {/* Status Changer Dropdown */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-gray-500">Update Status:</span>
                <select
                  value={activeTicket.status}
                  onChange={(e) => {
                    const nextSt = e.target.value as TicketItem["status"];
                    if (nextSt === "Resolved" || nextSt === "Closed") {
                      setShowResolutionBox(true);
                    } else {
                      handleStatusChange(activeTicket.id, nextSt);
                    }
                  }}
                  className="px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-800 shadow-2xs outline-none cursor-pointer"
                >
                  <option value="Open">Open</option>
                  <option value="In Progress">In Progress</option>
                  <option value="On Hold">On Hold</option>
                  <option value="Resolved">Resolved</option>
                  <option value="Closed">Closed</option>
                </select>
              </div>
            </div>

            {/* Resolution Box if resolving */}
            {showResolutionBox && (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-3">
                <h4 className="text-xs font-black uppercase text-emerald-800 flex items-center gap-1.5">
                  <CheckCircle2 size={16} /> Enter Resolution Notes
                </h4>
                <textarea
                  rows={2}
                  value={resolutionInput}
                  onChange={(e) => setResolutionInput(e.target.value)}
                  placeholder="Describe how the problem was resolved (e.g. replaced power cable, re-installed drivers, reset password)..."
                  className="w-full p-2.5 bg-white border border-emerald-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-emerald-500 outline-none"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowResolutionBox(false)}
                    className="px-3 py-1.5 text-xs font-bold text-gray-500 hover:bg-gray-100 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStatusChange(activeTicket.id, "Resolved", resolutionInput)}
                    className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-lg cursor-pointer shadow-xs"
                  >
                    Complete & Resolve
                  </button>
                </div>
              </div>
            )}

            {/* Ticket Subject and Description */}
            <div className="space-y-2">
              <h3 className="text-base font-black text-gray-900 leading-snug">{activeTicket.title}</h3>
              <div className="p-4 bg-gray-50 rounded-2xl text-xs text-gray-700 leading-relaxed font-medium whitespace-pre-wrap">
                {activeTicket.description}
              </div>
            </div>

            {/* Key Information Cards: Requester, Device, Assignee */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 bg-gray-50 rounded-xl border border-gray-100 space-y-1">
                <span className="text-[10px] font-black uppercase text-gray-400">Requester</span>
                <p className="text-xs font-bold text-gray-900">{activeTicket.requesterName}</p>
                <p className="text-[10px] text-gray-500 truncate">{activeTicket.requesterEmail || "No email"}</p>
                <span className="inline-block mt-1 text-[9px] font-bold text-mainetti-900 bg-mainetti-50 px-2 py-0.5 rounded-md">
                  {activeTicket.sisterConcern || defaultCompany}
                </span>
              </div>

              <div className="p-3.5 bg-gray-50 rounded-xl border border-gray-100 space-y-1">
                <span className="text-[10px] font-black uppercase text-gray-400">Associated Asset</span>
                <p className="text-xs font-bold text-gray-900">{activeTicket.assetName || "General / Unassigned"}</p>
                <p className="text-[10px] font-mono text-gray-500">{activeTicket.assetSerial || "N/A"}</p>
              </div>

              <div className="p-3.5 bg-gray-50 rounded-xl border border-gray-100 space-y-1">
                <span className="text-[10px] font-black uppercase text-gray-400">Assigned Agent</span>
                <p className="text-xs font-bold text-gray-900">{activeTicket.assignedTo || "Unassigned"}</p>
                <select
                  value={activeTicket.assignedTo || ""}
                  onChange={(e) => handleAssigneeChange(activeTicket.id, e.target.value)}
                  className="mt-1 w-full text-[10px] font-bold bg-white border border-gray-200 rounded-lg p-1 outline-none cursor-pointer"
                >
                  <option value="">Select IT Assignee</option>
                  {activeTicket.assignedTo &&
                    activeTicket.assignedTo !== "Unassigned" &&
                    !itEmployees.some((emp) => emp.name === activeTicket.assignedTo) && (
                      <option value={activeTicket.assignedTo}>{activeTicket.assignedTo}</option>
                    )}
                  {itEmployees.map(emp => (
                    <option key={emp.id} value={emp.name}>
                      {emp.name} ({emp.department || "Information Technology"})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Activity and Conversation Thread */}
            <div className="space-y-3 pt-2 border-t border-gray-100">
              <h4 className="text-xs font-black uppercase text-gray-500 tracking-wider flex items-center gap-1.5">
                <MessageSquare size={14} className="text-mainetti-800" />
                Discussion & Activity Timeline ({comments.length})
              </h4>

              <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                {comments.length === 0 ? (
                  <div className="py-6 text-center text-xs text-gray-400 font-medium">
                    No activity notes recorded yet.
                  </div>
                ) : (
                  comments.map((cmt) => (
                    <div 
                      key={cmt.id}
                      className={cn(
                        "p-3 rounded-2xl text-xs space-y-1 border",
                        cmt.isInternal 
                          ? "bg-amber-50/70 border-amber-200 text-amber-950" 
                          : "bg-gray-50 border-gray-100 text-gray-800"
                      )}
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold">
                        <span className="flex items-center gap-1.5 text-gray-900">
                          {cmt.authorName}
                          {cmt.isInternal && (
                            <span className="px-1.5 py-0.2 bg-amber-200 text-amber-800 rounded font-black text-[9px]">
                              Internal Note
                            </span>
                          )}
                        </span>
                        <span className="text-gray-400 font-normal">{formatDate(cmt.createdAt)}</span>
                      </div>
                      <p className="font-medium whitespace-pre-wrap">{cmt.message}</p>
                    </div>
                  ))
                )}
              </div>

              {/* Add Response / Note Form */}
              <form onSubmit={handlePostComment} className="space-y-2 pt-2">
                <textarea 
                  rows={2}
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Post a public response or internal agent note..."
                  className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
                />

                <div className="flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-gray-600 select-none">
                    <input 
                      type="checkbox"
                      checked={isInternalComment}
                      onChange={(e) => setIsInternalComment(e.target.checked)}
                      className="w-4 h-4 rounded text-mainetti-800 focus:ring-mainetti-700 border-gray-300 cursor-pointer"
                    />
                    <span>Mark as Internal Team Note</span>
                  </label>

                  <button
                    type="submit"
                    disabled={submittingComment || !newComment.trim()}
                    className="px-4 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-bold text-xs transition-all shadow-sm shadow-mainetti-950/20 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    {submittingComment ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                    <span>Post Response</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </Modal>
      )}

      {/* Advanced Create Ticket Modal */}
      {isCreateModalOpen && (
        <Modal 
          isOpen={isCreateModalOpen} 
          onClose={() => {
            setIsCreateModalOpen(false);
            setAutoPopulatedNotice(null);
          }}
          title="Open New Support Ticket"
        >
          <form onSubmit={handleCreateTicket} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
            {/* Quick Presets / Template Chips */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-black uppercase text-gray-400 tracking-wider flex items-center justify-between">
                <span>Quick Issue Presets (Click to autofill)</span>
                <span className="text-[10px] text-mainetti-800 font-semibold lowercase">saves time</span>
              </label>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {COMMON_ISSUE_PRESETS.map((preset) => {
                  const IconComp = preset.icon;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => handleApplyPreset(preset)}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-gray-100 hover:bg-mainetti-50 hover:text-mainetti-800 text-gray-700 transition-all shrink-0 flex items-center gap-1.5 border border-gray-200/60 cursor-pointer"
                    >
                      <IconComp size={12} className="text-mainetti-800" />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Smart Asset Selection (Triggers Enrolled User Auto-fill) */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Monitor size={14} className="text-mainetti-800" />
                  Select Associated Asset / Device
                </span>
                <span className="text-[10px] text-emerald-700 font-bold">
                  ★ Auto-detects Enrolled Owner
                </span>
              </label>

              <div className="relative">
                <Monitor className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={17} />
                <select
                  value={newTicketForm.assetId}
                  onChange={(e) => handleSelectAsset(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs sm:text-sm font-semibold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none transition-all cursor-pointer"
                >
                  <option value="">-- None / General Request (No Asset) --</option>
                  {assets.map((asset) => {
                    const ownerName = asset.employee?.name || (asset.employeeId ? "Assigned" : "In Stock");
                    const comp = asset.sisterConcern || defaultCompany;
                    return (
                      <option key={asset.id} value={asset.id}>
                        {asset.name} ({asset.serialNumber}) • Owner: {ownerName} • {comp}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Informative Auto-Population Card */}
              {autoPopulatedNotice && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-medium flex items-start gap-2.5 animate-in fade-in">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p>{autoPopulatedNotice}</p>
                  </div>
                </div>
              )}
            </div>

            {/* Ticket Subject */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider">
                Ticket Title / Subject *
              </label>
              <input 
                type="text" 
                required
                value={newTicketForm.title}
                onChange={(e) => setNewTicketForm(p => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Laptop screen flickering or VPN connectivity failure"
                className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs sm:text-sm font-semibold focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none transition-all"
              />
            </div>

            {/* Category & Priority */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider">
                  Category *
                </label>
                <select
                  value={newTicketForm.category}
                  onChange={(e) => setNewTicketForm(p => ({ ...p, category: e.target.value as TicketItem["category"] }))}
                  className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold focus:bg-white outline-none cursor-pointer"
                >
                  <option value="Hardware">Hardware Incident</option>
                  <option value="Software">Software & SaaS</option>
                  <option value="Network">Network & Wi-Fi</option>
                  <option value="Access">Access & Credentials</option>
                  <option value="Maintenance">Maintenance & Service</option>
                  <option value="General">General Technical Inquiry</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider">
                  Priority Level *
                </label>
                <select
                  value={newTicketForm.priority}
                  onChange={(e) => setNewTicketForm(p => ({ ...p, priority: e.target.value as TicketItem["priority"] }))}
                  className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold focus:bg-white outline-none cursor-pointer"
                >
                  <option value="Low">Low (General guidance)</option>
                  <option value="Medium">Medium (Standard priority)</option>
                  <option value="High">High (Impacting daily work)</option>
                  <option value="Urgent">Urgent (Critical blocker)</option>
                </select>
              </div>
            </div>

            {/* Request Channel / Medium */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider">
                Request Medium / Channel *
              </label>
              <select
                value={newTicketForm.requestChannel}
                onChange={(e) => setNewTicketForm(p => ({ ...p, requestChannel: e.target.value }))}
                className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold focus:bg-white outline-none cursor-pointer"
              >
                <option value="Internal Portal">Internal Portal (Web)</option>
                <option value="WhatsApp">WhatsApp Message</option>
                <option value="Email">Direct Email</option>
                <option value="Phone Call">Phone Call / Voice</option>
                <option value="SMS / Text">SMS / Text Message</option>
                <option value="In-Person">In-Person / Walk-in</option>
                <option value="Teams / Chat">Teams / Office Chat</option>
              </select>
            </div>

            {/* Requester Name & Email (Auto-filled but completely editable & optional) */}
            <div className="p-3.5 bg-gray-50/80 rounded-2xl border border-gray-100 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase text-gray-500 tracking-wider flex items-center gap-1.5">
                  <User size={13} className="text-mainetti-800" />
                  Requester Details (Editable / Optional)
                </span>
                <span className="text-[10px] text-gray-400">Can be custom or enrolled owner</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-gray-400 uppercase">Requester Name *</label>
                  <input 
                    type="text" 
                    required
                    value={newTicketForm.requesterName}
                    onChange={(e) => setNewTicketForm(p => ({ ...p, requesterName: e.target.value }))}
                    placeholder="Staff name"
                    className="w-full p-2 bg-white border border-gray-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-mainetti-800 outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-gray-400 uppercase">Requester Email</label>
                  <input 
                    type="email" 
                    value={newTicketForm.requesterEmail}
                    onChange={(e) => setNewTicketForm(p => ({ ...p, requesterEmail: e.target.value }))}
                    placeholder="employee@mainetti.com"
                    className="w-full p-2 bg-white border border-gray-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-mainetti-800 outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Sister Concern / Company & Assignee */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider">
                  Sister Concern / Company *
                </label>
                <select
                  value={newTicketForm.sisterConcern}
                  onChange={(e) => setNewTicketForm(p => ({ ...p, sisterConcern: e.target.value }))}
                  className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold focus:bg-white outline-none cursor-pointer"
                >
                  {(settings.sisterConcerns && settings.sisterConcerns.length > 0
                    ? settings.sisterConcerns
                    : [{ id: "def", name: defaultCompany, code: "DEF" }]
                  ).map(sc => (
                    <option key={sc.id} value={sc.name}>{sc.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider">
                  Assign To IT Agent (Optional)
                </label>
                <select
                  value={newTicketForm.assignedTo}
                  onChange={(e) => setNewTicketForm(p => ({ ...p, assignedTo: e.target.value }))}
                  className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold focus:bg-white outline-none cursor-pointer"
                >
                  <option value="">Unassigned</option>
                  {itEmployees.map(emp => (
                    <option key={emp.id} value={emp.name}>{emp.name} ({emp.department || "Information Technology"})</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Issue Description */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-gray-500 uppercase tracking-wider">
                Issue Description *
              </label>
              <textarea 
                rows={3}
                required
                value={newTicketForm.description}
                onChange={(e) => setNewTicketForm(p => ({ ...p, description: e.target.value }))}
                placeholder="Provide detailed diagnostic info or error messages..."
                className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
              />
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
              <button 
                type="button" 
                onClick={() => setIsCreateModalOpen(false)}
                className="px-4 py-2.5 text-xs font-bold text-gray-500 hover:text-gray-700 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button 
                type="submit" 
                disabled={submittingTicket || !newTicketForm.title.trim() || !newTicketForm.description.trim()}
                className="px-5 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-mainetti-950/20 disabled:opacity-50 flex items-center gap-2 cursor-pointer"
              >
                {submittingTicket ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
                <span>Submit Ticket</span>
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export default function TicketingSystemPage() {
  return (
    <Suspense fallback={
      <div className="py-20 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-mainetti-800" />
      </div>
    }>
      <TicketingSystemContent />
    </Suspense>
  );
}
