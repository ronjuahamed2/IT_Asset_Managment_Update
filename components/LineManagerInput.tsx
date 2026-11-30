"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { UserCheck, Plus, X, ChevronDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface LineManagerCandidate {
  id: string;
  name: string;
  designation?: string;
  department?: string;
  employeeId?: string;
  status?: string;
}

interface LineManagerInputProps {
  value: string;
  managerId?: string | null;
  employees: LineManagerCandidate[];
  excludeEmployeeId?: string;
  onChange: (name: string, id: string | null) => void;
  placeholder?: string;
  disabled?: boolean;
}

export default function LineManagerInput({
  value,
  managerId,
  employees,
  excludeEmployeeId,
  onChange,
  placeholder = "Search staff or type any manager name...",
  disabled = false,
}: LineManagerInputProps) {
  const [open, setOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const candidates = useMemo(() => {
    return employees.filter((e) => e.id !== excludeEmployeeId && Boolean(e.name?.trim()));
  }, [employees, excludeEmployeeId]);

  const trimmedQuery = value.trim();
  const queryLower = trimmedQuery.toLowerCase();

  const filteredCandidates = useMemo(() => {
    const list = !queryLower
      ? candidates
      : candidates.filter((emp) => {
          const name = (emp.name || "").toLowerCase();
          const desig = (emp.designation || "").toLowerCase();
          const dept = (emp.department || "").toLowerCase();
          const code = (emp.employeeId || "").toLowerCase();
          return (
            name.includes(queryLower) ||
            desig.includes(queryLower) ||
            dept.includes(queryLower) ||
            code.includes(queryLower)
          );
        });

    return [...list]
      .sort((a, b) => {
        const aStarts = queryLower && a.name.toLowerCase().startsWith(queryLower) ? 0 : 1;
        const bStarts = queryLower && b.name.toLowerCase().startsWith(queryLower) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        const aInactive = a.status === "Inactive" ? 1 : 0;
        const bInactive = b.status === "Inactive" ? 1 : 0;
        if (aInactive !== bInactive) return aInactive - bInactive;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 12);
  }, [candidates, queryLower]);

  const exactMatch = useMemo(() => {
    if (!queryLower) return undefined;
    return candidates.find((c) => c.name.trim().toLowerCase() === queryLower);
  }, [candidates, queryLower]);

  const showCustomAddOption = Boolean(trimmedQuery && !exactMatch);
  const totalSelectable = filteredCandidates.length + (showCustomAddOption ? 1 : 0);

  const handleSelectCandidate = (emp: LineManagerCandidate) => {
    onChange(emp.name, emp.id);
    setOpen(false);
  };

  const handleCommitCustom = () => {
    if (!trimmedQuery) return;
    onChange(trimmedQuery, null);
    setOpen(false);
  };

  const handleInputChange = (nextText: string) => {
    const nextLower = nextText.trim().toLowerCase();
    const matched = nextLower
      ? candidates.find((c) => c.name.trim().toLowerCase() === nextLower)
      : undefined;
    onChange(nextText, matched ? matched.id : null);
    setHighlightIndex(0);
    setOpen(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (totalSelectable > 0) {
        setHighlightIndex((prev) => (prev + 1) % totalSelectable);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (totalSelectable > 0) {
        setHighlightIndex((prev) => (prev - 1 + totalSelectable) % totalSelectable);
      }
    } else if (e.key === "Enter") {
      if (totalSelectable > 0) {
        e.preventDefault();
        if (highlightIndex < filteredCandidates.length) {
          handleSelectCandidate(filteredCandidates[highlightIndex]);
        } else if (showCustomAddOption) {
          handleCommitCustom();
        }
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const isLinkedStaff = Boolean(managerId) || Boolean(exactMatch);

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <UserCheck
          className={cn(
            "absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors",
            isLinkedStaff ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"
          )}
          size={16}
        />
        <input
          type="text"
          name="lineManagerName"
          value={value}
          disabled={disabled}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full h-10 pl-10 pr-16 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-mainetti-800 focus:ring-2 focus:ring-mainetti-800/15 outline-none transition-all"
        />

        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {value && !disabled && (
            <button
              type="button"
              onClick={() => {
                onChange("", null);
                setOpen(true);
              }}
              title="Clear line manager"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setOpen((prev) => !prev)}
            aria-label="Toggle line manager suggestions"
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md cursor-pointer"
          >
            <ChevronDown size={14} className={cn("transition-transform", open && "rotate-180")} />
          </button>
        </div>
      </div>

      {trimmedQuery && (
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <span
            className={cn(
              "w-1.5 h-1.5 rounded-full shrink-0",
              isLinkedStaff ? "bg-emerald-500" : "bg-sky-500"
            )}
          />
          <span>
            {isLinkedStaff
              ? "Linked to staff directory"
              : "Custom reporting manager name (will be saved directly)"}
          </span>
        </p>
      )}

      {open && !disabled && (
        <div className="absolute z-40 left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden max-h-60 overflow-y-auto">
          {filteredCandidates.length > 0 && (
            <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {trimmedQuery ? "Matching Staff" : "Suggested Line Managers"}
            </div>
          )}

          {filteredCandidates.map((emp, idx) => {
            const isSelected = managerId === emp.id || emp.name.trim().toLowerCase() === queryLower;
            const isHighlighted = idx === highlightIndex;
            return (
              <button
                key={emp.id}
                type="button"
                onMouseEnter={() => setHighlightIndex(idx)}
                onClick={() => handleSelectCandidate(emp)}
                className={cn(
                  "w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer border-b border-slate-50 dark:border-slate-800/60 last:border-b-0",
                  isHighlighted
                    ? "bg-mainetti-50/90 dark:bg-slate-800"
                    : "hover:bg-slate-50 dark:hover:bg-slate-800/60"
                )}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {emp.name}
                    </span>
                    {emp.employeeId && (
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {emp.employeeId}
                      </span>
                    )}
                    {emp.status === "Inactive" && (
                      <span className="text-[10px] text-rose-600 dark:text-rose-400 font-medium">
                        (Inactive)
                      </span>
                    )}
                  </div>
                  {(emp.designation || emp.department) && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {[emp.designation, emp.department].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>
                {isSelected && <Check size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />}
              </button>
            );
          })}

          {showCustomAddOption && (
            <button
              type="button"
              onMouseEnter={() => setHighlightIndex(filteredCandidates.length)}
              onClick={handleCommitCustom}
              className={cn(
                "w-full px-3 py-2.5 text-left flex items-center gap-2 border-t border-slate-100 dark:border-slate-800 transition-colors cursor-pointer",
                highlightIndex === filteredCandidates.length
                  ? "bg-mainetti-50 dark:bg-rose-950/30 text-mainetti-800 dark:text-rose-300"
                  : "bg-slate-50/70 dark:bg-slate-800/40 text-mainetti-800 dark:text-rose-300 hover:bg-mainetti-50 dark:hover:bg-slate-800"
              )}
            >
              <Plus size={14} className="shrink-0" />
              <span className="text-xs font-semibold truncate">
                Add &amp; use &quot;{trimmedQuery}&quot; as Line Manager
              </span>
            </button>
          )}

          {filteredCandidates.length === 0 && !showCustomAddOption && (
            <div className="px-3 py-4 text-center text-xs text-slate-400">
              Start typing a colleague&apos;s name or enter any custom manager name
            </div>
          )}
        </div>
      )}
    </div>
  );
}
