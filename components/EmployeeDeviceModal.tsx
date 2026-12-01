"use client";

import { useState, useMemo, useEffect } from "react";
import { 
  Laptop, 
  Monitor, 
  Smartphone, 
  MousePointer2, 
  Server, 
  Package, 
  User, 
  Mail, 
  Building2, 
  MapPin, 
  Plus, 
  X, 
  RotateCcw, 
  QrCode, 
  Printer, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  Search, 
  Tag, 
  ShieldCheck,
  Calendar,
  Briefcase,
  FileText,
  Key,
  PenTool,
  Download,
  CreditCard,
  Boxes,
  Minus
} from "lucide-react";
import Link from "next/link";
import { downloadVCardFile, normalizePhoneNumber } from "@/lib/vcard";
import Modal from "@/components/Modal";
import AssetQRModal from "@/components/AssetQRModal";
import HandoverSignatureModal from "@/components/HandoverSignatureModal";
import DocumentPreviewModal from "@/components/DocumentPreviewModal";
import {
  generateHandoverSlipPdf,
  generateClearanceCertificatePdf,
} from "@/lib/pdf-generator";
import { useSettings } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";
import { 
  doc, 
  updateDoc, 
  addDoc, 
  collection, 
  serverTimestamp, 
  arrayUnion, 
  arrayRemove,
  increment,
  onSnapshot,
  query
} from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { cn, matchesSisterConcern } from "@/lib/utils";

interface Asset {
  id: string;
  name: string;
  serialNumber: string;
  assetTag?: string;
  category: string;
  sisterConcern?: string;
  status: string;
  location: string;
  employeeId?: string | null;
  employee?: { name: string; email?: string; department?: string };
  assignedEmployeeName?: string;
  purchaseDate?: string;
  warrantyExpiry?: string;
  purchaseCost?: number;
  vendor?: string;
  hostName?: string;
  ipAddress?: string;
}

interface Employee {
  id: string;
  employeeId?: string;
  name: string;
  email: string;
  phone?: string;
  nid?: string;
  passportNumber?: string;
  designation?: string;
  previousDesignation?: string;
  previousLineManager?: string;
  sisterConcern?: string;
  department: string;
  location?: string;
  status: string;
  joiningDate?: string;
  assets?: any[];
}

interface EmployeeDeviceModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee: Employee | null;
  assets: Asset[];
  initialShowAssign?: boolean;
  initialTab?: "hardware" | "accessories" | "software" | "sim";
}

export default function EmployeeDeviceModal({ 
  isOpen, 
  onClose, 
  employee, 
  assets,
  initialShowAssign = false,
  initialTab = "hardware"
}: EmployeeDeviceModalProps) {
  const { user } = useAuth();
  const { formatCurrency, formatDate, settings } = useSettings();

  const [selectedAssetToAssign, setSelectedAssetToAssign] = useState<string>("");
  const [assigning, setAssigning] = useState(false);
  const [unassigningId, setUnassigningId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [showAssignDropdown, setShowAssignDropdown] = useState(Boolean(initialShowAssign));
  const [deviceSearchQuery, setDeviceSearchQuery] = useState("");
  const [deviceCompanyFilter, setDeviceCompanyFilter] = useState<string>("All");
  const [transferAssetCompany, setTransferAssetCompany] = useState(false);
  const [qrAsset, setQrAsset] = useState<Asset | null>(null);

  // Accessories, Software license & SIM tab state
  const [activeModalTab, setActiveModalTab] = useState<"hardware" | "accessories" | "software" | "sim">(initialTab);
  const [accessories, setAccessories] = useState<any[]>([]);
  const [accessoryLogs, setAccessoryLogs] = useState<any[]>([]);
  const [showIssueAccessoriesPanel, setShowIssueAccessoriesPanel] = useState(false);
  const [accessorySearchQuery, setAccessorySearchQuery] = useState("");
  const [selectedAccessoryQtys, setSelectedAccessoryQtys] = useState<Record<string, number>>({});
  const [accessoryIssueNotes, setAccessoryIssueNotes] = useState("");
  const [issuingAccessories, setIssuingAccessories] = useState(false);
  const [returningAccessoryId, setReturningAccessoryId] = useState<string | null>(null);

  const [licenses, setLicenses] = useState<any[]>([]);
  const [emailAccounts, setEmailAccounts] = useState<any[]>([]);
  const [simCards, setSimCards] = useState<any[]>([]);
  const [selectedLicenseToAssign, setSelectedLicenseToAssign] = useState<string>("");
  const [assigningLicense, setAssigningLicense] = useState(false);
  const [unassigningLicenseId, setUnassigningLicenseId] = useState<string | null>(null);
  const [showAssignLicenseDropdown, setShowAssignLicenseDropdown] = useState(false);
  const [isSignatureModalOpen, setIsSignatureModalOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    subtitle: string;
    html: string;
    fileName: string;
    pdfFileName: string;
    generatePdf: () => Blob;
  } | null>(null);

  const defaultCompany = settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";
  const employeeCompany = employee?.sisterConcern || defaultCompany;

  const employeeIdValue = employee?.id || "";

  // Reset modal selection and feedback whenever modal opens or switches employee
  useEffect(() => {
    if (!isOpen) return;
    setSelectedAssetToAssign("");
    setDeviceSearchQuery("");
    setDeviceCompanyFilter("All");
    setTransferAssetCompany(false);
    setStatusMessage(null);
    setActiveModalTab(initialTab);
    setShowAssignDropdown(Boolean(initialShowAssign));
    setShowIssueAccessoriesPanel(false);
    setSelectedAccessoryQtys({});
    setAccessorySearchQuery("");
    setAccessoryIssueNotes("");
  }, [isOpen, employeeIdValue, initialShowAssign, initialTab]);

  // Real-time listener for software licenses, email security, SIMs, and accessories
  useEffect(() => {
    if (!isOpen) return;
    const q = query(collection(db, "licenses"));
    const unsub = onSnapshot(q, (snapshot) => {
      setLicenses(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    const unsubEmails = onSnapshot(collection(db, "email_accounts"), (snapshot) => {
      setEmailAccounts(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    const unsubSims = onSnapshot(collection(db, "sim_cards"), (snapshot) => {
      setSimCards(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    const unsubAcc = onSnapshot(collection(db, "accessories"), (snapshot) => {
      setAccessories(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    const unsubAccLogs = onSnapshot(collection(db, "accessory_logs"), (snapshot) => {
      setAccessoryLogs(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    return () => {
      unsub();
      unsubEmails();
      unsubSims();
      unsubAcc();
      unsubAccLogs();
    };
  }, [isOpen]);

  // Find all devices currently assigned to this employee
  const assignedDevices = useMemo(() => {
    if (!employee) return [];
    const empNameLower = (employee.name || "").trim().toLowerCase();
    return assets.filter(asset => {
      if (asset.employeeId) {
        return asset.employeeId === employee.id;
      }
      const matchName = Boolean(
        empNameLower &&
        asset.employee?.name &&
        asset.employee.name.trim().toLowerCase() === empNameLower
      );
      const matchAssignedName = Boolean(
        empNameLower &&
        asset.assignedEmployeeName &&
        asset.assignedEmployeeName.trim().toLowerCase() === empNameLower
      );
      const matchInEmployeeArray =
        asset.status === "Deployed" &&
        Array.isArray(employee.assets) &&
        employee.assets.includes(asset.id);
      return matchName || matchAssignedName || matchInEmployeeArray;
    });
  }, [employee, assets]);

  // Find linked Corporate SIM cards
  const assignedSims = useMemo(() => {
    if (!employee) return [];
    return simCards.filter(
      (s) => s.employeeId === employee.id
    );
  }, [employee, simCards]);

  // Compute accessories currently held by this employee from accessory movement logs
  const assignedAccessories = useMemo(() => {
    if (!employee) return [];
    const map = new Map<
      string,
      {
        accessoryId: string;
        name: string;
        sku?: string;
        category?: string;
        quantity: number;
        notes?: string;
      }
    >();

    for (const log of accessoryLogs) {
      if (log.employeeId !== employee.id || !log.accessoryId) continue;
      const qty = Number(log.quantity) || 0;
      if (!qty) continue;
      const delta = log.action === "Return" ? -qty : log.action === "Issue" ? qty : 0;
      if (delta === 0) continue;

      const meta = accessories.find((a) => a.id === log.accessoryId);
      const prev = map.get(log.accessoryId) || {
        accessoryId: log.accessoryId,
        name: meta?.name || log.accessoryName || "Accessory Item",
        sku: meta?.sku || "",
        category: meta?.category || "End-User Peripherals",
        quantity: 0,
        notes: "",
      };
      prev.quantity += delta;
      if (log.action === "Issue" && log.notes) {
        prev.notes = log.notes;
      }
      map.set(log.accessoryId, prev);
    }

    return Array.from(map.values())
      .filter((entry) => entry.quantity > 0)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [employee, accessoryLogs, accessories]);

  const totalAssignedAccessoryUnits = useMemo(
    () => assignedAccessories.reduce((sum, a) => sum + a.quantity, 0),
    [assignedAccessories]
  );

  // Accessories available in stock for batch issuing
  const availableAccessoriesForIssue = useMemo(() => {
    const q = accessorySearchQuery.toLowerCase().trim();
    return accessories
      .map((a) => {
        const total = Number(a.totalQty) || 0;
        const issued = Number(a.issuedQty) || 0;
        const available = Math.max(0, total - issued);
        return { ...a, available };
      })
      .filter((a) => a.available > 0)
      .filter((a) => {
        if (!q) return true;
        return (
          (a.name || "").toLowerCase().includes(q) ||
          (a.category || "").toLowerCase().includes(q) ||
          (a.sku || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }, [accessories, accessorySearchQuery]);

  // Find linked Email & Security Account
  const employeeEmailProfile = useMemo(() => {
    if (!employee) return null;
    const targetEmail = (employee.email || "").toLowerCase().trim();
    return (
      emailAccounts.find(
        (acc) =>
          acc.employeeId === employee.id ||
          (targetEmail && (acc.email || "").toLowerCase().trim() === targetEmail)
      ) || null
    );
  }, [employee, emailAccounts]);

  // Find all software licenses assigned to this employee
  const assignedLicenses = useMemo(() => {
    if (!employee) return [];
    return licenses.filter(lic => {
      if (!Array.isArray(lic.assignedUsers)) return false;
      return lic.assignedUsers.some((u: any) => {
        if (typeof u === "string") {
          return u === employee.id || u.toLowerCase() === employee.name.toLowerCase();
        }
        return u.employeeId === employee.id || u.name?.toLowerCase() === employee.name.toLowerCase();
      });
    });
  }, [employee, licenses]);

  // Available licenses that have seats remaining
  const availableLicenses = useMemo(() => {
    return licenses.filter(lic => {
      const max = Number(lic.maxInstallations) || 1;
      const current = Array.isArray(lic.assignedUsers) ? lic.assignedUsers.length : (Number(lic.installations) || 0);
      const isAlreadyAssigned = Array.isArray(lic.assignedUsers) && lic.assignedUsers.some((u: any) => {
        if (typeof u === "string") return u === employee?.id;
        return u.employeeId === employee?.id;
      });
      return current < max && !isAlreadyAssigned;
    });
  }, [licenses, employee]);

  // Base unassigned stock across ALL sister concerns
  const allUnassignedStock = useMemo(() => {
    return assets.filter(asset => {
      const blockedStatuses = ["Damaged / Store", "In Repair", "Archived", "Deployed"];
      if (blockedStatuses.includes(asset.status)) return false;
      const hasAssignee = Boolean(
        asset.employeeId ||
        (asset.employee?.name && asset.employee.name.trim()) ||
        (asset.assignedEmployeeName && asset.assignedEmployeeName.trim())
      );
      if (hasAssignee) return false;
      return true;
    });
  }, [assets]);

  const availableAssetCompanies = useMemo(() => {
    return Array.from(
      new Set(allUnassignedStock.map(a => a.sisterConcern || defaultCompany))
    ).sort();
  }, [allUnassignedStock, defaultCompany]);

  // Find available (unassigned / in stock) devices filtered by company & search query
  const availableDevices = useMemo(() => {
    if (!employee) return [];
    const q = deviceSearchQuery.toLowerCase().trim();
    return allUnassignedStock.filter(asset => {
      const assetComp = asset.sisterConcern || defaultCompany;
      if (!matchesSisterConcern(asset.sisterConcern, deviceCompanyFilter, defaultCompany)) {
        return false;
      }
      if (!q) return true;
      return (
        (asset.name || "").toLowerCase().includes(q) ||
        (asset.serialNumber || "").toLowerCase().includes(q) ||
        (asset.hostName || "").toLowerCase().includes(q) ||
        (asset.category || "").toLowerCase().includes(q) ||
        assetComp.toLowerCase().includes(q)
      );
    });
  }, [allUnassignedStock, employee, deviceCompanyFilter, deviceSearchQuery, defaultCompany]);

  const selectedAssetObj = useMemo(() => {
    return assets.find(a => a.id === selectedAssetToAssign) || null;
  }, [assets, selectedAssetToAssign]);
  const selectedAssetCompany = selectedAssetObj ? (selectedAssetObj.sisterConcern || defaultCompany) : "";
  const isCrossCompanyAsset = Boolean(selectedAssetObj && selectedAssetCompany !== employeeCompany);

  if (!employee) return null;

  const hasContactPhone =
    Boolean(normalizePhoneNumber(employee.phone)) ||
    assignedSims.some((s) => Boolean(normalizePhoneNumber(s.mobileNumber)));

  const handleSaveEmployeeVcf = () => {
    const phones = [
      ...assignedSims
        .filter((s) => s.status === "Active" || assignedSims.length > 0)
        .map((s) => ({ number: s.mobileNumber, label: "Work SIM" as const })),
      ...(employee.phone ? [{ number: employee.phone, label: "Mobile" as const }] : []),
    ];
    const primarySim = assignedSims.find((s) => s.status === "Active") || assignedSims[0];
    const count = downloadVCardFile(
      [
        {
          id: employee.id,
          fullName: employee.name,
          phoneNumbers: phones,
          email: employee.email,
          organization: employeeCompany,
          department: employee.department,
          designation: employee.designation,
          employeeCode: employee.employeeId,
          operator: primarySim?.operator,
          creditLimit: primarySim ? Number(primarySim.creditLimit) || 0 : undefined,
          currency: settings.currency || "BDT",
        },
      ],
      `${safeFileSlug || "employee"}.vcf`
    );
    if (count > 0) {
      setStatusMessage({
        type: "success",
        text: `Downloaded ${employee.name}.vcf (compatible with Android & iPhone Contacts).`,
      });
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case "Laptop": return <Laptop size={18} />;
      case "Desktop": return <Monitor size={18} />;
      case "Monitor": return <Monitor size={18} />;
      case "Mobile": return <Smartphone size={18} />;
      case "Peripheral": return <MousePointer2 size={18} />;
      case "Server": return <Server size={18} />;
      default: return <Package size={18} />;
    }
  };

  // Assign a new device to this employee (supports cross-company assignment)
  const handleAssignDevice = async () => {
    if (!selectedAssetToAssign) {
      setStatusMessage({ type: "error", text: "Please select an equipment item first." });
      return;
    }
    setAssigning(true);
    setStatusMessage(null);

    try {
      const assetDoc = assets.find(a => a.id === selectedAssetToAssign);
      if (!assetDoc) throw new Error("Asset not found in inventory.");

      const currentAssetCompany = assetDoc.sisterConcern || employeeCompany || defaultCompany;
      const crossCompany = currentAssetCompany !== employeeCompany;

      // Remove from previous holder if somehow previously linked
      if (assetDoc.employeeId && assetDoc.employeeId !== employee.id) {
        try {
          await updateDoc(doc(db, "employees", assetDoc.employeeId), {
            assets: arrayRemove(selectedAssetToAssign),
            updatedAt: serverTimestamp()
          });
        } catch {}
      }

      const assetRef = doc(db, "assets", selectedAssetToAssign);
      const employeeRef = doc(db, "employees", employee.id);

      const assetUpdates: Record<string, any> = {
        employeeId: employee.id,
        employee: {
          name: employee.name,
          email: employee.email || "",
          department: employee.department || "",
          sisterConcern: employeeCompany
        },
        assignedEmployeeName: employee.name,
        assignedAt: serverTimestamp(),
        status: "Deployed",
        updatedAt: serverTimestamp()
      };

      if (crossCompany && transferAssetCompany) {
        assetUpdates.sisterConcern = employeeCompany;
        assetUpdates.sisterConcernId = null;
      } else if (!assetDoc.sisterConcern) {
        assetUpdates.sisterConcern = currentAssetCompany;
      }

      await updateDoc(assetRef, assetUpdates);

      await updateDoc(employeeRef, {
        assets: arrayUnion(selectedAssetToAssign),
        updatedAt: serverTimestamp()
      });

      try {
        await addDoc(collection(db, "asset_history"), {
          assetId: selectedAssetToAssign,
          assetName: assetDoc.name,
          sisterConcern: crossCompany && transferAssetCompany ? employeeCompany : currentAssetCompany,
          asset: {
            name: assetDoc.name,
            serialNumber: assetDoc.serialNumber || "",
            sisterConcern: currentAssetCompany
          },
          employeeId: employee.id,
          employeeName: employee.name,
          action: crossCompany ? "Cross-Company Assigned" : "Assigned",
          assignedAt: serverTimestamp(),
          performedBy: user?.displayName || user?.email || "Admin",
          notes: crossCompany
            ? `Cross-company allocated (${currentAssetCompany}) to ${employee.name} (${employeeCompany})${transferAssetCompany ? " — Company ownership transferred" : ""}`
            : `Device allocated directly to ${employee.name} (${employee.department || "Staff"})`,
          timestamp: serverTimestamp()
        });
      } catch {}

      setSelectedAssetToAssign("");
      setTransferAssetCompany(false);
      setShowAssignDropdown(false);
      setStatusMessage({ 
        type: "success", 
        text: `"${assetDoc.name}" has been successfully assigned to ${employee.name}!` 
      });
    } catch (err: any) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `assets/${selectedAssetToAssign}`);
      } catch {}
      setStatusMessage({ type: "error", text: err?.message || "Failed to assign asset. Please try again." });
    } finally {
      setAssigning(false);
    }
  };

  // Unassign / Return device to stock
  const handleUnassignDevice = async (assetToUnassign: Asset) => {
    setUnassigningId(assetToUnassign.id);
    setStatusMessage(null);

    try {
      const assetRef = doc(db, "assets", assetToUnassign.id);
      const employeeRef = doc(db, "employees", employee.id);

      await updateDoc(assetRef, {
        employeeId: null,
        employee: null,
        assignedEmployeeName: null,
        assignedAt: null,
        status: "Purchased",
        updatedAt: serverTimestamp()
      });

      await updateDoc(employeeRef, {
        assets: arrayRemove(assetToUnassign.id),
        updatedAt: serverTimestamp()
      });

      try {
        await addDoc(collection(db, "asset_history"), {
          assetId: assetToUnassign.id,
          assetName: assetToUnassign.name,
          sisterConcern: assetToUnassign.sisterConcern || employeeCompany,
          asset: {
            name: assetToUnassign.name,
            serialNumber: assetToUnassign.serialNumber || "",
            sisterConcern: assetToUnassign.sisterConcern || employeeCompany
          },
          employeeId: employee.id,
          employeeName: employee.name,
          action: "Returned",
          returnedAt: serverTimestamp(),
          performedBy: user?.displayName || user?.email || "Admin",
          notes: `Device returned from ${employee.name} back to company IT stock.`,
          timestamp: serverTimestamp()
        });
      } catch {}

      setStatusMessage({ 
        type: "success", 
        text: `"${assetToUnassign.name}" has been unassigned and returned to inventory.` 
      });
    } catch (err: any) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `assets/${assetToUnassign.id}`);
      } catch {}
      setStatusMessage({ type: "error", text: err?.message || "Failed to unassign asset." });
    } finally {
      setUnassigningId(null);
    }
  };

  // Assign Software License seat
  const handleAssignLicenseSeat = async () => {
    if (!selectedLicenseToAssign || !employee) return;
    setAssigningLicense(true);
    setStatusMessage(null);

    try {
      const licDoc = licenses.find(l => l.id === selectedLicenseToAssign);
      if (!licDoc) throw new Error("License not found");

      const currentUsers = Array.isArray(licDoc.assignedUsers) ? licDoc.assignedUsers : [];
      const newUserRecord = {
        employeeId: employee.id,
        name: employee.name,
        email: employee.email,
        department: employee.department,
        assignedAt: new Date().toISOString()
      };

      const updatedUsers = [...currentUsers, newUserRecord];
      const maxInst = Number(licDoc.maxInstallations) || 1;

      await updateDoc(doc(db, "licenses", selectedLicenseToAssign), {
        assignedUsers: updatedUsers,
        installations: updatedUsers.length,
        complianceStatus: updatedUsers.length > maxInst ? "Non-Compliant" : "Compliant",
        updatedAt: serverTimestamp()
      });

      setSelectedLicenseToAssign("");
      setShowAssignLicenseDropdown(false);
      setStatusMessage({ 
        type: "success", 
        text: `Allocated seat of "${licDoc.name}" to ${employee.name}!` 
      });
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err?.message || "Failed to assign license seat." });
    } finally {
      setAssigningLicense(false);
    }
  };

  // Revoke Software License seat
  const handleUnassignLicenseSeat = async (licenseId: string) => {
    if (!employee) return;
    setUnassigningLicenseId(licenseId);
    setStatusMessage(null);

    try {
      const licDoc = licenses.find(l => l.id === licenseId);
      if (!licDoc) throw new Error("License record not found");

      const currentUsers = Array.isArray(licDoc.assignedUsers) ? licDoc.assignedUsers : [];
      const updatedUsers = currentUsers.filter((u: any) => {
        if (typeof u === "string") {
          return u !== employee.id && u.toLowerCase() !== employee.name.toLowerCase();
        }
        return u.employeeId !== employee.id && u.name?.toLowerCase() !== employee.name.toLowerCase();
      });

      const maxInst = Number(licDoc.maxInstallations) || 1;

      await updateDoc(doc(db, "licenses", licenseId), {
        assignedUsers: updatedUsers,
        installations: updatedUsers.length,
        complianceStatus: updatedUsers.length > maxInst ? "Non-Compliant" : "Compliant",
        updatedAt: serverTimestamp()
      });

      setStatusMessage({ 
        type: "success", 
        text: `Revoked seat of "${licDoc.name}" from ${employee.name}.` 
      });
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err?.message || "Failed to revoke license." });
    } finally {
      setUnassigningLicenseId(null);
    }
  };

  // Batch issue multiple accessories (Laptop Bag, Mouse, Keyboard, etc.) to this employee
  const handleBatchIssueAccessories = async () => {
    if (!employee) return;
    const entries = Object.entries(selectedAccessoryQtys)
      .map(([accessoryId, qty]) => ({
        accessoryId,
        qty: Math.max(0, Math.floor(Number(qty) || 0)),
      }))
      .filter((e) => e.qty > 0);

    if (entries.length === 0) {
      setStatusMessage({ type: "error", text: "Please select at least one accessory item to issue." });
      return;
    }

    setIssuingAccessories(true);
    setStatusMessage(null);

    try {
      const issuedNames: string[] = [];
      for (const entry of entries) {
        const acc = accessories.find((a) => a.id === entry.accessoryId);
        if (!acc) continue;
        const avail = Math.max(0, (Number(acc.totalQty) || 0) - (Number(acc.issuedQty) || 0));
        const issueQty = Math.min(entry.qty, avail);
        if (issueQty <= 0) continue;

        await updateDoc(doc(db, "accessories", acc.id), {
          issuedQty: increment(issueQty),
          updatedAt: serverTimestamp(),
        });

        await addDoc(collection(db, "accessory_logs"), {
          accessoryId: acc.id,
          accessoryName: acc.name,
          action: "Issue",
          quantity: issueQty,
          issuedTo: `${employee.name} (${employee.department || "Staff"})`,
          employeeId: employee.id,
          notes: accessoryIssueNotes.trim() || `Issued directly to ${employee.name}`,
          performedBy: user?.displayName || user?.email || "Admin",
          createdAt: serverTimestamp(),
        });
        issuedNames.push(`${acc.name} × ${issueQty}`);
      }

      setSelectedAccessoryQtys({});
      setAccessoryIssueNotes("");
      setShowIssueAccessoriesPanel(false);
      setStatusMessage({
        type: "success",
        text:
          issuedNames.length > 0
            ? `Issued to ${employee.name}: ${issuedNames.join(", ")}`
            : "No stock was issued (insufficient quantity).",
      });
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err?.message || "Failed to issue selected accessories." });
    } finally {
      setIssuingAccessories(false);
    }
  };

  // Quick return accessory item back to IT store stock
  const handleReturnAccessory = async (
    accHolding: { accessoryId: string; name: string; quantity: number },
    returnQty: number
  ) => {
    if (!employee) return;
    const qtyToReturn = Math.min(Math.max(1, returnQty), accHolding.quantity);
    setReturningAccessoryId(accHolding.accessoryId);
    setStatusMessage(null);

    try {
      const accDoc = accessories.find((a) => a.id === accHolding.accessoryId);
      if (accDoc) {
        const safeDecrement = Math.min(qtyToReturn, Number(accDoc.issuedQty) || 0);
        if (safeDecrement > 0) {
          await updateDoc(doc(db, "accessories", accDoc.id), {
            issuedQty: increment(-safeDecrement),
            updatedAt: serverTimestamp(),
          });
        }
      }

      await addDoc(collection(db, "accessory_logs"), {
        accessoryId: accHolding.accessoryId,
        accessoryName: accHolding.name,
        action: "Return",
        quantity: qtyToReturn,
        issuedTo: `${employee.name} (${employee.department || "Staff"})`,
        employeeId: employee.id,
        notes: `Returned from ${employee.name} back to IT Store Stock`,
        performedBy: user?.displayName || user?.email || "Admin",
        createdAt: serverTimestamp(),
      });

      setStatusMessage({
        type: "success",
        text: `Returned ${qtyToReturn} × "${accHolding.name}" from ${employee.name} to IT Stock.`,
      });
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err?.message || "Failed to return accessory." });
    } finally {
      setReturningAccessoryId(null);
    }
  };

  const escapeHtml = (val: unknown) =>
    String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const safeFileSlug = (employee.name || "employee")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  // Preview & Print Blank Handover Slip
  const handlePrintHandoverSlip = () => {
    const itemsRows = assignedDevices.map((d, index) => `
      <tr>
        <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">${index + 1}</td>
        <td style="padding: 8px; border: 1px solid #ddd;"><strong>${escapeHtml(d.name)}</strong>${d.assetTag ? `<div style="font-size:10px;color:#851435;font-family:monospace;">Tag: ${escapeHtml(d.assetTag)}</div>` : ""}</td>
        <td style="padding: 8px; border: 1px solid #ddd; font-family: monospace;">${escapeHtml(d.serialNumber || "N/A")}</td>
        <td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(d.category)}</td>
        <td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(d.status)}</td>
        <td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(d.location || "Office")}</td>
      </tr>
    `).join("");

    const softwareRows = assignedLicenses.map((lic, index) => `
      <tr>
        <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">${index + 1}</td>
        <td style="padding: 8px; border: 1px solid #ddd;"><strong>${escapeHtml(lic.name)}</strong></td>
        <td style="padding: 8px; border: 1px solid #ddd; font-family: monospace;">${escapeHtml(lic.licenseKey || "Standard Assigned")}</td>
        <td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(lic.expiryDate || "Perpetual / Annual")}</td>
        <td style="padding: 8px; border: 1px solid #ddd;">Active Licensed Seat</td>
      </tr>
    `).join("");

    const accessoryRows = assignedAccessories.map((acc, index) => `
      <tr>
        <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">${index + 1}</td>
        <td style="padding: 8px; border: 1px solid #ddd;"><strong>${escapeHtml(acc.name)}</strong></td>
        <td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(acc.category || "End-User Peripherals")}</td>
        <td style="padding: 8px; border: 1px solid #ddd; font-family: monospace;">${escapeHtml(acc.sku || "-")}</td>
        <td style="padding: 8px; border: 1px solid #ddd; text-align: center; font-weight: bold;">${acc.quantity}</td>
        <td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(acc.notes || "Issued")}</td>
      </tr>
    `).join("");

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Equipment Handover Form - ${escapeHtml(employee.name)}</title>
          <style>
            @page { size: A4 portrait; margin: 12mm; }
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; padding: 24px; color: #111; background: #fff; margin: 0; }
            .header { text-align: center; border-bottom: 2px solid #851435; padding-bottom: 12px; margin-bottom: 20px; }
            .title { font-size: 20px; font-weight: 900; color: #851435; text-transform: uppercase; margin: 0; }
            .subtitle { font-size: 13px; color: #555; margin-top: 4px; font-weight: bold; }
            .emp-card { background: #f9f9f9; border: 1px solid #e5e5e5; border-radius: 8px; padding: 15px; margin-bottom: 20px; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; font-size: 13px; }
            table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 12px; }
            th { background: #851435; color: white; padding: 10px; border: 1px solid #851435; text-align: left; }
            .terms { margin-top: 25px; font-size: 11px; color: #666; line-height: 1.5; }
            .signatures { margin-top: 60px; display: flex; justify-content: space-between; }
            .sig-line { width: 220px; border-top: 1px solid #333; text-align: center; font-size: 12px; padding-top: 5px; font-weight: bold; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1 class="title">${escapeHtml(employeeCompany)}</h1>
            <p class="subtitle">IT ASSET &amp; SOFTWARE HANDOVER ACKNOWLEDGEMENT SLIP</p>
          </div>

          <div class="emp-card">
            <div><strong>Employee Name:</strong> ${escapeHtml(employee.name)}</div>
            <div><strong>Employee ID:</strong> ${escapeHtml(employee.employeeId || "N/A")}</div>
            <div><strong>Department:</strong> ${escapeHtml(employee.department)}</div>
            <div><strong>Designation:</strong> ${escapeHtml(employee.designation || "Staff")}</div>
            <div><strong>Email Address:</strong> ${escapeHtml(employee.email)}</div>
            <div><strong>Issue Date:</strong> ${escapeHtml(new Date().toLocaleDateString())}</div>
          </div>

          <h3 style="font-size: 14px; margin-bottom: 5px; color: #851435;">Assigned Hardware / Equipment List (${assignedDevices.length} items):</h3>
          <table>
            <thead>
              <tr>
                <th style="width: 40px; text-align: center;">#</th>
                <th>Device / Asset Name</th>
                <th>Serial Number (S/N)</th>
                <th>Category</th>
                <th>Status</th>
                <th>Location</th>
              </tr>
            </thead>
            <tbody>
              ${itemsRows.length > 0 ? itemsRows : '<tr><td colspan="6" style="text-align: center; padding: 15px; color: #888;">No hardware equipment assigned.</td></tr>'}
            </tbody>
          </table>

          ${assignedLicenses.length > 0 ? `
            <h3 style="font-size: 14px; margin-top: 20px; margin-bottom: 5px; color: #851435;">Assigned Software License Seats (${assignedLicenses.length} licenses):</h3>
            <table>
              <thead>
                <tr>
                  <th style="width: 40px; text-align: center;">#</th>
                  <th>Software Application</th>
                  <th>License Key / ID</th>
                  <th>Expiration Date</th>
                  <th>Entitlement</th>
                </tr>
              </thead>
              <tbody>
                ${softwareRows}
              </tbody>
            </table>
          ` : ''}

          ${assignedAccessories.length > 0 ? `
            <h3 style="font-size: 14px; margin-top: 20px; margin-bottom: 5px; color: #851435;">Issued Accessories &amp; Peripherals (${totalAssignedAccessoryUnits} unit${totalAssignedAccessoryUnits === 1 ? "" : "s"}):</h3>
            <table>
              <thead>
                <tr>
                  <th style="width: 40px; text-align: center;">#</th>
                  <th>Accessory / Peripheral Item</th>
                  <th>Category</th>
                  <th>SKU / Code</th>
                  <th style="width: 55px; text-align: center;">Qty</th>
                  <th>Remarks</th>
                </tr>
              </thead>
              <tbody>
                ${accessoryRows}
              </tbody>
            </table>
          ` : ''}

          <div class="terms">
            <p><strong>Declaration:</strong> I acknowledge receipt of the company property, accessories, and software credentials listed above in good working condition. I agree to use this equipment solely for company duties and return it immediately upon separation or transfer.</p>
          </div>

          <div class="signatures">
            <div class="sig-box">
              <div class="sig-line">
                <p style="margin: 0; font-weight: bold; font-size: 13px;">${escapeHtml(employee.name)}</p>
                Employee Signature &amp; Date
              </div>
            </div>
            <div class="sig-box">
              <div class="sig-line">
                <p style="margin: 0; font-weight: bold; font-size: 13px;">${escapeHtml(user?.displayName || "IT Engineer")}</p>
                IT Department Custodian
              </div>
            </div>
          </div>
        </body>
      </html>
    `;

    setPreviewDoc({
      title: `Handover Slip — ${employee.name}`,
      subtitle: `${assignedDevices.length} Hardware • ${totalAssignedAccessoryUnits} Accessories • ${assignedLicenses.length} Software Seat(s)`,
      html,
      fileName: `handover-slip-${safeFileSlug}.html`,
      pdfFileName: `handover-slip-${safeFileSlug}.pdf`,
      generatePdf: () =>
        generateHandoverSlipPdf({
          companyName: employeeCompany,
          employee,
          assignedDevices,
          assignedLicenses,
          assignedAccessories,
          custodianName: user?.displayName || "IT Engineer",
        }),
    });
  };

  // Preview & Print Employee Offboarding & IT Clearance Certificate
  const handlePrintClearanceCertificate = () => {
    const hardwareRows = assignedDevices.map((d, index) => `
      <tr>
        <td style="padding: 7px; border: 1px solid #cbd5e1; text-align: center;">${index + 1}</td>
        <td style="padding: 7px; border: 1px solid #cbd5e1;"><strong>${escapeHtml(d.name)}</strong>${d.assetTag ? `<div style="font-size:10px;color:#851435;font-family:monospace;">Tag: ${escapeHtml(d.assetTag)}</div>` : ""}</td>
        <td style="padding: 7px; border: 1px solid #cbd5e1; font-family: monospace;">${escapeHtml(d.serialNumber || "N/A")}</td>
        <td style="padding: 7px; border: 1px solid #cbd5e1;">${escapeHtml(d.category)}</td>
        <td style="padding: 7px; border: 1px solid #cbd5e1; text-align: center;">[ ] Returned &nbsp; [ ] Damaged / Missing</td>
      </tr>
    `).join("");

    const accessoryRows = assignedAccessories.map((acc, index) => `
      <tr>
        <td style="padding: 7px; border: 1px solid #cbd5e1; text-align: center;">${index + 1}</td>
        <td style="padding: 7px; border: 1px solid #cbd5e1;"><strong>${escapeHtml(acc.name)}</strong></td>
        <td style="padding: 7px; border: 1px solid #cbd5e1;">${escapeHtml(acc.category || "Peripherals")}</td>
        <td style="padding: 7px; border: 1px solid #cbd5e1; text-align: center; font-weight: bold;">${acc.quantity}</td>
        <td style="padding: 7px; border: 1px solid #cbd5e1; text-align: center;">[ ] Returned &nbsp; [ ] Damaged / Missing</td>
      </tr>
    `).join("");

    const softwareRows = assignedLicenses.map((lic, index) => `
      <tr>
        <td style="padding: 7px; border: 1px solid #cbd5e1; text-align: center;">${index + 1}</td>
        <td style="padding: 7px; border: 1px solid #cbd5e1;"><strong>${escapeHtml(lic.name)}</strong></td>
        <td style="padding: 7px; border: 1px solid #cbd5e1; font-family: monospace;">${escapeHtml(lic.licenseKey || "Standard Seat")}</td>
        <td style="padding: 7px; border: 1px solid #cbd5e1; text-align: center;">[ ] Seat Revoked &amp; Reclaimed</td>
      </tr>
    `).join("");

    const emailSecurityRows = [
      {
        system: "Corporate Email / M365 Mailbox",
        detail: employeeEmailProfile?.email || employee.email || "Not Provisioned",
        status: employeeEmailProfile?.accountStatus || "Verify AD / M365 Portal",
      },
      {
        system: "Duo Multi-Factor Authentication (MFA)",
        detail: employeeEmailProfile?.duoMethod || "Duo Mobile",
        status: employeeEmailProfile?.duoStatus || "Verify Duo Admin",
      },
      {
        system: "Cynet EDR / Endpoint Protection",
        detail: employeeEmailProfile?.cynetPolicy || "Standard Policy",
        status: employeeEmailProfile?.cynetStatus ?? employeeEmailProfile?.signetStatus ?? "Verify Agent",
      },
      {
        system: "FortiClient SSO VPN Tunnel",
        detail: employeeEmailProfile?.vpnProfile || "Corporate VPN",
        status: employeeEmailProfile?.vpnStatus || "Verify Firewall",
      },
      ...(employeeEmailProfile?.hardwareTokenType && employeeEmailProfile.hardwareTokenType !== "None"
        ? [{
            system: `Hardware Security Token (${employeeEmailProfile.hardwareTokenType})`,
            detail: `Serial: ${employeeEmailProfile.hardwareTokenSerial || "Check IT Record"}`,
            status: "Issued — Must Return",
          }]
        : []),
    ].map((row) => `
      <tr>
        <td style="padding: 7px; border: 1px solid #cbd5e1;"><strong>${escapeHtml(row.system)}</strong></td>
        <td style="padding: 7px; border: 1px solid #cbd5e1; font-family: monospace; font-size: 11px;">${escapeHtml(row.detail)}</td>
        <td style="padding: 7px; border: 1px solid #cbd5e1;">${escapeHtml(row.status)}</td>
        <td style="padding: 7px; border: 1px solid #cbd5e1; text-align: center;">[ ] Disabled / Cleared</td>
      </tr>
    `).join("");

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>IT Offboarding Clearance - ${escapeHtml(employee.name)}</title>
          <style>
            @page { size: A4 portrait; margin: 12mm; }
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; padding: 24px; color: #0f172a; background: #fff; margin: 0; }
            .header { text-align: center; border-bottom: 2px solid #851435; padding-bottom: 10px; margin-bottom: 16px; }
            .title { font-size: 19px; font-weight: 900; color: #851435; text-transform: uppercase; margin: 0; }
            .subtitle { font-size: 12px; color: #475569; margin-top: 4px; font-weight: 700; letter-spacing: 0.5px; }
            .emp-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px 14px; margin-bottom: 16px; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 12px; }
            h3 { font-size: 13px; margin: 14px 0 6px; color: #851435; text-transform: uppercase; letter-spacing: 0.4px; }
            table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-bottom: 10px; }
            th { background: #0f172a; color: #ffffff; padding: 8px; border: 1px solid #0f172a; text-align: left; }
            .remarks { margin-top: 14px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; min-height: 46px; font-size: 11px; color: #475569; }
            .signatures { margin-top: 52px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }
            .sig-line { border-top: 1px solid #334155; text-align: center; font-size: 11.5px; padding-top: 6px; font-weight: 700; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1 class="title">${escapeHtml(employeeCompany)}</h1>
            <p class="subtitle">EMPLOYEE OFFBOARDING &amp; IT CLEARANCE CERTIFICATE</p>
          </div>

          <div class="emp-card">
            <div><strong>Employee Name:</strong> ${escapeHtml(employee.name)}</div>
            <div><strong>Employee ID:</strong> ${escapeHtml(employee.employeeId || "N/A")}</div>
            <div><strong>Department:</strong> ${escapeHtml(employee.department)}</div>
            <div><strong>Designation:</strong> ${escapeHtml(employee.designation || "Staff")}</div>
            <div><strong>Corporate Email:</strong> ${escapeHtml(employee.email)}</div>
            <div><strong>Clearance Date:</strong> ${escapeHtml(new Date().toLocaleDateString())}</div>
          </div>

          <h3>1. Assigned Hardware &amp; Physical Equipment (${assignedDevices.length} items)</h3>
          <table>
            <thead>
              <tr>
                <th style="width: 34px; text-align: center;">#</th>
                <th>Equipment / Tag</th>
                <th>Serial Number (S/N)</th>
                <th>Category</th>
                <th style="width: 190px; text-align: center;">Physical Return Check</th>
              </tr>
            </thead>
            <tbody>
              ${hardwareRows.length > 0 ? hardwareRows : '<tr><td colspan="5" style="text-align: center; padding: 10px; color: #64748b;">No company hardware currently assigned — Verified Clear.</td></tr>'}
            </tbody>
          </table>

          <h3>2. Issued Accessories &amp; Peripherals (${totalAssignedAccessoryUnits} units)</h3>
          <table>
            <thead>
              <tr>
                <th style="width: 34px; text-align: center;">#</th>
                <th>Accessory Item (Bag, Mouse, etc.)</th>
                <th>Category</th>
                <th style="width: 48px; text-align: center;">Qty</th>
                <th style="width: 190px; text-align: center;">Physical Return Check</th>
              </tr>
            </thead>
            <tbody>
              ${accessoryRows.length > 0 ? accessoryRows : '<tr><td colspan="5" style="text-align: center; padding: 10px; color: #64748b;">No accessories / bags / peripherals currently issued — Verified Clear.</td></tr>'}
            </tbody>
          </table>

          <h3>3. Software Licenses &amp; SaaS Entitlements (${assignedLicenses.length} seats)</h3>
          <table>
            <thead>
              <tr>
                <th style="width: 34px; text-align: center;">#</th>
                <th>Application / License</th>
                <th>License Key / Tenant ID</th>
                <th style="width: 190px; text-align: center;">De-provisioning Check</th>
              </tr>
            </thead>
            <tbody>
              ${softwareRows.length > 0 ? softwareRows : '<tr><td colspan="4" style="text-align: center; padding: 10px; color: #64748b;">No dedicated software licenses assigned — Verified Clear.</td></tr>'}
            </tbody>
          </table>

          <h3>4. Identity, Mailbox, MFA &amp; VPN Access Revocation</h3>
          <table>
            <thead>
              <tr>
                <th>System / Access Control</th>
                <th>Account / Profile</th>
                <th>Current State</th>
                <th style="width: 190px; text-align: center;">IT Security Action</th>
              </tr>
            </thead>
            <tbody>${emailSecurityRows}</tbody>
          </table>

          <div class="remarks">
            <strong>IT Clearance Remarks / Pending Deductions (if any):</strong>
          </div>

          <div class="signatures">
            <div class="sig-line">
              ${escapeHtml(employee.name)}<br/>
              <span style="font-weight: 500; font-size: 10px; color: #475569;">Employee Signature &amp; Date</span>
            </div>
            <div class="sig-line">
              ${escapeHtml(user?.displayName || "IT Administrator")}<br/>
              <span style="font-weight: 500; font-size: 10px; color: #475569;">IT Department Clearance</span>
            </div>
            <div class="sig-line">
              Human Resources (HR)<br/>
              <span style="font-weight: 500; font-size: 10px; color: #475569;">HR Sign-Off &amp; Seal</span>
            </div>
          </div>
        </body>
      </html>
    `;

    setPreviewDoc({
      title: `IT Clearance Form — ${employee.name}`,
      subtitle: `Offboarding Certificate • ${assignedDevices.length} Hardware • ${totalAssignedAccessoryUnits} Accessories • ${assignedLicenses.length} License(s)`,
      html,
      fileName: `it-clearance-${safeFileSlug}.html`,
      pdfFileName: `it-clearance-${safeFileSlug}.pdf`,
      generatePdf: () =>
        generateClearanceCertificatePdf({
          companyName: employeeCompany,
          employee,
          assignedDevices,
          assignedLicenses,
          assignedAccessories,
          emailProfile: employeeEmailProfile,
          custodianName: user?.displayName || "IT Administrator",
        }),
    });
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={`Assigned Devices - ${employee.name}`}
        maxWidth="2xl"
      >
        <div className="space-y-6">
          {/* Employee Profile Header Card - Structured to prevent any overflow */}
          <div className="bg-gradient-to-br from-mainetti-50/70 via-white to-gray-50 border border-mainetti-100 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xs">
            {/* Top Company & Stat Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-mainetti-100/60">
              <div className="flex items-center gap-2 max-w-full min-w-0">
                <Building2 size={15} className="text-mainetti-800 shrink-0" />
                <span className="text-xs font-black uppercase tracking-wider text-mainetti-900 bg-white/90 border border-mainetti-200 px-3 py-1 rounded-xl shadow-2xs truncate">
                  {employeeCompany}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {hasContactPhone && (
                  <button
                    type="button"
                    onClick={handleSaveEmployeeVcf}
                    className="flex items-center gap-1.5 bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 px-3 py-1 rounded-xl shadow-2xs text-xs font-bold transition-all cursor-pointer"
                    title="Save contact (.vcf) for Android & iPhone"
                  >
                    <Download size={13} className="text-sky-700" />
                    <span>Save .vcf</span>
                  </button>
                )}
                <div className="flex items-center gap-1.5 bg-white border border-gray-200 px-3 py-1 rounded-xl shadow-2xs text-xs font-bold text-gray-700">
                  <Laptop size={14} className="text-mainetti-800" />
                  <span>Total Devices: <strong className="text-mainetti-800 font-black">{assignedDevices.length}</strong></span>
                </div>
              </div>
            </div>

            {/* Profile Info Row */}
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 bg-mainetti-800 text-white rounded-2xl flex items-center justify-center font-black text-xl shadow-md shadow-mainetti-950/20 shrink-0">
                {employee.name.charAt(0)}
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg sm:text-xl font-black text-gray-900 tracking-tight break-words">
                    {employee.name}
                  </h3>
                  {employee.employeeId && (
                    <span className="text-[10px] font-mono font-black bg-gray-100 text-gray-700 border border-gray-200 px-2 py-0.5 rounded-lg shrink-0">
                      {employee.employeeId}
                    </span>
                  )}
                  <span className={cn(
                    "text-[10px] font-black uppercase px-2 py-0.5 rounded-lg border shrink-0",
                    employee.status === "Active" ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
                    employee.status === "On Leave" ? "bg-amber-50 text-amber-700 border-amber-200" :
                    "bg-gray-100 text-gray-600 border-gray-200"
                  )}>
                    {employee.status}
                  </span>
                </div>

                <p className="text-xs font-bold text-gray-600">
                  {employee.designation || "Staff"} • <span className="text-mainetti-800 font-black">{employee.department}</span>
                </p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 font-medium pt-0.5">
                  <span className="flex items-center gap-1.5">
                    <Mail size={13} className="text-gray-400" />
                    <span className="truncate">{employee.email}</span>
                  </span>
                  {employee.location && (
                    <span className="flex items-center gap-1.5">
                      <MapPin size={13} className="text-gray-400" />
                      <span>{employee.location}</span>
                    </span>
                  )}
                  {employee.nid && (
                    <span className="flex items-center gap-1.5 font-mono text-[11px]">
                      <CreditCard size={13} className="text-gray-400" />
                      <span>NID: {employee.nid}</span>
                    </span>
                  )}
                  {employee.passportNumber && (
                    <span className="flex items-center gap-1.5 font-mono text-[11px]">
                      <FileText size={13} className="text-gray-400" />
                      <span>Passport: {employee.passportNumber}</span>
                    </span>
                  )}
                </div>

                {(employee.previousDesignation || employee.previousLineManager) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1.5 text-[11px] text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-800/60 px-2.5 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700">
                    <span className="font-bold text-slate-800 dark:text-slate-200">History:</span>
                    {employee.previousDesignation && (
                      <span>Prev Title: <strong>{employee.previousDesignation}</strong></span>
                    )}
                    {employee.previousDesignation && employee.previousLineManager && <span>·</span>}
                    {employee.previousLineManager && (
                      <span>Prev Manager: <strong>{employee.previousLineManager}</strong></span>
                    )}
                  </div>
                )}

                {employeeEmailProfile && (
                  <div className="flex flex-wrap items-center gap-2 pt-1.5">
                    <span className={cn(
                      "inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black border",
                      employeeEmailProfile.duoStatus === "Enrolled"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-rose-50 text-rose-700 border-rose-200"
                    )}>
                      <ShieldCheck size={11} />
                      Duo MFA: {employeeEmailProfile.duoStatus}
                    </span>
                    <span className={cn(
                      "inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black border",
                      (employeeEmailProfile.cynetStatus ?? employeeEmailProfile.signetStatus) === "Protected"
                        ? "bg-purple-50 text-purple-700 border-purple-200"
                        : "bg-amber-50 text-amber-700 border-amber-200"
                    )}>
                      <ShieldCheck size={11} />
                      Cynet: {employeeEmailProfile.cynetStatus ?? employeeEmailProfile.signetStatus}
                    </span>
                    <span className={cn(
                      "inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black border",
                      employeeEmailProfile.vpnStatus === "Enrolled"
                        ? "bg-sky-50 text-sky-700 border-sky-200"
                        : "bg-gray-100 text-gray-600 border-gray-200"
                    )}>
                      <ShieldCheck size={11} />
                      FortiClient VPN: {employeeEmailProfile.vpnStatus || "Not Enrolled"}
                    </span>
                    {employeeEmailProfile.hardwareTokenType && employeeEmailProfile.hardwareTokenType !== "None" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black border bg-indigo-50 text-indigo-700 border-indigo-200">
                        <Key size={11} />
                        {employeeEmailProfile.hardwareTokenType}
                        {employeeEmailProfile.hardwareTokenSerial ? ` (${employeeEmailProfile.hardwareTokenSerial})` : ""}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Inactive Employee Notice */}
          {employee.status === "Inactive" && (
            <div className="p-3.5 rounded-2xl border bg-rose-50 text-rose-900 border-rose-200 flex items-center gap-2.5 text-xs font-bold">
              <AlertCircle size={16} className="text-rose-600 shrink-0" />
              <span>
                This employee is marked <strong>Inactive</strong>. Verify all assigned devices and software seats are returned or revoked.
              </span>
            </div>
          )}

          {/* Feedback Status Alert */}
          {statusMessage && (
            <div className={cn(
              "p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs font-bold",
              statusMessage.type === "success" 
                ? "bg-emerald-50 text-emerald-900 border-emerald-200" 
                : "bg-red-50 text-red-900 border-red-200"
            )}>
              <div className="flex items-center gap-2">
                {statusMessage.type === "success" ? (
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle size={16} className="text-red-600 shrink-0" />
                )}
                <span>{statusMessage.text}</span>
              </div>
              <button 
                onClick={() => setStatusMessage(null)}
                className="text-gray-400 hover:text-gray-600 p-1 cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Resource Category Tabs */}
          <div className="flex flex-wrap sm:flex-nowrap p-1 bg-gray-100 rounded-2xl gap-1">
            <button
              type="button"
              onClick={() => setActiveModalTab("hardware")}
              className={cn(
                "flex-1 py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap",
                activeModalTab === "hardware" ? "bg-white text-mainetti-800 shadow-sm" : "text-gray-600 hover:text-gray-900"
              )}
            >
              <Laptop size={15} />
              <span>Hardware ({assignedDevices.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveModalTab("accessories")}
              className={cn(
                "flex-1 py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap",
                activeModalTab === "accessories" ? "bg-white text-mainetti-800 shadow-sm" : "text-gray-600 hover:text-gray-900"
              )}
            >
              <Boxes size={15} />
              <span>Accessories ({totalAssignedAccessoryUnits})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveModalTab("software")}
              className={cn(
                "flex-1 py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap",
                activeModalTab === "software" ? "bg-white text-mainetti-800 shadow-sm" : "text-gray-600 hover:text-gray-900"
              )}
            >
              <FileText size={15} />
              <span>Software ({assignedLicenses.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveModalTab("sim")}
              className={cn(
                "flex-1 py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap",
                activeModalTab === "sim" ? "bg-white text-mainetti-800 shadow-sm" : "text-gray-600 hover:text-gray-900"
              )}
            >
              <Smartphone size={15} />
              <span>SIM ({assignedSims.length})</span>
            </button>
          </div>

          {/* TAB 1: Hardware Equipment */}
          {activeModalTab === "hardware" && (
            <>
              {/* Device Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <Laptop size={18} className="text-mainetti-800" />
                  <h4 className="text-sm font-black text-gray-900 tracking-tight">
                    Assigned Hardware ({assignedDevices.length})
                  </h4>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsSignatureModalOpen(true)}
                    disabled={assignedDevices.length === 0 && assignedLicenses.length === 0 && assignedAccessories.length === 0}
                    className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-all disabled:opacity-40 cursor-pointer shadow-2xs"
                    title="Open interactive Digital Signature Pad and print signed slip"
                  >
                    <PenTool size={14} />
                    <span>Digital Sign &amp; Print</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintHandoverSlip}
                    className="flex items-center gap-1.5 px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs"
                    title="Preview & print Handover Slip with manual signature line"
                  >
                    <Printer size={15} />
                    <span>Handover Slip</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintClearanceCertificate}
                    className="flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs"
                    title="Print Employee Offboarding & IT Clearance Certificate (Hardware + Software + Email/MFA/VPN)"
                  >
                    <ShieldCheck size={14} />
                    <span>IT Clearance Form</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowAssignDropdown(!showAssignDropdown)}
                    className="flex items-center gap-1.5 px-4 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md shadow-mainetti-950/20 active:scale-95 cursor-pointer"
                  >
                    <Plus size={16} />
                    <span>Assign New Device</span>
                  </button>
                </div>
              </div>

              {/* Quick Assign Device Panel (Supports All Sister Concerns) */}
              {showAssignDropdown && (
                <div className="p-4 bg-gray-50 border border-gray-200 rounded-3xl space-y-3 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-mainetti-800">
                      Assign Available Stock ({availableDevices.length} matching • All Companies Supported)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAssignDropdown(false)}
                      className="text-gray-400 hover:text-gray-600 p-1 rounded-lg cursor-pointer"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  {/* Search & Company Filter Row */}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input
                        type="text"
                        placeholder="Search by device name, S/N, Host Name, category, or company..."
                        value={deviceSearchQuery}
                        onChange={(e) => setDeviceSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-mainetti-800"
                      />
                    </div>
                    <select
                      value={deviceCompanyFilter}
                      onChange={(e) => setDeviceCompanyFilter(e.target.value)}
                      className="bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-bold text-gray-700 outline-none focus:ring-2 focus:ring-mainetti-800 sm:max-w-[200px]"
                    >
                      <option value="All">All Companies ({allUnassignedStock.length})</option>
                      {availableAssetCompanies.map((comp) => (
                        <option key={comp} value={comp}>
                          {comp} ({allUnassignedStock.filter(a => matchesSisterConcern(a.sisterConcern, comp, defaultCompany)).length})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Interactive Clickable Stock Cards */}
                  {availableDevices.length === 0 ? (
                    <div className="py-6 text-center bg-white rounded-2xl border border-dashed border-gray-200 space-y-1.5">
                      <p className="text-xs font-bold text-gray-500">
                        No unassigned hardware found matching your filter.
                      </p>
                      {deviceCompanyFilter !== "All" && (
                        <button
                          type="button"
                          onClick={() => setDeviceCompanyFilter("All")}
                          className="text-[11px] font-bold text-mainetti-800 underline cursor-pointer"
                        >
                          Show available assets from all sister concerns
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-1">
                      {availableDevices.map((a) => {
                        const isSelected = selectedAssetToAssign === a.id;
                        const aCompany = a.sisterConcern || defaultCompany;
                        const isCross = aCompany !== employeeCompany;
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => setSelectedAssetToAssign(a.id)}
                            className={cn(
                              "w-full flex items-center justify-between gap-3 p-2.5 rounded-2xl border text-left transition-all cursor-pointer",
                              isSelected
                                ? "bg-mainetti-50 border-mainetti-800 ring-1 ring-mainetti-800 shadow-2xs"
                                : "bg-white border-gray-200/80 hover:border-mainetti-300 hover:bg-gray-50/80"
                            )}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <div className={cn(
                                "w-8 h-8 rounded-xl flex items-center justify-center shrink-0",
                                isSelected ? "bg-mainetti-800 text-white" : "bg-mainetti-50 text-mainetti-800"
                              )}>
                                {getCategoryIcon(a.category)}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-black text-gray-900 truncate">{a.name}</span>
                                  {isCross && (
                                    <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[9px] font-black uppercase shrink-0">
                                      Cross-Company
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-gray-500 font-semibold mt-0.5">
                                  <span className="font-mono text-gray-700">SN: {a.serialNumber || "N/A"}</span>
                                  {a.hostName && (
                                    <span className="font-mono text-emerald-700">• Host: {a.hostName}</span>
                                  )}
                                  <span>• {a.category}</span>
                                  <span className="text-mainetti-900 font-bold">• {aCompany}</span>
                                </div>
                              </div>
                            </div>
                            {isSelected && (
                              <CheckCircle2 size={17} className="text-mainetti-800 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Cross-Company Optional Ownership Notice */}
                  {isCrossCompanyAsset && selectedAssetObj && (
                    <div className="p-3 bg-sky-50 border border-sky-200 rounded-2xl space-y-1.5">
                      <div className="flex items-start gap-2 text-[11px] font-semibold text-sky-950">
                        <Building2 size={14} className="text-sky-700 shrink-0 mt-0.5" />
                        <span>
                          Cross-Company Allocation: Asset belongs to <strong>{selectedAssetCompany}</strong> and will be assigned to{" "}
                          <strong>{employee.name}</strong> ({employeeCompany}).
                        </span>
                      </div>
                      <label className="flex items-center gap-2 text-[11px] font-bold text-sky-900 cursor-pointer pl-5">
                        <input
                          type="checkbox"
                          checked={transferAssetCompany}
                          onChange={(e) => setTransferAssetCompany(e.target.checked)}
                          className="rounded border-sky-400 text-mainetti-800 focus:ring-mainetti-800"
                        />
                        <span>Also transfer asset&apos;s owning company record to {employeeCompany}</span>
                      </label>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAssignDropdown(false);
                        setSelectedAssetToAssign("");
                      }}
                      className="px-4 py-2 bg-white border border-gray-200 text-gray-700 rounded-xl text-xs font-bold hover:bg-gray-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleAssignDevice}
                      disabled={!selectedAssetToAssign || assigning}
                      className="px-5 py-2 bg-mainetti-800 text-white rounded-xl text-xs font-black uppercase tracking-wider hover:bg-mainetti-900 transition-all shadow-md disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {assigning ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                      <span>{assigning ? "Assigning..." : "Confirm Assign"}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* List of Assigned Equipment */}
              <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-1">
                {assignedDevices.length === 0 ? (
                  <div className="py-10 text-center bg-gray-50/70 rounded-3xl border border-dashed border-gray-200 space-y-3">
                    <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center text-gray-300 mx-auto shadow-2xs">
                      <Laptop size={24} />
                    </div>
                    <p className="text-sm font-bold text-gray-700">No devices assigned to this employee yet.</p>
                    <p className="text-xs text-gray-400 max-w-sm mx-auto">
                      Assign any available laptop, desktop, mobile, or peripheral from any sister concern to {employee.name}.
                    </p>
                    {!showAssignDropdown && (
                      <button
                        type="button"
                        onClick={() => setShowAssignDropdown(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
                      >
                        <Plus size={14} />
                        <span>Assign Asset Now</span>
                      </button>
                    )}
                  </div>
                ) : (
                  assignedDevices.map((device) => {
                    const isReturning = unassigningId === device.id;
                    return (
                      <div 
                        key={device.id} 
                        className="p-4 sm:p-5 bg-white border border-gray-200/80 hover:border-mainetti-200 rounded-2xl shadow-xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="flex items-start gap-3.5 min-w-0 flex-1">
                          <div className="w-11 h-11 bg-mainetti-50 text-mainetti-800 rounded-2xl flex items-center justify-center shrink-0 border border-mainetti-100">
                            {getCategoryIcon(device.category)}
                          </div>
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h5 className="text-sm font-black text-gray-900 tracking-tight truncate max-w-xs sm:max-w-md">
                                {device.name}
                              </h5>
                              <span className={cn(
                                "px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider shrink-0",
                                device.status === "Deployed" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" :
                                device.status === "In Repair" ? "bg-amber-50 text-amber-700 border border-amber-200" :
                                "bg-gray-100 text-gray-700"
                              )}>
                                {device.status}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-gray-500">
                              <span className="font-mono font-bold text-gray-900 bg-gray-100 px-2 py-0.5 rounded border border-gray-200 text-[11px] shrink-0">
                                SN: {device.serialNumber}
                              </span>
                              {device.hostName && (
                                <span className="font-mono font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 text-[11px] shrink-0">
                                  Host: {device.hostName}
                                </span>
                              )}
                              <span className="bg-gray-50 px-2 py-0.5 rounded text-gray-700 font-bold shrink-0">
                                {device.category}
                              </span>
                              {device.location && (
                                <span className="text-gray-500 text-[11px]">
                                  • Location: {device.location}
                                </span>
                              )}
                              {device.purchaseCost && (
                                <span className="text-mainetti-800 font-bold text-[11px]">
                                  • {formatCurrency(device.purchaseCost)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Device Actions */}
                        <div className="flex items-center justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-gray-100 shrink-0">
                          <button
                            type="button"
                            onClick={() => setQrAsset(device)}
                            className="p-2 text-gray-400 hover:text-mainetti-800 hover:bg-mainetti-50 rounded-xl transition-all cursor-pointer border border-gray-100"
                            title="Print QR Code Sticker"
                          >
                            <QrCode size={16} />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleUnassignDevice(device)}
                            disabled={isReturning}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-100 rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer"
                            title="Return equipment back to available stock"
                          >
                            {isReturning ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <RotateCcw size={13} />
                            )}
                            <span>{isReturning ? "Returning..." : "Unassign / Return"}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {/* TAB 2: Accessories & Peripherals (Bag, Mouse, Keyboard, Chargers, etc.) */}
          {activeModalTab === "accessories" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <Boxes size={18} className="text-mainetti-800" />
                  <h4 className="text-sm font-black text-gray-900 tracking-tight">
                    Issued Accessories ({totalAssignedAccessoryUnits} unit{totalAssignedAccessoryUnits === 1 ? "" : "s"})
                  </h4>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsSignatureModalOpen(true)}
                    disabled={assignedDevices.length === 0 && assignedLicenses.length === 0 && assignedAccessories.length === 0}
                    className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-all disabled:opacity-40 cursor-pointer shadow-2xs"
                  >
                    <PenTool size={14} />
                    <span>Digital Sign &amp; Print</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintHandoverSlip}
                    className="flex items-center gap-1.5 px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs"
                  >
                    <Printer size={15} />
                    <span>Handover Slip</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowIssueAccessoriesPanel(!showIssueAccessoriesPanel)}
                    className="flex items-center gap-1.5 px-4 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md shadow-mainetti-950/20 active:scale-95 cursor-pointer"
                  >
                    <Plus size={16} />
                    <span>Issue Accessories</span>
                  </button>
                </div>
              </div>

              {showIssueAccessoriesPanel && (
                <div className="p-4 bg-gray-50 border border-gray-200 rounded-3xl space-y-3 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-mainetti-800">
                      Batch Issue Accessories to {employee.name} (Bag, Mouse, Keyboard, etc.)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowIssueAccessoriesPanel(false)}
                      className="text-gray-400 hover:text-gray-600 p-1 rounded-lg cursor-pointer"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Search laptop bag, mouse, keyboard, charger..."
                      value={accessorySearchQuery}
                      onChange={(e) => setAccessorySearchQuery(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-mainetti-800"
                    />
                  </div>

                  {availableAccessoriesForIssue.length === 0 ? (
                    <div className="py-6 text-center bg-white rounded-2xl border border-dashed border-gray-200 space-y-2">
                      <p className="text-xs font-bold text-gray-500">
                        No available accessories found in IT stock.
                      </p>
                      <Link
                        href="/accessories"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-mainetti-800 underline"
                      >
                        Go to Accessories &amp; Stock to add SKUs
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-1">
                      {availableAccessoriesForIssue.map((acc) => {
                        const qty = selectedAccessoryQtys[acc.id] || 0;
                        const isChecked = qty > 0;
                        return (
                          <div
                            key={acc.id}
                            className={cn(
                              "flex items-center justify-between gap-3 p-2.5 rounded-2xl border transition-all",
                              isChecked
                                ? "bg-mainetti-50 border-mainetti-800 ring-1 ring-mainetti-800"
                                : "bg-white border-gray-200/80 hover:border-mainetti-300"
                            )}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedAccessoryQtys((prev) => ({
                                  ...prev,
                                  [acc.id]: isChecked ? 0 : 1,
                                }))
                              }
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                readOnly
                                className="rounded border-gray-300 text-mainetti-800 focus:ring-mainetti-800 pointer-events-none"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-black text-gray-900 truncate">{acc.name}</p>
                                <p className="text-[10px] text-gray-500 font-semibold">
                                  {acc.category} • <span className="text-emerald-700 font-bold">{acc.available} in stock</span>
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={qty <= 0}
                                onClick={() =>
                                  setSelectedAccessoryQtys((prev) => ({
                                    ...prev,
                                    [acc.id]: Math.max(0, (prev[acc.id] || 0) - 1),
                                  }))
                                }
                                className="w-7 h-7 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                              >
                                <Minus size={12} />
                              </button>
                              <span className="w-7 text-center text-xs font-black tabular-nums">
                                {qty}
                              </span>
                              <button
                                type="button"
                                disabled={qty >= acc.available}
                                onClick={() =>
                                  setSelectedAccessoryQtys((prev) => ({
                                    ...prev,
                                    [acc.id]: Math.min(acc.available, (prev[acc.id] || 0) + 1),
                                  }))
                                }
                                className="w-7 h-7 rounded-lg bg-mainetti-50 hover:bg-mainetti-100 text-mainetti-800 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                              >
                                <Plus size={12} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <input
                    type="text"
                    value={accessoryIssueNotes}
                    onChange={(e) => setAccessoryIssueNotes(e.target.value)}
                    placeholder="Optional note (e.g. New joiner kit / replacement mouse)..."
                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-mainetti-800"
                  />

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowIssueAccessoriesPanel(false);
                        setSelectedAccessoryQtys({});
                      }}
                      className="px-4 py-2 bg-white border border-gray-200 text-gray-700 rounded-xl text-xs font-bold hover:bg-gray-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleBatchIssueAccessories}
                      disabled={
                        issuingAccessories ||
                        Object.values(selectedAccessoryQtys).every((q) => !q || q <= 0)
                      }
                      className="px-5 py-2 bg-mainetti-800 text-white rounded-xl text-xs font-black uppercase tracking-wider hover:bg-mainetti-900 transition-all shadow-md disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                    >
                      {issuingAccessories ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                      <span>{issuingAccessories ? "Issuing..." : "Issue Selected Items"}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Held Accessories List */}
              <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-1">
                {assignedAccessories.length === 0 ? (
                  <div className="py-10 text-center bg-gray-50/70 rounded-3xl border border-dashed border-gray-200 space-y-3">
                    <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center text-gray-300 mx-auto shadow-2xs">
                      <Boxes size={24} />
                    </div>
                    <p className="text-sm font-bold text-gray-700">
                      No accessories issued to {employee.name} yet.
                    </p>
                    <p className="text-xs text-gray-400 max-w-sm mx-auto">
                      Issue Laptop Bag, Mouse, Keyboard, Charger, or Adapters in one batch directly from stock.
                    </p>
                    {!showIssueAccessoriesPanel && (
                      <button
                        type="button"
                        onClick={() => setShowIssueAccessoriesPanel(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
                      >
                        <Plus size={14} />
                        <span>Issue Accessories Now</span>
                      </button>
                    )}
                  </div>
                ) : (
                  assignedAccessories.map((acc) => {
                    const isReturningAcc = returningAccessoryId === acc.accessoryId;
                    return (
                      <div
                        key={acc.accessoryId}
                        className="p-4 bg-white border border-gray-200/80 hover:border-mainetti-200 rounded-2xl shadow-xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="flex items-start gap-3.5 min-w-0 flex-1">
                          <div className="w-11 h-11 bg-mainetti-50 text-mainetti-800 rounded-2xl flex items-center justify-center shrink-0 border border-mainetti-100">
                            <Boxes size={20} />
                          </div>
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h5 className="text-sm font-black text-gray-900 tracking-tight">
                                {acc.name}
                              </h5>
                              <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-sky-50 text-sky-800 border border-sky-200">
                                Qty: {acc.quantity}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-gray-500">
                              <span>{acc.category || "End-User Peripherals"}</span>
                              {acc.sku && (
                                <span className="font-mono bg-gray-100 px-1.5 py-0.5 rounded text-[11px] text-gray-700">
                                  SKU: {acc.sku}
                                </span>
                              )}
                              {acc.notes && (
                                <span className="text-gray-400 text-[11px] truncate max-w-[220px]">
                                  • {acc.notes}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 shrink-0">
                          {acc.quantity > 1 && (
                            <button
                              type="button"
                              disabled={isReturningAcc}
                              onClick={() => handleReturnAccessory(acc, 1)}
                              className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer"
                            >
                              Return 1
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isReturningAcc}
                            onClick={() => handleReturnAccessory(acc, acc.quantity)}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-100 rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer"
                          >
                            {isReturningAcc ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <RotateCcw size={13} />
                            )}
                            <span>{acc.quantity > 1 ? `Return All (${acc.quantity})` : "Return to Stock"}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {/* TAB 3: Software Licenses */}
          {activeModalTab === "software" && (
            <>
              {/* Software Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <FileText size={18} className="text-purple-700" />
                  <h4 className="text-sm font-black text-gray-900 tracking-tight">
                    Software Entitlements ({assignedLicenses.length})
                  </h4>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsSignatureModalOpen(true)}
                    disabled={assignedDevices.length === 0 && assignedLicenses.length === 0 && assignedAccessories.length === 0}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-all disabled:opacity-40 cursor-pointer shadow-2xs"
                  >
                    <PenTool size={14} />
                    <span>Digital Sign & Print</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintHandoverSlip}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs"
                  >
                    <Printer size={15} />
                    <span>Handover Slip</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintClearanceCertificate}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs"
                    title="Preview & print Employee Offboarding & IT Clearance Certificate"
                  >
                    <ShieldCheck size={14} />
                    <span>IT Clearance Form</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowAssignLicenseDropdown(!showAssignLicenseDropdown)}
                    className="flex items-center gap-1.5 px-4 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md active:scale-95 cursor-pointer"
                  >
                    <Plus size={16} />
                    <span>Allocate Software Seat</span>
                  </button>
                </div>
              </div>

              {/* Allocate License Seat Dropdown Panel */}
              {showAssignLicenseDropdown && (
                <div className="p-4 bg-purple-50/60 border border-purple-200 rounded-3xl space-y-3 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-widest text-purple-800">
                      Select Available Software License
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAssignLicenseDropdown(false)}
                      className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={selectedLicenseToAssign}
                      onChange={(e) => setSelectedLicenseToAssign(e.target.value)}
                      className="flex-1 bg-white border border-gray-200 rounded-xl px-3 py-2.5 text-xs font-bold outline-none focus:ring-2 focus:ring-purple-700"
                    >
                      <option value="">-- Choose software license ({availableLicenses.length} available) --</option>
                      {availableLicenses.map(lic => {
                        const total = Number(lic.maxInstallations) || 1;
                        const used = Array.isArray(lic.assignedUsers) ? lic.assignedUsers.length : (Number(lic.installations) || 0);
                        return (
                          <option key={lic.id} value={lic.id}>
                            {lic.name} ({total - used} seats remaining) • Expires: {lic.expiryDate || "Never"}
                          </option>
                        );
                      })}
                    </select>

                    <button
                      type="button"
                      onClick={handleAssignLicenseSeat}
                      disabled={!selectedLicenseToAssign || assigningLicense}
                      className="px-5 py-2.5 bg-purple-700 text-white rounded-xl text-xs font-black uppercase tracking-wider hover:bg-purple-800 transition-all shadow-md disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {assigningLicense ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                      <span>{assigningLicense ? "Allocating..." : "Allocate Seat"}</span>
                    </button>
                  </div>

                  {availableLicenses.length === 0 && (
                    <p className="text-[11px] text-gray-500 font-medium">
                      All software licenses have reached max seat capacity. Add more licenses under Software Management.
                    </p>
                  )}
                </div>
              )}

              {/* List of Assigned Software Licenses */}
              <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-1">
                {assignedLicenses.length === 0 ? (
                  <div className="py-12 text-center bg-gray-50/70 rounded-3xl border border-dashed border-gray-200 space-y-2.5">
                    <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center text-gray-300 mx-auto shadow-2xs">
                      <FileText size={24} />
                    </div>
                    <p className="text-sm font-bold text-gray-700">No software licenses allocated to this employee.</p>
                    <p className="text-xs text-gray-400 max-w-sm mx-auto">
                      Click &quot;Allocate Software Seat&quot; above to assign Microsoft 365, Adobe CC, AutoCAD, or Antivirus seats.
                    </p>
                  </div>
                ) : (
                  assignedLicenses.map((lic) => {
                    const isRevoking = unassigningLicenseId === lic.id;
                    return (
                      <div 
                        key={lic.id} 
                        className="p-4 sm:p-5 bg-white border border-gray-200/80 hover:border-purple-200 rounded-2xl shadow-xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="flex items-start gap-3.5 min-w-0 flex-1">
                          <div className="w-11 h-11 bg-purple-50 text-purple-700 rounded-2xl flex items-center justify-center shrink-0 border border-purple-100">
                            <Key size={20} />
                          </div>
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h5 className="text-sm font-black text-gray-900 tracking-tight">
                                {lic.name}
                              </h5>
                              <span className="px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Active Seat
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-gray-500">
                              <span className="font-mono text-gray-700 bg-gray-100 px-2 py-0.5 rounded text-[11px]">
                                Key: {lic.licenseKey ? `${lic.licenseKey.slice(0, 10)}•••••` : "Standard Org Seat"}
                              </span>
                              {lic.expiryDate && (
                                <span className="text-gray-500 text-[11px]">
                                  • Expiry: {lic.expiryDate}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Revoke Seat Button */}
                        <button
                          type="button"
                          onClick={() => handleUnassignLicenseSeat(lic.id)}
                          disabled={isRevoking}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-100 rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer shrink-0"
                          title="Revoke software license seat from employee"
                        >
                          {isRevoking ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <RotateCcw size={13} />
                          )}
                          <span>{isRevoking ? "Revoking..." : "Revoke Seat"}</span>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {/* TAB 3: Corporate SIM & Credit Limit */}
          {activeModalTab === "sim" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <Smartphone size={18} className="text-mainetti-800" />
                  <h4 className="text-sm font-black text-gray-900 tracking-tight">
                    Corporate SIM Cards &amp; Credit Limits ({assignedSims.length})
                  </h4>
                </div>
                <div className="flex items-center gap-2">
                  {hasContactPhone && (
                    <button
                      type="button"
                      onClick={handleSaveEmployeeVcf}
                      className="flex items-center gap-1.5 px-3 py-2 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      <Download size={14} />
                      <span>Download .vcf</span>
                    </button>
                  )}
                  <Link
                    href="/sim-cards"
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold transition-all shadow-sm"
                  >
                    <CreditCard size={14} />
                    <span>Manage SIMs &amp; Bills</span>
                  </Link>
                </div>
              </div>

              <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-1">
                {assignedSims.length === 0 ? (
                  <div className="py-10 text-center bg-gray-50/70 rounded-3xl border border-dashed border-gray-200 space-y-2.5">
                    <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center text-gray-300 mx-auto shadow-2xs">
                      <Smartphone size={24} />
                    </div>
                    <p className="text-sm font-bold text-gray-700">
                      No corporate SIM cards assigned to {employee.name}.
                    </p>
                    <p className="text-xs text-gray-400 max-w-sm mx-auto">
                      Assign official SIM cards and set monthly credit limits from the SIM &amp; Telecom console.
                    </p>
                    <Link
                      href="/sim-cards"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold transition-all shadow-sm"
                    >
                      <Plus size={14} />
                      <span>Assign Corporate SIM</span>
                    </Link>
                  </div>
                ) : (
                  assignedSims.map((sim) => (
                    <div
                      key={sim.id}
                      className="p-4 sm:p-5 bg-white border border-gray-200/80 hover:border-mainetti-200 rounded-2xl shadow-xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <div className="w-11 h-11 bg-sky-50 text-sky-700 rounded-2xl flex items-center justify-center shrink-0 border border-sky-100">
                          <Smartphone size={20} />
                        </div>
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h5 className="text-sm font-black font-mono text-gray-900 tracking-tight tabular-nums">
                              {sim.mobileNumber}
                            </h5>
                            <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-gray-100 text-gray-700 border border-gray-200">
                              {sim.operator || "Grameenphone"}
                            </span>
                            <span
                              className={cn(
                                "px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider border",
                                sim.status === "Active"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : "bg-gray-100 text-gray-600 border-gray-200"
                              )}
                            >
                              {sim.status || "Active"}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600 font-medium">
                            <span className="font-bold text-mainetti-800 tabular-nums">
                              Monthly Credit Limit: {formatCurrency(Number(sim.creditLimit) || 0)}
                            </span>
                            {sim.planType && (
                              <span className="text-gray-500 text-[11px]">
                                • Plan: {sim.planType}
                              </span>
                            )}
                            {sim.assignedDate && (
                              <span className="text-gray-500 text-[11px] flex items-center gap-1">
                                <Calendar size={11} /> {formatDate(sim.assignedDate)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          downloadVCardFile(
                            [
                              {
                                id: sim.id,
                                fullName: employee.name,
                                phoneNumbers: [{ number: sim.mobileNumber, label: "Work SIM" }],
                                email: employee.email,
                                organization: employeeCompany,
                                department: employee.department,
                                designation: employee.designation,
                                employeeCode: employee.employeeId,
                                operator: sim.operator,
                                creditLimit: Number(sim.creditLimit) || 0,
                                currency: settings.currency || "BDT",
                              },
                            ],
                            `${safeFileSlug}-${(sim.mobileNumber || "sim").replace(/[^\d]/g, "")}.vcf`
                          );
                          setStatusMessage({
                            type: "success",
                            text: `Saved ${sim.mobileNumber} contact as .vcf.`,
                          });
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0"
                        title="Export this SIM contact as .vcf for Android & iPhone"
                      >
                        <Download size={13} />
                        <span>.vcf</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          <div className="flex justify-end pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs rounded-xl transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>

      {/* Embedded Asset QR Code & Label Sticker Modal */}
      {qrAsset && (
        <AssetQRModal
          isOpen={!!qrAsset}
          onClose={() => setQrAsset(null)}
          asset={qrAsset}
        />
      )}

      {/* Interactive Digital Signature Pad & Handover Modal */}
      <HandoverSignatureModal
        isOpen={isSignatureModalOpen}
        onClose={() => setIsSignatureModalOpen(false)}
        employee={employee}
        assignedDevices={assignedDevices}
        assignedLicenses={assignedLicenses}
        assignedAccessories={assignedAccessories}
        onSignedSuccess={() => {
          setStatusMessage({
            type: "success",
            text: `Digital handover slip signed by ${employee.name} and saved to system archive.`
          });
        }}
      />

      {/* Interactive Print Preview, Direct PDF & HTML Download Modal */}
      <DocumentPreviewModal
        isOpen={!!previewDoc}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.title || "Document Preview"}
        subtitle={previewDoc?.subtitle}
        htmlContent={previewDoc?.html || ""}
        downloadFileName={previewDoc?.fileName || "document.html"}
        pdfFileName={previewDoc?.pdfFileName}
        onGeneratePdf={previewDoc?.generatePdf}
      />
    </>
  );
}
