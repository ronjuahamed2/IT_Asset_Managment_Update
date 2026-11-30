"use client";

import { useMemo, useState } from "react";
import {
  Smartphone,
  Download,
  FileSpreadsheet,
  Building2,
  Users,
  Phone,
  CheckCircle2,
  AlertCircle,
  Info,
} from "lucide-react";
import Modal from "@/components/Modal";
import { useSettings } from "@/context/SettingsContext";
import { useToast } from "@/context/ToastContext";
import {
  ContactExportEntry,
  downloadVCardFile,
  downloadGoogleContactsCsv,
  normalizePhoneNumber,
} from "@/lib/vcard";
import { cn, matchesSisterConcern } from "@/lib/utils";

export interface ExportSimRecord {
  id: string;
  mobileNumber: string;
  operator?: string;
  creditLimit?: number;
  status?: string;
  sisterConcern?: string;
  employeeId?: string | null;
  employeeName?: string;
  employeeEmail?: string;
  department?: string;
  designation?: string;
  notes?: string;
}

export interface ExportEmployeeRecord {
  id: string;
  employeeId?: string;
  name: string;
  email?: string;
  phone?: string;
  designation?: string;
  department?: string;
  sisterConcern?: string;
  status?: string;
}

interface ExportContactsModalProps {
  isOpen: boolean;
  onClose: () => void;
  simCards?: ExportSimRecord[];
  employees?: ExportEmployeeRecord[];
  selectedSimIds?: string[];
  defaultSource?: "sims" | "employees" | "combined";
  defaultCompany?: string;
}

export default function ExportContactsModal({
  isOpen,
  onClose,
  simCards = [],
  employees = [],
  selectedSimIds = [],
  defaultSource = "combined",
  defaultCompany,
}: ExportContactsModalProps) {
  const { settings, activeSisterConcern } = useSettings();
  const { toast } = useToast();

  const fallbackCompany =
    settings.sisterConcerns?.find((sc) => sc.isDefault)?.name ||
    settings.sisterConcerns?.[0]?.name ||
    settings.companyName ||
    "Mainetti Bangladesh Ltd.";

  const [sourceMode, setSourceMode] = useState<"sims" | "employees" | "combined" | "selected">(
    selectedSimIds.length > 0 ? "selected" : defaultSource
  );
  const [companyFilter, setCompanyFilter] = useState<string>(
    defaultCompany || (activeSisterConcern !== "All" ? activeSisterConcern : "All")
  );
  const [includeInactive, setIncludeInactive] = useState(false);

  const exportEntries: ContactExportEntry[] = useMemo(() => {
    const empById = new Map<string, ExportEmployeeRecord>();
    for (const emp of employees) {
      empById.set(emp.id, emp);
    }

    const activeSelectedSet = new Set(selectedSimIds);

    if (sourceMode === "selected" || sourceMode === "sims") {
      const targetSims = simCards.filter((s) => {
        if (sourceMode === "selected") {
          return activeSelectedSet.has(s.id);
        }
        if (!includeInactive && s.status && s.status !== "Active") return false;
        if (!matchesSisterConcern(s.sisterConcern, companyFilter, fallbackCompany)) return false;
        return Boolean(normalizePhoneNumber(s.mobileNumber));
      });

      return targetSims.map((sim) => {
        const linkedEmp = sim.employeeId ? empById.get(sim.employeeId) : undefined;
        const fullName =
          sim.employeeName?.trim() ||
          linkedEmp?.name?.trim() ||
          `SIM ${sim.mobileNumber}`;
        const phones: ContactExportEntry["phoneNumbers"] = [
          { number: sim.mobileNumber, label: "Work SIM" },
        ];
        if (linkedEmp?.phone && normalizePhoneNumber(linkedEmp.phone)) {
          phones.push({ number: linkedEmp.phone, label: "Mobile" });
        }

        return {
          id: sim.id,
          fullName,
          phoneNumbers: phones,
          email: sim.employeeEmail || linkedEmp?.email || "",
          organization: sim.sisterConcern || linkedEmp?.sisterConcern || fallbackCompany,
          department: sim.department || linkedEmp?.department || "",
          designation: sim.designation || linkedEmp?.designation || "",
          employeeCode: linkedEmp?.employeeId || "",
          operator: sim.operator || "",
          creditLimit: Number(sim.creditLimit) || 0,
          currency: settings.currency || "BDT",
          status: sim.status || "Active",
        };
      });
    }

    if (sourceMode === "employees") {
      return employees
        .filter((emp) => {
          if (!includeInactive && emp.status === "Inactive") return false;
          if (!matchesSisterConcern(emp.sisterConcern, companyFilter, fallbackCompany)) return false;
          const empSims = simCards.filter(
            (s) => s.employeeId === emp.id && (includeInactive || s.status === "Active")
          );
          const hasPhone =
            Boolean(normalizePhoneNumber(emp.phone)) ||
            empSims.some((s) => Boolean(normalizePhoneNumber(s.mobileNumber)));
          return hasPhone;
        })
        .map((emp) => {
          const empSims = simCards.filter(
            (s) => s.employeeId === emp.id && (includeInactive || s.status === "Active")
          );
          const phones: ContactExportEntry["phoneNumbers"] = [
            ...empSims.map((s) => ({
              number: s.mobileNumber,
              label: "Work SIM" as const,
            })),
            ...(emp.phone
              ? [{ number: emp.phone, label: "Mobile" as const }]
              : []),
          ];

          const primarySim = empSims[0];
          return {
            id: emp.id,
            fullName: emp.name,
            phoneNumbers: phones,
            email: emp.email || "",
            organization: emp.sisterConcern || fallbackCompany,
            department: emp.department || "",
            designation: emp.designation || "",
            employeeCode: emp.employeeId || "",
            operator: primarySim?.operator || "",
            creditLimit: primarySim ? Number(primarySim.creditLimit) || 0 : undefined,
            currency: settings.currency || "BDT",
            status: emp.status || "Active",
          };
        });
    }

    // Combined: Merge employees with corporate SIMs + standalone assigned/active SIMs
    const mergedMap = new Map<string, ContactExportEntry>();

    for (const emp of employees) {
      if (!includeInactive && emp.status === "Inactive") continue;
      const comp = emp.sisterConcern || fallbackCompany;
      if (!matchesSisterConcern(emp.sisterConcern, companyFilter, fallbackCompany)) continue;

      const phones: ContactExportEntry["phoneNumbers"] = [];
      const empSims = simCards.filter(
        (s) => s.employeeId === emp.id && (includeInactive || s.status === "Active")
      );
      for (const s of empSims) {
        if (normalizePhoneNumber(s.mobileNumber)) {
          phones.push({ number: s.mobileNumber, label: "Work SIM" });
        }
      }
      if (normalizePhoneNumber(emp.phone)) {
        phones.push({ number: emp.phone!, label: "Mobile" });
      }
      if (phones.length === 0) continue;

      const primarySim = empSims[0];
      mergedMap.set(`emp-${emp.id}`, {
        id: emp.id,
        fullName: emp.name,
        phoneNumbers: phones,
        email: emp.email || "",
        organization: comp,
        department: emp.department || "",
        designation: emp.designation || "",
        employeeCode: emp.employeeId || "",
        operator: primarySim?.operator || "",
        creditLimit: primarySim ? Number(primarySim.creditLimit) || 0 : undefined,
        currency: settings.currency || "BDT",
        status: emp.status || "Active",
      });
    }

    for (const sim of simCards) {
      if (!includeInactive && sim.status && sim.status !== "Active") continue;
      const comp = sim.sisterConcern || fallbackCompany;
      if (!matchesSisterConcern(sim.sisterConcern, companyFilter, fallbackCompany)) continue;
      if (!normalizePhoneNumber(sim.mobileNumber)) continue;
      if (sim.employeeId && mergedMap.has(`emp-${sim.employeeId}`)) continue;

      const linkedEmp = sim.employeeId ? empById.get(sim.employeeId) : undefined;
      if (linkedEmp && !includeInactive && linkedEmp.status === "Inactive") continue;

      mergedMap.set(`sim-${sim.id}`, {
        id: sim.id,
        fullName:
          sim.employeeName?.trim() ||
          linkedEmp?.name?.trim() ||
          `Corporate SIM (${sim.mobileNumber})`,
        phoneNumbers: [{ number: sim.mobileNumber, label: "Work SIM" }],
        email: sim.employeeEmail || linkedEmp?.email || "",
        organization: comp,
        department: sim.department || linkedEmp?.department || "",
        designation: sim.designation || linkedEmp?.designation || "",
        employeeCode: linkedEmp?.employeeId || "",
        operator: sim.operator || "",
        creditLimit: Number(sim.creditLimit) || 0,
        currency: settings.currency || "BDT",
        status: sim.status || "Active",
      });
    }

    return Array.from(mergedMap.values()).sort((a, b) =>
      a.fullName.localeCompare(b.fullName)
    );
  }, [
    sourceMode,
    companyFilter,
    includeInactive,
    simCards,
    employees,
    selectedSimIds,
    fallbackCompany,
    settings.currency,
  ]);

  const handleDownloadVcf = () => {
    const slug =
      companyFilter === "All"
        ? "all-companies"
        : companyFilter.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const count = downloadVCardFile(
      exportEntries,
      `mainetti-contacts-${slug}-${new Date().toISOString().slice(0, 10)}.vcf`
    );
    if (count > 0) {
      toast.success(
        "Contacts exported (.vcf)",
        `${count} contact(s) downloaded for Android & iPhone.`
      );
      onClose();
    }
  };

  const handleDownloadCsv = () => {
    const slug =
      companyFilter === "All"
        ? "all-companies"
        : companyFilter.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const count = downloadGoogleContactsCsv(
      exportEntries,
      `mainetti-google-contacts-${slug}-${new Date().toISOString().slice(0, 10)}.csv`
    );
    if (count > 0) {
      toast.success(
        "Google Contacts CSV exported",
        `${count} contact(s) downloaded.`
      );
      onClose();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Export Contacts (.vcf for Android & iPhone)"
      maxWidth="lg"
    >
      <div className="space-y-5">
        {/* Source Selection */}
        <div className="space-y-2">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
            Select Contact Source
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {selectedSimIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSourceMode("selected")}
                className={cn(
                  "p-3 rounded-xl border text-left transition-all cursor-pointer",
                  sourceMode === "selected"
                    ? "bg-mainetti-50 dark:bg-rose-950/30 border-mainetti-800 ring-1 ring-mainetti-800"
                    : "bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700 hover:border-mainetti-300"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-900 dark:text-white">
                    Selected SIM Rows
                  </span>
                  <span className="text-[11px] font-bold text-mainetti-800 dark:text-rose-300 tabular-nums">
                    {selectedSimIds.length} selected
                  </span>
                </div>
                <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-0.5">
                  Only the SIM numbers checked in the table
                </p>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSourceMode("combined")}
              className={cn(
                "p-3 rounded-xl border text-left transition-all cursor-pointer",
                sourceMode === "combined"
                  ? "bg-mainetti-50 dark:bg-rose-950/30 border-mainetti-800 ring-1 ring-mainetti-800"
                  : "bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700 hover:border-mainetti-300"
              )}
            >
              <div className="flex items-center gap-1.5">
                <Users size={14} className="text-mainetti-800 dark:text-rose-400" />
                <span className="text-xs font-bold text-gray-900 dark:text-white">
                  All Staff + Corporate SIMs
                </span>
              </div>
              <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-0.5">
                Merges official SIMs with employee phone numbers
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSourceMode("sims")}
              className={cn(
                "p-3 rounded-xl border text-left transition-all cursor-pointer",
                sourceMode === "sims"
                  ? "bg-mainetti-50 dark:bg-rose-950/30 border-mainetti-800 ring-1 ring-mainetti-800"
                  : "bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700 hover:border-mainetti-300"
              )}
            >
              <div className="flex items-center gap-1.5">
                <Smartphone size={14} className="text-mainetti-800 dark:text-rose-400" />
                <span className="text-xs font-bold text-gray-900 dark:text-white">
                  Corporate SIMs Only
                </span>
              </div>
              <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-0.5">
                Exports issued corporate SIM numbers &amp; holders
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSourceMode("employees")}
              className={cn(
                "p-3 rounded-xl border text-left transition-all cursor-pointer",
                sourceMode === "employees"
                  ? "bg-mainetti-50 dark:bg-rose-950/30 border-mainetti-800 ring-1 ring-mainetti-800"
                  : "bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700 hover:border-mainetti-300"
              )}
            >
              <div className="flex items-center gap-1.5">
                <Phone size={14} className="text-mainetti-800 dark:text-rose-400" />
                <span className="text-xs font-bold text-gray-900 dark:text-white">
                  Employee Directory Only
                </span>
              </div>
              <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-0.5">
                Staff with saved phone numbers or assigned SIMs
              </p>
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        {sourceMode !== "selected" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-gray-50 dark:bg-slate-800/60 p-3.5 rounded-2xl border border-gray-100 dark:border-slate-800">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-1 flex items-center gap-1">
                <Building2 size={12} /> Sister Concern
              </label>
              <select
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-gray-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-mainetti-800"
              >
                <option value="All">All Sister Concerns</option>
                {(settings.sisterConcerns || []).map((sc) => (
                  <option key={sc.id} value={sc.name}>
                    {sc.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeInactive}
                  onChange={(e) => setIncludeInactive(e.target.checked)}
                  className="rounded border-gray-300 text-mainetti-800 focus:ring-mainetti-800"
                />
                <span>Include Inactive / Returned records</span>
              </label>
            </div>
          </div>
        )}

        {/* Live Contact Preview */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-800 dark:text-slate-100 flex items-center gap-1.5">
              {exportEntries.length > 0 ? (
                <CheckCircle2 size={15} className="text-emerald-600" />
              ) : (
                <AlertCircle size={15} className="text-amber-600" />
              )}
              <span className="tabular-nums">
                {exportEntries.length} contact{exportEntries.length === 1 ? "" : "s"} ready for export
              </span>
            </span>
            <span className="text-[11px] font-mono text-gray-400">vCard 3.0 (.vcf)</span>
          </div>

          {exportEntries.length === 0 ? (
            <div className="p-5 rounded-2xl border border-dashed border-gray-200 dark:border-slate-700 text-center text-xs text-gray-500 dark:text-slate-400">
              No contacts with valid mobile/phone numbers match your current filter. Add a SIM number or employee phone first.
            </div>
          ) : (
            <div className="max-h-44 overflow-y-auto divide-y divide-gray-100 dark:divide-slate-800 border border-gray-100 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900">
              {exportEntries.slice(0, 20).map((c) => (
                <div key={c.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-gray-900 dark:text-white truncate">
                      {c.fullName}
                    </p>
                    <p className="text-[11px] text-gray-500 dark:text-slate-400 truncate">
                      {[c.designation, c.department, c.organization].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    {c.phoneNumbers.map((p, idx) => (
                      <p key={idx} className="font-mono font-semibold text-mainetti-800 dark:text-rose-300 text-[11px] tabular-nums">
                        {p.number}
                      </p>
                    ))}
                  </div>
                </div>
              ))}
              {exportEntries.length > 20 && (
                <div className="px-3.5 py-2 text-center text-[11px] font-semibold text-gray-400">
                  + {exportEntries.length - 20} more contact(s) included in download
                </div>
              )}
            </div>
          )}
        </div>

        {/* Cross-platform Import Tip */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-300 space-y-1">
          <p className="font-bold flex items-center gap-1.5 text-slate-900 dark:text-white">
            <Info size={13} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
            <span>How to import on Android &amp; iPhone</span>
          </p>
          <p>
            <strong>Android:</strong> Open <em>Contacts</em> → <em>Fix &amp; manage</em> → <em>Import from file</em> → select the downloaded <code>.vcf</code> file.
          </p>
          <p>
            <strong>iPhone (iOS):</strong> Open the <code>.vcf</code> file from Safari, Files, AirDrop, or Mail → tap <em>Add All Contacts</em>.
          </p>
        </div>

        {/* Download Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-gray-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 text-xs font-bold text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={exportEntries.length === 0}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <FileSpreadsheet size={14} />
            <span>Google Contacts CSV</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadVcf}
            disabled={exportEntries.length === 0}
            className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 text-white text-xs font-bold shadow-md shadow-mainetti-950/20 disabled:opacity-50 cursor-pointer"
          >
            <Download size={14} />
            <span>Download .vcf ({exportEntries.length})</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
