"use client";

import { useState, useRef } from "react";
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  X,
  Loader2,
  Download,
  Package,
  Users,
  ArrowRight,
  Info,
} from "lucide-react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { collection, writeBatch, doc, getDocs, serverTimestamp } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { cn, resolveCanonicalSisterConcern, isValidAssetSerialNumber } from "@/lib/utils";
import { formatImportedPhone, isScientificPhoneNotation } from "@/lib/vcard";

interface BulkImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultType?: "assets" | "employees";
  onSuccess?: () => void;
}

export default function BulkImportModal({
  isOpen,
  onClose,
  defaultType = "assets",
  onSuccess,
}: BulkImportModalProps) {
  const { user } = useAuth();
  const { settings, activeSisterConcern } = useSettings();
  const [importType, setImportType] = useState<"assets" | "employees">(defaultType);
  const [parsedData, setParsedData] = useState<Record<string, any>[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [updateExisting, setUpdateExisting] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [importResults, setImportResults] = useState<{
    created: number;
    updated: number;
    failed: number;
  } | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [inputMode, setInputMode] = useState<"file" | "paste">("file");
  const [step, setStep] = useState<"upload" | "map" | "preview" | "done">("upload");
  const [errorMessage, setErrorMessage] = useState("");
  const [fileName, setFileName] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const defaultCompany =
    settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";

  const formatImportedDate = (raw: unknown, fallback = ""): string => {
    if (raw === null || raw === undefined || raw === "") return fallback;
    if (typeof raw === "number" && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
      const parsed = XLSX.SSF.parse_date_code(raw);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        return `${String(parsed.y).padStart(4, "0")}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
      }
    }
    const str = String(raw).trim();
    if (!str) return fallback;
    const d = new Date(str);
    if (!isNaN(d.getTime()) && /^\d{4}-\d{2}-\d{2}/.test(str)) {
      return str.slice(0, 10);
    }
    if (!isNaN(d.getTime())) {
      return d.toISOString().split("T")[0];
    }
    return fallback;
  };

  if (!isOpen) return null;

  // Expected fields for mapping
  const assetFields = [
    { key: "name", label: "Asset Name / Model *", required: true },
    { key: "serialNumber", label: "Serial Number (S/N) (Optional)", required: false },
    { key: "category", label: "Category (Laptop, Desktop, etc.)", required: false },
    { key: "sisterConcern", label: "Sister Concern / Company", required: false },
    { key: "location", label: "Location / Branch", required: false },
    { key: "status", label: "Status (Deployed, Purchased, etc.)", required: false },
    { key: "purchaseCost", label: "Purchase Cost (BDT)", required: false },
    { key: "purchaseDate", label: "Purchase Date (YYYY-MM-DD)", required: false },
    { key: "warrantyExpiry", label: "Warranty Expiry (YYYY-MM-DD)", required: false },
    { key: "vendor", label: "Vendor / Supplier", required: false },
    { key: "hostName", label: "Host Name / Computer Name", required: false },
    { key: "ipAddress", label: "IP Address", required: false },
    { key: "macAddress", label: "MAC Address", required: false },
    { key: "rackPort", label: "Rack / Uplink Port", required: false },
    { key: "notes", label: "Notes / Fault Details", required: false },
    { key: "assignedEmployee", label: "Assigned Staff Name", required: false },
  ];

  const employeeFields = [
    { key: "name", label: "Full Name *", required: true },
    { key: "email", label: "Email Address *", required: true },
    { key: "employeeId", label: "Employee ID (e.g. MPS-0113)", required: false },
    { key: "phone", label: "Mobile / Phone Number", required: false },
    { key: "department", label: "Department", required: false },
    { key: "designation", label: "Designation / Role", required: false },
    { key: "lineManagerName", label: "Line Manager / Reporting Line", required: false },
    { key: "sisterConcern", label: "Sister Concern / Company", required: false },
    { key: "location", label: "Office Location", required: false },
    { key: "status", label: "Status (Active, On Leave)", required: false },
  ];

  const activeFields = importType === "assets" ? assetFields : employeeFields;

  // Auto-map headers
  const autoMapHeaders = (detectedHeaders: string[], type: "assets" | "employees") => {
    const mapping: Record<string, string> = {};
    const targetFields = type === "assets" ? assetFields : employeeFields;

    detectedHeaders.forEach((header) => {
      const cleanHeader = header.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!cleanHeader) return;

      targetFields.forEach((field) => {
        const cleanField = field.key.toLowerCase();
        if (cleanHeader.includes(cleanField) || cleanField.includes(cleanHeader)) {
          if (!mapping[field.key]) {
            mapping[field.key] = header;
          }
        }
      });

      // Specific Aliases
      if (cleanHeader.includes("serial") || cleanHeader === "sn") mapping["serialNumber"] = header;
      if (cleanHeader.includes("model") || cleanHeader.includes("assetname")) mapping["name"] = header;
      if (cleanHeader.includes("fullname") || cleanHeader === "employeename" || cleanHeader === "staffname") {
        mapping["name"] = header;
      }
      if (
        cleanHeader.includes("company") ||
        cleanHeader.includes("sister") ||
        cleanHeader.includes("concern") ||
        cleanHeader.includes("entity") ||
        cleanHeader.includes("unit") ||
        cleanHeader.includes("organization")
      ) {
        mapping["sisterConcern"] = header;
      }
      if (cleanHeader.includes("cost") || cleanHeader.includes("price")) mapping["purchaseCost"] = header;
      if (cleanHeader.includes("empid") || cleanHeader.includes("staffid") || cleanHeader === "id") {
        mapping["employeeId"] = header;
      }
      if (
        cleanHeader.includes("phone") ||
        cleanHeader.includes("mobile") ||
        cleanHeader.includes("contact") ||
        cleanHeader.includes("cell") ||
        cleanHeader.includes("sim") ||
        cleanHeader.includes("tel")
      ) {
        mapping["phone"] = header;
      }
      if (cleanHeader.includes("designation") || cleanHeader.includes("position") || cleanHeader.includes("role") || cleanHeader.includes("title")) {
        mapping["designation"] = header;
      }
      if (
        cleanHeader.includes("linemanager") ||
        cleanHeader.includes("reportingline") ||
        cleanHeader.includes("reportsto") ||
        cleanHeader === "manager" ||
        cleanHeader === "supervisor"
      ) {
        mapping["lineManagerName"] = header;
      }
      if (cleanHeader === "hostname" || cleanHeader === "host" || cleanHeader.includes("computername") || cleanHeader.includes("pcname")) {
        mapping["hostName"] = header;
      }
      if (cleanHeader === "ip" || cleanHeader.includes("ipaddress")) mapping["ipAddress"] = header;
      if (cleanHeader === "mac" || cleanHeader.includes("macaddress")) mapping["macAddress"] = header;
      if (cleanHeader.includes("rack") || cleanHeader.includes("port")) mapping["rackPort"] = header;
    });

    setColumnMap(mapping);
  };

  const applyParsedRows = (detectedHeaders: string[], rows: Record<string, any>[]) => {
    const cleanHeaders = detectedHeaders.map((h) => String(h).trim()).filter(Boolean);
    const cleanedRows = rows.filter((row) =>
      Object.values(row).some((val) => val !== null && val !== undefined && String(val).trim() !== "")
    );

    if (cleanHeaders.length === 0 || cleanedRows.length === 0) {
      setErrorMessage("No data rows found in the uploaded file or pasted text.");
      return;
    }

    setHeaders(cleanHeaders);
    setParsedData(cleanedRows);
    autoMapHeaders(cleanHeaders, importType);
    setStep("map");
    setErrorMessage("");
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setErrorMessage("");
    const lowerName = file.name.toLowerCase();

    try {
      if (lowerName.endsWith(".xlsx") || lowerName.endsWith(".xls")) {
        const buf = await file.arrayBuffer();
        const workbook = XLSX.read(buf, { type: "array" });
        const firstSheetName = workbook.SheetNames[0];
        if (!firstSheetName) {
          setErrorMessage("The Excel workbook has no sheets.");
          return;
        }
        const sheet = workbook.Sheets[firstSheetName];
        // Read with raw: true so Excel numeric phone cells stay exact 11-13 digit numbers instead of display strings like 8.80E+12
        const jsonRows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, {
          defval: "",
          raw: true,
        });

        if (jsonRows.length === 0) {
          setErrorMessage("The selected Excel sheet is empty.");
          return;
        }

        const headerKeys = Object.keys(jsonRows[0]);
        applyParsedRows(headerKeys, jsonRows);
      } else {
        Papa.parse(file, {
          header: true,
          skipEmptyLines: true,
          complete: (results) => {
            if (results.meta.fields && results.meta.fields.length > 0) {
              applyParsedRows(results.meta.fields, results.data as Record<string, any>[]);
            } else {
              setErrorMessage("Could not detect column headers in the CSV file.");
            }
          },
          error: (error: any) => {
            setErrorMessage("Error parsing CSV file: " + (error?.message || "Invalid file format"));
          },
        });
      }
    } catch (err: any) {
      setErrorMessage("Error reading spreadsheet: " + (err?.message || "Invalid Excel file"));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handlePasteData = () => {
    if (!pasteText.trim()) return;
    setFileName("Pasted from Excel");
    Papa.parse(pasteText, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        if (results.meta.fields && results.meta.fields.length > 0) {
          applyParsedRows(results.meta.fields, results.data as Record<string, any>[]);
        } else {
          setErrorMessage("Could not detect column headers. Include the first header row when copying from Excel.");
        }
      },
      error: (error: any) => {
        setErrorMessage("Error parsing pasted data: " + (error?.message || "Invalid format"));
      },
    });
  };

  const downloadExcelTemplate = () => {
    const aoa =
      importType === "assets"
        ? [
            [
              "Asset Name",
              "Serial Number",
              "Category",
              "Sister Concern",
              "Location",
              "Status",
              "Host Name",
              "IP Address",
              "MAC Address",
              "Rack Port",
              "Purchase Cost",
              "Purchase Date",
              "Warranty Expiry",
              "Vendor",
              "Notes",
            ],
            [
              "ThinkPad T14s",
              "PF3X9021",
              "Laptop",
              defaultCompany,
              "Dhaka HQ",
              "Purchased",
              "MNT-BD-LTP042",
              "",
              "74:AC:B9:11:22:33",
              "",
              125000,
              "2024-01-15",
              "2027-01-15",
              "Lenovo BD",
              "",
            ],
          ]
        : [
            [
              "Full Name",
              "Email",
              "Employee ID",
              "Department",
              "Designation",
              "Line Manager",
              "Sister Concern",
              "Location",
              "Phone",
              "Status",
            ],
            [
              "A.K.M. Faizul Haque",
              "faizul.haque@mainetti.com",
              "MPS-0113",
              "Sales & Marketing",
              "Deputy Manager",
              "Tariqul Islam",
              defaultCompany,
              "BR-Baridhara-Sales",
              "+8801841000000",
              "Active",
            ],
            [
              "Nusrat Jahan",
              "nusrat@mainetti.com",
              "MPS-0114",
              "Human Resources",
              "HR Executive",
              "Farhana Rahman",
              defaultCompany,
              "Dhaka HQ",
              "01711000000",
              "Active",
            ],
          ];

    const worksheet = XLSX.utils.aoa_to_sheet(aoa);

    if (importType === "employees") {
      // Force Phone column (col index 8 = I) cells as Text format (@) so Excel never converts to 8.80E+12
      worksheet["!cols"] = [
        { wch: 24 },
        { wch: 28 },
        { wch: 14 },
        { wch: 20 },
        { wch: 20 },
        { wch: 22 },
        { wch: 32 },
        { wch: 20 },
        { wch: 18 },
        { wch: 12 },
      ];
      for (let r = 1; r <= 200; r++) {
        const addr = XLSX.utils.encode_cell({ r, c: 8 });
        if (worksheet[addr]) {
          worksheet[addr].t = "s";
          worksheet[addr].z = "@";
        } else {
          worksheet[addr] = { t: "s", v: "", z: "@" };
        }
      }
    } else {
      worksheet["!cols"] = Array(15).fill({ wch: 18 });
    }

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      importType === "assets" ? "Assets" : "Employees"
    );
    XLSX.writeFile(workbook, `Mainetti_${importType}_template.xlsx`);
  };

  const getMappedPhonePreview = (row: Record<string, any>) => {
    const col = columnMap["phone"];
    if (!col) return "";
    return formatImportedPhone(row[col]);
  };

  const scientificRowsCount =
    importType === "employees" && columnMap["phone"]
      ? parsedData.filter((row) => isScientificPhoneNotation(getMappedPhonePreview(row))).length
      : 0;

  const serialColKey = columnMap["serialNumber"] || "";
  const duplicateSerialIndices: number[] = [];
  const duplicateSerialKeys = new Set<string>();

  if (importType === "assets" && serialColKey) {
    const seenSerials = new Map<string, number[]>();
    parsedData.forEach((row, idx) => {
      const val = row[serialColKey];
      if (isValidAssetSerialNumber(val)) {
        const key = String(val).trim().toLowerCase();
        const list = seenSerials.get(key) || [];
        list.push(idx);
        seenSerials.set(key, list);
      }
    });
    seenSerials.forEach((indices, key) => {
      if (indices.length > 1) {
        duplicateSerialKeys.add(key);
        indices.forEach((idx) => duplicateSerialIndices.push(idx));
      }
    });
  }

  const invalidAssetRowIndexSet = new Set<number>(duplicateSerialIndices);
  const hasBlockingAssetSerialErrors =
    importType === "assets" && duplicateSerialIndices.length > 0;

  const handleInlineSerialChange = (rowIndex: number, nextValue: string) => {
    if (!serialColKey) return;
    setParsedData((prev) =>
      prev.map((row, idx) => (idx === rowIndex ? { ...row, [serialColKey]: nextValue } : row))
    );
    if (errorMessage) setErrorMessage("");
  };

  // Perform Firestore / MSSQL Batch insertion & duplicate-safe update
  const handleExecuteImport = async () => {
    if (!user) return;
    setIsProcessing(true);
    setErrorMessage("");

    try {
      const collectionName = importType === "assets" ? "assets" : "employees";
      const targetCompany = activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany;
      const runTag = Date.now().toString(36).toUpperCase();

      // Load existing records to prevent MS SQL UNIQUE constraint errors (assets.serialNumber & employees.email)
      const existingAssetsBySerial = new Map<string, string>();
      const allUsedSerials = new Set<string>();
      const existingEmployeesByName = new Map<
        string,
        { id: string; name: string; email?: string; department?: string }
      >();

      const existingByEmail = new Map<string, string>();
      const existingByEmpId = new Map<string, string>();
      const allUsedEmails = new Set<string>();

      if (importType === "assets") {
        if (duplicateSerialIndices.length > 0) {
          setErrorMessage(
            `Duplicate Serial Numbers found inside the uploaded file (${duplicateSerialKeys.size} duplicate value(s)). Leave Serial Number blank or ensure each provided S/N is unique.`
          );
          setIsProcessing(false);
          return;
        }

        const assetSnap = await getDocs(collection(db, "assets"));
        assetSnap.docs.forEach((d) => {
          const data = d.data();
          const sn = String(data.serialNumber || "").trim().toLowerCase();
          if (sn) {
            existingAssetsBySerial.set(sn, d.id);
            allUsedSerials.add(sn);
          }
        });

        if (!updateExisting && columnMap["serialNumber"]) {
          const existingConflicts: string[] = [];
          parsedData.forEach((row) => {
            const rawVal = String(row[columnMap["serialNumber"]] ?? "").trim();
            if (isValidAssetSerialNumber(rawVal) && existingAssetsBySerial.has(rawVal.toLowerCase())) {
              existingConflicts.push(rawVal);
            }
          });
          if (existingConflicts.length > 0) {
            const sample = existingConflicts.slice(0, 5).join(", ");
            setErrorMessage(
              `${existingConflicts.length} Serial Number(s) already exist in inventory (${sample}${existingConflicts.length > 5 ? "..." : ""}). Enable "Update existing assets" or enter unique Serial Numbers.`
            );
            setIsProcessing(false);
            return;
          }
        }

        if (columnMap["assignedEmployee"]) {
          const empSnap = await getDocs(collection(db, "employees"));
          empSnap.docs.forEach((d) => {
            const data = d.data();
            const empName = String(data.name || "").trim();
            const empEmail = String(data.email || "").trim().toLowerCase();
            if (empName) {
              existingEmployeesByName.set(empName.toLowerCase(), {
                id: d.id,
                name: empName,
                email: data.email || "",
                department: data.department || "",
              });
            }
            if (empEmail) {
              existingEmployeesByName.set(empEmail, {
                id: d.id,
                name: empName || empEmail,
                email: data.email || "",
                department: data.department || "",
              });
            }
          });
        }
      } else {
        const snap = await getDocs(collection(db, "employees"));
        snap.docs.forEach((d) => {
          const data = d.data();
          const email = String(data.email || "").trim().toLowerCase();
          const empId = String(data.employeeId || "").trim().toLowerCase();
          if (email) {
            existingByEmail.set(email, d.id);
            allUsedEmails.add(email);
          }
          if (empId) existingByEmpId.set(empId, d.id);
        });
      }

      const generateUniqueEmail = (rowNumber: number): string => {
        let candidate = "";
        let attempt = 0;
        do {
          const rand = Math.random().toString(36).slice(2, 6).toLowerCase();
          candidate = `staff-${runTag.toLowerCase()}-${rowNumber}-${rand}${attempt ? attempt : ""}@mainetti.local`;
          attempt++;
        } while (allUsedEmails.has(candidate.toLowerCase()));
        allUsedEmails.add(candidate.toLowerCase());
        return candidate;
      };

      const chunkSize = 400;
      let totalCreated = 0;
      let totalUpdated = 0;
      const totalFailed = 0;
      const updatedAssetIdsInRun = new Set<string>();
      const updatedEmpIdsInRun = new Set<string>();

      for (let i = 0; i < parsedData.length; i += chunkSize) {
        const batch = writeBatch(db);
        const chunk = parsedData.slice(i, i + chunkSize);

        chunk.forEach((row, idx) => {
          const rowNum = i + idx + 1;

          if (importType === "assets") {
            const rawAssetName = String(row[columnMap["name"] || ""] ?? "").trim();
            const assetName = rawAssetName || `Unnamed Asset #${rowNum}`;
            const rawSerialInput = String(
              columnMap["serialNumber"] ? row[columnMap["serialNumber"]] ?? "" : ""
            ).trim();
            const rawSerial = isValidAssetSerialNumber(rawSerialInput) ? rawSerialInput : "";
            const serialKey = rawSerial.toLowerCase();

            const rawCategory = String(row[columnMap["category"] || ""] ?? "").trim();
            const rawCost = row[columnMap["purchaseCost"] || ""];
            const cost =
              Number(String(rawCost ?? "").replace(/[^0-9.-]/g, "")) || 0;
            const rawCompany = String(row[columnMap["sisterConcern"] || ""] ?? "").trim();
            const sisterConcern = resolveCanonicalSisterConcern(
              rawCompany,
              settings.sisterConcerns,
              targetCompany
            );
            const rawLocation = String(row[columnMap["location"] || ""] ?? "").trim();
            const rawStatus = String(row[columnMap["status"] || ""] ?? "").trim();
            const rawVendor = String(row[columnMap["vendor"] || ""] ?? "").trim();
            const rawHostName = String(row[columnMap["hostName"] || ""] ?? "").trim();
            const rawIpAddress = String(row[columnMap["ipAddress"] || ""] ?? "").trim();
            const rawMacAddress =
              String(row[columnMap["macAddress"] || ""] ?? "")
                .replace(/[^0-9a-fA-F]/g, "")
                .toUpperCase()
                .slice(0, 12)
                .match(/.{1,2}/g)
                ?.join(":") || "";
            const rawRackPort = String(row[columnMap["rackPort"] || ""] ?? "").trim();
            const rawNotes = String(row[columnMap["notes"] || ""] ?? "").trim();
            const purchaseDate = formatImportedDate(
              row[columnMap["purchaseDate"] || ""],
              new Date().toISOString().split("T")[0]
            );
            const warrantyExpiry = formatImportedDate(
              row[columnMap["warrantyExpiry"] || ""],
              ""
            );

            const rawAssignedEmp = String(
              columnMap["assignedEmployee"] ? row[columnMap["assignedEmployee"]] ?? "" : ""
            ).trim();
            const matchedEmployee = rawAssignedEmp
              ? existingEmployeesByName.get(rawAssignedEmp.toLowerCase())
              : undefined;

            const existingAssetId =
              updateExisting && serialKey
                ? existingAssetsBySerial.get(serialKey)
                : undefined;

            if (existingAssetId && !updatedAssetIdsInRun.has(existingAssetId)) {
              updatedAssetIdsInRun.add(existingAssetId);
              const updatePayload: Record<string, any> = {
                updatedAt: serverTimestamp(),
                importedBy: user.email || "Admin",
              };
              if (rawAssetName) updatePayload.name = rawAssetName;
              if (rawCategory) updatePayload.category = rawCategory;
              if (rawCompany) updatePayload.sisterConcern = sisterConcern;
              if (rawLocation) updatePayload.location = rawLocation;
              if (rawStatus) updatePayload.status = rawStatus;
              if (rawCost !== undefined && rawCost !== "") updatePayload.purchaseCost = cost;
              if (row[columnMap["purchaseDate"] || ""]) updatePayload.purchaseDate = purchaseDate;
              if (warrantyExpiry) updatePayload.warrantyExpiry = warrantyExpiry;
              if (rawVendor) updatePayload.vendor = rawVendor;
              if (rawHostName) updatePayload.hostName = rawHostName;
              if (rawIpAddress) updatePayload.ipAddress = rawIpAddress;
              if (rawMacAddress) updatePayload.macAddress = rawMacAddress;
              if (rawRackPort) updatePayload.rackPort = rawRackPort;
              if (rawNotes) updatePayload.notes = rawNotes;
              if (matchedEmployee) {
                updatePayload.employeeId = matchedEmployee.id;
                updatePayload.employee = {
                  name: matchedEmployee.name,
                  email: matchedEmployee.email,
                  department: matchedEmployee.department,
                };
                updatePayload.assignedEmployeeName = matchedEmployee.name;
                if (!rawStatus) updatePayload.status = "Deployed";
              } else if (rawAssignedEmp) {
                updatePayload.assignedEmployeeName = rawAssignedEmp;
              }

              batch.update(doc(db, collectionName, existingAssetId), updatePayload);
              totalUpdated++;
            } else {
              const finalSerial = rawSerial;
              if (serialKey) allUsedSerials.add(serialKey);

              const docRef = doc(collection(db, collectionName));
              const resolvedStatus =
                rawStatus || (matchedEmployee ? "Deployed" : "Purchased");
              const combinedNotes = rawNotes;

              batch.set(docRef, {
                name: assetName,
                serialNumber: finalSerial,
                category: rawCategory || "Laptop",
                sisterConcern,
                location: rawLocation || "Dhaka Head Office",
                status: resolvedStatus,
                purchaseCost: cost,
                purchaseDate,
                warrantyExpiry,
                vendor: rawVendor || "Local Supplier",
                hostName: rawHostName,
                ipAddress: rawIpAddress,
                macAddress: rawMacAddress,
                rackPort: rawRackPort,
                notes: combinedNotes,
                employeeId: matchedEmployee ? matchedEmployee.id : null,
                employee: matchedEmployee
                  ? {
                      name: matchedEmployee.name,
                      email: matchedEmployee.email,
                      department: matchedEmployee.department,
                    }
                  : null,
                ...(rawAssignedEmp && !matchedEmployee
                  ? { assignedEmployeeName: rawAssignedEmp }
                  : {}),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                importedBy: user.email || "Admin",
              });
              totalCreated++;
            }
          } else {
            const rawName = String(row[columnMap["name"] || ""] ?? "").trim();
            const rawEmail = String(row[columnMap["email"] || ""] ?? "").trim().toLowerCase();
            const rawEmpId = String(row[columnMap["employeeId"] || ""] ?? "").trim();
            const formattedPhone = getMappedPhonePreview(row);
            const rawDepartment = String(row[columnMap["department"] || ""] ?? "").trim();
            const rawDesignation = String(row[columnMap["designation"] || ""] ?? "").trim();
            const rawLineManager = String(row[columnMap["lineManagerName"] || ""] ?? "").trim();
            const rawCompany = String(row[columnMap["sisterConcern"] || ""] ?? "").trim();
            const rawLocation = String(row[columnMap["location"] || ""] ?? "").trim();
            const rawStatus = String(row[columnMap["status"] || ""] ?? "").trim();

            const matchedId =
              updateExisting
                ? (rawEmail ? existingByEmail.get(rawEmail) : undefined) ||
                  (rawEmpId ? existingByEmpId.get(rawEmpId.toLowerCase()) : undefined)
                : undefined;

            if (matchedId) {
              const updatePayload: Record<string, any> = {
                updatedAt: serverTimestamp(),
                importedBy: user.email || "Admin",
              };
              if (rawName) updatePayload.name = rawName;
              if (rawEmail && (!allUsedEmails.has(rawEmail) || existingByEmail.get(rawEmail) === matchedId)) {
                updatePayload.email = rawEmail;
              }
              if (rawEmpId) updatePayload.employeeId = rawEmpId;
              if (formattedPhone && !isScientificPhoneNotation(formattedPhone)) {
                updatePayload.phone = formattedPhone;
              }
              if (rawDepartment) updatePayload.department = rawDepartment;
              if (rawDesignation) updatePayload.designation = rawDesignation;
              if (rawLineManager) updatePayload.lineManagerName = rawLineManager;
              if (rawCompany) {
                updatePayload.sisterConcern = resolveCanonicalSisterConcern(
                  rawCompany,
                  settings.sisterConcerns,
                  targetCompany
                );
              }
              if (rawLocation) updatePayload.location = rawLocation;
              if (rawStatus) updatePayload.status = rawStatus;

              batch.update(doc(db, "employees", matchedId), updatePayload);
              if (!updatedEmpIdsInRun.has(matchedId)) {
                updatedEmpIdsInRun.add(matchedId);
                totalUpdated++;
              }
            } else {
              const docRef = doc(collection(db, "employees"));
              let finalEmail = "";
              if (!rawEmail) {
                finalEmail = generateUniqueEmail(rowNum);
              } else if (allUsedEmails.has(rawEmail)) {
                const [localPart, domainPart] = rawEmail.includes("@")
                  ? rawEmail.split("@")
                  : [rawEmail, "mainetti.local"];
                let suffix = 2;
                while (allUsedEmails.has(`${localPart}+${suffix}@${domainPart}`.toLowerCase())) {
                  suffix++;
                }
                finalEmail = `${localPart}+${suffix}@${domainPart}`;
                allUsedEmails.add(finalEmail.toLowerCase());
              } else {
                finalEmail = rawEmail;
                allUsedEmails.add(rawEmail);
              }
              const finalEmpId =
                rawEmpId || `EMP-${runTag}-${String(rowNum).padStart(3, "0")}`;
              const sisterConcern = resolveCanonicalSisterConcern(
                rawCompany,
                settings.sisterConcerns,
                targetCompany
              );

              batch.set(docRef, {
                name: rawName || `Unnamed Staff #${rowNum}`,
                email: finalEmail,
                employeeId: finalEmpId,
                department: rawDepartment || "Operations",
                designation: rawDesignation || "Staff",
                lineManagerName: rawLineManager,
                lineManagerId: null,
                sisterConcern,
                location: rawLocation || "Dhaka Office",
                phone: formattedPhone,
                status: rawStatus || "Active",
                assets: [],
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                importedBy: user.email || "Admin",
              });
              existingByEmail.set(finalEmail.toLowerCase(), docRef.id);
              totalCreated++;
            }
          }
        });

        await batch.commit();
      }

      setImportResults({ created: totalCreated, updated: totalUpdated, failed: totalFailed });
      setStep("done");
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setErrorMessage(err?.message || "Failed to commit batch import.");
    } finally {
      setIsProcessing(false);
    }
  };

  const resetWizard = () => {
    setParsedData([]);
    setHeaders([]);
    setColumnMap({});
    setPasteText("");
    setFileName("");
    setErrorMessage("");
    setStep("upload");
    setImportResults(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl max-w-3xl w-full p-6 sm:p-7 shadow-2xl border border-gray-100 space-y-6 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-mainetti-50 text-mainetti-800 flex items-center justify-center font-bold">
              <FileSpreadsheet size={22} />
            </div>
            <div>
              <h3 className="text-lg font-black text-gray-900 tracking-tight">
                Bulk Import Wizard
              </h3>
              <p className="text-xs text-gray-500 font-medium">
                Upload Excel (.xlsx / .xls), CSV, or paste directly from spreadsheets
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-700 rounded-xl hover:bg-gray-100 transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {errorMessage && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-2.5 text-xs text-red-800 font-bold">
            <AlertTriangle size={16} className="text-red-600 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Step 1: Upload / Paste */}
        {step === "upload" && (
          <div className="space-y-5">
            {/* Target Select: Assets vs Employees */}
            <div className="flex p-1 bg-gray-100 rounded-2xl">
              <button
                type="button"
                onClick={() => setImportType("assets")}
                className={cn(
                  "flex-1 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer",
                  importType === "assets"
                    ? "bg-white text-mainetti-800 shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                )}
              >
                <Package size={16} />
                <span>Import Hardware Assets</span>
              </button>
              <button
                type="button"
                onClick={() => setImportType("employees")}
                className={cn(
                  "flex-1 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer",
                  importType === "employees"
                    ? "bg-white text-mainetti-800 shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                )}
              >
                <Users size={16} />
                <span>Import Employees / Staff</span>
              </button>
            </div>

            {importType === "employees" && (
              <div className="p-3.5 bg-sky-50/80 border border-sky-200 rounded-2xl space-y-1.5 text-xs text-sky-950">
                <div className="flex items-center gap-1.5 font-black text-sky-900">
                  <Info size={15} className="text-sky-700 shrink-0" />
                  <span>মোবাইল নাম্বার সহজভাবে আপলোডের নিয়ম (No more 8.80E+12 issue)</span>
                </div>
                <ul className="list-disc pl-5 space-y-1 text-[11px] text-sky-900 font-medium">
                  <li>
                    আপনার আসল <strong>Excel (.xlsx / .xls)</strong> ফাইলটি সরাসরি আপলোড করুন — CSV-তে সেভ করার দরকার নেই।
                  </li>
                  <li>
                    অথবা Excel থেকে রো-গুলো কপি করে <strong>Paste from Excel</strong> অপশনে পেস্ট করুন। সিস্টেম অটোমেটিক <code className="font-mono font-bold">+8801...</code> ফরম্যাটে ঠিক করে নেবে।
                  </li>
                  <li>
                    আগের এমপ্লয়িদের নাম্বার ঠিক করতে চাইলে সেই একই Excel ফাইল আপলোড করুন — ডুপ্লিকেট হবে না, শুধু নতুন নাম্বার আপডেট হয়ে যাবে।
                  </li>
                </ul>
              </div>
            )}

            {/* Input Mode Selector: File or Direct Paste */}
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-gray-600">Choose Input Method:</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setInputMode("file")}
                  className={cn(
                    "px-3 py-1.5 rounded-lg transition-colors cursor-pointer",
                    inputMode === "file" ? "bg-mainetti-800 text-white" : "bg-gray-100 text-gray-700"
                  )}
                >
                  Upload Excel (.xlsx) / CSV
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode("paste")}
                  className={cn(
                    "px-3 py-1.5 rounded-lg transition-colors cursor-pointer",
                    inputMode === "paste" ? "bg-mainetti-800 text-white" : "bg-gray-100 text-gray-700"
                  )}
                >
                  Paste from Excel / Sheets
                </button>
              </div>
            </div>

            {/* File Upload Zone */}
            {inputMode === "file" ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-gray-200 hover:border-mainetti-400 bg-gray-50/70 hover:bg-mainetti-50/30 rounded-3xl p-8 text-center cursor-pointer transition-all space-y-3"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <div className="w-14 h-14 rounded-2xl bg-white border border-gray-200 flex items-center justify-center text-mainetti-800 mx-auto shadow-sm">
                  <Upload size={24} />
                </div>
                <div>
                  <p className="text-sm font-bold text-gray-900">
                    Click to upload Excel (.xlsx / .xls) or CSV
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Direct Excel upload preserves full 11-13 digit mobile numbers without E+12 errors
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <label className="text-xs font-bold text-gray-700">
                  Copy rows (including header) from Excel or Google Sheets and paste below:
                </label>
                <textarea
                  rows={6}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={
                    importType === "employees"
                      ? `Full Name\tEmail\tEmployee ID\tDepartment\tSister Concern\tPhone\nA.K.M. Faizul Haque\tfaizul.haque@mainetti.com\tMPS-0113\tSales & Marketing\tMainetti Packaging Bangladesh Pvt Ltd\t01841000000`
                      : `Asset Name\tSerial Number\tCategory\tPurchase Cost\nDell XPS 15\tDL-88231\tLaptop\t145000`
                  }
                  className="w-full p-3 font-mono text-xs bg-gray-50 border border-gray-200 rounded-2xl outline-none focus:ring-2 focus:ring-mainetti-800"
                />
                <button
                  type="button"
                  onClick={handlePasteData}
                  disabled={!pasteText.trim()}
                  className="w-full py-2.5 bg-mainetti-800 text-white rounded-xl text-xs font-bold hover:bg-mainetti-900 transition-all disabled:opacity-50 cursor-pointer"
                >
                  Parse Pasted Data
                </button>
              </div>
            )}

            {/* Template Download Help */}
            <div className="flex items-center justify-between p-3.5 bg-mainetti-50/60 rounded-2xl border border-mainetti-100 text-xs">
              <span className="text-mainetti-950 font-bold">
                Need a pre-formatted Excel template (Phone column locked as Text)?
              </span>
              <button
                type="button"
                onClick={downloadExcelTemplate}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-mainetti-200 text-mainetti-800 hover:bg-mainetti-100 rounded-xl font-bold transition-all shadow-2xs cursor-pointer shrink-0"
              >
                <Download size={13} />
                <span>Download Excel (.xlsx)</span>
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Column Mapping */}
        {step === "map" && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-gray-900">Map Spreadsheet Columns</h4>
                <p className="text-xs text-gray-500">
                  Found {parsedData.length} rows {fileName ? `from "${fileName}"` : ""}. Match each field below.
                </p>
              </div>
              <button
                onClick={resetWizard}
                className="text-xs font-bold text-gray-500 hover:text-gray-800 underline cursor-pointer"
              >
                Upload different file
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-h-[340px] overflow-y-auto p-1">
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

            <label className="flex items-center gap-2.5 p-3 bg-emerald-50/70 border border-emerald-200 rounded-2xl text-xs font-bold text-emerald-950 cursor-pointer">
              <input
                type="checkbox"
                checked={updateExisting}
                onChange={(e) => setUpdateExisting(e.target.checked)}
                className="rounded border-emerald-400 text-mainetti-800 focus:ring-mainetti-800"
              />
              <span>
                {importType === "assets"
                  ? "Update existing assets (match by Serial Number) instead of creating duplicate S/N errors"
                  : "Update existing employees (match by Email or Employee ID) instead of creating duplicates"}
              </span>
            </label>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setStep("upload")}
                className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => setStep("preview")}
                disabled={!columnMap["name"]}
                className="px-6 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-mainetti-950/20 disabled:opacity-50 flex items-center gap-2 cursor-pointer"
              >
                <span>Preview {parsedData.length} Rows</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Preview */}
        {step === "preview" && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-gray-900">Review Data Before Importing</h4>
                <p className="text-xs text-gray-500">
                  Ready to {updateExisting ? "import / update" : "add"}{" "}
                  {parsedData.length} records in {importType === "assets" ? "Assets Inventory" : "Employees"}.
                </p>
              </div>
              <span className="text-xs font-bold bg-mainetti-50 text-mainetti-800 px-3 py-1 rounded-xl border border-mainetti-200">
                {parsedData.length} Items
              </span>
            </div>

            {importType === "assets" && duplicateSerialIndices.length > 0 && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-2.5 text-xs text-red-950">
                <AlertTriangle size={18} className="text-red-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-black text-red-800">
                    Duplicate Serial Numbers Found in File
                  </p>
                  <p className="text-[11px] font-medium text-red-900">
                    <strong>{duplicateSerialKeys.size} duplicate Serial Number(s)</strong> found (Row{" "}
                    {duplicateSerialIndices
                      .slice(0, 10)
                      .map((i) => `#${i + 1}`)
                      .join(", ")}
                    {duplicateSerialIndices.length > 10 ? ` +${duplicateSerialIndices.length - 10} more` : ""}).
                    Serial Number is optional, so you can clear it or enter a unique S/N below.
                  </p>
                </div>
              </div>
            )}

            {scientificRowsCount > 0 && (
              <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-2xl flex items-start gap-2.5 text-xs text-amber-950">
                <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-black">
                    সতর্কতা: {scientificRowsCount}টি নাম্বার ভাঙা অবস্থায় আছে (যেমন 8.80184E+12)!
                  </p>
                  <p className="text-[11px] font-medium text-amber-900">
                    Excel থেকে CSV সেভ করার সময় এই নাম্বারগুলোর শেষের ডিজিট হারিয়ে গেছে। অনুগ্রহ করে CSV-র বদলে আপনার আসল{" "}
                    <strong>.xlsx / .xls Excel ফাইলটি</strong> আপলোড করুন, তাহলে আসল পুরো নাম্বার চলে আসবে।
                  </p>
                </div>
              </div>
            )}

            {(() => {
              const allIndexed = parsedData.map((row, idx) => ({ row, idx }));
              const previewEntries =
                importType === "assets" && invalidAssetRowIndexSet.size > 0
                  ? [
                      ...allIndexed.filter((item) => invalidAssetRowIndexSet.has(item.idx)),
                      ...allIndexed
                        .filter((item) => !invalidAssetRowIndexSet.has(item.idx))
                        .slice(0, Math.max(0, 10 - invalidAssetRowIndexSet.size)),
                    ]
                  : allIndexed.slice(0, 10);

              return (
                <div className="border border-gray-200 rounded-2xl overflow-hidden max-h-[320px] overflow-y-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-gray-50 border-b border-gray-200 sticky top-0 z-10">
                      <tr>
                        <th className="p-2.5 font-bold text-gray-600">#</th>
                        <th className="p-2.5 font-bold text-gray-600">Name / Model</th>
                        <th className="p-2.5 font-bold text-gray-600">
                          {importType === "assets" ? "Serial Number (Optional)" : "Email"}
                        </th>
                        {importType === "employees" && (
                          <th className="p-2.5 font-bold text-gray-600">Formatted Phone</th>
                        )}
                        <th className="p-2.5 font-bold text-gray-600">
                          {importType === "assets" ? "Category" : "Department"}
                        </th>
                        <th className="p-2.5 font-bold text-gray-600">Company</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {previewEntries.map(({ row, idx }) => {
                        const phoneVal = importType === "employees" ? getMappedPhonePreview(row) : "";
                        const isBrokenPhone = isScientificPhoneNotation(phoneVal);
                        const rawSn = serialColKey ? String(row[serialColKey] ?? "") : "";
                        const hasValidSn = importType === "assets" && isValidAssetSerialNumber(rawSn);
                        const isDupSn =
                          importType === "assets" &&
                          hasValidSn &&
                          duplicateSerialKeys.has(rawSn.trim().toLowerCase());
                        return (
                          <tr
                            key={idx}
                            className={cn(
                              isDupSn ? "bg-red-50/60 hover:bg-red-50" : "hover:bg-gray-50"
                            )}
                          >
                            <td className="p-2.5 text-gray-400 font-mono">{idx + 1}</td>
                            <td className="p-2.5 font-bold text-gray-900">
                              {row[columnMap["name"] || ""] || "—"}
                            </td>
                            <td className="p-2.5 font-mono text-gray-700">
                              {importType === "assets" ? (
                                isDupSn ? (
                                  <div className="space-y-1">
                                    <input
                                      type="text"
                                      value={rawSn}
                                      onChange={(e) => handleInlineSerialChange(idx, e.target.value)}
                                      placeholder="Unique S/N or blank"
                                      className="w-40 px-2 py-1 bg-white border border-red-300 rounded-lg text-[11px] font-mono font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                                    />
                                    <span className="block text-[10px] font-sans font-bold text-red-600">
                                      Duplicate S/N in file
                                    </span>
                                  </div>
                                ) : hasValidSn ? (
                                  <span className="font-semibold text-gray-900">{rawSn.trim()}</span>
                                ) : (
                                  <span className="text-gray-400 font-sans">—</span>
                                )
                              ) : (
                                String(row[columnMap["email"] || ""] ?? "").trim() || "Auto-Generate"
                              )}
                            </td>
                            {importType === "employees" && (
                              <td className="p-2.5 font-mono">
                                {phoneVal ? (
                                  <span
                                    className={cn(
                                      "px-2 py-0.5 rounded-md font-bold text-[11px]",
                                      isBrokenPhone
                                        ? "bg-amber-100 text-amber-900"
                                        : "bg-emerald-50 text-emerald-800"
                                    )}
                                  >
                                    {phoneVal}
                                  </span>
                                ) : (
                                  <span className="text-gray-400">—</span>
                                )}
                              </td>
                            )}
                            <td className="p-2.5 text-gray-700">
                              {importType === "assets"
                                ? row[columnMap["category"] || ""] || "Laptop"
                                : row[columnMap["department"] || ""] || "Operations"}
                            </td>
                            <td className="p-2.5 text-mainetti-900 font-medium">
                              {resolveCanonicalSisterConcern(
                                row[columnMap["sisterConcern"] || ""],
                                settings.sisterConcerns,
                                activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {parsedData.length > previewEntries.length && (
                    <div className="p-2 text-center text-gray-400 bg-gray-50 border-t border-gray-100 font-bold text-[11px]">
                      + {parsedData.length - previewEntries.length} more rows will be imported
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setStep("map")}
                disabled={isProcessing}
                className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Back to Mapping
              </button>
              <button
                type="button"
                onClick={handleExecuteImport}
                disabled={isProcessing || hasBlockingAssetSerialErrors}
                className="px-6 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-mainetti-950/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer"
              >
                {isProcessing ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Importing {parsedData.length} Records...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={15} />
                    <span>Start Bulk Import ({parsedData.length})</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Done */}
        {step === "done" && (
          <div className="py-8 text-center space-y-4">
            <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-3xl flex items-center justify-center mx-auto shadow-sm">
              <CheckCircle2 size={32} />
            </div>
            <div>
              <h4 className="text-xl font-black text-gray-900">Bulk Import Succeeded!</h4>
              <p className="text-xs text-gray-600 font-medium mt-1">
                {importType === "employees" ? (
                  <>
                    Created <strong>{importResults?.created || 0}</strong> new and Updated{" "}
                    <strong>{importResults?.updated || 0}</strong> existing employee(s).
                  </>
                ) : (
                  <>
                    Created <strong>{importResults?.created || 0}</strong> new and Updated{" "}
                    <strong>{importResults?.updated || 0}</strong> existing asset(s) in inventory.
                  </>
                )}
              </p>
            </div>
            <div className="pt-4 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={resetWizard}
                className="px-5 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Import More
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer"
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
