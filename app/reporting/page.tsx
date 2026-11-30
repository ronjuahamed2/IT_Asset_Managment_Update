"use client";

import { useState, useEffect, useMemo } from "react";
import { 
  BarChart3, 
  Download,
  Building2,
  Package,
  Banknote,
  AlertTriangle,
  Printer,
  Search,
  FileText,
  CreditCard,
  X,
  Smartphone,
  LifeBuoy,
  Wrench,
  ClipboardCheck,
  FileSignature,
  MailCheck,
  Wifi,
  Calendar
} from "lucide-react";
import Card from "@/components/Card";
import TablePagination, { usePagination } from "@/components/TablePagination";
import SimOperatorLogo from "@/components/SimOperatorLogo";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { useToast } from "@/context/ToastContext";
import { collection, onSnapshot } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { downloadCsv } from "@/lib/google-sheets";
import { cn, matchesSisterConcern } from "@/lib/utils";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

const matchesDateRange = (dateVal?: any, dateRangeFilter: string = "all") => {
  if (dateRangeFilter === "all" || !dateVal) return true;
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return true;
  const now = new Date();
  if (dateRangeFilter === "this_month") {
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }
  if (dateRangeFilter === "last_30d") {
    const diffDays = (now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
    return diffDays <= 30;
  }
  if (dateRangeFilter === "this_year") {
    return d.getFullYear() === now.getFullYear();
  }
  return true;
};

export default function Reporting() {
  const { user } = useAuth();
  const { settings, formatCurrency, formatDate, activeSisterConcern, setActiveSisterConcern } = useSettings();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);

  // All collections state
  const [assets, setAssets] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [licenses, setLicenses] = useState<any[]>([]);
  const [simCards, setSimCards] = useState<any[]>([]);
  const [simBills, setSimBills] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [maintenance, setMaintenance] = useState<any[]>([]);
  const [audits, setAudits] = useState<any[]>([]);
  const [slips, setSlips] = useState<any[]>([]);
  const [emails, setEmails] = useState<any[]>([]);
  const [isps, setIsps] = useState<any[]>([]);

  const [selectedCompany, setSelectedCompany] = useState<string>("All");
  const [activeReportTab, setActiveReportTab] = useState<
    "hardware" | "software" | "sims" | "tickets" | "maintenance" | "audits" | "handover" | "emails" | "isp"
  >("hardware");
  const [tableSearch, setTableSearch] = useState("");
  const [dateRangeFilter, setDateRangeFilter] = useState<"all" | "this_month" | "last_30d" | "this_year">("all");
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const brandName = settings.companyName || "Mainetti IT";
  const defaultCompany = settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";

  useEffect(() => {
    setSelectedCompany(activeSisterConcern);
  }, [activeSisterConcern]);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    const unsubs = [
      onSnapshot(collection(db, "assets"), (s) => setAssets(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => {}),
      onSnapshot(collection(db, "employees"), (s) => setEmployees(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => {}),
      onSnapshot(collection(db, "licenses"), (s) => setLicenses(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => {}),
      onSnapshot(collection(db, "sim_cards"), (s) => setSimCards(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => {}),
      onSnapshot(collection(db, "sim_bills"), (s) => setSimBills(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => {}),
      onSnapshot(collection(db, "tickets"), (s) => setTickets(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => {}),
      onSnapshot(collection(db, "maintenance"), (s) => setMaintenance(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => {}),
      onSnapshot(collection(db, "asset_audits"), (s) => setAudits(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => {}),
      onSnapshot(collection(db, "handover_slips"), (s) => setSlips(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => {}),
      onSnapshot(collection(db, "email_accounts"), (s) => setEmails(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => {}),
      onSnapshot(collection(db, "isp_connections"), (s) => setIsps(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => {}),
    ];

    setLoading(false);
    return () => {
      unsubs.forEach(unsub => unsub());
    };
  }, [user]);

  const handleSelectCompany = (comp: string) => {
    setSelectedCompany(comp);
    setActiveSisterConcern(comp);
  };

  // Filtered collections by selected company & date range
  const companyAssets = useMemo(() => assets.filter(a => matchesSisterConcern(a.sisterConcern, selectedCompany, defaultCompany, settings.sisterConcerns) && matchesDateRange(a.createdAt || a.purchaseDate, dateRangeFilter)), [assets, selectedCompany, defaultCompany, settings.sisterConcerns, dateRangeFilter]);
  const companyEmployees = useMemo(() => employees.filter(e => matchesSisterConcern(e.sisterConcern, selectedCompany, defaultCompany, settings.sisterConcerns)), [employees, selectedCompany, defaultCompany, settings.sisterConcerns]);
  const companyLicenses = useMemo(() => licenses.filter(l => (matchesSisterConcern(l.sisterConcern || defaultCompany, selectedCompany, defaultCompany, settings.sisterConcerns) || l.sisterConcern === "Enterprise Shared") && matchesDateRange(l.createdAt || l.purchaseDate, dateRangeFilter)), [licenses, selectedCompany, defaultCompany, settings.sisterConcerns, dateRangeFilter]);
  const companySims = useMemo(() => simCards.filter(s => matchesSisterConcern(s.sisterConcern, selectedCompany, defaultCompany, settings.sisterConcerns) && matchesDateRange(s.createdAt || s.issuedDate, dateRangeFilter)), [simCards, selectedCompany, defaultCompany, settings.sisterConcerns, dateRangeFilter]);
  const companyBills = useMemo(() => simBills.filter(b => matchesSisterConcern(b.sisterConcern, selectedCompany, defaultCompany, settings.sisterConcerns)), [simBills, selectedCompany, defaultCompany, settings.sisterConcerns]);
  const companyTickets = useMemo(() => tickets.filter(t => matchesSisterConcern(t.sisterConcern, selectedCompany, defaultCompany, settings.sisterConcerns) && matchesDateRange(t.createdAt, dateRangeFilter)), [tickets, selectedCompany, defaultCompany, settings.sisterConcerns, dateRangeFilter]);
  const companyMaintenance = useMemo(() => maintenance.filter(m => matchesSisterConcern(m.sisterConcern, selectedCompany, defaultCompany, settings.sisterConcerns) && matchesDateRange(m.scheduledDate || m.createdAt, dateRangeFilter)), [maintenance, selectedCompany, defaultCompany, settings.sisterConcerns, dateRangeFilter]);
  const companyAudits = useMemo(() => audits.filter(au => matchesSisterConcern(au.sisterConcern, selectedCompany, defaultCompany, settings.sisterConcerns) && matchesDateRange(au.createdAt, dateRangeFilter)), [audits, selectedCompany, defaultCompany, settings.sisterConcerns, dateRangeFilter]);
  const companySlips = useMemo(() => slips.filter(sl => matchesSisterConcern(sl.sisterConcern, selectedCompany, defaultCompany, settings.sisterConcerns) && matchesDateRange(sl.createdAt, dateRangeFilter)), [slips, selectedCompany, defaultCompany, settings.sisterConcerns, dateRangeFilter]);
  const companyEmails = useMemo(() => emails.filter(em => matchesSisterConcern(em.sisterConcern, selectedCompany, defaultCompany, settings.sisterConcerns)), [emails, selectedCompany, defaultCompany, settings.sisterConcerns]);
  const companyIsps = useMemo(() => isps.filter(i => matchesSisterConcern(i.sisterConcern, selectedCompany, defaultCompany, settings.sisterConcerns)), [isps, selectedCompany, defaultCompany, settings.sisterConcerns]);

  // Overall Financial & Operations KPIs
  const totalHardwareValuation = companyAssets.reduce((sum, a) => sum + (Number(a.purchaseCost) || 0), 0);
  const totalSoftwareCost = companyLicenses.reduce((sum, l) => sum + (Number(l.cost) || 0), 0);
  const totalSimCreditPool = companySims.reduce((sum, s) => sum + (Number(s.creditLimit) || 0), 0);
  const totalIspMonthlySpend = companyIsps.reduce((sum, i) => sum + (Number(i.monthlyCost) || 0), 0);

  const exportActiveTabPDF = () => {
    setExportMessage(null);
    try {
      const doc = new jsPDF("l", "mm", "a4");
      const brandSlug = brandName.replace(/[^a-zA-Z0-9]/g, "_");
      const compSlug = selectedCompany === "All" ? "All_Companies" : selectedCompany.replace(/[^a-zA-Z0-9]/g, "_");

      doc.setFontSize(16);
      doc.setTextColor(133, 20, 53);
      doc.text(`${brandName} - ${activeReportTab.toUpperCase()} REPORT`, 14, 15);
      doc.setFontSize(10);
      doc.setTextColor(100, 100, 100);
      doc.text(`Scope: ${selectedCompany} | Generated: ${new Date().toLocaleDateString()}`, 14, 22);

      let headers: string[] = [];
      let data: any[][] = [];

      if (activeReportTab === "hardware") {
        headers = ["Asset Name", "Serial Number", "Category", "Company", "Status", "Location", "Assigned", "Cost"];
        data = companyAssets.map(a => [a.name || "", a.serialNumber || "", a.category || "", a.sisterConcern || defaultCompany, a.status || "", a.location || "", a.employee?.name || "Unassigned", a.purchaseCost || 0]);
      } else if (activeReportTab === "software") {
        headers = ["Software Name", "License Key", "Company", "Compliance", "Max Seats", "Assigned", "Cost"];
        data = companyLicenses.map(l => [l.name || "", l.licenseKey || "", l.sisterConcern || defaultCompany, l.complianceStatus || "", l.maxInstallations || 0, l.assignedUsers?.length || l.installations || 0, l.cost || 0]);
      } else if (activeReportTab === "sims") {
        headers = ["Mobile Number", "Operator", "Plan Type", "Company", "Employee", "Credit Limit", "Status"];
        data = companySims.map(s => [s.mobileNumber || "", s.operator || "", s.planType || "", s.sisterConcern || defaultCompany, s.employeeName || "In Stock", s.creditLimit || 0, s.status || ""]);
      } else if (activeReportTab === "tickets") {
        headers = ["Ticket No", "Title", "Category", "Priority", "Status", "Requester", "Assigned To"];
        data = companyTickets.map(t => [t.ticketNumber || "", t.title || "", t.category || "", t.priority || "", t.status || "", t.requesterName || "", t.assignedTo || ""]);
      } else if (activeReportTab === "maintenance") {
        headers = ["Asset Name", "Type", "Scheduled Date", "Status", "Vendor", "Cost"];
        data = companyMaintenance.map(m => [m.asset?.name || "Asset", m.maintenanceType || "", m.scheduledDate || "", m.status || "", m.vendorName || "", m.cost || 0]);
      } else if (activeReportTab === "audits") {
        headers = ["Audit ID", "Auditor", "Scanned", "Variance", "Timestamp"];
        data = companyAudits.map(au => [au.id, au.auditorName || "Admin", au.scannedCount || 0, au.varianceCount || 0, au.createdAt || ""]);
      } else if (activeReportTab === "handover") {
        headers = ["Slip Number", "Employee Name", "Department", "Sister Concern", "Date"];
        data = companySlips.map(sl => [sl.slipNumber || "", sl.employeeName || "", sl.department || "", sl.sisterConcern || defaultCompany, sl.createdAt || ""]);
      } else if (activeReportTab === "emails") {
        headers = ["Email", "Account Type", "Employee", "Duo MFA", "Status", "Cost"];
        data = companyEmails.map(em => [em.email || "", em.accountType || "", em.employeeName || "", em.duoStatus || "", em.accountStatus || "", em.monthlyCost || 0]);
      } else if (activeReportTab === "isp") {
        headers = ["Provider", "Location", "Bandwidth", "Public IP", "Cost", "Status"];
        data = companyIsps.map(i => [i.providerName || "", i.location || "", i.bandwidth || "", i.publicIp || "", i.monthlyCost || 0, i.status || ""]);
      }

      autoTable(doc, {
        startY: 28,
        head: [headers],
        body: data,
        theme: "grid",
        headStyles: { fillColor: [115, 16, 43] },
        styles: { fontSize: 8 },
      });

      doc.save(`${brandSlug}_${compSlug}_${activeReportTab}_Report.pdf`);
      toast.success("PDF Report Downloaded", "File successfully exported.");
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate PDF report.");
    }
  };

  const exportActiveTabExcel = () => {
    exportActiveTabCSV();
  };

  // Export CSV based on active tab
  const exportActiveTabCSV = () => {
    setExportMessage(null);
    const brandSlug = brandName.replace(/[^a-zA-Z0-9]/g, "_");
    const compSlug = selectedCompany === "All" ? "All_Companies" : selectedCompany.replace(/[^a-zA-Z0-9]/g, "_");

    if (activeReportTab === "hardware") {
      if (companyAssets.length === 0) {
        setExportMessage("No hardware assets to export.");
        return;
      }
      const headers = ["Asset Name", "Serial Number", "Category", "Company", "Status", "Location", "Assigned Employee", "Cost"];
      const rows = companyAssets.map(a => [
        `"${a.name || ""}"`,
        `"${a.serialNumber || ""}"`,
        `"${a.category || ""}"`,
        `"${a.sisterConcern || defaultCompany}"`,
        `"${a.status || ""}"`,
        `"${a.location || ""}"`,
        `"${a.employee?.name || "Unassigned"}"`,
        a.purchaseCost || 0
      ]);
      downloadCsv(`${brandSlug}_${compSlug}_Hardware_Report.csv`, headers, rows);
    } else if (activeReportTab === "software") {
      if (companyLicenses.length === 0) {
        setExportMessage("No software licenses to export.");
        return;
      }
      const headers = ["Software Name", "License Key", "Company", "Compliance", "Max Seats", "Assigned", "Cost"];
      const rows = companyLicenses.map(l => [
        `"${l.name || ""}"`,
        `"${l.licenseKey || ""}"`,
        `"${l.sisterConcern || defaultCompany}"`,
        `"${l.complianceStatus || ""}"`,
        l.maxInstallations || 0,
        l.assignedUsers?.length || l.installations || 0,
        l.cost || 0
      ]);
      downloadCsv(`${brandSlug}_${compSlug}_Software_Report.csv`, headers, rows);
    } else if (activeReportTab === "sims") {
      if (companySims.length === 0) {
        setExportMessage("No SIM cards to export.");
        return;
      }
      const headers = ["Mobile Number", "Operator", "Plan Type", "Company", "Employee Name", "Credit Limit", "Status"];
      const rows = companySims.map(s => [
        `"${s.mobileNumber || ""}"`,
        `"${s.operator || ""}"`,
        `"${s.planType || ""}"`,
        `"${s.sisterConcern || defaultCompany}"`,
        `"${s.employeeName || "In Stock"}"`,
        s.creditLimit || 0,
        `"${s.status || ""}"`
      ]);
      downloadCsv(`${brandSlug}_${compSlug}_SIM_Cards_Report.csv`, headers, rows);
    } else if (activeReportTab === "tickets") {
      if (companyTickets.length === 0) {
        setExportMessage("No tickets to export.");
        return;
      }
      const headers = ["Ticket No", "Title", "Category", "Priority", "Status", "Requester", "Assigned To"];
      const rows = companyTickets.map(t => [
        `"${t.ticketNumber || ""}"`,
        `"${t.title || ""}"`,
        `"${t.category || ""}"`,
        `"${t.priority || ""}"`,
        `"${t.status || ""}"`,
        `"${t.requesterName || ""}"`,
        `"${t.assignedTo || ""}"`
      ]);
      downloadCsv(`${brandSlug}_${compSlug}_Helpdesk_Tickets_Report.csv`, headers, rows);
    } else if (activeReportTab === "maintenance") {
      if (companyMaintenance.length === 0) {
        setExportMessage("No maintenance logs to export.");
        return;
      }
      const headers = ["Asset Name", "Type", "Scheduled Date", "Status", "Vendor", "Cost"];
      const rows = companyMaintenance.map(m => [
        `"${m.asset?.name || "Asset"}"`,
        `"${m.maintenanceType || ""}"`,
        `"${m.scheduledDate || ""}"`,
        `"${m.status || ""}"`,
        `"${m.vendorName || ""}"`,
        m.cost || 0
      ]);
      downloadCsv(`${brandSlug}_${compSlug}_Maintenance_Report.csv`, headers, rows);
    } else if (activeReportTab === "audits") {
      if (companyAudits.length === 0) {
        setExportMessage("No audit logs to export.");
        return;
      }
      const headers = ["Audit ID", "Auditor", "Scanned Count", "Variance Count", "Timestamp"];
      const rows = companyAudits.map(au => [
        `"${au.id}"`,
        `"${au.auditorName || "Admin"}"`,
        au.scannedCount || 0,
        au.varianceCount || 0,
        `"${au.createdAt || ""}"`
      ]);
      downloadCsv(`${brandSlug}_${compSlug}_Audits_Report.csv`, headers, rows);
    } else if (activeReportTab === "handover") {
      if (companySlips.length === 0) {
        setExportMessage("No handover slips to export.");
        return;
      }
      const headers = ["Slip Number", "Employee Name", "Department", "Sister Concern", "Date"];
      const rows = companySlips.map(sl => [
        `"${sl.slipNumber || ""}"`,
        `"${sl.employeeName || ""}"`,
        `"${sl.department || ""}"`,
        `"${sl.sisterConcern || defaultCompany}"`,
        `"${sl.createdAt || ""}"`
      ]);
      downloadCsv(`${brandSlug}_${compSlug}_Handover_Slips_Report.csv`, headers, rows);
    } else if (activeReportTab === "emails") {
      if (companyEmails.length === 0) {
        setExportMessage("No email accounts to export.");
        return;
      }
      const headers = ["Email", "Account Type", "Employee Name", "Duo MFA", "Status", "Monthly Cost"];
      const rows = companyEmails.map(em => [
        `"${em.email || ""}"`,
        `"${em.accountType || ""}"`,
        `"${em.employeeName || ""}"`,
        `"${em.duoStatus || ""}"`,
        `"${em.accountStatus || ""}"`,
        em.monthlyCost || 0
      ]);
      downloadCsv(`${brandSlug}_${compSlug}_Email_Security_Report.csv`, headers, rows);
    } else if (activeReportTab === "isp") {
      if (companyIsps.length === 0) {
        setExportMessage("No ISP connections to export.");
        return;
      }
      const headers = ["Provider", "Location", "Bandwidth", "Public IP", "Monthly Cost", "Status"];
      const rows = companyIsps.map(i => [
        `"${i.providerName || ""}"`,
        `"${i.location || ""}"`,
        `"${i.bandwidth || ""}"`,
        `"${i.publicIp || ""}"`,
        i.monthlyCost || 0,
        `"${i.status || ""}"`
      ]);
      downloadCsv(`${brandSlug}_${compSlug}_ISP_Connections_Report.csv`, headers, rows);
    }
    toast.success("CSV Report Downloaded", "File successfully exported.");
  };

  const handlePrint = () => {
    if (typeof window !== "undefined") window.print();
  };

  // Filtered lists for each tab based on tableSearch
  const filteredAssets = useMemo(() => companyAssets.filter(a => {
    const q = tableSearch.toLowerCase();
    if (!q) return true;
    return a.name?.toLowerCase().includes(q) || a.serialNumber?.toLowerCase().includes(q) || a.category?.toLowerCase().includes(q);
  }), [companyAssets, tableSearch]);

  const filteredLicenses = useMemo(() => companyLicenses.filter(l => {
    const q = tableSearch.toLowerCase();
    if (!q) return true;
    return l.name?.toLowerCase().includes(q) || l.licenseKey?.toLowerCase().includes(q);
  }), [companyLicenses, tableSearch]);

  const filteredSims = useMemo(() => companySims.filter(s => {
    const q = tableSearch.toLowerCase();
    if (!q) return true;
    return s.mobileNumber?.toLowerCase().includes(q) || s.operator?.toLowerCase().includes(q) || s.employeeName?.toLowerCase().includes(q);
  }), [companySims, tableSearch]);

  const filteredTickets = useMemo(() => companyTickets.filter(t => {
    const q = tableSearch.toLowerCase();
    if (!q) return true;
    return t.ticketNumber?.toLowerCase().includes(q) || t.title?.toLowerCase().includes(q) || t.requesterName?.toLowerCase().includes(q);
  }), [companyTickets, tableSearch]);

  const filteredMaintenance = useMemo(() => companyMaintenance.filter(m => {
    const q = tableSearch.toLowerCase();
    if (!q) return true;
    return m.asset?.name?.toLowerCase().includes(q) || m.maintenanceType?.toLowerCase().includes(q);
  }), [companyMaintenance, tableSearch]);

  const filteredAudits = useMemo(() => companyAudits.filter(au => {
    const q = tableSearch.toLowerCase();
    if (!q) return true;
    return au.id?.toLowerCase().includes(q) || au.auditorName?.toLowerCase().includes(q);
  }), [companyAudits, tableSearch]);

  const filteredSlips = useMemo(() => companySlips.filter(sl => {
    const q = tableSearch.toLowerCase();
    if (!q) return true;
    return sl.slipNumber?.toLowerCase().includes(q) || sl.employeeName?.toLowerCase().includes(q);
  }), [companySlips, tableSearch]);

  const filteredEmails = useMemo(() => companyEmails.filter(em => {
    const q = tableSearch.toLowerCase();
    if (!q) return true;
    return em.email?.toLowerCase().includes(q) || em.employeeName?.toLowerCase().includes(q);
  }), [companyEmails, tableSearch]);

  const filteredIsps = useMemo(() => companyIsps.filter(i => {
    const q = tableSearch.toLowerCase();
    if (!q) return true;
    return i.providerName?.toLowerCase().includes(q) || i.location?.toLowerCase().includes(q);
  }), [companyIsps, tableSearch]);

  // Paginations
  const pAssets = usePagination(filteredAssets, 15);
  const pLicenses = usePagination(filteredLicenses, 15);
  const pSims = usePagination(filteredSims, 15);
  const pTickets = usePagination(filteredTickets, 15);
  const pMaintenance = usePagination(filteredMaintenance, 15);
  const pAudits = usePagination(filteredAudits, 15);
  const pSlips = usePagination(filteredSlips, 15);
  const pEmails = usePagination(filteredEmails, 15);
  const pIsps = usePagination(filteredIsps, 15);

  const activeSCDetails = settings.sisterConcerns?.find((sc: any) => sc.name === selectedCompany);

  return (
    <div className="space-y-6 sm:space-y-8 pb-12 print:space-y-4">
      {/* Top Header */}
      <div className="sticky-page-header flex flex-col lg:flex-row lg:items-center justify-between gap-4 print:hidden">
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <BarChart3 size={26} />
            <span>Central Enterprise Reporting System</span>
          </h2>
          <p className="font-medium text-xs sm:text-sm mt-1">
            Access and export all operational reports, asset inventories, licenses, SIM bills, tickets, and audits from one place.
          </p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-start lg:justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl font-semibold transition-all backdrop-blur-sm text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer size={14} />
            <span>Print Report</span>
          </button>
          <button
            type="button"
            onClick={exportActiveTabCSV}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl font-bold transition-all shadow-md shadow-black/20 active:scale-95 text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download size={14} />
            <span>Export Active CSV</span>
          </button>
        </div>
      </div>

      {exportMessage && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-between gap-3 text-xs font-bold text-amber-800 print:hidden">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-600 shrink-0" />
            <span>{exportMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setExportMessage(null)}
            className="p-1 text-amber-700 hover:bg-amber-100 rounded-lg cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Sister Concern Selector Tabs */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-gray-100 dark:border-slate-800 shadow-xs space-y-3 print:hidden">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-black uppercase text-gray-400 tracking-wider flex items-center gap-1.5">
            <Building2 size={13} className="text-mainetti-800 dark:text-rose-400" />
            Select Sister Concern / Company Scope
          </span>
          <span className="text-xs font-bold text-mainetti-800 dark:text-rose-300 bg-mainetti-50 dark:bg-rose-950/40 px-2.5 py-0.5 rounded-full">
            Active Scope: {selectedCompany}
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
          <button
            onClick={() => handleSelectCompany("All")}
            className={cn(
              "px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer",
              selectedCompany === "All"
                ? "bg-mainetti-800 text-white shadow-sm shadow-mainetti-950/20"
                : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-200"
            )}
          >
            <span>All Sister Concerns (Consolidated)</span>
            <span className={cn(
              "px-1.5 py-0.5 rounded-md text-[10px] font-black",
              selectedCompany === "All" ? "bg-white/20 text-white" : "bg-white dark:bg-slate-700 text-gray-700 dark:text-slate-200"
            )}>
              {assets.length}
            </span>
          </button>

          {(settings.sisterConcerns || []).map((sc: any) => {
            const count = assets.filter(a => matchesSisterConcern(a.sisterConcern, sc.name, defaultCompany)).length;
            const isSelected = selectedCompany === sc.name;
            return (
              <button
                key={sc.id}
                onClick={() => handleSelectCompany(sc.name)}
                className={cn(
                  "px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer",
                  isSelected
                    ? "bg-mainetti-800 text-white shadow-sm shadow-mainetti-950/20"
                    : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-200"
                )}
              >
                <span>{sc.name}</span>
                <span className={cn(
                  "px-1.5 py-0.5 rounded-md text-[10px] font-black",
                  isSelected ? "bg-white/20 text-white" : "bg-white dark:bg-slate-700 text-gray-700 dark:text-slate-200"
                )}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Date Range Filter Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-gray-100 dark:border-slate-800 shadow-xs flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2">
          <Calendar size={15} className="text-mainetti-800 dark:text-rose-400" />
          <span className="text-xs font-bold text-gray-700 dark:text-slate-200">Date Range Filter:</span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: "all", label: "All Time (Cumulative)" },
            { id: "this_month", label: "This Month" },
            { id: "last_30d", label: "Last 30 Days" },
            { id: "this_year", label: "This Year" },
          ].map((range) => (
            <button
              key={range.id}
              type="button"
              onClick={() => setDateRangeFilter(range.id as any)}
              className={cn(
                "px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer",
                dateRangeFilter === range.id
                  ? "bg-mainetti-800 text-white shadow-xs"
                  : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700"
              )}
            >
              {range.label}
            </button>
          ))}
        </div>
      </div>

      {/* Printable Report Header Banner */}
      <div className="p-6 bg-gradient-to-r from-mainetti-900 via-mainetti-800 to-rose-950 text-white rounded-3xl shadow-sm space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="text-[10px] font-black uppercase tracking-widest text-mainetti-200">
              Central Enterprise Audit &amp; Reporting Suite
            </span>
            <h3 className="text-xl sm:text-2xl font-black">
              {selectedCompany === "All" ? `${brandName} (Consolidated Enterprise Report)` : selectedCompany}
            </h3>
            {activeSCDetails && (
              <p className="text-xs text-mainetti-100 font-medium">
                Code: <span className="font-bold text-white">{activeSCDetails.code}</span> • Location: <span className="font-bold text-white">{activeSCDetails.location}</span> • Industry: <span className="font-bold text-white">{activeSCDetails.industry || "General"}</span>
              </p>
            )}
          </div>
          <div className="text-left sm:text-right text-xs text-mainetti-200">
            <p>Generated on: <span className="text-white font-bold">{new Date().toLocaleDateString("en-US", { year: 'numeric', month: 'long', day: 'numeric' })}</span></p>
            <p className="text-[11px] mt-0.5">Authorized by: <span className="text-white font-semibold">IT Operations Management</span></p>
          </div>
        </div>
      </div>

      {/* Enterprise Financial & Operations KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 border-l-4 border-l-mainetti-800">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">Hardware Valuation</span>
            <Banknote size={16} className="text-mainetti-800" />
          </div>
          <p className="text-lg sm:text-xl font-black text-gray-900 dark:text-white mt-2 truncate">
            {formatCurrency(totalHardwareValuation)}
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">{companyAssets.length} total hardware units</p>
        </Card>

        <Card className="p-4 border-l-4 border-l-purple-600">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">Software Spend</span>
            <CreditCard size={16} className="text-purple-600" />
          </div>
          <p className="text-lg sm:text-xl font-black text-gray-900 dark:text-white mt-2 truncate">
            {formatCurrency(totalSoftwareCost)}
          </p>
          <p className="text-[11px] text-purple-600 font-semibold mt-0.5">{companyLicenses.length} SaaS subscriptions</p>
        </Card>

        <Card className="p-4 border-l-4 border-l-emerald-600">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">SIM Credit Pool</span>
            <Smartphone size={16} className="text-emerald-600" />
          </div>
          <p className="text-lg sm:text-xl font-black text-gray-900 dark:text-white mt-2 truncate">
            {formatCurrency(totalSimCreditPool)}
          </p>
          <p className="text-[11px] text-emerald-600 font-semibold mt-0.5">{companySims.length} corporate SIMs</p>
        </Card>

        <Card className="p-4 border-l-4 border-l-sky-600">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">Branch ISP Spend</span>
            <Wifi size={16} className="text-sky-600" />
          </div>
          <p className="text-lg sm:text-xl font-black text-gray-900 dark:text-white mt-2 truncate">
            {formatCurrency(totalIspMonthlySpend)} / mo
          </p>
          <p className="text-[11px] text-sky-600 font-semibold mt-0.5">{companyIsps.length} active internet links</p>
        </Card>
      </div>

      {/* Comprehensive Report Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto p-1.5 bg-gray-100 dark:bg-slate-800 rounded-2xl w-full print:hidden no-scrollbar">
        {[
          { id: "hardware", label: `Hardware (${companyAssets.length})`, icon: Package },
          { id: "software", label: `Software (${companyLicenses.length})`, icon: FileText },
          { id: "sims", label: `SIM Cards (${companySims.length})`, icon: Smartphone },
          { id: "tickets", label: `Helpdesk (${companyTickets.length})`, icon: LifeBuoy },
          { id: "maintenance", label: `Maintenance (${companyMaintenance.length})`, icon: Wrench },
          { id: "audits", label: `Audits (${companyAudits.length})`, icon: ClipboardCheck },
          { id: "handover", label: `Handover Slips (${companySlips.length})`, icon: FileSignature },
          { id: "emails", label: `Email Security (${companyEmails.length})`, icon: MailCheck },
          { id: "isp", label: `ISP Links (${companyIsps.length})`, icon: Wifi },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              setActiveReportTab(tab.id as any);
              setTableSearch("");
            }}
            className={cn(
              "px-4 py-2.5 text-xs font-bold rounded-xl transition-all flex items-center gap-2 shrink-0 cursor-pointer",
              activeReportTab === tab.id
                ? "bg-white dark:bg-slate-900 text-mainetti-900 dark:text-rose-300 shadow-xs"
                : "text-gray-600 dark:text-slate-400 hover:text-gray-900"
            )}
          >
            <tab.icon size={15} />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Search Filter Bar */}
      <div className="flex items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-gray-100 dark:border-slate-800 print:hidden">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
          <input
            type="text"
            placeholder={`Search in ${activeReportTab} report...`}
            value={tableSearch}
            onChange={(e) => setTableSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-medium focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none text-gray-900 dark:text-white"
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-gray-500">
            Showing active report: <strong className="text-gray-900 dark:text-white capitalize">{activeReportTab}</strong>
          </span>
        </div>
      </div>

      {/* TAB 1: Hardware Assets Report */}
      {activeReportTab === "hardware" && (
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-black text-gray-900 dark:text-white text-base">Hardware Assets Ledger Report</h4>
            <span className="text-xs font-bold text-gray-500">{filteredAssets.length} records</span>
          </div>
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto print:max-h-none print:overflow-visible rounded-2xl border border-gray-100 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-800/95 backdrop-blur-xs">
                <tr className="border-b border-gray-100 dark:border-slate-800 text-[10px] font-black text-gray-400 uppercase tracking-wider">
                  <th className="px-4 py-3">Asset Name</th>
                  <th className="px-4 py-3">Serial / Tag</th>
                  <th className="px-4 py-3">Company</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Assigned User</th>
                  <th className="px-4 py-3 text-right">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-slate-800">
                {pAssets.paginatedItems.map((asset) => (
                  <tr key={asset.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-bold text-gray-900 dark:text-white">{asset.name}</td>
                    <td className="px-4 py-3 font-mono text-gray-500">{asset.serialNumber}</td>
                    <td className="px-4 py-3 font-semibold">{asset.sisterConcern || defaultCompany}</td>
                    <td className="px-4 py-3 text-gray-600 dark:text-slate-300">{asset.category}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-mainetti-50 text-mainetti-800 dark:bg-rose-950/40 dark:text-rose-300">
                        {asset.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium">{asset.employee?.name || "In Stock"}</td>
                    <td className="px-4 py-3 text-right font-black text-gray-900 dark:text-white">{formatCurrency(asset.purchaseCost || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={pAssets.totalItems}
            pageSize={pAssets.pageSize}
            currentPage={pAssets.currentPage}
            onPageChange={pAssets.setCurrentPage}
            onPageSizeChange={pAssets.setPageSize}
            itemLabel="hardware assets"
            className="print:hidden"
          />
        </Card>
      )}

      {/* TAB 2: Software Licenses Report */}
      {activeReportTab === "software" && (
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-black text-gray-900 dark:text-white text-base">Software &amp; SaaS Licenses Report</h4>
            <span className="text-xs font-bold text-gray-500">{filteredLicenses.length} records</span>
          </div>
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto print:max-h-none print:overflow-visible rounded-2xl border border-gray-100 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-800/95 backdrop-blur-xs">
                <tr className="border-b border-gray-100 dark:border-slate-800 text-[10px] font-black text-gray-400 uppercase tracking-wider">
                  <th className="px-4 py-3">Software Name</th>
                  <th className="px-4 py-3">License Key</th>
                  <th className="px-4 py-3">Company</th>
                  <th className="px-4 py-3">Seats</th>
                  <th className="px-4 py-3">Expiry</th>
                  <th className="px-4 py-3 text-right">Annual Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-slate-800">
                {pLicenses.paginatedItems.map((lic) => (
                  <tr key={lic.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-bold text-gray-900 dark:text-white">{lic.name}</td>
                    <td className="px-4 py-3 font-mono text-gray-500">{lic.licenseKey}</td>
                    <td className="px-4 py-3 font-semibold">{lic.sisterConcern || defaultCompany}</td>
                    <td className="px-4 py-3">{lic.assignedUsers?.length || lic.installations || 0} / {lic.maxInstallations || 0}</td>
                    <td className="px-4 py-3 text-gray-500">{formatDate(lic.expiryDate)}</td>
                    <td className="px-4 py-3 text-right font-black text-gray-900 dark:text-white">{formatCurrency(lic.cost || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={pLicenses.totalItems}
            pageSize={pLicenses.pageSize}
            currentPage={pLicenses.currentPage}
            onPageChange={pLicenses.setCurrentPage}
            onPageSizeChange={pLicenses.setPageSize}
            itemLabel="licenses"
            className="print:hidden"
          />
        </Card>
      )}

      {/* TAB 3: SIM Cards Report */}
      {activeReportTab === "sims" && (
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-black text-gray-900 dark:text-white text-base">Corporate SIM Cards &amp; Credit Limits Report</h4>
            <span className="text-xs font-bold text-gray-500">{filteredSims.length} records</span>
          </div>
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto print:max-h-none print:overflow-visible rounded-2xl border border-gray-100 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-800/95 backdrop-blur-xs">
                <tr className="border-b border-gray-100 dark:border-slate-800 text-[10px] font-black text-gray-400 uppercase tracking-wider">
                  <th className="px-4 py-3">Mobile Number</th>
                  <th className="px-4 py-3">Operator</th>
                  <th className="px-4 py-3">Company</th>
                  <th className="px-4 py-3">Assigned Staff</th>
                  <th className="px-4 py-3 text-right">Credit Limit</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-slate-800">
                {pSims.paginatedItems.map((sim) => (
                  <tr key={sim.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold text-gray-900 dark:text-white">{sim.mobileNumber}</td>
                    <td className="px-4 py-3">
                      <SimOperatorLogo operator={sim.operator} variant="badge" size="xs" />
                    </td>
                    <td className="px-4 py-3 font-semibold">{sim.sisterConcern || defaultCompany}</td>
                    <td className="px-4 py-3 font-medium">{sim.employeeName || "In Stock"}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold">{formatCurrency(sim.creditLimit || 0)}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-50 text-emerald-700">
                        {sim.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={pSims.totalItems}
            pageSize={pSims.pageSize}
            currentPage={pSims.currentPage}
            onPageChange={pSims.setCurrentPage}
            onPageSizeChange={pSims.setPageSize}
            itemLabel="SIM cards"
            className="print:hidden"
          />
        </Card>
      )}

      {/* TAB 4: Helpdesk Tickets Report */}
      {activeReportTab === "tickets" && (
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-black text-gray-900 dark:text-white text-base">Helpdesk Service Desk Tickets Report</h4>
            <span className="text-xs font-bold text-gray-500">{filteredTickets.length} records</span>
          </div>
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto print:max-h-none print:overflow-visible rounded-2xl border border-gray-100 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-800/95 backdrop-blur-xs">
                <tr className="border-b border-gray-100 dark:border-slate-800 text-[10px] font-black text-gray-400 uppercase tracking-wider">
                  <th className="px-4 py-3">Ticket No</th>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Requester</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-slate-800">
                {pTickets.paginatedItems.map((t) => (
                  <tr key={t.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold">{t.ticketNumber}</td>
                    <td className="px-4 py-3 font-bold text-gray-900 dark:text-white">{t.title}</td>
                    <td className="px-4 py-3 text-gray-600">{t.category}</td>
                    <td className="px-4 py-3">
                      <span className={cn("px-2 py-0.5 rounded text-[9px] font-black uppercase", t.priority === "Urgent" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700")}>
                        {t.priority}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold">{t.status}</td>
                    <td className="px-4 py-3 text-gray-500">{t.requesterName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={pTickets.totalItems}
            pageSize={pTickets.pageSize}
            currentPage={pTickets.currentPage}
            onPageChange={pTickets.setCurrentPage}
            onPageSizeChange={pTickets.setPageSize}
            itemLabel="tickets"
            className="print:hidden"
          />
        </Card>
      )}

      {/* TAB 5: Maintenance Report */}
      {activeReportTab === "maintenance" && (
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-black text-gray-900 dark:text-white text-base">Asset Maintenance &amp; Repair Report</h4>
            <span className="text-xs font-bold text-gray-500">{filteredMaintenance.length} records</span>
          </div>
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto print:max-h-none print:overflow-visible rounded-2xl border border-gray-100 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-800/95 backdrop-blur-xs">
                <tr className="border-b border-gray-100 dark:border-slate-800 text-[10px] font-black text-gray-400 uppercase tracking-wider">
                  <th className="px-4 py-3">Asset Name</th>
                  <th className="px-4 py-3">Maintenance Type</th>
                  <th className="px-4 py-3">Scheduled Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Servicing Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-slate-800">
                {pMaintenance.paginatedItems.map((m) => (
                  <tr key={m.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-bold text-gray-900 dark:text-white">{m.asset?.name || "Asset"}</td>
                    <td className="px-4 py-3 font-semibold">{m.maintenanceType}</td>
                    <td className="px-4 py-3 text-gray-500">{formatDate(m.scheduledDate)}</td>
                    <td className="px-4 py-3 font-bold text-mainetti-800">{m.status}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold">{formatCurrency(m.cost || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={pMaintenance.totalItems}
            pageSize={pMaintenance.pageSize}
            currentPage={pMaintenance.currentPage}
            onPageChange={pMaintenance.setCurrentPage}
            onPageSizeChange={pMaintenance.setPageSize}
            itemLabel="maintenance logs"
            className="print:hidden"
          />
        </Card>
      )}

      {/* TAB 6: Audits Report */}
      {activeReportTab === "audits" && (
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-black text-gray-900 dark:text-white text-base">Physical Floor Audit Report</h4>
            <span className="text-xs font-bold text-gray-500">{filteredAudits.length} records</span>
          </div>
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto print:max-h-none print:overflow-visible rounded-2xl border border-gray-100 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-800/95 backdrop-blur-xs">
                <tr className="border-b border-gray-100 dark:border-slate-800 text-[10px] font-black text-gray-400 uppercase tracking-wider">
                  <th className="px-4 py-3">Audit ID</th>
                  <th className="px-4 py-3">Auditor Name</th>
                  <th className="px-4 py-3">Scanned Assets</th>
                  <th className="px-4 py-3">Variance</th>
                  <th className="px-4 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-slate-800">
                {pAudits.paginatedItems.map((au) => (
                  <tr key={au.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold">{au.id.slice(0, 8)}</td>
                    <td className="px-4 py-3 font-semibold">{au.auditorName || "IT Administrator"}</td>
                    <td className="px-4 py-3 text-emerald-600 font-bold">{au.scannedCount || 0}</td>
                    <td className="px-4 py-3 text-rose-600 font-bold">{au.varianceCount || 0}</td>
                    <td className="px-4 py-3 text-gray-500">{formatDate(au.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={pAudits.totalItems}
            pageSize={pAudits.pageSize}
            currentPage={pAudits.currentPage}
            onPageChange={pAudits.setCurrentPage}
            onPageSizeChange={pAudits.setPageSize}
            itemLabel="audit records"
            className="print:hidden"
          />
        </Card>
      )}

      {/* TAB 7: Handover Slips Report */}
      {activeReportTab === "handover" && (
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-black text-gray-900 dark:text-white text-base">Digital Handover Slips &amp; Clearance Report</h4>
            <span className="text-xs font-bold text-gray-500">{filteredSlips.length} records</span>
          </div>
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto print:max-h-none print:overflow-visible rounded-2xl border border-gray-100 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-800/95 backdrop-blur-xs">
                <tr className="border-b border-gray-100 dark:border-slate-800 text-[10px] font-black text-gray-400 uppercase tracking-wider">
                  <th className="px-4 py-3">Slip Number</th>
                  <th className="px-4 py-3">Employee Name</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Sister Concern</th>
                  <th className="px-4 py-3">Date Issued</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-slate-800">
                {pSlips.paginatedItems.map((sl) => (
                  <tr key={sl.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold text-mainetti-800">{sl.slipNumber}</td>
                    <td className="px-4 py-3 font-bold text-gray-900 dark:text-white">{sl.employeeName}</td>
                    <td className="px-4 py-3 text-gray-600">{sl.department}</td>
                    <td className="px-4 py-3 font-semibold">{sl.sisterConcern || defaultCompany}</td>
                    <td className="px-4 py-3 text-gray-500">{formatDate(sl.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={pSlips.totalItems}
            pageSize={pSlips.pageSize}
            currentPage={pSlips.currentPage}
            onPageChange={pSlips.setCurrentPage}
            onPageSizeChange={pSlips.setPageSize}
            itemLabel="handover slips"
            className="print:hidden"
          />
        </Card>
      )}

      {/* TAB 8: Email Security Report */}
      {activeReportTab === "emails" && (
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-black text-gray-900 dark:text-white text-base">Email Security &amp; MFA Compliance Report</h4>
            <span className="text-xs font-bold text-gray-500">{filteredEmails.length} records</span>
          </div>
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto print:max-h-none print:overflow-visible rounded-2xl border border-gray-100 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-800/95 backdrop-blur-xs">
                <tr className="border-b border-gray-100 dark:border-slate-800 text-[10px] font-black text-gray-400 uppercase tracking-wider">
                  <th className="px-4 py-3">Email Address</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Employee Name</th>
                  <th className="px-4 py-3">Duo MFA</th>
                  <th className="px-4 py-3 text-right">Monthly Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-slate-800">
                {pEmails.paginatedItems.map((em) => (
                  <tr key={em.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold">{em.email}</td>
                    <td className="px-4 py-3 text-gray-600">{em.accountType}</td>
                    <td className="px-4 py-3 font-semibold">{em.employeeName || "Unassigned"}</td>
                    <td className="px-4 py-3">
                      <span className={cn("px-2 py-0.5 rounded text-[9px] font-black uppercase", em.duoStatus === "Enrolled" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700")}>
                        {em.duoStatus || "Not Enrolled"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold">{formatCurrency(em.monthlyCost || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={pEmails.totalItems}
            pageSize={pEmails.pageSize}
            currentPage={pEmails.currentPage}
            onPageChange={pEmails.setCurrentPage}
            onPageSizeChange={pEmails.setPageSize}
            itemLabel="email accounts"
            className="print:hidden"
          />
        </Card>
      )}

      {/* TAB 9: ISP Connections Report */}
      {activeReportTab === "isp" && (
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-black text-gray-900 dark:text-white text-base">Branch Internet &amp; ISP Links Report</h4>
            <span className="text-xs font-bold text-gray-500">{filteredIsps.length} records</span>
          </div>
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto print:max-h-none print:overflow-visible rounded-2xl border border-gray-100 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-800/95 backdrop-blur-xs">
                <tr className="border-b border-gray-100 dark:border-slate-800 text-[10px] font-black text-gray-400 uppercase tracking-wider">
                  <th className="px-4 py-3">Provider Name</th>
                  <th className="px-4 py-3">Location / Plant</th>
                  <th className="px-4 py-3">Bandwidth</th>
                  <th className="px-4 py-3">Public IP</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Monthly Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-slate-800">
                {pIsps.paginatedItems.map((i) => (
                  <tr key={i.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-bold text-gray-900 dark:text-white">{i.providerName}</td>
                    <td className="px-4 py-3 text-gray-600">{i.location}</td>
                    <td className="px-4 py-3 font-semibold">{i.bandwidth}</td>
                    <td className="px-4 py-3 font-mono text-gray-500">{i.publicIp || "N/A"}</td>
                    <td className="px-4 py-3">
                      <span className={cn("px-2 py-0.5 rounded text-[9px] font-black uppercase", i.status === "Active" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700")}>
                        {i.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold">{formatCurrency(i.monthlyCost || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={pIsps.totalItems}
            pageSize={pIsps.pageSize}
            currentPage={pIsps.currentPage}
            onPageChange={pIsps.setCurrentPage}
            onPageSizeChange={pIsps.setPageSize}
            itemLabel="ISP connections"
            className="print:hidden"
          />
        </Card>
      )}
    </div>
  );
}
