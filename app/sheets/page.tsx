"use client";

import { useState, useEffect } from "react";
import { 
  FileSpreadsheet, 
  Download, 
  Upload, 
  ExternalLink, 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  Database, 
  ArrowRight,
  Users,
  Package,
  Ticket,
  Copy,
  Code2,
  Share2,
  Table,
  Check,
  HelpCircle,
  FolderOpen,
  MailCheck,
  Boxes,
  KeyRound,
  Wifi,
  Activity
} from "lucide-react";
import Card from "@/components/Card";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { db } from "@/lib/firebase";
import { collection, getDocs, addDoc, serverTimestamp } from "@/lib/data-client";
import { 
  createGoogleSpreadsheet, 
  listGoogleSpreadsheets, 
  readSpreadsheetValues, 
  downloadCsv,
  generateAppsScriptCode,
  GoogleDriveSpreadsheet,
  extractSpreadsheetId 
} from "@/lib/google-sheets";
import { isValidAssetSerialNumber } from "@/lib/utils";

export default function GoogleSheetsSyncPage() {
  const { user, accessToken, hasSheetsAccess, signIn } = useAuth();
  const { settings } = useSettings();
  const [activeTab, setActiveTab] = useState<"export" | "import" | "live_sync" | "drive_files">("export");
  const [connecting, setConnecting] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [recentSheets, setRecentSheets] = useState<GoogleDriveSpreadsheet[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Notifications
  const [successMessage, setSuccessMessage] = useState("");
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  // Import state
  const [importSheetUrl, setImportSheetUrl] = useState("");
  const [importType, setImportType] = useState<"assets" | "employees" | "email_accounts" | "accessories" | "departments" | "locations">("assets");
  const [importPreview, setImportPreview] = useState<{ headers: string[]; rows: string[][] } | null>(null);
  const [previewing, setPreviewing] = useState(false);

  const brandName = settings.companyName || "Mainetti IT";
  // App host origin for webhook instructions
  const [appOrigin, setAppOrigin] = useState("https://your-company-domain.com");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setAppOrigin(window.location.origin);
    }
  }, []);

  // Load recent spreadsheets when access token is present
  useEffect(() => {
    if (!accessToken) return;

    const loadSheets = async () => {
      setLoadingRecent(true);
      try {
        const files = await listGoogleSpreadsheets(accessToken);
        setRecentSheets(files);
      } catch (err: any) {
        console.warn("Notice loading recent sheets:", err);
      } finally {
        setLoadingRecent(false);
      }
    };

    loadSheets();
  }, [accessToken]);

  const handleConnectGoogle = async () => {
    setConnecting(true);
    setErrorMessage("");
    try {
      await signIn();
      setSuccessMessage("Connected to Google Sheets & Drive successfully!");
      setTimeout(() => setSuccessMessage(""), 5000);
    } catch (err: any) {
      const code = err?.code;
      if (code === "auth/popup-blocked") {
        setErrorMessage("Popup was blocked by the browser. You can still use Direct Sheet Link Import and Instant Sheet Export below without any popup!");
      } else {
        setErrorMessage(err?.message || "Google authorization failed. You can still use Direct URL Import & Instant Export.");
      }
    } finally {
      setConnecting(false);
    }
  };

  // Helper to ensure token or prompt
  const ensureToken = async (): Promise<string | null> => {
    if (accessToken) return accessToken;
    try {
      const token = await signIn();
      return token;
    } catch {
      return null;
    }
  };

  // ==========================================
  // EXPORTS
  // ==========================================

  // 1. Export Full Master (Google Drive API or Instant CSV)
  const handleExportAll = async (mode: "drive" | "csv") => {
    setExporting(mode === "drive" ? "all_drive" : "all_csv");
    setErrorMessage("");
    setCreatedUrl(null);

    try {
      const [assetsSnap, employeesSnap, ticketsSnap, deptsSnap, locsSnap, emailsSnap, accSnap, licSnap, ispSnap, downtimeSnap] = await Promise.all([
        getDocs(collection(db, "assets")),
        getDocs(collection(db, "employees")),
        getDocs(collection(db, "tickets")),
        getDocs(collection(db, "departments")),
        getDocs(collection(db, "locations")),
        getDocs(collection(db, "email_accounts")),
        getDocs(collection(db, "accessories")),
        getDocs(collection(db, "licenses")),
        getDocs(collection(db, "isp_connections")),
        getDocs(collection(db, "isp_downtime_logs")),
      ]);

      const assetRows = assetsSnap.docs.map((d) => {
        const data = d.data();
        return [
          data.name || "",
          data.serialNumber || "",
          data.category || "",
          data.sisterConcern || "",
          data.status || "",
          data.location || "",
          data.employee?.name || data.assignedEmployeeName || "Unassigned",
          data.hostName || "",
          data.ipAddress || "",
          data.macAddress || "",
          data.rackPort || "",
          data.vendor || "",
          Number(data.purchaseCost || 0),
          data.purchaseDate || "",
          data.warrantyExpiry || "",
          data.depreciationLife || 5,
          data.notes || "",
        ];
      });

      const employeeRows = employeesSnap.docs.map((d) => {
        const data = d.data();
        return [
          data.employeeId || "",
          data.name || "",
          data.email || "",
          data.phone || "",
          data.designation || "",
          data.department || "",
          data.location || "",
          data.status || "",
          data.joiningDate || "",
        ];
      });

      const ticketRows = ticketsSnap.docs.map((d) => {
        const data = d.data();
        return [
          data.ticketNumber || d.id.slice(0, 8),
          data.title || "",
          data.category || "",
          data.priority || "",
          data.status || "",
          data.requesterName || "",
          data.requesterEmail || "",
          data.assignedTo || "Unassigned",
        ];
      });

      const emailRows = emailsSnap.docs.map((d) => {
        const data = d.data();
        return [
          data.email || "",
          data.displayName || "",
          data.provider || "",
          data.licensePlan || "",
          data.accountStatus || "",
          data.employeeName || "Unassigned",
          data.duoStatus || "",
          data.cynetStatus || data.signetStatus || "",
          data.vpnStatus || "Not Enrolled",
          data.vpnClient || "FortiClient SSO VPN",
          data.hardwareTokenType || "None",
          data.hardwareTokenSerial || "",
        ];
      });

      const accessoryRows = accSnap.docs.map((d) => {
        const data = d.data();
        const total = Number(data.totalQty || 0);
        const issued = Number(data.issuedQty || 0);
        return [
          data.name || "",
          data.sku || "",
          data.category || "",
          data.sisterConcern || "",
          data.location || "",
          total,
          issued,
          Math.max(0, total - issued),
          Number(data.minStockLevel || 0),
          Number(data.unitCost || 0),
        ];
      });

      const licenseRows = licSnap.docs.map((d) => {
        const data = d.data();
        const used = Array.isArray(data.assignedUsers) ? data.assignedUsers.length : Number(data.installations || 0);
        return [
          data.name || "",
          data.licenseKey || "",
          data.sisterConcern || "",
          data.complianceStatus || "Compliant",
          used,
          Number(data.maxInstallations || 0),
          Number(data.cost || 0),
          data.expiryDate || "",
        ];
      });

      const deptRows = deptsSnap.docs.map((d) => [d.data().name || ""]);
      const locRows = locsSnap.docs.map((d) => [d.data().name || ""]);

      const ispRows = ispSnap.docs.map((d) => {
        const data = d.data();
        return [
          data.providerName || "",
          data.connectionLabel || "",
          data.sisterConcern || "",
          data.location || "",
          data.role || "",
          data.connectionType || "",
          data.bandwidth || "",
          data.publicIp || "",
          data.circuitId || "",
          data.routerMac || "",
          data.startDate || "",
          data.contractExpiry || "",
          Number(data.monthlyCost || 0),
          data.status || "Active",
          data.nocPhone || "",
        ];
      });

      const downtimeRows = downtimeSnap.docs.map((d) => {
        const data = d.data();
        return [
          data.providerName || "",
          data.connectionLabel || "",
          data.sisterConcern || "",
          data.location || "",
          data.startedAt || "",
          data.restoredAt || "",
          Number(data.durationMinutes || 0),
          data.status || "Ongoing",
          data.cause || "",
          data.ispTicketNo || "",
          data.notes || "",
        ];
      });

      const brandSlug = brandName.replace(/\s+/g, "_");
      const title = `${brandName} Master Export - ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;

      if (mode === "drive") {
        const token = await ensureToken();
        if (!token) {
          downloadCsv(
            `${brandSlug}_Master_Assets.csv`,
            ["Asset Name", "Serial Number", "Category", "Sister Concern", "Status", "Location", "Assigned Employee", "Host Name", "IP Address", "MAC Address", "Rack / Uplink Port", "Vendor", "Purchase Cost", "Purchase Date", "Warranty Expiry", "Depreciation Life", "Notes"],
            assetRows
          );
          setSuccessMessage("Downloaded IT Master CSV. (Sign in with Google to create all 8 tabs directly in Google Drive).");
          return;
        }

        const { spreadsheetUrl } = await createGoogleSpreadsheet(
          title,
          [
            {
              title: "IT Assets",
              headers: ["Asset Name", "Serial Number", "Category", "Sister Concern", "Status", "Location", "Assigned Employee", "Host Name", "IP Address", "MAC Address", "Rack / Uplink Port", "Vendor", "Purchase Cost", "Purchase Date", "Warranty Expiry", "Depreciation (Years)", "Notes"],
              rows: assetRows,
            },
            {
              title: "Staff & Employees",
              headers: ["Employee ID", "Full Name", "Email", "Phone", "Designation", "Department", "Location", "Status", "Joining Date"],
              rows: employeeRows,
            },
            {
              title: "Email Duo & VPN",
              headers: ["Email", "Display Name", "Provider", "Plan", "Status", "Employee", "Duo MFA", "Cynet Security", "VPN Status", "VPN Client", "Hardware Token", "Token Serial"],
              rows: emailRows,
            },
            {
              title: "Accessories Stock",
              headers: ["Item Name", "SKU", "Category", "Company", "Location", "Total Qty", "Issued Qty", "Available Qty", "Min Alert", "Unit Cost"],
              rows: accessoryRows,
            },
            {
              title: "Software Licenses",
              headers: ["Software Name", "License Key", "Company", "Compliance", "Seats Used", "Max Seats", "Cost", "Expiry Date"],
              rows: licenseRows,
            },
            {
              title: "Support Tickets",
              headers: ["Ticket ID", "Title", "Category", "Priority", "Status", "Requester", "Requester Email", "Assigned To"],
              rows: ticketRows,
            },
            {
              title: "Departments",
              headers: ["Department Name"],
              rows: deptRows,
            },
            {
              title: "Office Locations",
              headers: ["Location Name"],
              rows: locRows,
            },
            {
              title: "ISP Connections",
              headers: ["ISP Provider", "Label", "Sister Concern", "Location", "Role", "Type", "Bandwidth", "Public IP", "Circuit ID", "Router MAC", "Start Date", "Renewal Date", "Monthly Cost", "Status", "NOC Phone"],
              rows: ispRows,
            },
            {
              title: "ISP Downtime Logs",
              headers: ["ISP Provider", "Label", "Sister Concern", "Location", "Started At", "Restored At", "Duration (Min)", "Status", "Cause", "ISP Ticket", "Notes"],
              rows: downtimeRows,
            },
          ],
          token
        );

        setCreatedUrl(spreadsheetUrl);
        setSuccessMessage("Master 10-tab Google Sheet created in your Google Drive!");
        const files = await listGoogleSpreadsheets(token);
        setRecentSheets(files);
      } else {
        downloadCsv(
          `${brandSlug}_Master_Export_${new Date().toISOString().split("T")[0]}.csv`,
          ["Asset Name", "Serial Number", "Category", "Sister Concern", "Status", "Location", "Assigned Employee", "Host Name", "IP Address", "MAC Address", "Rack / Uplink Port", "Vendor", "Purchase Cost", "Purchase Date", "Warranty Expiry", "Depreciation (Years)", "Notes"],
          assetRows
        );
        setSuccessMessage("Exported IT Assets CSV! Ready to open in Google Sheets.");
      }
    } catch (err: any) {
      console.error("Export error:", err);
      setErrorMessage(err?.message || "Failed to export data to Google Sheets.");
    } finally {
      setExporting(null);
    }
  };

  // 2. Export Single Collection
  const handleExportSingle = async (
    type: "assets" | "employees" | "tickets" | "email_accounts" | "accessories" | "licenses" | "isp_connections" | "isp_downtime_logs",
    mode: "drive" | "csv"
  ) => {
    setExporting(`${type}_${mode}`);
    setErrorMessage("");
    setCreatedUrl(null);

    try {
      const snap = await getDocs(collection(db, type));
      let headers: string[] = [];
      let rows: (string | number)[][] = [];
      let sheetName = "";
      let tabTitle = type.toUpperCase();

      if (type === "assets") {
        sheetName = `${brandName} Hardware Assets`;
        tabTitle = "IT Assets";
        headers = ["Asset Name", "Serial Number", "Category", "Sister Concern", "Status", "Location", "Assigned Employee", "Host Name", "IP Address", "MAC Address", "Rack / Uplink Port", "Vendor", "Purchase Cost", "Purchase Date", "Warranty Expiry", "Notes"];
        rows = snap.docs.map((d) => {
          const data = d.data();
          return [
            data.name || "",
            data.serialNumber || "",
            data.category || "",
            data.sisterConcern || "",
            data.status || "",
            data.location || "",
            data.employee?.name || data.assignedEmployeeName || "Unassigned",
            data.hostName || "",
            data.ipAddress || "",
            data.macAddress || "",
            data.rackPort || "",
            data.vendor || "",
            Number(data.purchaseCost || 0),
            data.purchaseDate || "",
            data.warrantyExpiry || "",
            data.notes || "",
          ];
        });
      } else if (type === "employees") {
        sheetName = `${brandName} Staff Directory`;
        tabTitle = "Staff Directory";
        headers = ["Employee ID", "Name", "Email", "Phone", "Designation", "Department", "Location", "Status"];
        rows = snap.docs.map((d) => {
          const data = d.data();
          return [
            data.employeeId || "",
            data.name || "",
            data.email || "",
            data.phone || "",
            data.designation || "",
            data.department || "",
            data.location || "",
            data.status || "",
          ];
        });
      } else if (type === "email_accounts") {
        sheetName = `${brandName} Email Duo Cynet & VPN`;
        tabTitle = "Email Security & VPN";
        headers = ["Email", "Display Name", "Type", "Provider", "Plan", "Account Status", "Assigned Staff", "Sister Concern", "Duo MFA", "Duo Method", "Cynet Security", "VPN Status", "VPN Client", "Hardware Token", "Token Serial", "Notes"];
        rows = snap.docs.map((d) => {
          const data = d.data();
          return [
            data.email || "",
            data.displayName || "",
            data.accountType || "User Mailbox",
            data.provider || "",
            data.licensePlan || "",
            data.accountStatus || "Active",
            data.employeeName || "Unassigned",
            data.sisterConcern || "",
            data.duoStatus || "",
            data.duoMethod || "",
            data.cynetStatus || data.signetStatus || "",
            data.vpnStatus || "Not Enrolled",
            data.vpnClient || "FortiClient SSO VPN",
            data.hardwareTokenType || "None",
            data.hardwareTokenSerial || "",
            data.notes || "",
          ];
        });
      } else if (type === "accessories") {
        sheetName = `${brandName} IT & Network Accessories`;
        tabTitle = "Accessories Stock";
        headers = ["Item Name", "SKU", "Category", "Company / Sister Concern", "Location", "Total Qty", "Issued Qty", "Available Qty", "Min Alert Level", "Unit Cost", "Vendor"];
        rows = snap.docs.map((d) => {
          const data = d.data();
          const total = Number(data.totalQty || 0);
          const issued = Number(data.issuedQty || 0);
          return [
            data.name || "",
            data.sku || "",
            data.category || "",
            data.sisterConcern || "",
            data.location || "",
            total,
            issued,
            Math.max(0, total - issued),
            Number(data.minStockLevel || 0),
            Number(data.unitCost || 0),
            data.vendor || "",
          ];
        });
      } else if (type === "licenses") {
        sheetName = `${brandName} Software Licenses`;
        tabTitle = "Software Licenses";
        headers = ["Software Name", "License Key", "Company / Sister Concern", "Compliance", "Seats Used", "Max Seats", "Annual Cost", "Expiry Date"];
        rows = snap.docs.map((d) => {
          const data = d.data();
          const used = Array.isArray(data.assignedUsers) ? data.assignedUsers.length : Number(data.installations || 0);
          return [
            data.name || "",
            data.licenseKey || "",
            data.sisterConcern || "",
            data.complianceStatus || "Compliant",
            used,
            Number(data.maxInstallations || 0),
            Number(data.cost || 0),
            data.expiryDate || "",
          ];
        });
      } else if (type === "isp_connections") {
        sheetName = `${brandName} ISP Connections`;
        tabTitle = "ISP Connections";
        headers = ["ISP Provider", "Label", "Sister Concern", "Location", "Role", "Type", "Bandwidth", "Public IP", "Gateway IP", "Circuit ID", "Router MAC", "Start Date", "Renewal Date", "Monthly Cost", "SLA Target %", "Status", "NOC Phone"];
        rows = snap.docs.map((d) => {
          const data = d.data();
          return [
            data.providerName || "",
            data.connectionLabel || "",
            data.sisterConcern || "",
            data.location || "",
            data.role || "",
            data.connectionType || "",
            data.bandwidth || "",
            data.publicIp || "",
            data.gatewayIp || "",
            data.circuitId || "",
            data.routerMac || "",
            data.startDate || "",
            data.contractExpiry || "",
            Number(data.monthlyCost || 0),
            Number(data.slaTargetPercent || 99.5),
            data.status || "Active",
            data.nocPhone || "",
          ];
        });
      } else if (type === "isp_downtime_logs") {
        sheetName = `${brandName} ISP Downtime Logs`;
        tabTitle = "ISP Downtime Logs";
        headers = ["ISP Provider", "Label", "Sister Concern", "Location", "Started At", "Restored At", "Duration (Min)", "Status", "Cause", "ISP Ticket", "Notes"];
        rows = snap.docs.map((d) => {
          const data = d.data();
          return [
            data.providerName || "",
            data.connectionLabel || "",
            data.sisterConcern || "",
            data.location || "",
            data.startedAt || "",
            data.restoredAt || "",
            Number(data.durationMinutes || 0),
            data.status || "Ongoing",
            data.cause || "",
            data.ispTicketNo || "",
            data.notes || "",
          ];
        });
      } else {
        sheetName = `${brandName} Support Tickets`;
        tabTitle = "Support Tickets";
        headers = ["Ticket ID", "Title", "Category", "Priority", "Status", "Requester", "Requester Email", "Assigned To"];
        rows = snap.docs.map((d) => {
          const data = d.data();
          return [
            data.ticketNumber || d.id.slice(0, 8),
            data.title || "",
            data.category || "",
            data.priority || "",
            data.status || "",
            data.requesterName || "",
            data.requesterEmail || "",
            data.assignedTo || "Unassigned",
          ];
        });
      }

      if (mode === "drive") {
        const token = await ensureToken();
        if (!token) {
          downloadCsv(`${sheetName}.csv`, headers, rows);
          setSuccessMessage(`Downloaded ${sheetName} CSV.`);
          return;
        }

        const title = `${sheetName} - ${new Date().toISOString().split("T")[0]}`;
        const { spreadsheetUrl } = await createGoogleSpreadsheet(
          title,
          [{ title: tabTitle, headers, rows }],
          token
        );
        setCreatedUrl(spreadsheetUrl);
        setSuccessMessage(`Created '${title}' in Google Drive!`);
        const files = await listGoogleSpreadsheets(token);
        setRecentSheets(files);
      } else {
        downloadCsv(`${sheetName}_${new Date().toISOString().split("T")[0]}.csv`, headers, rows);
        setSuccessMessage(`Downloaded ${sheetName} CSV! You can open it directly in Google Sheets.`);
      }
    } catch (err: any) {
      console.error("Single export error:", err);
      setErrorMessage(err?.message || `Failed to export ${type}.`);
    } finally {
      setExporting(null);
    }
  };

  // ==========================================
  // IMPORTS (Direct URL or OAuth)
  // ==========================================

  const handlePreviewSheet = async () => {
    if (!importSheetUrl.trim()) {
      setErrorMessage("Please paste a Google Sheet URL or Spreadsheet ID.");
      return;
    }

    setPreviewing(true);
    setErrorMessage("");
    setImportPreview(null);

    try {
      const data = await readSpreadsheetValues(importSheetUrl, "A1:Z100", accessToken);
      if (data.rows.length === 0) {
        setErrorMessage("No data rows found in this sheet. Ensure Row 1 has headers and Row 2+ has records.");
      } else {
        setImportPreview(data);
      }
    } catch (err: any) {
      console.error("Preview error:", err);
      setErrorMessage(
        err?.message ||
        "Could not read this Google Sheet. Please make sure the sheet is shared ('Anyone with link can view') or sign in with Google."
      );
    } finally {
      setPreviewing(false);
    }
  };

  const handleExecuteImport = async () => {
    if (!importPreview || importPreview.rows.length === 0) return;

    setImporting(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const { rows } = importPreview;
      let count = 0;

      if (importType === "assets") {
        // Serial Number is optional; only prevent duplicate real non-blank Serial Numbers
        const seenInSheet = new Set<string>();
        const dupInSheet: string[] = [];
        rows.forEach((row) => {
          const rawSn = String(row[1] ?? "").trim();
          if (isValidAssetSerialNumber(rawSn)) {
            const key = rawSn.toLowerCase();
            if (seenInSheet.has(key)) {
              dupInSheet.push(rawSn);
            } else {
              seenInSheet.add(key);
            }
          }
        });
        if (dupInSheet.length > 0) {
          setErrorMessage(
            `Duplicate Serial Numbers found in sheet (${dupInSheet.slice(0, 5).join(", ")}). Leave blank or ensure provided Serial Numbers are unique.`
          );
          setImporting(false);
          return;
        }

        const existingAssetsSnap = await getDocs(collection(db, "assets"));
        const existingSerials = new Set(
          existingAssetsSnap.docs
            .map((d) => String((d.data() as any)?.serialNumber || "").trim().toLowerCase())
            .filter(Boolean)
        );
        const existingConflicts = rows
          .map((row) => String(row[1] ?? "").trim())
          .filter((sn) => isValidAssetSerialNumber(sn) && existingSerials.has(sn.toLowerCase()));
        if (existingConflicts.length > 0) {
          setErrorMessage(
            `${existingConflicts.length} Serial Number(s) already exist in inventory (${existingConflicts.slice(0, 5).join(", ")}). Leave blank or use unique Serial Numbers.`
          );
          setImporting(false);
          return;
        }

        for (const row of rows) {
          const name = row[0] || "Unnamed Hardware";
          const rawSn = String(row[1] ?? "").trim();
          const serialNumber = isValidAssetSerialNumber(rawSn) ? rawSn : "";
          const category = row[2] || "Laptop";
          const status = row[3] || "Purchased";
          const location = row[4] || "Mainetti Dhaka HQ";
          const cost = parseFloat(row[5] || "0") || 0;
          const vendor = row[6] || "Google Sheets Import";

          await addDoc(collection(db, "assets"), {
            name,
            serialNumber,
            category,
            status,
            location,
            purchaseCost: cost,
            vendor,
            purchaseDate: new Date().toISOString().split("T")[0],
            warrantyExpiry: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().split("T")[0],
            depreciationLife: 5,
            importSource: "Google Sheets",
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          count++;
        }
        setSuccessMessage(`Successfully imported ${count} assets from Google Sheets!`);
      } else if (importType === "employees") {
        for (const row of rows) {
          const empId = row[0] || `EMP-${Math.floor(1000 + Math.random() * 9000)}`;
          const name = row[1] || "Staff Member";
          const email = row[2] || `staff${count}@mainetti.com`;
          const phone = row[3] || "";
          const designation = row[4] || "Specialist";
          const dept = row[5] || "Information Technology";
          const location = row[6] || "Mainetti Dhaka HQ";

          await addDoc(collection(db, "employees"), {
            employeeId: empId,
            name,
            email,
            phone,
            designation,
            department: dept,
            location,
            status: "Active",
            assets: [],
            importSource: "Google Sheets",
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          count++;
        }
        setSuccessMessage(`Successfully imported ${count} employees from Google Sheets into Firebase!`);
      } else if (importType === "email_accounts") {
        for (const row of rows) {
          const email = (row[0] || "").trim();
          if (!email) continue;
          await addDoc(collection(db, "email_accounts"), {
            email,
            displayName: row[1] || email.split("@")[0],
            provider: row[2] || "Microsoft 365",
            accountStatus: row[3] || "Active",
            duoStatus: row[4] || "Enrolled",
            cynetStatus: row[5] || "Protected",
            vpnStatus: row[6] || "Not Enrolled",
            vpnClient: "FortiClient SSO VPN",
            hardwareTokenType: row[7] || "None",
            accountType: "User Mailbox",
            importSource: "Google Sheets",
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          count++;
        }
        setSuccessMessage(`Successfully imported ${count} email/VPN security accounts from Google Sheets!`);
      } else if (importType === "accessories") {
        for (const row of rows) {
          const name = (row[0] || "").trim();
          if (!name) continue;
          await addDoc(collection(db, "accessories"), {
            name,
            sku: row[1] || "",
            category: row[2] || "Network Accessories",
            location: row[3] || "IT Store Room",
            totalQty: Number(row[4] || 10) || 10,
            issuedQty: Number(row[5] || 0) || 0,
            minStockLevel: Number(row[6] || 5) || 5,
            unitCost: parseFloat(row[7] || "0") || 0,
            importSource: "Google Sheets",
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          count++;
        }
        setSuccessMessage(`Successfully imported ${count} IT accessory items from Google Sheets!`);
      } else if (importType === "departments") {
        for (const row of rows) {
          const name = row[0] || "New Department";
          await addDoc(collection(db, "departments"), {
            name,
            createdAt: serverTimestamp(),
          });
          count++;
        }
        setSuccessMessage(`Successfully imported ${count} departments from Google Sheets into Firebase!`);
      } else if (importType === "locations") {
        for (const row of rows) {
          const name = row[0] || "New Location";
          await addDoc(collection(db, "locations"), {
            name,
            createdAt: serverTimestamp(),
          });
          count++;
        }
        setSuccessMessage(`Successfully imported ${count} locations from Google Sheets into Firebase!`);
      }

      setImportPreview(null);
      setImportSheetUrl("");
    } catch (err: any) {
      console.error("Import error:", err);
      setErrorMessage(err?.message || "Failed to import rows into Firebase.");
    } finally {
      setImporting(false);
    }
  };

  const copyAppsScript = () => {
    const code = generateAppsScriptCode(appOrigin, brandName);
    navigator.clipboard.writeText(code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 3000);
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-16">
      {/* Page Header */}
      <div className="sticky-page-header-contained flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <FileSpreadsheet size={26} />
            <span>Google Sheets Integration</span>
          </h1>
          <p className="text-xs sm:text-sm font-medium mt-1">
            Export, import, and sync your {brandName} assets, staff, email/VPN security, accessories, and licenses with Google Sheets.
          </p>
        </div>

        {/* Google Account OAuth Status / Connect Button */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-start lg:justify-end gap-2 shrink-0">
          {hasSheetsAccess ? (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 bg-emerald-500/20 text-emerald-100 border border-emerald-400/35 rounded-xl text-xs font-semibold backdrop-blur-sm whitespace-nowrap shrink-0">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>Drive Connected ({user?.email || "Google Account"})</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleConnectGoogle}
              disabled={connecting}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-white hover:bg-slate-100 rounded-xl text-xs font-bold text-slate-900 transition-all shadow-md shadow-black/20 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 disabled:opacity-50"
            >
              {connecting ? (
                <Loader2 size={15} className="animate-spin text-[#851435]" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                </svg>
              )}
              <span>Connect Google Drive</span>
            </button>
          )}

          <a
            href="https://sheets.new"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl text-xs font-semibold text-white transition-all backdrop-blur-sm whitespace-nowrap shrink-0"
            title="Create a brand new blank spreadsheet on Google Sheets"
          >
            <span>Open Sheets.new</span>
            <ExternalLink size={13} />
          </a>
        </div>
      </div>

      {/* Notifications */}
      {successMessage && (
        <div className="p-4 bg-emerald-50 text-emerald-900 rounded-2xl text-xs font-bold border border-emerald-200 flex flex-wrap items-center justify-between gap-3 animate-in fade-in shadow-xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
            <span>{successMessage}</span>
          </div>
          {createdUrl && (
            <a
              href={createdUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold transition-all shadow-xs"
            >
              <span>Open in Google Sheets</span>
              <ExternalLink size={13} />
            </a>
          )}
        </div>
      )}

      {errorMessage && (
        <div className="p-4 bg-red-50 text-red-800 rounded-2xl text-xs font-bold border border-red-200 flex items-center justify-between gap-2.5 animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <AlertCircle size={18} className="text-red-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            onClick={() => setErrorMessage("")}
            className="text-red-500 hover:text-red-700 text-xs font-bold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs Navigation */}
      <div className="flex flex-wrap items-center gap-2 p-1 bg-gray-100 rounded-2xl border border-gray-200">
        <button
          type="button"
          onClick={() => setActiveTab("export")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeTab === "export"
              ? "bg-white text-gray-900 shadow-sm"
              : "text-gray-600 hover:text-gray-900"
          }`}
        >
          <Download size={15} className={activeTab === "export" ? "text-emerald-600" : ""} />
          <span>1-Click Export to Sheets</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("import")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeTab === "import"
              ? "bg-white text-gray-900 shadow-sm"
              : "text-gray-600 hover:text-gray-900"
          }`}
        >
          <Upload size={15} className={activeTab === "import" ? "text-mainetti-800" : ""} />
          <span>Import from Google Sheet URL</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("live_sync")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeTab === "live_sync"
              ? "bg-white text-gray-900 shadow-sm"
              : "text-gray-600 hover:text-gray-900"
          }`}
        >
          <Code2 size={15} className={activeTab === "live_sync" ? "text-blue-600" : ""} />
          <span>Live 2-Way Sync (Apps Script)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("drive_files")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeTab === "drive_files"
              ? "bg-white text-gray-900 shadow-sm"
              : "text-gray-600 hover:text-gray-900"
          }`}
        >
          <FolderOpen size={15} className={activeTab === "drive_files" ? "text-amber-600" : ""} />
          <span>Google Drive Sheets ({recentSheets.length})</span>
        </button>
      </div>

      {/* ========================================================= */}
      {/* TAB 1: 1-CLICK EXPORT */}
      {/* ========================================================= */}
      {activeTab === "export" && (
        <div className="space-y-6">
          {/* Master IT Database Card */}
          <Card className="p-6 md:p-8 bg-gradient-to-br from-emerald-900 to-teal-950 text-white rounded-3xl shadow-xl space-y-6 relative overflow-hidden">
            <div className="absolute right-0 top-0 w-96 h-96 bg-white/5 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none" />

            <div className="relative space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 rounded-full text-xs font-bold backdrop-blur-sm text-emerald-200 border border-white/10">
                <Database size={13} />
                <span>Enterprise Multi-Tab Master Export</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight">
                Export Complete IT Database to Google Sheets
              </h2>
              <p className="text-xs sm:text-sm text-emerald-100/80 max-w-2xl leading-relaxed">
                Creates a comprehensive corporate workbook with 10 dedicated tabs covering Hardware, Staff, Email/Duo/VPN Security, Accessories, Software Licenses, Tickets, Departments, Locations, ISP Links, and Downtime History.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2.5 pt-2">
              {[
                { title: "IT Assets", sub: "Hardware & Cost" },
                { title: "Staff Directory", sub: "Active/Inactive" },
                { title: "Email & VPN", sub: "Duo/Cynet/Token" },
                { title: "Accessories", sub: "Stock & Network" },
                { title: "Licenses", sub: "SaaS & Seats" },
                { title: "Tickets", sub: "Service Desk" },
                { title: "Departments", sub: "Org Units" },
                { title: "Locations", sub: "Offices" },
                { title: "ISP Links", sub: "Circuits & IP" },
                { title: "Outage Logs", sub: "SLA & Downtime" },
              ].map((tab, idx) => (
                <div key={idx} className="p-3 bg-white/10 rounded-2xl border border-white/10 backdrop-blur-xs">
                  <p className="text-xs font-bold text-white truncate">{tab.title}</p>
                  <p className="text-[10px] text-emerald-200/70 truncate">{tab.sub}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-white/10 relative">
              <button
                type="button"
                onClick={() => handleExportAll("drive")}
                disabled={Boolean(exporting)}
                className="flex-1 py-3.5 px-5 bg-white hover:bg-emerald-50 text-emerald-950 rounded-2xl font-black text-xs uppercase tracking-wider transition-all shadow-lg flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50 active:scale-95"
              >
                {exporting === "all_drive" ? <Loader2 size={16} className="animate-spin text-emerald-800" /> : <FileSpreadsheet size={18} className="text-emerald-700" />}
                <span>{exporting === "all_drive" ? "Creating Google Sheet on Drive..." : "Create Live Sheet on Google Drive"}</span>
              </button>

              <button
                type="button"
                onClick={() => handleExportAll("csv")}
                disabled={Boolean(exporting)}
                className="py-3.5 px-5 bg-emerald-800/80 hover:bg-emerald-800 text-white rounded-2xl font-bold text-xs uppercase tracking-wider transition-all border border-emerald-600/40 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {exporting === "all_csv" ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                <span>Instant CSV Download</span>
              </button>
            </div>
          </Card>

          {/* Individual Category Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Assets Export Card */}
            <Card className="p-6 bg-white border border-gray-100 rounded-3xl shadow-sm space-y-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="w-10 h-10 bg-mainetti-50 text-mainetti-800 rounded-2xl flex items-center justify-center font-bold">
                  <Package size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-gray-900">IT Hardware Assets</h3>
                  <p className="text-xs text-gray-500 font-medium">Serial numbers, specs, purchase cost, and warranty dates.</p>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => handleExportSingle("assets", "drive")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2.5 px-4 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-bold text-xs transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {exporting === "assets_drive" ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
                  <span>Export to Google Drive</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSingle("assets", "csv")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2 px-3 bg-gray-50 hover:bg-gray-100 text-gray-700 rounded-xl font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Download size={13} className="text-gray-400" />
                  <span>Download Assets CSV</span>
                </button>
              </div>
            </Card>

            {/* Employees Export Card */}
            <Card className="p-6 bg-white border border-gray-100 rounded-3xl shadow-sm space-y-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="w-10 h-10 bg-blue-50 text-blue-700 rounded-2xl flex items-center justify-center font-bold">
                  <Users size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-gray-900">Staff & Employees</h3>
                  <p className="text-xs text-gray-500 font-medium">Employee IDs, departments, emails, and active device assignments.</p>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => handleExportSingle("employees", "drive")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-bold text-xs transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {exporting === "employees_drive" ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
                  <span>Export to Google Drive</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSingle("employees", "csv")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2 px-3 bg-gray-50 hover:bg-gray-100 text-gray-700 rounded-xl font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Download size={13} className="text-gray-400" />
                  <span>Download Staff CSV</span>
                </button>
              </div>
            </Card>

            {/* Tickets Export Card */}
            <Card className="p-6 bg-white border border-gray-100 rounded-3xl shadow-sm space-y-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="w-10 h-10 bg-purple-50 text-purple-700 rounded-2xl flex items-center justify-center font-bold">
                  <Ticket size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-gray-900">IT Support Tickets</h3>
                  <p className="text-xs text-gray-500 font-medium">Service tickets, priorities, requester contacts, and statuses.</p>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => handleExportSingle("tickets", "drive")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2.5 px-4 bg-purple-700 hover:bg-purple-800 text-white rounded-xl font-bold text-xs transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {exporting === "tickets_drive" ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
                  <span>Export to Google Drive</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSingle("tickets", "csv")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2 px-3 bg-gray-50 hover:bg-gray-100 text-gray-700 rounded-xl font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Download size={13} className="text-gray-400" />
                  <span>Download Tickets CSV</span>
                </button>
              </div>
            </Card>

            {/* Email Security, Duo, Cynet & FortiClient VPN Export Card */}
            <Card className="p-6 bg-white border border-gray-100 rounded-3xl shadow-sm space-y-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="w-10 h-10 bg-teal-50 text-teal-700 rounded-2xl flex items-center justify-center font-bold">
                  <MailCheck size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-gray-900">Email, Duo & VPN Security</h3>
                  <p className="text-xs text-gray-500 font-medium">
                    Corporate emails, Duo 2FA, Cynet policies, FortiClient SSO VPN & Cisco/YubiKey tokens.
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => handleExportSingle("email_accounts", "drive")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2.5 px-4 bg-teal-700 hover:bg-teal-800 text-white rounded-xl font-bold text-xs transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {exporting === "email_accounts_drive" ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
                  <span>Export to Google Drive</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSingle("email_accounts", "csv")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2 px-3 bg-gray-50 hover:bg-gray-100 text-gray-700 rounded-xl font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Download size={13} className="text-gray-400" />
                  <span>Download Email & VPN CSV</span>
                </button>
              </div>
            </Card>

            {/* IT & Network Accessories Export Card */}
            <Card className="p-6 bg-white border border-gray-100 rounded-3xl shadow-sm space-y-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="w-10 h-10 bg-amber-50 text-amber-700 rounded-2xl flex items-center justify-center font-bold">
                  <Boxes size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-gray-900">IT & Network Accessories</h3>
                  <p className="text-xs text-gray-500 font-medium">
                    SFP modules, patch cords, peripherals, stock quantities, and unit costs.
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => handleExportSingle("accessories", "drive")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2.5 px-4 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold text-xs transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {exporting === "accessories_drive" ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
                  <span>Export to Google Drive</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSingle("accessories", "csv")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2 px-3 bg-gray-50 hover:bg-gray-100 text-gray-700 rounded-xl font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Download size={13} className="text-gray-400" />
                  <span>Download Accessories CSV</span>
                </button>
              </div>
            </Card>

            {/* Software Licenses Export Card */}
            <Card className="p-6 bg-white border border-gray-100 rounded-3xl shadow-sm space-y-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="w-10 h-10 bg-indigo-50 text-indigo-700 rounded-2xl flex items-center justify-center font-bold">
                  <KeyRound size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-gray-900">Software & SaaS Licenses</h3>
                  <p className="text-xs text-gray-500 font-medium">
                    License keys, seat allocation, compliance status, renewal dates, and spend.
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => handleExportSingle("licenses", "drive")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2.5 px-4 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl font-bold text-xs transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {exporting === "licenses_drive" ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
                  <span>Export to Google Drive</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSingle("licenses", "csv")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2 px-3 bg-gray-50 hover:bg-gray-100 text-gray-700 rounded-xl font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Download size={13} className="text-gray-400" />
                  <span>Download Licenses CSV</span>
                </button>
              </div>
            </Card>

            {/* ISP Connections Export Card */}
            <Card className="p-6 bg-white border border-gray-100 rounded-3xl shadow-sm space-y-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="w-10 h-10 bg-emerald-50 text-emerald-700 rounded-2xl flex items-center justify-center font-bold">
                  <Wifi size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-gray-900">ISP &amp; Internet Links</h3>
                  <p className="text-xs text-gray-500 font-medium">
                    Providers, branch locations, start dates, public IPs, MACs, and monthly costs.
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => handleExportSingle("isp_connections", "drive")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {exporting === "isp_connections_drive" ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
                  <span>Export to Google Drive</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSingle("isp_connections", "csv")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2 px-3 bg-gray-50 hover:bg-gray-100 text-gray-700 rounded-xl font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Download size={13} className="text-gray-400" />
                  <span>Download ISP Links CSV</span>
                </button>
              </div>
            </Card>

            {/* ISP Downtime & SLA Export Card */}
            <Card className="p-6 bg-white border border-gray-100 rounded-3xl shadow-sm space-y-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="w-10 h-10 bg-rose-50 text-rose-700 rounded-2xl flex items-center justify-center font-bold">
                  <Activity size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-gray-900">ISP Downtime &amp; Outage Logs</h3>
                  <p className="text-xs text-gray-500 font-medium">
                    Incident timestamps, outage causes, ISP ticket numbers, and total downtime minutes.
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => handleExportSingle("isp_downtime_logs", "drive")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2.5 px-4 bg-rose-700 hover:bg-rose-800 text-white rounded-xl font-bold text-xs transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {exporting === "isp_downtime_logs_drive" ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
                  <span>Export to Google Drive</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSingle("isp_downtime_logs", "csv")}
                  disabled={Boolean(exporting)}
                  className="w-full py-2 px-3 bg-gray-50 hover:bg-gray-100 text-gray-700 rounded-xl font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Download size={13} className="text-gray-400" />
                  <span>Download Downtime CSV</span>
                </button>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 2: IMPORT FROM GOOGLE SHEET URL */}
      {/* ========================================================= */}
      {activeTab === "import" && (
        <div className="space-y-6">
          <Card className="p-6 md:p-8 bg-white border border-gray-100 rounded-3xl shadow-sm space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-emerald-100 text-emerald-800 rounded-2xl flex items-center justify-center font-bold">
                  <Upload size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-black text-gray-900 dark:text-white">Import Google Sheet into Firebase</h2>
                  <p className="text-xs text-gray-500 font-medium">
                    Paste any Google Spreadsheet URL to preview rows and import directly into Firestore.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs font-bold text-gray-500 bg-gray-50 px-3 py-1.5 rounded-xl border border-gray-200">
                <HelpCircle size={14} className="text-gray-400" />
                <span>Works with public links or your Google Account</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* URL Input */}
              <div className="md:col-span-2 space-y-2">
                <label className="text-[11px] font-black text-gray-700 uppercase tracking-wider block">
                  Google Sheet URL or Spreadsheet ID
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={importSheetUrl}
                    onChange={(e) => setImportSheetUrl(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit"
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-2xl text-xs font-semibold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all placeholder:text-gray-400 pr-24"
                  />
                  {importSheetUrl && (
                    <button
                      type="button"
                      onClick={() => setImportSheetUrl("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-gray-400 hover:text-gray-700 bg-gray-200/60 px-2 py-0.5 rounded-md cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-gray-400">
                  Tip: In your Google Sheet, ensure permissions are set to &quot;Anyone with the link can view&quot; or connect your Google Drive account.
                </p>
              </div>

              {/* Destination selector */}
              <div className="space-y-2">
                <label className="text-[11px] font-black text-gray-700 uppercase tracking-wider block">
                  Target Database Collection
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: "assets", label: "IT Assets" },
                    { id: "employees", label: "Employees" },
                    { id: "email_accounts", label: "Email & VPN" },
                    { id: "accessories", label: "Accessories" },
                    { id: "departments", label: "Departments" },
                    { id: "locations", label: "Locations" },
                  ].map((target) => (
                    <button
                      key={target.id}
                      type="button"
                      onClick={() => setImportType(target.id as any)}
                      className={`px-3 py-2.5 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                        importType === target.id
                          ? "bg-mainetti-800 text-white border-mainetti-800 shadow-sm"
                          : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100"
                      }`}
                    >
                      {target.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-gray-500 font-medium bg-gray-50 border border-gray-100 rounded-xl px-3 py-2">
                  {importType === "assets" && "Columns: Name, Serial Number, Category, Status, Location, Cost, Vendor"}
                  {importType === "employees" && "Columns: Employee ID, Name, Email, Phone, Designation, Department, Location"}
                  {importType === "email_accounts" && "Columns: Email, Display Name, Provider, Status, Duo MFA, Cynet, VPN Status, Hardware Token"}
                  {importType === "accessories" && "Columns: Item Name, SKU, Category, Location, Total Qty, Issued Qty, Min Alert, Unit Cost"}
                  {importType === "departments" && "Column: Department Name"}
                  {importType === "locations" && "Column: Location Name"}
                </p>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={handlePreviewSheet}
                disabled={previewing || !importSheetUrl.trim()}
                className="w-full sm:w-auto py-3 px-6 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-md shadow-mainetti-950/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {previewing ? <Loader2 size={16} className="animate-spin" /> : <Table size={16} />}
                <span>{previewing ? "Fetching Sheet Rows..." : "Preview & Validate Sheet Data"}</span>
              </button>
            </div>
          </Card>

          {/* Sheet Preview Table (When user imports) */}
          {importPreview && (
            <Card className="p-6 md:p-8 bg-white border border-gray-100 rounded-3xl shadow-sm space-y-5 animate-in fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-emerald-50 text-emerald-800 rounded-md text-[11px] font-bold mb-1">
                    <CheckCircle2 size={13} className="text-emerald-600" />
                    <span>{importPreview.rows.length} Data Rows Detected</span>
                  </div>
                  <h3 className="text-base font-black text-gray-900">
                    Data Preview: Target &rarr; {importType.toUpperCase()}
                  </h3>
                  <p className="text-xs text-gray-500 font-medium">
                    Review row contents before appending to your live Firebase database.
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setImportPreview(null)}
                    className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold text-xs transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleExecuteImport}
                    disabled={importing}
                    className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-md shadow-emerald-900/10 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {importing ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                    <span>{importing ? "Writing to Firebase..." : `Import All ${importPreview.rows.length} Records`}</span>
                  </button>
                </div>
              </div>

              {/* Columns Header Summary */}
              <div className="p-3 bg-gray-50 rounded-xl text-xs text-gray-600 flex flex-wrap gap-2 items-center">
                <span className="font-bold text-gray-800">Detected Sheet Columns:</span>
                {importPreview.headers.map((h, i) => (
                  <span key={i} className="px-2 py-0.5 bg-white border border-gray-200 rounded-md text-[10px] font-semibold text-gray-700">
                    Col {i + 1}: {h || "(Blank)"}
                  </span>
                ))}
              </div>

              <div className="overflow-x-auto max-h-80 overflow-y-auto rounded-2xl border border-gray-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-100/95 dark:bg-slate-900/95 backdrop-blur-xs sticky top-0 z-10 border-b border-gray-200">
                    <tr>
                      <th className="px-3 py-2.5 font-bold text-gray-500 text-[10px] uppercase w-12 text-center">#</th>
                      {importPreview.headers.map((h, i) => (
                        <th key={i} className="px-4 py-2.5 font-black text-gray-700 uppercase tracking-wider text-[10px]">
                          {h || `Column ${i + 1}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 bg-white">
                    {importPreview.rows.slice(0, 15).map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-emerald-50/40 transition-colors">
                        <td className="px-3 py-2 text-center text-[10px] font-bold text-gray-400 bg-gray-50/50">
                          {rIdx + 1}
                        </td>
                        {row.map((val, cIdx) => (
                          <td key={cIdx} className="px-4 py-2 text-gray-800 truncate max-w-[220px]">
                            {val !== "" ? val : <span className="text-gray-300 italic">—</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {importPreview.rows.length > 15 && (
                <p className="text-[11px] text-gray-400 text-right">
                  Showing first 15 of {importPreview.rows.length} rows...
                </p>
              )}
            </Card>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 3: LIVE 2-WAY SYNC (GOOGLE APPS SCRIPT) */}
      {/* ========================================================= */}
      {activeTab === "live_sync" && (
        <div className="space-y-6">
          <Card className="p-6 md:p-8 bg-white border border-gray-100 rounded-3xl shadow-sm space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-blue-50 text-blue-700 rounded-2xl flex items-center justify-center font-bold">
                  <Code2 size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-black text-gray-900">Google Apps Script Live Two-Way Sync</h2>
                  <p className="text-xs text-gray-500 font-medium">
                    Add a custom &quot;{brandName} Sync&quot; menu inside your Google Spreadsheet to pull or push data anytime.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={copyAppsScript}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
              >
                {copiedCode ? <Check size={15} /> : <Copy size={15} />}
                <span>{copiedCode ? "Copied Script to Clipboard!" : "Copy Apps Script Code"}</span>
              </button>
            </div>

            {/* Step-by-Step Instructions */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100 space-y-2">
                <div className="w-7 h-7 bg-blue-600 text-white rounded-lg flex items-center justify-center text-xs font-black">
                  1
                </div>
                <h4 className="text-xs font-bold text-gray-900">Open Your Google Sheet</h4>
                <p className="text-[11px] text-gray-500 leading-relaxed">
                  Open any Google Sheet (or <a href="https://sheets.new" target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">sheets.new</a>) in your browser.
                </p>
              </div>

              <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100 space-y-2">
                <div className="w-7 h-7 bg-blue-600 text-white rounded-lg flex items-center justify-center text-xs font-black">
                  2
                </div>
                <h4 className="text-xs font-bold text-gray-900">Open Apps Script</h4>
                <p className="text-[11px] text-gray-500 leading-relaxed">
                  In Google Sheets top menu, click <strong>Extensions &gt; Apps Script</strong>. Replace existing code with the snippet below and click <strong>Save</strong>.
                </p>
              </div>

              <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100 space-y-2">
                <div className="w-7 h-7 bg-blue-600 text-white rounded-lg flex items-center justify-center text-xs font-black">
                  3
                </div>
                <h4 className="text-xs font-bold text-gray-900">Use {brandName} Menu</h4>
                <p className="text-[11px] text-gray-500 leading-relaxed">
                  Refresh the sheet. A custom <strong>&quot;{brandName} Sync&quot;</strong> menu will appear to Pull or Push records with 1 click!
                </p>
              </div>
            </div>

            {/* Code Box */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-gray-500 font-mono">
                <span>Code.gs (Google Apps Script)</span>
                <span className="text-[11px] text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-0.5 rounded-md">
                  Pre-configured for {appOrigin}
                </span>
              </div>
              <pre className="p-4 bg-slate-900 text-slate-100 rounded-2xl text-xs font-mono overflow-x-auto max-h-96 leading-relaxed border border-slate-800">
                {generateAppsScriptCode(appOrigin, brandName)}
              </pre>
            </div>
          </Card>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 4: BROWSE GOOGLE DRIVE SPREADSHEETS */}
      {/* ========================================================= */}
      {activeTab === "drive_files" && (
        <Card className="p-6 md:p-8 bg-white border border-gray-100 rounded-3xl shadow-sm space-y-5">
          <div className="flex items-center justify-between pb-4 border-b border-gray-100">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-emerald-50 text-emerald-700 rounded-xl">
                <FileSpreadsheet size={20} />
              </div>
              <div>
                <h3 className="text-base font-black text-gray-900">Your Google Sheets on Drive</h3>
                <p className="text-xs text-gray-500 font-medium">Spreadsheets discovered in your connected Google Drive account.</p>
              </div>
            </div>

            {hasSheetsAccess && (
              <button
                type="button"
                onClick={async () => {
                  if (!accessToken) return;
                  setLoadingRecent(true);
                  try {
                    const files = await listGoogleSpreadsheets(accessToken);
                    setRecentSheets(files);
                  } finally {
                    setLoadingRecent(false);
                  }
                }}
                className="p-2 text-gray-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-xl transition-all cursor-pointer"
                title="Refresh spreadsheets list"
              >
                <RefreshCw size={16} className={loadingRecent ? "animate-spin text-emerald-700" : ""} />
              </button>
            )}
          </div>

          {!hasSheetsAccess ? (
            <div className="py-12 text-center space-y-3 bg-gray-50/50 rounded-2xl border-2 border-dashed border-gray-200">
              <FileSpreadsheet size={40} className="mx-auto text-gray-300" />
              <p className="text-sm font-bold text-gray-700">Connect Google Account to browse Drive spreadsheets</p>
              <p className="text-xs text-gray-400 max-w-sm mx-auto">
                Sign in with your Google account to list spreadsheets, export database backups, and sync live data.
              </p>
              <button
                type="button"
                onClick={handleConnectGoogle}
                disabled={connecting}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
              >
                <span>Connect Google Drive & Sheets</span>
              </button>
            </div>
          ) : loadingRecent ? (
            <div className="flex justify-center py-12">
              <Loader2 size={28} className="animate-spin text-emerald-700" />
            </div>
          ) : recentSheets.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {recentSheets.map((sheet) => (
                <div
                  key={sheet.id}
                  className="p-4 bg-gray-50 hover:bg-white rounded-2xl border border-gray-100 hover:border-emerald-200 hover:shadow-sm transition-all flex items-center justify-between gap-3 group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 bg-emerald-100/70 text-emerald-800 rounded-xl flex items-center justify-center shrink-0">
                      <FileSpreadsheet size={18} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-gray-900 truncate group-hover:text-emerald-800 transition-colors">
                        {sheet.name}
                      </p>
                      <p className="text-[10px] text-gray-400">
                        {sheet.modifiedTime ? `Modified ${new Date(sheet.modifiedTime).toLocaleDateString()}` : "Spreadsheet"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setImportSheetUrl(sheet.id);
                        setActiveTab("import");
                      }}
                      className="px-2.5 py-1.5 bg-white border border-gray-200 hover:border-emerald-300 rounded-lg text-[10px] font-bold text-gray-700 hover:text-emerald-800 transition-all cursor-pointer shadow-2xs"
                    >
                      Select for Import
                    </button>
                    {sheet.webViewLink && (
                      <a
                        href={sheet.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-gray-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                        title="Open in Google Sheets"
                      >
                        <ExternalLink size={15} />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-gray-400">
              No spreadsheets found in your Google Drive. Click &quot;Export Complete IT Database&quot; to create one!
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
