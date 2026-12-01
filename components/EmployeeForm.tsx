"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  User,
  Mail,
  Building2,
  Phone,
  Briefcase,
  MapPin,
  Calendar,
  Hash,
  Loader2,
  AlertCircle,
  Smartphone,
  CreditCard,
  ChevronDown,
  Check,
  Camera,
  X,
  FileText,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { collection, addDoc, updateDoc, doc, getDocs, query, where, serverTimestamp } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { canonicalPhoneKey, detectBdOperator, normalizePhoneNumber } from "@/lib/vcard";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { useAuth } from "@/context/AuthContext";
import { useSettings, DEFAULT_DESIGNATIONS } from "@/context/SettingsContext";
import LineManagerInput, { LineManagerCandidate } from "@/components/LineManagerInput";
import EmployeeAvatar, { compressAvatarImage } from "@/components/EmployeeAvatar";
import SimOperatorLogo, { BdSimOperator } from "@/components/SimOperatorLogo";

export interface SavedEmployeeSummary {
  name: string;
  sisterConcern: string;
  status: string;
  isEdit: boolean;
}

interface EmployeeFormProps {
  onSuccess: (saved?: SavedEmployeeSummary) => void;
  onCancel: () => void;
  initialData?: any;
  employeeId?: string;
}

const EMPLOYMENT_STATUSES = [
  { value: "Active", label: "Active", activeClass: "bg-emerald-600 text-white" },
  { value: "On Leave", label: "On Leave", activeClass: "bg-amber-600 text-white" },
  { value: "Inactive", label: "Inactive / Resigned", activeClass: "bg-rose-600 text-white" },
];

const SIM_CREDIT_PRESETS = ["500", "1000", "1500", "2000", "3000"];

const toDateStr = (val?: any, fallbackToday = true): string => {
  if (!val) return fallbackToday ? new Date().toISOString().split("T")[0] : "";
  try {
    const d = new Date(val);
    if (!isNaN(d.getTime())) return d.toISOString().split("T")[0];
  } catch {}
  return fallbackToday ? new Date().toISOString().split("T")[0] : "";
};

export default function EmployeeForm({ onSuccess, onCancel, initialData, employeeId }: EmployeeFormProps) {
  const { user } = useAuth();
  const { settings, activeSisterConcern, addDesignation } = useSettings();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [locations, setLocations] = useState<{ id: string; name: string }[]>([]);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [managerCandidates, setManagerCandidates] = useState<LineManagerCandidate[]>([]);
  const [loadingDropdowns, setLoadingDropdowns] = useState(true);

  const defaultCompany =
    settings.sisterConcerns?.find((sc) => sc.isDefault)?.name ||
    settings.sisterConcerns?.[0]?.name ||
    settings.companyName ||
    "Mainetti Bangladesh Ltd.";

  const [selectedConcern, setSelectedConcern] = useState<string>(
    initialData?.sisterConcern || (activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany)
  );
  const [badgeId, setBadgeId] = useState<string>(initialData?.employeeId || "");
  const [fullName, setFullName] = useState<string>(initialData?.name || "");
  const [photoUrl, setPhotoUrl] = useState<string>(initialData?.photoUrl || "");
  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState<string>(initialData?.email || "");
  const [phoneValue, setPhoneValue] = useState<string>(initialData?.phone || "");
  const [designation, setDesignation] = useState<string>(initialData?.designation || "");
  const [departmentVal, setDepartmentVal] = useState<string>(initialData?.department || "");
  const [locationVal, setLocationVal] = useState<string>(initialData?.location || "");
  const [lineManagerName, setLineManagerName] = useState<string>(initialData?.lineManagerName || "");
  const [lineManagerId, setLineManagerId] = useState<string | null>(initialData?.lineManagerId || null);
  const [nid, setNid] = useState<string>(initialData?.nid || "");
  const [passportNumber, setPassportNumber] = useState<string>(initialData?.passportNumber || "");
  const [previousDesignation, setPreviousDesignation] = useState<string>(initialData?.previousDesignation || "");
  const [previousLineManager, setPreviousLineManager] = useState<string>(initialData?.previousLineManager || "");
  const [customDesignationMode, setCustomDesignationMode] = useState<boolean>(false);
  const [newPredefinedDesig, setNewPredefinedDesig] = useState<string>("");
  const [savingPredefinedDesig, setSavingPredefinedDesig] = useState<boolean>(false);
  const [customPrevDesignationMode, setCustomPrevDesignationMode] = useState<boolean>(false);
  const [statusValue, setStatusValue] = useState<string>(initialData?.status || "Active");
  const [joiningDate, setJoiningDate] = useState<string>(toDateStr(initialData?.joiningDate, true));
  const [inactiveDate, setInactiveDate] = useState<string>(toDateStr(initialData?.inactiveDate, true));
  const [offboardingNote, setOffboardingNote] = useState<string>(initialData?.offboardingNote || "");

  const [trackCorporateSim, setTrackCorporateSim] = useState<boolean>(false);
  const [linkedSimId, setLinkedSimId] = useState<string | null>(null);
  const [simOperator, setSimOperator] = useState<BdSimOperator>(
    detectBdOperator(initialData?.phone)
  );
  const [simCreditLimit, setSimCreditLimit] = useState<string>("1000");

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setError("");
    try {
      const compressed = await compressAvatarImage(file, 200);
      setPhotoUrl(compressed);
    } catch (err: any) {
      setError(err?.message || "Could not process selected photo.");
    } finally {
      setUploadingPhoto(false);
      e.target.value = "";
    }
  };

  useEffect(() => {
    if (!employeeId && !initialData?.sisterConcern) {
      setSelectedConcern(activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany);
    }
  }, [employeeId, initialData?.sisterConcern, activeSisterConcern, defaultCompany]);

  useEffect(() => {
    const fetchDropdownData = async () => {
      try {
        const [locSnap, deptSnap, empSnap] = await Promise.all([
          getDocs(collection(db, "locations")),
          getDocs(collection(db, "departments")),
          getDocs(collection(db, "employees")),
        ]);
        const locList = locSnap.docs.map((d) => ({ id: d.id, ...d.data() } as any));
        const deptList = deptSnap.docs.map((d) => ({ id: d.id, ...d.data() } as any));
        const empList = empSnap.docs.map((d) => ({
          id: d.id,
          name: (d.data() as any).name || "",
          designation: (d.data() as any).designation || "",
          department: (d.data() as any).department || "",
          employeeId: (d.data() as any).employeeId || "",
          status: (d.data() as any).status || "Active",
        }));
        setLocations(locList);
        setDepartments(deptList);
        setManagerCandidates(empList);
        if (!initialData?.location && locList.length > 0) {
          setLocationVal((prev) => prev || locList[0].name);
        }
        if (!initialData?.department && deptList.length > 0) {
          setDepartmentVal((prev) => prev || deptList[0].name);
        }

        if (employeeId) {
          const simSnap = await getDocs(query(collection(db, "sim_cards"), where("employeeId", "==", employeeId)));
          const firstSim = simSnap.docs[0];
          if (firstSim) {
            const simData = firstSim.data() as any;
            setLinkedSimId(firstSim.id);
            setTrackCorporateSim(true);
            setSimOperator(simData.operator || detectBdOperator(simData.mobileNumber));
            setSimCreditLimit(String(simData.creditLimit ?? 1000));
            if (!initialData?.phone && simData.mobileNumber) {
              setPhoneValue(simData.mobileNumber);
            }
          }
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.GET, "locations");
        } catch {}
      } finally {
        setLoadingDropdowns(false);
      }
    };

    fetchDropdownData();
  }, [employeeId, initialData?.phone, initialData?.location, initialData?.department]);

  const availableDepartments = useMemo(
    () =>
      Array.from(
        new Set([...departments.map((d) => d.name), ...(initialData?.department ? [initialData.department] : [])])
      ).filter(Boolean),
    [departments, initialData?.department]
  );

  const availableLocations = useMemo(
    () =>
      Array.from(
        new Set([...locations.map((l) => l.name), ...(initialData?.location ? [initialData.location] : [])])
      ).filter(Boolean),
    [locations, initialData?.location]
  );

  const availableDesignations = useMemo(() => {
    const base =
      settings.designations && settings.designations.length > 0
        ? settings.designations
        : DEFAULT_DESIGNATIONS;
    const set = new Set<string>(base);
    managerCandidates.forEach((c) => {
      if (c.designation && c.designation.trim()) set.add(c.designation.trim());
    });
    if (initialData?.designation && initialData.designation.trim()) {
      set.add(initialData.designation.trim());
    }
    if (designation && designation.trim()) {
      set.add(designation.trim());
    }
    if (previousDesignation && previousDesignation.trim()) {
      set.add(previousDesignation.trim());
    }
    return Array.from(set);
  }, [settings.designations, managerCandidates, initialData?.designation, designation, previousDesignation]);

  const handleSaveNewPredefinedDesignation = async (target: "current" | "previous") => {
    const clean = newPredefinedDesig.trim();
    if (!clean) return;
    setSavingPredefinedDesig(true);
    try {
      await addDesignation(clean);
      if (target === "current") {
        setDesignation(clean);
        setCustomDesignationMode(false);
      } else {
        setPreviousDesignation(clean);
        setCustomPrevDesignationMode(false);
      }
      setNewPredefinedDesig("");
    } catch {
      // Fallback: still apply locally if settings write is restricted
      if (target === "current") {
        setDesignation(clean);
        setCustomDesignationMode(false);
      } else {
        setPreviousDesignation(clean);
        setCustomPrevDesignationMode(false);
      }
      setNewPredefinedDesig("");
    } finally {
      setSavingPredefinedDesig(false);
    }
  };

  const initials = useMemo(() => {
    const parts = fullName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "ST";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }, [fullName]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) {
      setError("You are currently signed out. Please sign in to save employee records.");
      return;
    }

    setLoading(true);
    setError("");

    const trimmedEmployeeId = badgeId.trim();
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedEmployeeId || !trimmedName || !trimmedEmail) {
      setError("Employee ID, Full Name, and Work Email are required.");
      setLoading(false);
      return;
    }

    try {
      const resolvedConcern =
        selectedConcern ||
        initialData?.sisterConcern ||
        (activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany);

      const trimmedPhone = phoneValue.trim();
      const employeeData = {
        employeeId: trimmedEmployeeId,
        name: trimmedName,
        photoUrl: photoUrl || "",
        email: trimmedEmail,
        phone: trimmedPhone,
        nid: nid.trim(),
        passportNumber: passportNumber.trim(),
        designation: designation.trim() || "Staff Member",
        previousDesignation: previousDesignation.trim(),
        previousLineManager: previousLineManager.trim(),
        sisterConcern: resolvedConcern,
        department: departmentVal.trim() || availableDepartments[0] || "",
        location: locationVal.trim() || availableLocations[0] || "",
        lineManagerName: lineManagerName.trim(),
        lineManagerId: lineManagerName.trim() ? lineManagerId : null,
        status: statusValue || "Active",
        joiningDate: joiningDate ? new Date(joiningDate).toISOString() : new Date().toISOString(),
        inactiveDate:
          statusValue === "Inactive"
            ? inactiveDate
              ? new Date(inactiveDate).toISOString()
              : initialData?.inactiveDate || new Date().toISOString()
            : null,
        offboardingNote: statusValue === "Inactive" ? offboardingNote.trim() : "",
        updatedAt: serverTimestamp(),
      };

      let savedEmpId = employeeId;
      if (employeeId) {
        await updateDoc(doc(db, "employees", employeeId), employeeData);
      } else {
        const addedRef = await addDoc(collection(db, "employees"), {
          ...employeeData,
          assets: [],
          createdAt: serverTimestamp(),
        });
        savedEmpId = addedRef.id;
      }

      if (trackCorporateSim && normalizePhoneNumber(trimmedPhone) && savedEmpId) {
        try {
          const parsedLimit = Math.max(0, Number(simCreditLimit) || 0);
          const simPayload = {
            mobileNumber: trimmedPhone,
            operator: simOperator,
            planType: "Postpaid",
            creditLimit: parsedLimit,
            status: employeeData.status === "Inactive" ? "Returned" : "Active",
            sisterConcern: employeeData.sisterConcern,
            employeeId: savedEmpId,
            employeeName: employeeData.name,
            employeeEmail: employeeData.email,
            department: employeeData.department,
            designation: employeeData.designation,
            updatedAt: serverTimestamp(),
          };

          if (linkedSimId) {
            await updateDoc(doc(db, "sim_cards", linkedSimId), simPayload);
          } else {
            const allSimsSnap = await getDocs(collection(db, "sim_cards"));
            const targetKey = canonicalPhoneKey(trimmedPhone);
            const existingByNum = allSimsSnap.docs.find(
              (d) => canonicalPhoneKey((d.data() as any).mobileNumber) === targetKey
            );
            if (existingByNum) {
              await updateDoc(doc(db, "sim_cards", existingByNum.id), simPayload);
            } else {
              await addDoc(collection(db, "sim_cards"), {
                ...simPayload,
                issuedDate: new Date().toISOString(),
                createdAt: serverTimestamp(),
              });
            }
          }
        } catch {}
      }

      onSuccess({
        name: employeeData.name,
        sisterConcern: employeeData.sisterConcern,
        status: employeeData.status,
        isEdit: Boolean(employeeId),
      });
    } catch (err: any) {
      try {
        handleFirestoreError(
          err,
          employeeId ? OperationType.UPDATE : OperationType.CREATE,
          employeeId ? `employees/${employeeId}` : "employees"
        );
      } catch {}
      const msg = String(err?.message || "");
      if (msg.toLowerCase().includes("unique constraint") || msg.toLowerCase().includes("duplicate")) {
        setError("An employee with this Work Email already exists. Please use a unique email address.");
      } else {
        setError(msg || "Failed to save employee profile. Please check all fields.");
      }
    } finally {
      setLoading(false);
    }
  };

  const inputBase =
    "w-full h-10 pl-10 pr-3.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-mainetti-800 focus:ring-2 focus:ring-mainetti-800/15 outline-none transition-all";

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Live Employee Profile Preview + Photo Upload Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-4 py-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="relative group shrink-0">
            <div
              onClick={() => fileInputRef.current?.click()}
              title="Upload or change employee profile picture"
              className="block relative cursor-pointer"
            >
              <EmployeeAvatar
                name={fullName || initials}
                photoUrl={photoUrl}
                size="lg"
                className="ring-2 ring-white dark:ring-slate-900"
              />
              <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-mainetti-800 text-white flex items-center justify-center shadow-sm border border-white dark:border-slate-900 group-hover:scale-105 transition-transform">
                {uploadingPhoto ? (
                  <Loader2 size={10} className="animate-spin" />
                ) : (
                  <Camera size={10} />
                )}
              </span>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              className="hidden"
            />
          </div>

          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {fullName.trim() || "New Employee Profile"}
              {badgeId.trim() && (
                <span className="ml-2 text-xs font-mono font-normal text-slate-500 dark:text-slate-400">
                  {badgeId.trim()}
                </span>
              )}
            </p>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              <span>{designation.trim() || "Staff Member"}</span>
              {departmentVal && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{departmentVal}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="truncate">{selectedConcern}</span>
            </div>
            <div className="flex items-center gap-2 mt-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-mainetti-800 dark:text-rose-400 hover:underline cursor-pointer bg-transparent border-none p-0"
              >
                <Camera size={11} />
                <span>{photoUrl ? "Change Photo" : "Upload Photo"}</span>
              </button>
              {photoUrl && (
                <>
                  <span className="text-slate-300 dark:text-slate-600 text-[10px]">·</span>
                  <button
                    type="button"
                    onClick={() => setPhotoUrl("")}
                    className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 cursor-pointer"
                  >
                    <X size={11} />
                    <span>Remove</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="sm:text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between border-t sm:border-t-0 border-slate-200/70 dark:border-slate-700/70 pt-2 sm:pt-0">
          <p
            className={`text-xs font-semibold ${
              statusValue === "Active"
                ? "text-emerald-600 dark:text-emerald-400"
                : statusValue === "On Leave"
                ? "text-amber-600 dark:text-amber-400"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {statusValue}
          </p>
          {locationVal && (
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 truncate max-w-[140px]">
              {locationVal}
            </p>
          )}
        </div>
      </div>

      {!user && (
        <div className="px-4 py-3 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 rounded-xl text-xs font-medium border border-amber-200 dark:border-amber-800">
          You are currently signed out. Please sign in to create or update employees.
        </div>
      )}
      {error && (
        <div className="px-4 py-3 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 rounded-xl text-xs font-semibold border border-red-200 dark:border-red-800 flex items-center gap-2.5">
          <AlertCircle size={16} className="text-red-600 dark:text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Section 1: Identity & Contact */}
      <div className="space-y-4">
        <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">Identity &amp; Contact</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Full Name *
            </label>
            <div className="relative">
              <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                required
                name="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Ronju Ahamed"
                className={inputBase}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Employee ID / Badge *
            </label>
            <div className="relative">
              <Hash className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                required
                name="employeeId"
                value={badgeId}
                onChange={(e) => setBadgeId(e.target.value)}
                placeholder="e.g. MBD-10492"
                className={`${inputBase} font-mono`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Work Email *
            </label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                required
                name="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e.g. employee@mainetti.com"
                className={inputBase}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Contact Phone / Corporate Mobile
            </label>
            <div className="relative">
              <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                name="phone"
                value={phoneValue}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setPhoneValue(nextVal);
                  if (!linkedSimId && normalizePhoneNumber(nextVal).length >= 3) {
                    setSimOperator(detectBdOperator(nextVal));
                  }
                }}
                placeholder="e.g. +880 1712-345678"
                className={`${inputBase} tabular-nums`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              National ID (NID)
            </label>
            <div className="relative">
              <CreditCard className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                name="nid"
                value={nid}
                onChange={(e) => setNid(e.target.value)}
                placeholder="e.g. 1990123456789"
                className={`${inputBase} font-mono`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Passport Number
            </label>
            <div className="relative">
              <FileText className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                name="passportNumber"
                value={passportNumber}
                onChange={(e) => setPassportNumber(e.target.value)}
                placeholder="e.g. A01234567"
                className={`${inputBase} font-mono`}
              />
            </div>
          </div>

          {/* Inline Corporate SIM Sync (appears automatically once phone has 7+ digits) */}
          <AnimatePresence>
            {normalizePhoneNumber(phoneValue).length >= 7 && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="md:col-span-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3"
              >
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <Smartphone size={15} className="text-mainetti-800 dark:text-mainetti-300 shrink-0" />
                    <span>
                      {linkedSimId
                        ? "Linked Corporate SIM & Monthly Credit Limit"
                        : "Also register this number in Corporate SIMs with a Monthly Credit Limit"}
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={trackCorporateSim}
                    onChange={(e) => setTrackCorporateSim(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-mainetti-800 focus:ring-mainetti-800 cursor-pointer"
                  />
                </label>

                {trackCorporateSim && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block">
                        Telecom Operator
                      </label>
                      <div className="relative flex items-center">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
                          <SimOperatorLogo operator={simOperator} variant="icon" size="sm" />
                        </span>
                        <select
                          value={simOperator}
                          onChange={(e) => setSimOperator(e.target.value as BdSimOperator)}
                          className="w-full h-9 pl-9 pr-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none appearance-none cursor-pointer"
                        >
                          <option value="Grameenphone">Grameenphone</option>
                          <option value="Robi">Robi</option>
                          <option value="Banglalink">Banglalink</option>
                          <option value="Airtel">Airtel</option>
                          <option value="Teletalk">Teletalk</option>
                        </select>
                        <ChevronDown
                          size={14}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1">
                          <CreditCard size={12} />
                          <span>Credit Limit ({settings.currency || "BDT"})</span>
                        </label>
                        <div className="flex items-center gap-1">
                          {SIM_CREDIT_PRESETS.slice(0, 3).map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setSimCreditLimit(amt)}
                              className={`px-1.5 py-0.5 text-[10px] font-semibold rounded transition-colors cursor-pointer tabular-nums ${
                                simCreditLimit === amt
                                  ? "bg-mainetti-800 text-white"
                                  : "bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300/70"
                              }`}
                            >
                              {amt}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        type="number"
                        min="0"
                        step="50"
                        value={simCreditLimit}
                        onChange={(e) => setSimCreditLimit(e.target.value)}
                        className="w-full h-9 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono font-bold text-slate-900 dark:text-slate-100 outline-none tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Section 2: Role & Organization */}
      <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
        <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">Organization &amp; Role</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2 space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Sister Concern / Company *
            </label>
            <div className="relative">
              <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
              <select
                required
                name="sisterConcern"
                value={selectedConcern}
                onChange={(e) => setSelectedConcern(e.target.value)}
                className={`${inputBase} pr-9 appearance-none cursor-pointer`}
              >
                {(settings.sisterConcerns && settings.sisterConcerns.length > 0
                  ? settings.sisterConcerns
                  : [{ id: "def", name: settings.companyName || "Mainetti IT", code: "DEF", location: "HQ" }]
                ).map((sc) => (
                  <option key={sc.id} value={sc.name}>
                    {sc.name} ({sc.code}) — {sc.location}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={15}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Designation / Role
              </label>
              <button
                type="button"
                onClick={() => {
                  setNewPredefinedDesig("");
                  setCustomDesignationMode((prev) => !prev);
                }}
                className="text-[11px] font-semibold text-mainetti-800 dark:text-rose-400 hover:underline cursor-pointer"
              >
                {customDesignationMode ? "← Back to Dropdown" : "+ Add Predefined"}
              </button>
            </div>
            {customDesignationMode ? (
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Briefcase className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
                  <input
                    type="text"
                    value={newPredefinedDesig}
                    onChange={(e) => setNewPredefinedDesig(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSaveNewPredefinedDesignation("current");
                      }
                    }}
                    placeholder="New designation title..."
                    className={inputBase}
                    autoFocus
                  />
                </div>
                <button
                  type="button"
                  disabled={savingPredefinedDesig || !newPredefinedDesig.trim()}
                  onClick={() => handleSaveNewPredefinedDesignation("current")}
                  className="h-10 px-3 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {savingPredefinedDesig ? "..." : "Save"}
                </button>
              </div>
            ) : (
              <div className="relative">
                <Briefcase className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
                <select
                  name="designation"
                  value={designation}
                  onChange={(e) => {
                    if (e.target.value === "__custom__") {
                      setNewPredefinedDesig("");
                      setCustomDesignationMode(true);
                    } else {
                      setDesignation(e.target.value);
                    }
                  }}
                  className={`${inputBase} pr-9 appearance-none cursor-pointer`}
                >
                  <option value="">-- Select Predefined Designation --</option>
                  {availableDesignations.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                  <option value="__custom__">+ Add New Predefined Role...</option>
                </select>
                <ChevronDown
                  size={15}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Department *
            </label>
            <div className="relative">
              <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
              {availableDepartments.length > 0 ? (
                <>
                  <select
                    required
                    name="department"
                    value={departmentVal || availableDepartments[0]}
                    onChange={(e) => setDepartmentVal(e.target.value)}
                    className={`${inputBase} pr-9 appearance-none cursor-pointer`}
                  >
                    {availableDepartments.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={15}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                </>
              ) : (
                <input
                  required
                  name="department"
                  value={departmentVal}
                  onChange={(e) => setDepartmentVal(e.target.value)}
                  placeholder={loadingDropdowns ? "Loading departments..." : "Enter department name"}
                  className={inputBase}
                />
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Location / Plant *
            </label>
            <div className="relative">
              <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
              {availableLocations.length > 0 ? (
                <>
                  <select
                    required
                    name="location"
                    value={locationVal || availableLocations[0]}
                    onChange={(e) => setLocationVal(e.target.value)}
                    className={`${inputBase} pr-9 appearance-none cursor-pointer`}
                  >
                    {availableLocations.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={15}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                </>
              ) : (
                <input
                  required
                  name="location"
                  value={locationVal}
                  onChange={(e) => setLocationVal(e.target.value)}
                  placeholder={loadingDropdowns ? "Loading locations..." : "Enter location name"}
                  className={inputBase}
                />
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Joining Date
            </label>
            <div className="relative">
              <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                name="joiningDate"
                type="date"
                value={joiningDate}
                onChange={(e) => setJoiningDate(e.target.value)}
                className={`${inputBase} tabular-nums`}
              />
            </div>
          </div>

          <div className="md:col-span-2 space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Line Manager / Reporting Line
            </label>
            <LineManagerInput
              value={lineManagerName}
              managerId={lineManagerId}
              employees={managerCandidates}
              excludeEmployeeId={employeeId}
              onChange={(name, id) => {
                setLineManagerName(name);
                setLineManagerId(id);
              }}
              placeholder="Search existing staff or type any reporting manager name..."
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Previous Designation (History)
              </label>
              <button
                type="button"
                onClick={() => {
                  setNewPredefinedDesig("");
                  setCustomPrevDesignationMode((prev) => !prev);
                }}
                className="text-[11px] font-semibold text-mainetti-800 dark:text-rose-400 hover:underline cursor-pointer"
              >
                {customPrevDesignationMode ? "← Back to Dropdown" : "+ Add Predefined"}
              </button>
            </div>
            {customPrevDesignationMode ? (
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Briefcase className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
                  <input
                    type="text"
                    value={newPredefinedDesig}
                    onChange={(e) => setNewPredefinedDesig(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSaveNewPredefinedDesignation("previous");
                      }
                    }}
                    placeholder="New previous designation..."
                    className={inputBase}
                    autoFocus
                  />
                </div>
                <button
                  type="button"
                  disabled={savingPredefinedDesig || !newPredefinedDesig.trim()}
                  onClick={() => handleSaveNewPredefinedDesignation("previous")}
                  className="h-10 px-3 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {savingPredefinedDesig ? "..." : "Save"}
                </button>
              </div>
            ) : (
              <div className="relative">
                <Briefcase className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
                <select
                  name="previousDesignation"
                  value={previousDesignation}
                  onChange={(e) => {
                    if (e.target.value === "__custom__") {
                      setNewPredefinedDesig("");
                      setCustomPrevDesignationMode(true);
                    } else {
                      setPreviousDesignation(e.target.value);
                    }
                  }}
                  className={`${inputBase} pr-9 appearance-none cursor-pointer`}
                >
                  <option value="">-- Select Previous Designation --</option>
                  {availableDesignations.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                  <option value="__custom__">+ Add New Predefined Role...</option>
                </select>
                <ChevronDown
                  size={15}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Previous Line Manager / Former Supervisor (History)
            </label>
            <div className="relative">
              <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                name="previousLineManager"
                value={previousLineManager}
                onChange={(e) => setPreviousLineManager(e.target.value)}
                placeholder="e.g. Md. Ashraful Islam"
                className={inputBase}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Section 3: Employment Status */}
      <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          Employment Status *
        </label>
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
          {EMPLOYMENT_STATUSES.map((st) => {
            const active = statusValue === st.value;
            return (
              <button
                key={st.value}
                type="button"
                onClick={() => setStatusValue(st.value)}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? `${st.activeClass} shadow-xs`
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                }`}
              >
                {st.label}
              </button>
            );
          })}
        </div>

        <AnimatePresence>
          {statusValue === "Inactive" && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="p-4 bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-3.5"
            >
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-rose-800 dark:text-rose-300">
                  Inactive / Leaving Date
                </label>
                <input
                  name="inactiveDate"
                  type="date"
                  value={inactiveDate}
                  onChange={(e) => setInactiveDate(e.target.value)}
                  className="w-full h-9 px-3 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-lg text-xs font-semibold text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-mainetti-800/20 outline-none tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-rose-800 dark:text-rose-300">
                  Exit / Offboarding Note
                </label>
                <input
                  name="offboardingNote"
                  type="text"
                  value={offboardingNote}
                  onChange={(e) => setOffboardingNote(e.target.value)}
                  placeholder="e.g. Resigned — Laptop & ID returned"
                  className="w-full h-9 px-3 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-lg text-xs font-semibold text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-mainetti-800/20 outline-none"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Sticky Footer Action Bar */}
      <div className="sticky -bottom-5 sm:-bottom-6 -mx-5 sm:-mx-6 px-5 sm:px-6 py-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="px-5 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors text-sm cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-2.5 bg-mainetti-800 text-white rounded-xl font-semibold hover:bg-mainetti-900 transition-colors shadow-sm disabled:opacity-50 text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
          <span>{loading ? (employeeId ? "Updating..." : "Adding...") : employeeId ? "Update Employee" : "Add Employee"}</span>
        </button>
      </div>
    </form>
  );
}
