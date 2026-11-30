"use client";

import { useState, useRef } from "react";
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  X,
  Loader2,
  Download,
  MailCheck,
  ShieldCheck,
  SmartphoneNfc,
  GlobeLock,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import Papa from "papaparse";
import {
  collection,
  writeBatch,
  doc,
  serverTimestamp,
} from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { cn, resolveCanonicalSisterConcern } from "@/lib/utils";

type ImportMode = "master" | "duo_merge" | "cynet_merge" | "vpn_merge";

interface EmailSecurityBulkModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingAccounts: any[];
  employees: any[];
  assets: any[];
  onSuccess?: () => void;
}

export default function EmailSecurityBulkModal({
  isOpen,
  onClose,
  existingAccounts,
  employees,
  assets,
  onSuccess,
}: EmailSecurityBulkModalProps) {
  const { user } = useAuth();
  const { settings, activeSisterConcern } = useSettings();

  const [mode, setMode] = useState<ImportMode>("master");
  const [inputMethod, setInputMethod] = useState<"file" | "paste">("file");
  const [pasteText, setPasteText] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [parsedRows, setParsedRows] = useState<any[]>([]);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [step, setStep] = useState<"upload" | "map" | "preview" | "done">("upload");
  const [isProcessing, setIsProcessing] = useState(false);
  const [results, setResults] = useState<{ created: number; updated: number; skipped: number } | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const defaultCompany =
    settings.sisterConcerns?.[0]?.name ||
    settings.companyName ||
    "Mainetti Bangladesh Ltd.";

  if (!isOpen) return null;

  const masterFields = [
    { key: "email", label: "Email Address *", required: true },
    { key: "displayName", label: "Display Name", required: false },
    { key: "accountType", label: "Account Type (User Mailbox / Shared)", required: false },
    { key: "provider", label: "Mail Provider (M365 / Google)", required: false },
    { key: "licensePlan", label: "License Plan / Tier", required: false },
    { key: "monthlyCost", label: "Monthly Cost", required: false },
    { key: "quotaGB", label: "Mailbox Quota (GB)", required: false },
    { key: "accountStatus", label: "Account Status (Active / Suspended)", required: false },
    { key: "duoStatus", label: "Duo MFA Status (Enrolled / Pending / Bypass / Not Enrolled)", required: false },
    { key: "duoMethod", label: "Duo Method (Duo Push / YubiKey / Cisco Duo Token)", required: false },
    { key: "duoDevice", label: "Duo Device / Registered Phone", required: false },
    { key: "hardwareTokenType", label: "Hardware Token (YubiKey / Cisco Duo Hardware Token)", required: false },
    { key: "hardwareTokenSerial", label: "Hardware Token Serial / Key ID", required: false },
    { key: "cynetStatus", label: "Cynet Security Status (Protected / Pending / Outdated / Unprotected)", required: false },
    { key: "cynetPolicy", label: "Cynet Policy / Tier", required: false },
    { key: "vpnStatus", label: "FortiClient VPN Status (Enrolled / Pending / Revoked / Not Enrolled)", required: false },
    { key: "vpnClient", label: "VPN Client (FortiClient SSO VPN)", required: false },
    { key: "vpnProfile", label: "VPN Group / Portal Profile", required: false },
    { key: "sisterConcern", label: "Sister Concern / Company", required: false },
  ];

  const duoFields = [
    { key: "email", label: "User Email / Username *", required: true },
    { key: "duoStatus", label: "Duo Status (Enrolled / Active / Bypass / Disabled)", required: true },
    { key: "duoMethod", label: "Duo Method (Duo Push App / YubiKey / Cisco Duo Token)", required: false },
    { key: "duoDevice", label: "Registered Phone / Device", required: false },
    { key: "hardwareTokenType", label: "Hardware Token Type (YubiKey / Cisco Duo Token)", required: false },
    { key: "hardwareTokenSerial", label: "Token Serial / Key ID", required: false },
  ];

  const cynetFields = [
    { key: "email", label: "User Email *", required: true },
    { key: "cynetStatus", label: "Cynet Protection Status (Protected / Pending / Unprotected)", required: true },
    { key: "cynetPolicy", label: "Cynet Policy / Agent Tier", required: false },
  ];

  const vpnFields = [
    { key: "email", label: "User Email / SSO Username *", required: true },
    { key: "vpnStatus", label: "VPN Status (Enrolled / Pending / Revoked / Not Enrolled)", required: true },
    { key: "vpnProfile", label: "FortiClient VPN Group / Tunnel Profile", required: false },
    { key: "hardwareTokenType", label: "Hardware Token Type (YubiKey / Cisco Duo Hardware Token)", required: false },
    { key: "hardwareTokenSerial", label: "Token Serial / Key ID", required: false },
  ];

  const activeFields =
    mode === "master"
      ? masterFields
      : mode === "duo_merge"
      ? duoFields
      : mode === "cynet_merge"
      ? cynetFields
      : vpnFields;

  const autoMapHeaders = (detectedHeaders: string[], targetMode: ImportMode) => {
    const fields =
      targetMode === "master"
        ? masterFields
        : targetMode === "duo_merge"
        ? duoFields
        : targetMode === "cynet_merge"
        ? cynetFields
        : vpnFields;
    const mapping: Record<string, string> = {};

    detectedHeaders.forEach((h) => {
      const clean = h.toLowerCase().replace(/[^a-z0-9]/g, "");
      fields.forEach((f) => {
        const cleanKey = f.key.toLowerCase();
        if (clean === cleanKey || clean.includes(cleanKey)) {
          if (!mapping[f.key]) mapping[f.key] = h;
        }
      });

      if (!mapping.email && (clean.includes("email") || clean.includes("mail") || clean.includes("upn") || clean.includes("username"))) {
        mapping.email = h;
      }
      if (!mapping.displayName && (clean.includes("name") || clean.includes("fullname") || clean.includes("realname"))) {
        mapping.displayName = h;
      }
      if (!mapping.duoStatus && (clean.includes("duostatus") || clean.includes("mfastatus") || (targetMode === "duo_merge" && clean === "status"))) {
        mapping.duoStatus = h;
      }
      if (!mapping.duoDevice && (clean.includes("device") || clean.includes("phone"))) {
        mapping.duoDevice = h;
      }
      if (!mapping.hardwareTokenType && (clean.includes("tokentype") || clean.includes("yubikey") || clean.includes("hardwaretoken"))) {
        mapping.hardwareTokenType = h;
      }
      if (!mapping.hardwareTokenSerial && (clean.includes("tokenserial") || clean.includes("serial") || clean.includes("keyid"))) {
        mapping.hardwareTokenSerial = h;
      }
      if (!mapping.cynetStatus && (clean.includes("cynetstatus") || clean.includes("signetstatus") || clean.includes("protection") || (targetMode === "cynet_merge" && clean === "status"))) {
        mapping.cynetStatus = h;
      }
      if (!mapping.cynetPolicy && clean.includes("policy")) {
        mapping.cynetPolicy = h;
      }
      if (!mapping.vpnStatus && (clean.includes("vpnstatus") || clean.includes("forticlient") || (targetMode === "vpn_merge" && clean === "status"))) {
        mapping.vpnStatus = h;
      }
      if (!mapping.vpnProfile && (clean.includes("vpnprofile") || clean.includes("tunnel") || clean.includes("vpngroup"))) {
        mapping.vpnProfile = h;
      }
      if (!mapping.monthlyCost && (clean.includes("cost") || clean.includes("price"))) {
        mapping.monthlyCost = h;
      }
      if (!mapping.sisterConcern && (clean.includes("company") || clean.includes("sister"))) {
        mapping.sisterConcern = h;
      }
    });

    setColumnMap(mapping);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => {
        if (res.meta.fields && res.meta.fields.length > 0) {
          setHeaders(res.meta.fields);
          setParsedRows(res.data);
          autoMapHeaders(res.meta.fields, mode);
          setStep("map");
          setErrorMessage("");
        } else {
          setErrorMessage("Could not find column headers in the CSV file.");
        }
      },
      error: (err: any) => {
        setErrorMessage("CSV parsing error: " + (err?.message || "Invalid file"));
      },
    });
  };

  const handlePaste = () => {
    if (!pasteText.trim()) return;
    Papa.parse(pasteText, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => {
        if (res.meta.fields && res.meta.fields.length > 0) {
          setHeaders(res.meta.fields);
          setParsedRows(res.data);
          autoMapHeaders(res.meta.fields, mode);
          setStep("map");
          setErrorMessage("");
        } else {
          setErrorMessage("Could not detect column headers from pasted rows.");
        }
      },
      error: (err: any) => {
        setErrorMessage("Paste parsing error: " + (err?.message || "Invalid format"));
      },
    });
  };

  const normalizeDuoStatus = (val: string): string => {
    const v = (val || "").toLowerCase().trim();
    if (v.includes("enroll") && !v.includes("not")) return "Enrolled";
    if (v === "active" || v === "enabled" || v === "yes" || v === "true" || v === "protected") return "Enrolled";
    if (v.includes("bypass")) return "Bypass";
    if (v.includes("pend")) return "Pending";
    return "Not Enrolled";
  };

  const normalizeCynetStatus = (val: string): string => {
    const v = (val || "").toLowerCase().trim();
    if (v.includes("protect") && !v.includes("un")) return "Protected";
    if (v === "active" || v === "online" || v === "secured" || v === "yes" || v === "true") return "Protected";
    if (v.includes("outdate") || v.includes("stale")) return "Outdated";
    if (v.includes("pend")) return "Pending";
    return "Unprotected";
  };

  const normalizeVpnStatus = (val: string): string => {
    const v = (val || "").toLowerCase().trim();
    if (v.includes("enroll") && !v.includes("not")) return "Enrolled";
    if (v === "active" || v === "enabled" || v === "yes" || v === "true" || v === "connected") return "Enrolled";
    if (v.includes("revok") || v.includes("disable")) return "Revoked";
    if (v.includes("pend")) return "Pending";
    return "Not Enrolled";
  };

  const downloadSampleCsv = () => {
    let csv = "";
    if (mode === "master") {
      csv =
        "Email,Display Name,Account Type,Provider,License Plan,Monthly Cost,Quota GB,Account Status,Duo Status,Duo Method,Duo Device,Hardware Token Type,Token Serial,Cynet Status,Cynet Policy,VPN Status,VPN Client,VPN Profile,Sister Concern\n" +
        "karim@mainetti.com,Md. Karim Ahmed,User Mailbox,Microsoft 365,M365 Business Standard,12.50,50,Active,Enrolled,YubiKey + Duo Push,iPhone 15 Pro,YubiKey + Duo Token,YK-2489120,Protected,Corporate EDR,Enrolled,FortiClient SSO VPN,Corporate SSO Tunnel,MAINETTI PACKAGING BANGLADESH PVT LTD\n" +
        "accounts@mainetti.com,Accounts Payable,Shared Mailbox,Microsoft 365,Shared Mailbox,0,50,Active,Not Enrolled,None,,,None,,Unprotected,N/A,Not Enrolled,FortiClient SSO VPN,,MAINETTI PACKAGING BANGLADESH PVT LTD";
    } else if (mode === "duo_merge") {
      csv =
        "Email,Duo Status,Duo Method,Duo Device,Hardware Token Type,Token Serial\n" +
        "karim@mainetti.com,Enrolled,YubiKey Hardware Key,Samsung S24,YubiKey (FIDO2/OTP),YK-994012\n" +
        "nusrat@mainetti.com,Enrolled,Cisco Duo Hardware Token,,Cisco Duo Hardware Token,DUO-HT-8812";
    } else if (mode === "cynet_merge") {
      csv =
        "Email,Cynet Status,Cynet Policy\n" +
        "karim@mainetti.com,Protected,Corporate Zero-Trust\n" +
        "nusrat@mainetti.com,Pending,Standard Endpoint Policy";
    } else {
      csv =
        "Email,VPN Status,VPN Profile,Hardware Token Type,Token Serial\n" +
        "karim@mainetti.com,Enrolled,Corporate SSO Tunnel,YubiKey (FIDO2/OTP),YK-994012\n" +
        "nusrat@mainetti.com,Enrolled,Finance SSO VPN,Cisco Duo Hardware Token,DUO-HT-8812";
    }

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `Mainetti_${mode}_template.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExecuteImport = async () => {
    setIsProcessing(true);
    setErrorMessage("");

    try {
      const targetCompany =
        activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany;
      const existingByEmail = new Map<string, any>();
      existingAccounts.forEach((acc) => {
        if (acc.email) existingByEmail.set(acc.email.toLowerCase().trim(), acc);
      });

      const employeeByEmail = new Map<string, any>();
      employees.forEach((emp) => {
        if (emp.email) employeeByEmail.set(emp.email.toLowerCase().trim(), emp);
      });

      const todayIso = new Date().toISOString().split("T")[0];
      let created = 0;
      let updated = 0;
      let skipped = 0;

      const chunkSize = 350;
      for (let i = 0; i < parsedRows.length; i += chunkSize) {
        const chunk = parsedRows.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        let opsInBatch = 0;

        chunk.forEach((row) => {
          const rawEmail = row[columnMap.email || ""];
          const email = rawEmail ? String(rawEmail).trim().toLowerCase() : "";
          if (!email || !email.includes("@")) {
            skipped++;
            return;
          }

          const existing = existingByEmail.get(email);
          const matchedEmployee = employeeByEmail.get(email);
          const matchedAsset = matchedEmployee
            ? assets.find(
                (a) =>
                  a.employeeId === matchedEmployee.id ||
                  a.employee?.email?.toLowerCase().trim() === email
              )
            : null;

          if (mode === "duo_merge") {
            const duoStatus = normalizeDuoStatus(String(row[columnMap.duoStatus || ""] || "Enrolled"));
            const duoMethod = columnMap.duoMethod ? String(row[columnMap.duoMethod] || "Duo Push App").trim() : undefined;
            const duoDevice = columnMap.duoDevice ? String(row[columnMap.duoDevice] || "").trim() : undefined;
            const hardwareTokenType = columnMap.hardwareTokenType ? String(row[columnMap.hardwareTokenType] || "None").trim() : undefined;
            const hardwareTokenSerial = columnMap.hardwareTokenSerial ? String(row[columnMap.hardwareTokenSerial] || "").trim() : undefined;

            if (existing) {
              const payload: Record<string, any> = {
                duoStatus,
                duoLastSync: todayIso,
                updatedAt: serverTimestamp(),
              };
              if (duoMethod !== undefined) payload.duoMethod = duoMethod;
              if (duoDevice !== undefined) payload.duoDevice = duoDevice;
              if (hardwareTokenType !== undefined) payload.hardwareTokenType = hardwareTokenType;
              if (hardwareTokenSerial !== undefined) payload.hardwareTokenSerial = hardwareTokenSerial;
              batch.update(doc(db, "email_accounts", existing.id), payload);
              updated++;
              opsInBatch++;
            } else {
              const ref = doc(collection(db, "email_accounts"));
              batch.set(ref, {
                email,
                displayName: matchedEmployee?.name || email.split("@")[0],
                accountType: "User Mailbox",
                provider: "Microsoft 365",
                licensePlan: "Standard Mailbox",
                monthlyCost: 0,
                quotaGB: 50,
                accountStatus: "Active",
                sisterConcern: matchedEmployee?.sisterConcern || targetCompany,
                employeeId: matchedEmployee?.id || null,
                employeeName: matchedEmployee?.name || null,
                employeeStatus: matchedEmployee?.status || null,
                department: matchedEmployee?.department || null,
                linkedAssetId: matchedAsset?.id || null,
                linkedAssetName: matchedAsset ? `${matchedAsset.name} (${matchedAsset.serialNumber})` : null,
                duoStatus,
                duoMethod: duoMethod || "Duo Push App",
                duoDevice: duoDevice || "",
                duoLastSync: todayIso,
                hardwareTokenType: hardwareTokenType || "None",
                hardwareTokenSerial: hardwareTokenSerial || "",
                cynetStatus: "Unprotected",
                cynetPolicy: "",
                cynetLastCheck: "",
                vpnStatus: "Not Enrolled",
                vpnClient: "FortiClient SSO VPN",
                vpnProfile: "",
                notes: "Created via Duo Export Merge",
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                importedBy: user?.email || "Admin",
              });
              created++;
              opsInBatch++;
            }
            return;
          }

          if (mode === "cynet_merge") {
            const cynetStatus = normalizeCynetStatus(String(row[columnMap.cynetStatus || ""] || "Protected"));
            const cynetPolicy = columnMap.cynetPolicy ? String(row[columnMap.cynetPolicy] || "").trim() : undefined;

            if (existing) {
              const payload: Record<string, any> = {
                cynetStatus,
                cynetLastCheck: todayIso,
                updatedAt: serverTimestamp(),
              };
              if (cynetPolicy !== undefined) payload.cynetPolicy = cynetPolicy;
              batch.update(doc(db, "email_accounts", existing.id), payload);
              updated++;
              opsInBatch++;
            } else {
              const ref = doc(collection(db, "email_accounts"));
              batch.set(ref, {
                email,
                displayName: matchedEmployee?.name || email.split("@")[0],
                accountType: "User Mailbox",
                provider: "Microsoft 365",
                licensePlan: "Standard Mailbox",
                monthlyCost: 0,
                quotaGB: 50,
                accountStatus: "Active",
                sisterConcern: matchedEmployee?.sisterConcern || targetCompany,
                employeeId: matchedEmployee?.id || null,
                employeeName: matchedEmployee?.name || null,
                employeeStatus: matchedEmployee?.status || null,
                department: matchedEmployee?.department || null,
                linkedAssetId: matchedAsset?.id || null,
                linkedAssetName: matchedAsset ? `${matchedAsset.name} (${matchedAsset.serialNumber})` : null,
                duoStatus: "Not Enrolled",
                duoMethod: "None",
                duoDevice: "",
                duoLastSync: "",
                hardwareTokenType: "None",
                hardwareTokenSerial: "",
                cynetStatus,
                cynetPolicy: cynetPolicy || "Corporate Standard",
                cynetLastCheck: todayIso,
                vpnStatus: "Not Enrolled",
                vpnClient: "FortiClient SSO VPN",
                vpnProfile: "",
                notes: "Created via Cynet Security Merge",
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                importedBy: user?.email || "Admin",
              });
              created++;
              opsInBatch++;
            }
            return;
          }

          if (mode === "vpn_merge") {
            const vpnStatus = normalizeVpnStatus(String(row[columnMap.vpnStatus || ""] || "Enrolled"));
            const vpnProfile = columnMap.vpnProfile ? String(row[columnMap.vpnProfile] || "").trim() : undefined;
            const hardwareTokenType = columnMap.hardwareTokenType ? String(row[columnMap.hardwareTokenType] || "").trim() : undefined;
            const hardwareTokenSerial = columnMap.hardwareTokenSerial ? String(row[columnMap.hardwareTokenSerial] || "").trim() : undefined;

            if (existing) {
              const payload: Record<string, any> = {
                vpnStatus,
                vpnClient: "FortiClient SSO VPN",
                updatedAt: serverTimestamp(),
              };
              if (vpnProfile !== undefined) payload.vpnProfile = vpnProfile;
              if (hardwareTokenType) payload.hardwareTokenType = hardwareTokenType;
              if (hardwareTokenSerial) payload.hardwareTokenSerial = hardwareTokenSerial;
              batch.update(doc(db, "email_accounts", existing.id), payload);
              updated++;
              opsInBatch++;
            } else {
              const ref = doc(collection(db, "email_accounts"));
              batch.set(ref, {
                email,
                displayName: matchedEmployee?.name || email.split("@")[0],
                accountType: "User Mailbox",
                provider: "Microsoft 365",
                licensePlan: "Standard Mailbox",
                monthlyCost: 0,
                quotaGB: 50,
                accountStatus: "Active",
                sisterConcern: matchedEmployee?.sisterConcern || targetCompany,
                employeeId: matchedEmployee?.id || null,
                employeeName: matchedEmployee?.name || null,
                employeeStatus: matchedEmployee?.status || null,
                department: matchedEmployee?.department || null,
                linkedAssetId: matchedAsset?.id || null,
                linkedAssetName: matchedAsset ? `${matchedAsset.name} (${matchedAsset.serialNumber})` : null,
                duoStatus: hardwareTokenType ? "Enrolled" : "Not Enrolled",
                duoMethod: hardwareTokenType ? hardwareTokenType : "Duo Push App",
                duoDevice: "",
                duoLastSync: "",
                hardwareTokenType: hardwareTokenType || "None",
                hardwareTokenSerial: hardwareTokenSerial || "",
                cynetStatus: "Unprotected",
                cynetPolicy: "",
                cynetLastCheck: "",
                vpnStatus,
                vpnClient: "FortiClient SSO VPN",
                vpnProfile: vpnProfile || "Corporate SSO Tunnel",
                notes: "Created via FortiClient SSO VPN Merge",
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                importedBy: user?.email || "Admin",
              });
              created++;
              opsInBatch++;
            }
            return;
          }

          // Master Import Mode (Upsert by email)
          const dataPayload = {
            email,
            displayName:
              (columnMap.displayName && String(row[columnMap.displayName] || "").trim()) ||
              matchedEmployee?.name ||
              email.split("@")[0],
            accountType:
              (columnMap.accountType && String(row[columnMap.accountType] || "").trim()) ||
              "User Mailbox",
            provider:
              (columnMap.provider && String(row[columnMap.provider] || "").trim()) ||
              "Microsoft 365",
            licensePlan:
              (columnMap.licensePlan && String(row[columnMap.licensePlan] || "").trim()) ||
              "Standard Mailbox",
            monthlyCost: Number(row[columnMap.monthlyCost || ""]) || 0,
            quotaGB: Number(row[columnMap.quotaGB || ""]) || 50,
            accountStatus:
              (columnMap.accountStatus && String(row[columnMap.accountStatus] || "").trim()) ||
              "Active",
            sisterConcern: resolveCanonicalSisterConcern(
              columnMap.sisterConcern ? String(row[columnMap.sisterConcern] || "") : "",
              settings.sisterConcerns,
              matchedEmployee?.sisterConcern || targetCompany
            ),
            employeeId: matchedEmployee?.id || existing?.employeeId || null,
            employeeName: matchedEmployee?.name || existing?.employeeName || null,
            employeeStatus: matchedEmployee?.status || existing?.employeeStatus || null,
            department: matchedEmployee?.department || existing?.department || null,
            linkedAssetId: matchedAsset?.id || existing?.linkedAssetId || null,
            linkedAssetName: matchedAsset
              ? `${matchedAsset.name} (${matchedAsset.serialNumber})`
              : existing?.linkedAssetName || null,
            duoStatus: columnMap.duoStatus
              ? normalizeDuoStatus(String(row[columnMap.duoStatus] || ""))
              : existing?.duoStatus || "Not Enrolled",
            duoMethod:
              (columnMap.duoMethod && String(row[columnMap.duoMethod] || "").trim()) ||
              existing?.duoMethod ||
              "Duo Push App",
            duoDevice:
              (columnMap.duoDevice && String(row[columnMap.duoDevice] || "").trim()) ||
              existing?.duoDevice ||
              "",
            duoLastSync: todayIso,
            hardwareTokenType:
              (columnMap.hardwareTokenType && String(row[columnMap.hardwareTokenType] || "").trim()) ||
              existing?.hardwareTokenType ||
              "None",
            hardwareTokenSerial:
              (columnMap.hardwareTokenSerial && String(row[columnMap.hardwareTokenSerial] || "").trim()) ||
              existing?.hardwareTokenSerial ||
              "",
            cynetStatus: columnMap.cynetStatus
              ? normalizeCynetStatus(String(row[columnMap.cynetStatus] || ""))
              : existing?.cynetStatus || existing?.signetStatus || "Unprotected",
            cynetPolicy:
              (columnMap.cynetPolicy && String(row[columnMap.cynetPolicy] || "").trim()) ||
              existing?.cynetPolicy ||
              existing?.signetPolicy ||
              "",
            cynetLastCheck: todayIso,
            vpnStatus: columnMap.vpnStatus
              ? normalizeVpnStatus(String(row[columnMap.vpnStatus] || ""))
              : existing?.vpnStatus || "Not Enrolled",
            vpnClient:
              (columnMap.vpnClient && String(row[columnMap.vpnClient] || "").trim()) ||
              existing?.vpnClient ||
              "FortiClient SSO VPN",
            vpnProfile:
              (columnMap.vpnProfile && String(row[columnMap.vpnProfile] || "").trim()) ||
              existing?.vpnProfile ||
              "",
            updatedAt: serverTimestamp(),
          };

          if (existing) {
            batch.update(doc(db, "email_accounts", existing.id), dataPayload);
            updated++;
          } else {
            batch.set(doc(collection(db, "email_accounts")), {
              ...dataPayload,
              notes: "Imported via Email & Security Bulk CSV",
              createdAt: serverTimestamp(),
              importedBy: user?.email || "Admin",
            });
            created++;
          }
          opsInBatch++;
        });

        if (opsInBatch > 0) {
          await batch.commit();
        }
      }

      setResults({ created, updated, skipped });
      setStep("done");
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setErrorMessage(err?.message || "Failed to execute bulk email/security import.");
    } finally {
      setIsProcessing(false);
    }
  };

  const reset = () => {
    setHeaders([]);
    setParsedRows([]);
    setColumnMap({});
    setPasteText("");
    setErrorMessage("");
    setResults(null);
    setStep("upload");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-3xl w-full p-6 sm:p-7 shadow-2xl border border-gray-100 space-y-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-mainetti-50 text-mainetti-800 flex items-center justify-center">
              <FileSpreadsheet size={22} />
            </div>
            <div>
              <h3 className="text-lg font-black text-gray-900 tracking-tight">
                Email, Duo, Cynet &amp; FortiClient VPN Importer
              </h3>
              <p className="text-xs text-gray-500 font-medium">
                Bulk-import accounts or merge Duo, YubiKey, Cynet &amp; FortiClient SSO VPN CSVs by email
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-700 rounded-xl hover:bg-gray-100 cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {errorMessage && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-2 text-xs font-bold text-red-700">
            <AlertCircle size={16} className="shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {step === "upload" && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1.5 bg-gray-100 rounded-2xl">
              <button
                type="button"
                onClick={() => setMode("master")}
                className={cn(
                  "py-2.5 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                  mode === "master"
                    ? "bg-white text-mainetti-800 shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                )}
              >
                <MailCheck size={14} />
                <span>Master Sheet</span>
              </button>
              <button
                type="button"
                onClick={() => setMode("duo_merge")}
                className={cn(
                  "py-2.5 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                  mode === "duo_merge"
                    ? "bg-white text-emerald-700 shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                )}
              >
                <SmartphoneNfc size={14} />
                <span>Merge Duo / Token</span>
              </button>
              <button
                type="button"
                onClick={() => setMode("cynet_merge")}
                className={cn(
                  "py-2.5 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                  mode === "cynet_merge"
                    ? "bg-white text-purple-700 shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                )}
              >
                <ShieldCheck size={14} />
                <span>Merge Cynet</span>
              </button>
              <button
                type="button"
                onClick={() => setMode("vpn_merge")}
                className={cn(
                  "py-2.5 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                  mode === "vpn_merge"
                    ? "bg-white text-sky-700 shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                )}
              >
                <GlobeLock size={14} />
                <span>Merge FortiClient VPN</span>
              </button>
            </div>

            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-gray-600">Input Source:</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setInputMethod("file")}
                  className={cn(
                    "px-3 py-1 rounded-lg cursor-pointer",
                    inputMethod === "file" ? "bg-mainetti-800 text-white" : "bg-gray-100 text-gray-700"
                  )}
                >
                  Upload CSV File
                </button>
                <button
                  type="button"
                  onClick={() => setInputMethod("paste")}
                  className={cn(
                    "px-3 py-1 rounded-lg cursor-pointer",
                    inputMethod === "paste" ? "bg-mainetti-800 text-white" : "bg-gray-100 text-gray-700"
                  )}
                >
                  Paste from Excel
                </button>
              </div>
            </div>

            {inputMethod === "file" ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-gray-200 hover:border-mainetti-400 bg-gray-50/70 hover:bg-mainetti-50/30 rounded-3xl p-8 text-center cursor-pointer transition-all space-y-3"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <div className="w-14 h-14 rounded-2xl bg-white border border-gray-200 flex items-center justify-center text-mainetti-800 mx-auto shadow-sm">
                  <Upload size={24} />
                </div>
                <div>
                  <p className="text-sm font-bold text-gray-900">
                    Click to upload CSV (
                    {mode === "master"
                      ? "Email Inventory"
                      : mode === "duo_merge"
                      ? "Duo / YubiKey Export"
                      : mode === "cynet_merge"
                      ? "Cynet User Export"
                      : "FortiClient SSO VPN Export"}
                    )
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Matches existing records automatically by email address (no duplicates)
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <textarea
                  rows={6}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={`Email\tVPN Status\tVPN Profile\tToken Serial\nkarim@mainetti.com\tEnrolled\tCorporate SSO Tunnel\tYK-2489120`}
                  className="w-full p-3 font-mono text-xs bg-gray-50 border border-gray-200 rounded-2xl outline-none focus:ring-2 focus:ring-mainetti-800"
                />
                <button
                  type="button"
                  onClick={handlePaste}
                  disabled={!pasteText.trim()}
                  className="w-full py-2.5 bg-mainetti-800 text-white rounded-xl text-xs font-bold hover:bg-mainetti-900 disabled:opacity-50 cursor-pointer"
                >
                  Parse Pasted Rows
                </button>
              </div>
            )}

            <div className="flex items-center justify-between p-3.5 bg-mainetti-50/60 rounded-2xl border border-mainetti-100 text-xs">
              <span className="text-mainetti-950 font-bold">Need a CSV template for this mode?</span>
              <button
                type="button"
                onClick={downloadSampleCsv}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-mainetti-200 text-mainetti-800 hover:bg-mainetti-100 rounded-xl font-bold cursor-pointer"
              >
                <Download size={13} />
                <span>Download Sample CSV</span>
              </button>
            </div>
          </div>
        )}

        {step === "map" && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-gray-900">Map Columns</h4>
                <p className="text-xs text-gray-500">
                  Detected {parsedRows.length} rows. Match your file columns to system fields.
                </p>
              </div>
              <button
                onClick={reset}
                className="text-xs font-bold text-gray-500 hover:text-gray-800 underline cursor-pointer"
              >
                Upload different file
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[340px] overflow-y-auto p-1">
              {activeFields.map((field) => (
                <div key={field.key} className="p-3 bg-gray-50 rounded-2xl border border-gray-100 space-y-1.5">
                  <label className="text-xs font-bold text-gray-800 flex items-center justify-between">
                    <span>{field.label}</span>
                    {field.required && (
                      <span className="text-[10px] text-red-600 font-bold">Required</span>
                    )}
                  </label>
                  <select
                    value={columnMap[field.key] || ""}
                    onChange={(e) => setColumnMap({ ...columnMap, [field.key]: e.target.value })}
                    className="w-full bg-white border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
                  >
                    <option value="">-- Do not map --</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setStep("upload")}
                className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => setStep("preview")}
                disabled={!columnMap.email}
                className="px-6 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold disabled:opacity-50 flex items-center gap-2 cursor-pointer"
              >
                <span>Preview {parsedRows.length} Rows</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        )}

        {step === "preview" && (
          <div className="space-y-5">
            <div>
              <h4 className="text-sm font-black text-gray-900">Review Before Syncing</h4>
              <p className="text-xs text-gray-500">
                Existing emails will be updated in place; new emails will be added and auto-matched with Staff &amp; Assets.
              </p>
            </div>

            <div className="border border-gray-200 rounded-2xl overflow-auto max-h-[280px] text-xs">
              <table className="w-full text-left">
                <thead className="bg-gray-50/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-gray-200 sticky top-0 z-10">
                  <tr>
                    <th className="p-2.5 font-bold text-gray-600">#</th>
                    <th className="p-2.5 font-bold text-gray-600">Email</th>
                    <th className="p-2.5 font-bold text-gray-600">Duo / Token</th>
                    <th className="p-2.5 font-bold text-gray-600">Cynet</th>
                    <th className="p-2.5 font-bold text-gray-600">FortiClient VPN</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {parsedRows.slice(0, 10).map((r, idx) => (
                    <tr key={idx} className="hover:bg-gray-50">
                      <td className="p-2.5 text-gray-400 font-mono">{idx + 1}</td>
                      <td className="p-2.5 font-bold text-gray-900 font-mono">
                        {r[columnMap.email || ""] || "—"}
                      </td>
                      <td className="p-2.5 text-gray-700">
                        {columnMap.duoStatus ? normalizeDuoStatus(String(r[columnMap.duoStatus] || "")) : "Preserve"}
                        {columnMap.hardwareTokenSerial && r[columnMap.hardwareTokenSerial]
                          ? ` (${r[columnMap.hardwareTokenSerial]})`
                          : ""}
                      </td>
                      <td className="p-2.5 text-gray-700">
                        {columnMap.cynetStatus ? normalizeCynetStatus(String(r[columnMap.cynetStatus] || "")) : "Preserve"}
                      </td>
                      <td className="p-2.5 text-gray-700">
                        {columnMap.vpnStatus ? normalizeVpnStatus(String(r[columnMap.vpnStatus] || "")) : "Preserve"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setStep("map")}
                disabled={isProcessing}
                className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleExecuteImport}
                disabled={isProcessing}
                className="px-6 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold disabled:opacity-50 flex items-center gap-2 cursor-pointer"
              >
                {isProcessing ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Syncing Records...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={15} />
                    <span>Import &amp; Merge ({parsedRows.length})</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {step === "done" && (
          <div className="py-6 text-center space-y-4">
            <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-3xl flex items-center justify-center mx-auto">
              <CheckCircle2 size={32} />
            </div>
            <div>
              <h4 className="text-xl font-black text-gray-900">Sync Complete!</h4>
              <p className="text-xs text-gray-600 font-medium mt-1">
                Created <strong>{results?.created || 0}</strong> new accounts, updated{" "}
                <strong>{results?.updated || 0}</strong> existing accounts
                {(results?.skipped || 0) > 0 ? ` (${results?.skipped} skipped)` : ""}.
              </p>
            </div>
            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={reset}
                className="px-5 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Import / Merge Another CSV
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
