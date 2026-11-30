"use client";

import { Bell, Menu, User, Settings, LogOut, LogIn, X, CheckCircle2, AlertTriangle, ShieldCheck, Building2, Ticket, Wrench, MailCheck, Boxes, Palette, Wifi, Sun, Moon, Terminal, Smartphone, Check, CheckCheck, RotateCcw, BookOpen, PanelLeft, PanelTop, ChevronDown, Camera } from "lucide-react";
import Link from "next/link";
import { useState, useEffect, useMemo, useRef } from "react";
import EmployeeAvatar, { compressAvatarImage } from "@/components/EmployeeAvatar";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { useTheme } from "@/context/ThemeContext";
import { useToast } from "@/context/ToastContext";
import { cn, formatPortalSubtitle, matchesSisterConcern } from "@/lib/utils";
import { collection, onSnapshot } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import BrandLogo from "@/components/BrandLogo";
import CommandPalette from "@/components/CommandPalette";

interface HeaderProps {
  onToggleSidebar: () => void;
}

interface AlertItem {
  id: string;
  type: "warranty" | "license" | "maintenance" | "ticket" | "email" | "accessory" | "isp" | "sim" | "knowledge";
  title: string;
  description: string;
  link: string;
  urgency: "high" | "medium";
}

interface SearchHit {
  id: string;
  kind: "Asset" | "Employee" | "License" | "Ticket" | "Email" | "Accessory" | "ISP" | "SIM" | "Tutorial";
  title: string;
  subtitle: string;
  href: string;
}

export default function Header({ onToggleSidebar }: HeaderProps) {
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [readAlertIds, setReadAlertIds] = useState<string[]>([]);

  // Live Command Palette data state
  const [searchAssets, setSearchAssets] = useState<any[]>([]);
  const [searchEmployees, setSearchEmployees] = useState<any[]>([]);
  const [searchLicenses, setSearchLicenses] = useState<any[]>([]);
  const [searchTickets, setSearchTickets] = useState<any[]>([]);
  const [searchEmails, setSearchEmails] = useState<any[]>([]);
  const [searchAccessories, setSearchAccessories] = useState<any[]>([]);
  const [searchIsps, setSearchIsps] = useState<any[]>([]);
  const [searchSims, setSearchSims] = useState<any[]>([]);
  const [searchKnowledge, setSearchKnowledge] = useState<any[]>([]);

  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const profilePhotoInputRef = useRef<HTMLInputElement>(null);

  const { user, signIn, logout, isAdmin, userRole, canRead, authError, clearAuthError, updateUserPhoto } = useAuth();
  const { settings, activeSisterConcern, setActiveSisterConcern, navLayout, toggleNavLayout, updateSettings } = useSettings();
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();
  const router = useRouter();

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressAvatarImage(file, 200);
      const res = await updateUserPhoto(compressed);
      if (res.ok) {
        toast.info("Profile picture updated successfully!");
      } else {
        toast.error(res.error || "Failed to update profile picture.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to process image.");
    }
    if (e.target) e.target.value = "";
  };

  const handleToggleNavLayout = () => {
    const nextLabel = navLayout === "top" ? "Left Sidebar" : "Top Navigation Bar";
    toggleNavLayout();
    toast.info(`Switched to ${nextLabel}`);
  };

  const cycleSidebarTheme = async () => {
    const order: Array<"slate" | "light" | "burgundy"> = ["slate", "light", "burgundy"];
    const current = (settings.sidebarTheme || "slate") as "slate" | "light" | "burgundy";
    const next = order[(order.indexOf(current) + 1) % order.length];
    try {
      await updateSettings({ sidebarTheme: next });
      toast.info(`Sidebar theme: ${next}`);
    } catch {}
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsCommandOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setIsCommandOpen(false);
        setIsNotificationsOpen(false);
        setIsProfileOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const defaultCompany =
    settings.sisterConcerns?.find((sc) => sc.isDefault)?.name ||
    settings.sisterConcerns?.[0]?.name ||
    settings.companyName ||
    "Mainetti Bangladesh Ltd.";
  const currencyCode = settings.currency || "BDT";

  const readStorageKey = useMemo(() => {
    const uid = user?.uid || user?.email || "default";
    return `itam_read_notifications_${uid}`;
  }, [user?.uid, user?.email]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(readStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setReadAlertIds(parsed.filter((v): v is string => typeof v === "string"));
          return;
        }
      }
      setReadAlertIds([]);
    } catch {
      setReadAlertIds([]);
    }
  }, [readStorageKey]);

  const persistReadIds = (nextIds: string[]) => {
    setReadAlertIds(nextIds);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(readStorageKey, JSON.stringify(nextIds));
      } catch {}
    }
  };

  const markAlertRead = (alertId: string) => {
    if (readAlertIds.includes(alertId)) return;
    persistReadIds([...readAlertIds, alertId]);
  };

  const markAllAlertsRead = () => {
    const merged = Array.from(new Set([...readAlertIds, ...alerts.map((a) => a.id)]));
    persistReadIds(merged);
  };

  const restoreReadAlerts = () => {
    const currentAlertIdSet = new Set(alerts.map((a) => a.id));
    persistReadIds(readAlertIds.filter((id) => !currentAlertIdSet.has(id)));
  };

  const readIdSet = useMemo(() => new Set(readAlertIds), [readAlertIds]);

  const unreadAlerts = useMemo(() => {
    const isPermitted = (type: AlertItem["type"]) => {
      switch (type) {
        case "warranty": return canRead("assets");
        case "license": return canRead("software");
        case "maintenance": return canRead("maintenance");
        case "ticket": return canRead("tickets");
        case "email": return canRead("emails");
        case "accessory": return canRead("accessories");
        case "isp": return canRead("internet");
        case "sim": return canRead("sim_cards");
        case "knowledge": return canRead("knowledge_base");
        default: return true;
      }
    };
    return alerts
      .filter((a) => !readIdSet.has(a.id) && isPermitted(a.type))
      .sort((a, b) => (a.urgency === "high" && b.urgency !== "high" ? -1 : b.urgency === "high" && a.urgency !== "high" ? 1 : 0));
  }, [alerts, readIdSet, canRead]);

  const dismissedActiveCount = useMemo(() => {
    const isPermitted = (type: AlertItem["type"]) => {
      switch (type) {
        case "warranty": return canRead("assets");
        case "license": return canRead("software");
        case "maintenance": return canRead("maintenance");
        case "ticket": return canRead("tickets");
        case "email": return canRead("emails");
        case "accessory": return canRead("accessories");
        case "isp": return canRead("internet");
        case "sim": return canRead("sim_cards");
        case "knowledge": return canRead("knowledge_base");
        default: return true;
      }
    };
    return alerts.filter((a) => readIdSet.has(a.id) && isPermitted(a.type)).length;
  }, [alerts, readIdSet, canRead]);

  // Real-time alert listener for warranties, licenses, maintenance, and tickets
  useEffect(() => {
    if (!user) {
      setAlerts([]);
      setSearchAssets([]);
      setSearchEmployees([]);
      setSearchLicenses([]);
      setSearchTickets([]);
      setSearchEmails([]);
      setSearchAccessories([]);
      setSearchIsps([]);
      setSearchSims([]);
      setSearchKnowledge([]);
      return;
    }

    const now = new Date();

    // 1. Assets warranty alerts + search cache
    const unsubAssets = onSnapshot(collection(db, "assets"), (snapshot) => {
      const assetDocs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as any));
      setSearchAssets(assetDocs);

      const assetAlerts: AlertItem[] = [];
      assetDocs.forEach((data) => {
        if (!matchesSisterConcern(data.sisterConcern, activeSisterConcern, defaultCompany)) return;

        if (data.warrantyExpiry && data.status !== "Archived" && data.status !== "Damaged / Store") {
          const expDate = new Date(data.warrantyExpiry);
          if (!isNaN(expDate.getTime())) {
            const diffDays = Math.ceil((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
            if (diffDays < 0) {
              assetAlerts.push({
                id: `warr-exp-${data.id}`,
                type: "warranty",
                title: "Warranty Expired",
                description: `${data.name}${data.serialNumber ? ` (${data.serialNumber})` : ""} warranty expired ${Math.abs(diffDays)} days ago.`,
                link: "/assets",
                urgency: "high"
              });
            } else if (diffDays <= 30) {
              assetAlerts.push({
                id: `warr-soon-${data.id}`,
                type: "warranty",
                title: "Warranty Expiring Soon",
                description: `${data.name}${data.serialNumber ? ` (${data.serialNumber})` : ""} warranty expires in ${diffDays} days.`,
                link: "/assets",
                urgency: "medium"
              });
            }
          }
        }
      });

      setAlerts(prev => [
        ...prev.filter(a => a.type !== "warranty"),
        ...assetAlerts.slice(0, 25)
      ]);
    });

    // 2. Software Licenses expiry & capacity alerts + search cache
    const unsubLicenses = onSnapshot(collection(db, "licenses"), (snapshot) => {
      const licDocs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as any));
      setSearchLicenses(licDocs);

      const licenseAlerts: AlertItem[] = [];
      licDocs.forEach((data) => {
        if (!matchesSisterConcern(data.sisterConcern, activeSisterConcern, defaultCompany)) return;

        const maxSeats = Number(data.maxInstallations ?? data.totalSeats) || 0;
        const usedSeats = Array.isArray(data.assignedUsers)
          ? data.assignedUsers.length
          : (Number(data.installations ?? data.usedSeats) || 0);

        if (maxSeats > 0 && usedSeats / maxSeats >= 0.9) {
          licenseAlerts.push({
            id: `lic-seat-${data.id}`,
            type: "license",
            title: "License Capacity Alert",
            description: `${data.name} is at ${Math.round((usedSeats / maxSeats) * 100)}% seat capacity (${usedSeats}/${maxSeats}).`,
            link: "/software",
            urgency: usedSeats >= maxSeats ? "high" : "medium"
          });
        }

        if (data.expiryDate) {
          const expDate = new Date(data.expiryDate);
          if (!isNaN(expDate.getTime())) {
            const diffDays = Math.ceil((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
            if (diffDays < 0) {
              licenseAlerts.push({
                id: `lic-exp-${data.id}`,
                type: "license",
                title: "License Expired",
                description: `${data.name} subscription expired ${Math.abs(diffDays)} days ago.`,
                link: "/software",
                urgency: "high"
              });
            } else if (diffDays <= 30) {
              licenseAlerts.push({
                id: `lic-soon-${data.id}`,
                type: "license",
                title: "License Expiring Soon",
                description: `${data.name} expires in ${diffDays} days (${data.expiryDate}).`,
                link: "/software",
                urgency: "medium"
              });
            }
          }
        }
      });

      setAlerts(prev => [
        ...prev.filter(a => a.type !== "license"),
        ...licenseAlerts.slice(0, 25)
      ]);
    });

    // 3. Overdue Maintenance alerts
    const unsubMaintenance = onSnapshot(collection(db, "maintenance"), (snapshot) => {
      const maintAlerts: AlertItem[] = [];
      snapshot.docs.forEach((docSnap) => {
        const data = docSnap.data();
        if (!matchesSisterConcern(data.sisterConcern || data.asset?.sisterConcern, activeSisterConcern, defaultCompany)) return;

        if (data.status !== "Completed" && data.status !== "Cancelled" && data.scheduledDate) {
          const sched = new Date(data.scheduledDate);
          if (!isNaN(sched.getTime())) {
            const diffDays = Math.ceil((sched.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
            if (diffDays < 0) {
              maintAlerts.push({
                id: `maint-overdue-${docSnap.id}`,
                type: "maintenance",
                title: "Overdue Maintenance",
                description: `${data.asset?.name || "Hardware"} (${data.maintenanceType || "Service"}) overdue by ${Math.abs(diffDays)} days.`,
                link: "/maintenance",
                urgency: "high"
              });
            }
          }
        }
      });

      setAlerts(prev => [
        ...prev.filter(a => a.type !== "maintenance"),
        ...maintAlerts.slice(0, 20)
      ]);
    });

    // 4. Urgent / High Priority Open Tickets + search cache
    const unsubTickets = onSnapshot(collection(db, "tickets"), (snapshot) => {
      const ticketDocs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as any));
      setSearchTickets(ticketDocs);

      const ticketAlerts: AlertItem[] = [];
      ticketDocs.forEach((data) => {
        if (!matchesSisterConcern(data.sisterConcern, activeSisterConcern, defaultCompany)) return;

        const isOpen = data.status !== "Resolved" && data.status !== "Closed";
        if (isOpen && (data.priority === "Urgent" || data.priority === "High")) {
          ticketAlerts.push({
            id: `tkt-${data.id}`,
            type: "ticket",
            title: `${data.priority} Priority Ticket`,
            description: `${data.ticketNumber || "Ticket"}: ${data.title}`,
            link: "/tickets",
            urgency: data.priority === "Urgent" ? "high" : "medium"
          });
        }
      });

      setAlerts(prev => [
        ...prev.filter(a => a.type !== "ticket"),
        ...ticketAlerts.slice(0, 20)
      ]);
    });

    // 5. Employees search cache
    const unsubEmployees = onSnapshot(collection(db, "employees"), (snapshot) => {
      setSearchEmployees(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as any)));
    });

    // 6. Email & Security Accounts alerts + search cache
    const unsubEmails = onSnapshot(collection(db, "email_accounts"), (snapshot) => {
      const emailDocs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as any));
      setSearchEmails(emailDocs);

      const emailAlerts: AlertItem[] = [];
      emailDocs.forEach((data) => {
        if (!matchesSisterConcern(data.sisterConcern, activeSisterConcern, defaultCompany)) return;
        if (data.accountStatus !== "Active") return;

        if (data.accountType === "User Mailbox" && data.duoStatus !== "Enrolled") {
          emailAlerts.push({
            id: `email-duo-${data.id}`,
            type: "email",
            title: "Missing Duo MFA",
            description: `${data.email} has Duo status "${data.duoStatus || "Not Enrolled"}".`,
            link: "/emails",
            urgency: "high"
          });
        } else if (data.accountType === "User Mailbox" && (data.cynetStatus ?? data.signetStatus) !== "Protected") {
          const cynetVal = data.cynetStatus ?? data.signetStatus ?? "Unprotected";
          emailAlerts.push({
            id: `email-cynet-${data.id}`,
            type: "email",
            title: "Cynet Security Gap",
            description: `${data.email} has Cynet status "${cynetVal}".`,
            link: "/emails",
            urgency: "medium"
          });
        } else if (
          data.vpnStatus === "Enrolled" &&
          (data.employeeStatus === "Inactive" || data.employeeStatus === "Terminated")
        ) {
          emailAlerts.push({
            id: `email-vpn-${data.id}`,
            type: "email",
            title: "Revoke FortiClient VPN",
            description: `${data.email} still has active VPN access for offboarded staff.`,
            link: "/emails",
            urgency: "high"
          });
        }
      });

      setAlerts(prev => [
        ...prev.filter(a => a.type !== "email"),
        ...emailAlerts.slice(0, 20)
      ]);
    });

    // 7. Accessories & Stock low-stock alerts + search cache
    const unsubAccessories = onSnapshot(collection(db, "accessories"), (snapshot) => {
      const accDocs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as any));
      setSearchAccessories(accDocs);

      const accAlerts: AlertItem[] = [];
      accDocs.forEach((data) => {
        if (!matchesSisterConcern(data.sisterConcern, activeSisterConcern, defaultCompany)) return;

        const totalQty = Number(data.totalQty) || 0;
        const issuedQty = Number(data.issuedQty) || 0;
        const minStock = Number(data.minStockLevel) || 0;
        const available = Math.max(0, totalQty - issuedQty);

        if (available <= minStock) {
          accAlerts.push({
            id: `acc-low-${data.id}`,
            type: "accessory",
            title: available === 0 ? "Out of Stock" : "Low Stock Alert",
            description: `${data.name} (${data.sku || data.category}) has ${available} available (min ${minStock}).`,
            link: "/accessories",
            urgency: available === 0 ? "high" : "medium"
          });
        }
      });

      setAlerts(prev => [
        ...prev.filter(a => a.type !== "accessory"),
        ...accAlerts.slice(0, 20)
      ]);
    });

    // 8. ISP Connections outage & renewal alerts + search cache
    const unsubIsps = onSnapshot(collection(db, "isp_connections"), (snapshot) => {
      const ispDocs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as any));
      setSearchIsps(ispDocs);

      const ispAlerts: AlertItem[] = [];
      ispDocs.forEach((data) => {
        if (!matchesSisterConcern(data.sisterConcern, activeSisterConcern, defaultCompany)) return;

        if (data.status === "Down") {
          ispAlerts.push({
            id: `isp-down-${data.id}`,
            type: "isp",
            title: "ISP Link Down",
            description: `${data.providerName} at ${data.location} (${data.role || "Primary"}) is currently Down.`,
            link: "/internet",
            urgency: "high",
          });
        } else if (data.contractExpiry && data.status !== "Disconnected") {
          const expDate = new Date(data.contractExpiry);
          if (!isNaN(expDate.getTime())) {
            const diffDays = Math.ceil((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
            if (diffDays <= 30) {
              ispAlerts.push({
                id: `isp-exp-${data.id}`,
                type: "isp",
                title: diffDays < 0 ? "ISP Contract Expired" : "ISP Renewal Due Soon",
                description: `${data.providerName} (${data.location}) ${diffDays < 0 ? `expired ${Math.abs(diffDays)}d ago` : `expires in ${diffDays}d`}.`,
                link: "/internet",
                urgency: diffDays < 0 ? "high" : "medium",
              });
            }
          }
        }
      });

      setAlerts(prev => [
        ...prev.filter(a => a.type !== "isp"),
        ...ispAlerts.slice(0, 20)
      ]);
    });

    // 9. Corporate SIM cards search cache
    const unsubSims = onSnapshot(collection(db, "sim_cards"), (snapshot) => {
      setSearchSims(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as any)));
    });

    // 10. SIM Over-Limit Billing Review Alerts
    const unsubSimBills = onSnapshot(collection(db, "sim_bills"), (snapshot) => {
      const simAlerts: AlertItem[] = [];
      snapshot.docs.forEach((docSnap) => {
        const data = docSnap.data();
        if (!matchesSisterConcern(data.sisterConcern, activeSisterConcern, defaultCompany)) return;

        const excess = Number(data.excessAmount) || 0;
        const handlingStatus = data.excessHandling ?? data.excessStatus;
        if (excess > 0 && handlingStatus === "Pending Review") {
          simAlerts.push({
            id: `sim-over-${docSnap.id}`,
            type: "sim",
            title: "SIM Credit Limit Exceeded",
            description: `${data.employeeName || data.mobileNumber} (${data.billingMonth}) over limit by ${currencyCode} ${excess.toLocaleString()}.`,
            link: "/sim-cards",
            urgency: "high",
          });
        }
      });

      setAlerts(prev => [
        ...prev.filter(a => a.type !== "sim"),
        ...simAlerts.slice(0, 20)
      ]);
    });

    // 11. Knowledge Base newly uploaded tutorials (last 7 days) + search cache
    const unsubKnowledge = onSnapshot(collection(db, "knowledge_base"), (snapshot) => {
      const kbDocs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as any));
      setSearchKnowledge(kbDocs);

      const kbAlerts: AlertItem[] = [];
      kbDocs.forEach((data) => {
        if (!matchesSisterConcern(data.sisterConcern, activeSisterConcern, defaultCompany)) return;
        const rawDate = data.createdAt;
        let createdDate: Date | null = null;
        if (rawDate && typeof rawDate?.toDate === "function") {
          createdDate = rawDate.toDate();
        } else if (rawDate && typeof rawDate?.seconds === "number") {
          createdDate = new Date(rawDate.seconds * 1000);
        } else if (rawDate) {
          const parsed = new Date(rawDate);
          if (!isNaN(parsed.getTime())) createdDate = parsed;
        }
        if (createdDate && now.getTime() - createdDate.getTime() <= 7 * 24 * 60 * 60 * 1000) {
          const ext = (data.fileExtension || (data.externalUrl ? "LINK" : "GUIDE")).toUpperCase();
          kbAlerts.push({
            id: `kb-new-${data.id}`,
            type: "knowledge",
            title: `New ${ext} Tutorial`,
            description: `${data.title || "IT Guide"} (${data.category || "General"})`,
            link: `/knowledge-base?open=${data.id}`,
            urgency: "medium",
          });
        }
      });

      setAlerts(prev => [
        ...prev.filter(a => a.type !== "knowledge"),
        ...kbAlerts.slice(0, 10)
      ]);
    });

    return () => {
      unsubAssets();
      unsubLicenses();
      unsubMaintenance();
      unsubTickets();
      unsubEmployees();
      unsubEmails();
      unsubAccessories();
      unsubIsps();
      unsubSims();
      unsubSimBills();
      unsubKnowledge();
    };
  }, [user, activeSisterConcern, defaultCompany, currencyCode]);

  const allPaletteRecords: SearchHit[] = useMemo(() => {
    const hits: SearchHit[] = [];
    if (canRead("internet")) {
      searchIsps.forEach((isp) =>
        hits.push({
          id: `isp-${isp.id}`,
          kind: "ISP",
          title: `${isp.providerName}${isp.connectionLabel ? ` (${isp.connectionLabel})` : ""}`,
          subtitle: `${isp.location} · ${isp.bandwidth || isp.connectionType}${isp.publicIp ? ` · ${isp.publicIp}` : ""} · ${isp.status}`,
          href: "/internet",
        })
      );
    }
    if (canRead("sim_cards")) {
      searchSims.forEach((sim) =>
        hits.push({
          id: `sim-${sim.id}`,
          kind: "SIM",
          title: `${sim.mobileNumber}${sim.employeeName ? ` — ${sim.employeeName}` : ""}`,
          subtitle: `${sim.operator || "SIM"} · Limit: ${(Number(sim.creditLimit) || 0).toLocaleString()} · ${sim.status}`,
          href: "/sim-cards",
        })
      );
    }
    if (canRead("assets")) {
      searchAssets.forEach((a) =>
        hits.push({
          id: `asset-${a.id}`,
          kind: "Asset",
          title: a.name,
          subtitle: `SN: ${a.serialNumber || "N/A"}${a.hostName ? ` · Host: ${a.hostName}` : ""} · ${a.status}${a.ipAddress ? ` · ${a.ipAddress}` : ""}`,
          href: `/assets?search=${encodeURIComponent(a.serialNumber || a.name)}`,
        })
      );
    }
    if (canRead("employees")) {
      searchEmployees.forEach((e) =>
        hits.push({
          id: `emp-${e.id}`,
          kind: "Employee",
          title: e.name,
          subtitle: `${e.department || "Staff"} · ${e.email}`,
          href: "/employees",
        })
      );
    }
    if (canRead("software")) {
      searchLicenses.forEach((l) =>
        hits.push({
          id: `lic-${l.id}`,
          kind: "License",
          title: l.name,
          subtitle: `Expires: ${l.expiryDate || "N/A"}`,
          href: "/software",
        })
      );
    }
    if (canRead("emails")) {
      searchEmails.forEach((em) =>
        hits.push({
          id: `eml-${em.id}`,
          kind: "Email",
          title: em.email,
          subtitle: `Duo: ${em.duoStatus || "N/A"} · VPN: ${em.vpnStatus || "Not Enrolled"}`,
          href: "/emails",
        })
      );
    }
    if (canRead("accessories")) {
      searchAccessories.forEach((acc) => {
        const available = Math.max(0, (Number(acc.totalQty) || 0) - (Number(acc.issuedQty) || 0));
        hits.push({
          id: `acc-${acc.id}`,
          kind: "Accessory",
          title: acc.name,
          subtitle: `${acc.category || "Accessory"} · ${available} available`,
          href: "/accessories",
        });
      });
    }
    if (canRead("tickets")) {
      searchTickets.forEach((t) =>
        hits.push({
          id: `tkt-${t.id}`,
          kind: "Ticket",
          title: t.title,
          subtitle: `${t.ticketNumber || "Ticket"} · ${t.status}`,
          href: "/tickets",
        })
      );
    }
    if (canRead("knowledge_base")) {
      searchKnowledge.forEach((kb) =>
        hits.push({
          id: `kb-${kb.id}`,
          kind: "Tutorial",
          title: kb.title || "IT Tutorial",
          subtitle: `${(kb.fileExtension || "GUIDE").toUpperCase()} · ${kb.category || "General"}`,
          href: `/knowledge-base?open=${kb.id}`,
        })
      );
    }
    return hits;
  }, [searchAssets, searchEmployees, searchLicenses, searchEmails, searchAccessories, searchTickets, searchIsps, searchSims, searchKnowledge, canRead]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    try {
      await signIn();
    } catch {
      // Error message is set in authError
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await logout();
      setIsProfileOpen(false);
      router.push("/");
    } catch (error) {
      console.error("Error signing out:", error);
    }
  };

  const navigateTo = (path: string) => {
    setIsProfileOpen(false);
    setIsNotificationsOpen(false);
    router.push(path);
  };

  const userDisplayName = user?.displayName || "Ronju Ahamed";
  const userEmail = user?.email || "ronjuahamed24@gmail.com";
  const userInitials = userDisplayName.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2);

  return (
    <>
    <header className="relative h-16 sm:h-[74px] bg-white dark:bg-slate-900 border-b border-gray-200/80 dark:border-slate-800 flex items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 sticky top-0 z-40 shrink-0 transition-colors shadow-xs">
      {/* Background Mainetti Building Watermark Image */}
      <div 
        className="absolute inset-0 bg-center bg-cover opacity-15 dark:opacity-10 pointer-events-none"
        style={{ backgroundImage: `url('/assets/aistudio/8a9603b4-124f-4884-b08d-d43ae10ee989_3c78c7f1.webp')` }}
      />
      
      {/* Header Content Wrapper (100% Opaque, High Contrast) */}
      <div className="relative z-10 flex items-center justify-between w-full h-full gap-3">
      {/* Left Area: Mobile Hamburger Button & Top-Mode Brand Lockup */}
      <div className="flex items-center gap-3 xl:gap-5 min-w-0">
        <button 
          onClick={onToggleSidebar}
          aria-label="Open Navigation Menu"
          className="p-2.5 text-gray-600 dark:text-slate-300 hover:text-mainetti-800 hover:bg-mainetti-50 dark:hover:bg-slate-800 active:bg-mainetti-100 rounded-xl transition-all lg:hidden active:scale-95 cursor-pointer shrink-0"
        >
          <Menu size={22} />
        </button>

        {/* Mobile Brand Lockup */}
        <div className="flex items-center gap-2.5 lg:hidden min-w-0">
          <div className="w-8 h-8 flex items-center justify-center overflow-hidden shrink-0 bg-transparent">
            <BrandLogo size={30} tone="auto" />
          </div>
          <span className="text-sm font-bold text-gray-900 dark:text-white tracking-tight truncate max-w-[160px] sm:max-w-[220px]">
            Mainetti Bangladesh
          </span>
        </div>

        {/* Desktop Two-Tier Brand Lockup (visible when Top Navigation Bar is active) */}
        {navLayout === "top" && (
          <div className="hidden lg:flex items-center gap-3.5 shrink-0">
            <Link
              href="/"
              prefetch={false}
              className="flex items-center gap-2.5 group outline-none shrink-0"
            >
              <div className="w-10 h-10 flex items-center justify-center overflow-hidden shrink-0 group-hover:scale-105 transition-transform">
                <BrandLogo size={38} tone="auto" className="w-9 h-9" />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-[15px] font-black tracking-tight text-slate-900 dark:text-white leading-tight whitespace-nowrap">
                  Mainetti Bangladesh
                </span>
                <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 leading-tight whitespace-nowrap">
                  IT Operations &amp; Assets
                </span>
              </div>
            </Link>

            <div className="w-[2px] h-8 bg-[#851435]/80 dark:bg-rose-500/75 rounded-full shrink-0" />

            <div className="flex flex-col min-w-0">
              <span className="text-[16px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight whitespace-nowrap">
                {formatPortalSubtitle(settings.portalSubtitle)}
              </span>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight truncate max-w-[180px] xl:max-w-[240px]">
                {settings.divisionName || "IT Service Management"}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Center/Right Area: Sister Concern Switcher, Layout Toggle, Theme, Notifications & User Profile */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">

        {/* Sister Concern Switcher Dropdown */}
        <div className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-gray-50 dark:bg-slate-950 hover:bg-gray-100 dark:hover:bg-slate-800 border border-gray-200 dark:border-slate-800 rounded-xl transition-all shadow-2xs">
          <Building2 size={15} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
          <div className="flex flex-col text-left">
            <span className="text-[9px] font-bold uppercase text-gray-400 tracking-wider hidden sm:block leading-none mb-0.5">Sister Concern</span>
            <select
              value={activeSisterConcern}
              onChange={(e) => setActiveSisterConcern(e.target.value)}
              className="bg-transparent text-xs font-bold text-gray-800 dark:text-slate-100 outline-none cursor-pointer pr-1 truncate max-w-[120px] sm:max-w-[165px]"
              title="Filter by Company / Sister Concern"
            >
              <option value="All">All Sister Concerns</option>
              {(settings.sisterConcerns || []).map((sc) => (
                <option key={sc.id} value={sc.name}>
                  {sc.name} ({sc.code})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 1-Click Navigation Layout Switcher (Top Navigation Bar <-> Left Sidebar) */}
        <button
          type="button"
          onClick={handleToggleNavLayout}
          title={navLayout === "top" ? "Switch to Left Sidebar Menu" : "Switch to Top Navigation Bar"}
          aria-label={navLayout === "top" ? "Switch to Left Sidebar Menu" : "Switch to Top Navigation Bar"}
          className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-950 hover:bg-mainetti-50 dark:hover:bg-slate-800 hover:border-mainetti-200 text-xs font-semibold text-gray-700 dark:text-slate-200 hover:text-mainetti-800 dark:hover:text-rose-300 transition-all cursor-pointer whitespace-nowrap shrink-0"
        >
          {navLayout === "top" ? (
            <>
              <PanelLeft size={15} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
              <span>Sidebar</span>
            </>
          ) : (
            <>
              <PanelTop size={15} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
              <span>Top Menu</span>
            </>
          )}
        </button>

        {/* Dark / Light Workspace Theme Toggle */}
        <button
          type="button"
          onClick={() => {
            toggleTheme();
            toast.info(theme === "dark" ? "Light Mode Enabled" : "Dark Mode Enabled");
          }}
          title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          aria-label="Toggle Dark Mode"
          className="p-2 rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-950 hover:bg-mainetti-50 dark:hover:bg-slate-800 text-gray-700 dark:text-amber-300 transition-all cursor-pointer shrink-0"
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        {/* TUI Command Palette Trigger (Mobile / Quick Click) */}
        <button
          type="button"
          onClick={() => setIsCommandOpen(true)}
          title="Command Palette (Ctrl + K)"
          aria-label="Open Command Palette"
          className="p-2 rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-950 hover:bg-mainetti-50 dark:hover:bg-slate-800 text-gray-700 dark:text-slate-300 transition-all cursor-pointer md:hidden shrink-0"
        >
          <Terminal size={16} />
        </button>

        {/* 1-Click Sidebar Theme Switcher (only shown when Left Sidebar is active) */}
        {navLayout === "sidebar" && (
          <button
            type="button"
            onClick={cycleSidebarTheme}
            title={`Switch Sidebar Theme (Current: ${settings.sidebarTheme || "slate"})`}
            className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-950 hover:bg-mainetti-50 dark:hover:bg-slate-800 hover:border-mainetti-200 text-xs font-semibold text-gray-700 dark:text-slate-200 hover:text-mainetti-800 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <Palette size={15} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
            <span className="capitalize hidden xl:inline">{settings.sidebarTheme || "slate"}</span>
          </button>
        )}

        {/* Notifications Dropdown */}
        <div className="relative">
          <button 
            onClick={() => {
              setIsNotificationsOpen(prev => !prev);
              setIsProfileOpen(false);
            }}
            aria-label="View notifications"
            className={cn(
              "relative p-2.5 rounded-xl transition-all cursor-pointer active:scale-95",
              isNotificationsOpen 
                ? "bg-mainetti-50 dark:bg-slate-800 text-mainetti-800 dark:text-rose-400" 
                : "text-gray-500 dark:text-slate-400 hover:bg-gray-50 dark:hover:bg-slate-800 hover:text-gray-800 dark:hover:text-slate-100"
            )}
          >
            <Bell size={20} />
            {unreadAlerts.length > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] bg-red-600 text-white font-bold text-[10px] rounded-full flex items-center justify-center px-1 border-2 border-white dark:border-slate-900 shadow-xs tabular-nums">
                {unreadAlerts.length > 99 ? "99+" : unreadAlerts.length}
              </span>
            )}
          </button>

          {isNotificationsOpen && (
            <>
              {/* Backdrop */}
              <div 
                className="fixed inset-0 z-40" 
                onClick={() => setIsNotificationsOpen(false)}
              />
              
              {/* Dropdown Menu */}
              <div className="absolute top-full right-0 mt-3 w-80 sm:w-96 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl shadow-2xl p-4 z-50 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-gray-100 dark:border-slate-800 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Bell size={16} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
                    <h4 className="font-bold text-gray-900 dark:text-slate-100 text-sm truncate">
                      Notifications
                    </h4>
                    <span className="text-xs font-semibold text-gray-400 dark:text-slate-500 tabular-nums shrink-0">
                      ({unreadAlerts.length})
                    </span>
                  </div>

                  {unreadAlerts.length > 0 && (
                    <button
                      type="button"
                      onClick={markAllAlertsRead}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-mainetti-800 dark:text-rose-300 hover:bg-mainetti-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <CheckCheck size={13} />
                      <span>Mark all read</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-0.5">
                  {unreadAlerts.length === 0 ? (
                    <div className="py-8 text-center text-gray-400 space-y-1.5">
                      <CheckCircle2 size={24} className="mx-auto text-emerald-500 mb-1" />
                      <p className="text-xs font-bold text-gray-700 dark:text-slate-200">
                        You&apos;re all caught up
                      </p>
                      <p className="text-[11px] text-gray-400 dark:text-slate-500">
                        No unread alerts or expiry notifications.
                      </p>
                    </div>
                  ) : (
                    unreadAlerts.map((alert) => (
                      <div 
                        key={alert.id}
                        className={cn(
                          "group relative flex items-start gap-2.5 p-3 rounded-xl transition-all border",
                          alert.urgency === "high"
                            ? "bg-red-50/55 dark:bg-rose-950/30 hover:bg-red-50 dark:hover:bg-rose-950/45 border-red-200/75 dark:border-rose-900/60"
                            : "bg-amber-50/55 dark:bg-amber-950/25 hover:bg-amber-50 dark:hover:bg-amber-950/40 border-amber-200/75 dark:border-amber-900/50"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            markAlertRead(alert.id);
                            navigateTo(alert.link);
                          }}
                          className="flex-1 min-w-0 text-left space-y-1 cursor-pointer"
                        >
                          <p className={cn(
                            "text-xs font-semibold flex items-center gap-1.5",
                            alert.urgency === "high" ? "text-red-700 dark:text-rose-300" : "text-amber-700 dark:text-amber-300"
                          )}>
                            {alert.type === "maintenance" ? <Wrench size={13} className="shrink-0" /> :
                             alert.type === "ticket" ? <Ticket size={13} className="shrink-0" /> :
                             alert.type === "license" ? <ShieldCheck size={13} className="shrink-0" /> :
                             alert.type === "email" ? <MailCheck size={13} className="shrink-0" /> :
                             alert.type === "accessory" ? <Boxes size={13} className="shrink-0" /> :
                             alert.type === "isp" ? <Wifi size={13} className="shrink-0" /> :
                             alert.type === "sim" ? <Smartphone size={13} className="shrink-0" /> :
                             alert.type === "knowledge" ? <BookOpen size={13} className="shrink-0" /> :
                             <AlertTriangle size={13} className="shrink-0" />}
                            <span className="truncate">{alert.title}</span>
                          </p>
                          <p className="text-xs text-gray-700 dark:text-slate-300 leading-snug">
                            {alert.description}
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            markAlertRead(alert.id);
                          }}
                          title="Mark as read"
                          aria-label={`Mark "${alert.title}" as read`}
                          className="p-1.5 rounded-lg text-gray-400 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-white/90 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                        >
                          <Check size={14} />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="pt-3 border-t border-gray-100 dark:border-slate-800 mt-3 flex items-center justify-between gap-2 text-xs font-semibold px-1">
                  <div className="flex items-center gap-3">
                    {canRead("audit") && (
                      <button 
                        type="button"
                        onClick={() => navigateTo("/audit")}
                        className="text-mainetti-800 dark:text-rose-400 hover:text-mainetti-950 dark:hover:text-rose-300 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Floor Audit →
                      </button>
                    )}
                    {canRead("tickets") && (
                      <button 
                        type="button"
                        onClick={() => navigateTo("/tickets")}
                        className="text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Tickets
                      </button>
                    )}
                  </div>
                  {dismissedActiveCount > 0 && (
                    <button
                      type="button"
                      onClick={restoreReadAlerts}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-400 dark:text-slate-500 hover:text-gray-700 dark:hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw size={11} />
                      <span>Restore ({dismissedActiveCount})</span>
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="h-6 w-px bg-gray-200 dark:bg-slate-800"></div>

        {/* User Account / Profile Menu */}
        <div className="relative">
          {user ? (
            <>
              <button 
                onClick={() => {
                  setIsProfileOpen(prev => !prev);
                  setIsNotificationsOpen(false);
                }}
                aria-label="Open profile menu"
                className={cn(
                  "flex items-center gap-2.5 p-1.5 pr-2.5 rounded-xl border border-transparent transition-all cursor-pointer active:scale-95",
                  isProfileOpen
                    ? "bg-gray-100 dark:bg-slate-800 border-gray-200 dark:border-slate-700"
                    : "hover:bg-gray-50 dark:hover:bg-slate-800 hover:border-gray-200/80 dark:hover:border-slate-700"
                )}
              >
                <EmployeeAvatar name={userDisplayName} photoUrl={(user as any)?.photoUrl} size="sm" />
                <div className="hidden lg:block text-left">
                  <p className="text-sm font-bold text-gray-900 dark:text-slate-100 leading-tight whitespace-nowrap">{userDisplayName}</p>
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest">
                    {isAdmin ? "Administrator" : userRole || "User"}
                  </p>
                </div>
                <ChevronDown size={14} className={cn("hidden lg:block text-gray-400 transition-transform", isProfileOpen && "rotate-180")} />
              </button>

              {isProfileOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-40" 
                    onClick={() => setIsProfileOpen(false)}
                  />
                  <div className="absolute top-full right-0 mt-3 w-72 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl shadow-2xl p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                    <div className="p-3.5 border-b border-gray-100 dark:border-slate-800 mb-1 flex items-center gap-3">
                      <div className="relative group shrink-0">
                        <EmployeeAvatar name={userDisplayName} photoUrl={(user as any)?.photoUrl} size="lg" />
                        <button
                          type="button"
                          onClick={() => profilePhotoInputRef.current?.click()}
                          title="Upload Profile Picture"
                          className="absolute inset-0 bg-slate-950/50 rounded-2xl flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        >
                          <Camera size={16} />
                        </button>
                        <input
                          ref={profilePhotoInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handlePhotoUpload}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-gray-900 dark:text-slate-100 truncate">{userDisplayName}</p>
                        <p className="text-xs text-gray-400 truncate">{userEmail}</p>
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                          <span className="inline-block text-[10px] font-bold text-mainetti-800 dark:text-rose-300 bg-mainetti-50 dark:bg-rose-950/50 px-2 py-0.5 rounded-md uppercase tracking-wider">
                            {isAdmin ? "Admin Role" : `${userRole || "User"} Role`}
                          </span>
                          {(user as any)?.twoFactorEnabled && (
                            <span className="inline-block text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 px-2 py-0.5 rounded-md uppercase tracking-wider">
                              2FA Active
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        profilePhotoInputRef.current?.click();
                      }}
                      className="flex items-center gap-3 w-full px-3.5 py-2.5 text-xs font-bold text-gray-700 dark:text-slate-200 hover:bg-mainetti-50/70 dark:hover:bg-slate-800 hover:text-mainetti-950 dark:hover:text-white rounded-xl transition-all cursor-pointer active:scale-98"
                    >
                      <Camera size={16} className="text-mainetti-800 dark:text-rose-400" />
                      <span>Upload Profile Picture</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileOpen(false);
                        handleToggleNavLayout();
                      }}
                      className="hidden lg:flex items-center gap-3 w-full px-3.5 py-2.5 text-xs font-bold text-gray-700 dark:text-slate-200 hover:bg-mainetti-50/70 dark:hover:bg-slate-800 hover:text-mainetti-950 dark:hover:text-white rounded-xl transition-all cursor-pointer active:scale-98"
                    >
                      {navLayout === "top" ? (
                        <>
                          <PanelLeft size={16} className="text-mainetti-800 dark:text-rose-400" />
                          <span>Switch to Left Sidebar</span>
                        </>
                      ) : (
                        <>
                          <PanelTop size={16} className="text-mainetti-800 dark:text-rose-400" />
                          <span>Switch to Top Menu Bar</span>
                        </>
                      )}
                    </button>

                    <button 
                      onClick={() => navigateTo("/settings?tab=security")}
                      className="flex items-center gap-3 w-full px-3.5 py-2.5 text-xs font-bold text-gray-700 dark:text-slate-200 hover:bg-mainetti-50/70 dark:hover:bg-slate-800 hover:text-mainetti-950 dark:hover:text-white rounded-xl transition-all cursor-pointer active:scale-98"
                    >
                      <ShieldCheck size={16} className="text-emerald-600 dark:text-emerald-400" />
                      Password &amp; 2FA Security
                    </button>

                    <button 
                      onClick={() => navigateTo("/settings")}
                      className="flex items-center gap-3 w-full px-3.5 py-2.5 text-xs font-bold text-gray-700 dark:text-slate-200 hover:bg-mainetti-50/70 dark:hover:bg-slate-800 hover:text-mainetti-950 dark:hover:text-white rounded-xl transition-all cursor-pointer active:scale-98"
                    >
                      <Settings size={16} className="text-gray-400" />
                      Account Settings
                    </button>

                    <div className="h-px bg-gray-100 dark:bg-slate-800 my-1 mx-2"></div>

                    <button 
                      onClick={handleSignOut}
                      className="flex items-center gap-3 w-full px-3.5 py-2.5 text-xs font-bold text-red-600 dark:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/40 rounded-xl transition-all cursor-pointer active:scale-98"
                    >
                      <LogOut size={16} />
                      Sign Out
                    </button>
                  </div>
                </>
              )}
            </>
          ) : (
            <button 
              onClick={handleSignIn}
              disabled={isSigningIn}
              className="flex items-center gap-2 px-5 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-md shadow-mainetti-950/25 active:scale-95 cursor-pointer disabled:opacity-60"
            >
              <LogIn size={16} className={isSigningIn ? "animate-pulse" : ""} />
              <span>{isSigningIn ? "Signing In..." : "Sign In"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Auth Error Guidance Dialog */}
      {authError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-gray-100 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-rose-950/50 text-red-600 dark:text-rose-400 flex items-center justify-center font-bold">
                <AlertTriangle size={20} />
              </div>
              <button 
                onClick={clearAuthError}
                className="p-2 text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 rounded-xl hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-slate-100">Sign-In Notice</h3>
              <p className="text-xs text-gray-600 dark:text-slate-300 font-medium mt-1.5 leading-relaxed">
                {authError}
              </p>
            </div>

            <div className="pt-2 flex flex-col gap-2">
              <a 
                href="https://console.firebase.google.com/project/ai-studio-applet-webapp-d8fad/authentication/settings" 
                target="_blank" 
                rel="noopener noreferrer"
                className="w-full py-3 px-4 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-bold text-xs uppercase tracking-wider text-center transition-all shadow-sm"
              >
                Open Firebase Console Settings
              </a>
              <button 
                onClick={clearAuthError}
                className="w-full py-2.5 px-4 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold text-xs transition-colors cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </header>
    <CommandPalette
      isOpen={isCommandOpen}
      onClose={() => setIsCommandOpen(false)}
      records={allPaletteRecords}
    />
    </>
  );
}
