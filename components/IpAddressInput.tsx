"use client";

import { useRef, useState } from "react";
import { X } from "lucide-react";

interface IpAddressInputProps {
  value: string;
  onChange: (value: string) => void;
  name?: string;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

function parseOctets(ip: string): [string, string, string, string] {
  if (!ip) return ["", "", "", ""];
  const rawParts = ip.split(".");
  const out: [string, string, string, string] = ["", "", "", ""];
  for (let i = 0; i < 4; i++) {
    const digits = (rawParts[i] || "").replace(/\D/g, "").slice(0, 3);
    if (digits) {
      const num = Math.min(255, Number(digits));
      out[i] = digits.length > 1 && digits.startsWith("0") ? digits : String(num);
    }
  }
  return out;
}

function joinOctets(octets: [string, string, string, string]): string {
  if (octets.every((o) => o === "")) return "";
  // Trim trailing empty octets so partially typed values don't leave dangling dots on blur/save,
  // while preserving intermediate dots when user explicitly moved ahead
  let lastFilled = -1;
  for (let i = 3; i >= 0; i--) {
    if (octets[i] !== "") {
      lastFilled = i;
      break;
    }
  }
  if (lastFilled === -1) return "";
  return octets.slice(0, lastFilled + 1).join(".");
}

export default function IpAddressInput({
  value,
  onChange,
  name,
  id,
  placeholder = "192.168.10.2",
  disabled = false,
  className = "",
}: IpAddressInputProps) {
  const [focusedIdx, setFocusedIdx] = useState<number | null>(null);
  const inputRefs = [
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
  ];

  const octets = parseOctets(value);
  const placeholderParts = placeholder.split(".");
  const hasAnyValue = octets.some((o) => o.length > 0);
  const isComplete = octets.every((o) => o.length > 0);

  const emitOctets = (next: [string, string, string, string]) => {
    onChange(joinOctets(next));
  };

  const focusOctet = (idx: number, selectAll = false) => {
    const target = inputRefs[idx]?.current;
    if (!target) return;
    target.focus();
    if (selectAll) {
      requestAnimationFrame(() => target.select());
    }
  };

  const handleOctetChange = (idx: number, raw: string) => {
    // If user typed a dot inside the field, advance to the next octet
    if (raw.includes(".")) {
      const beforeDot = raw.split(".")[0].replace(/\D/g, "").slice(0, 3);
      const afterDot = raw.split(".").slice(1).join(".").replace(/[^\d.]/g, "");
      const next: [string, string, string, string] = [...octets] as [string, string, string, string];
      if (beforeDot) {
        next[idx] = String(Math.min(255, Number(beforeDot)));
      }
      if (idx < 3 && afterDot) {
        const restParts = afterDot.split(".");
        for (let offset = 0; offset < restParts.length && idx + 1 + offset < 4; offset++) {
          const d = restParts[offset].replace(/\D/g, "").slice(0, 3);
          if (d) next[idx + 1 + offset] = String(Math.min(255, Number(d)));
        }
      }
      emitOctets(next);
      if (idx < 3) focusOctet(idx + 1);
      return;
    }

    const digitsOnly = raw.replace(/\D/g, "");

    // Handle typing past 3 digits smoothly by overflowing into next octet
    if (digitsOnly.length > 3) {
      const currentPart = String(Math.min(255, Number(digitsOnly.slice(0, 3))));
      const overflow = digitsOnly.slice(3, 6);
      const next: [string, string, string, string] = [...octets] as [string, string, string, string];
      next[idx] = currentPart;
      if (idx < 3 && overflow) {
        next[idx + 1] = String(Math.min(255, Number(overflow)));
      }
      emitOctets(next);
      if (idx < 3) focusOctet(idx + 1);
      return;
    }

    const next: [string, string, string, string] = [...octets] as [string, string, string, string];

    if (digitsOnly === "") {
      next[idx] = "";
      emitOctets(next);
      return;
    }

    const numericVal = Number(digitsOnly);
    const clamped = numericVal > 255 ? "255" : digitsOnly;
    next[idx] = clamped;
    emitOctets(next);

    // Auto-jump to next octet (auto-dot) once 3 digits are entered
    if (clamped.length === 3 && idx < 3) {
      focusOctet(idx + 1);
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const key = e.key;

    // Dot or Space advances to next octet if current has at least 1 digit
    if (key === "." || key === " " || key === "Decimal") {
      e.preventDefault();
      if (idx < 3 && octets[idx].length > 0) {
        focusOctet(idx + 1, true);
      }
      return;
    }

    // Backspace on empty field moves back to previous octet
    if (key === "Backspace" && input.selectionStart === 0 && input.selectionEnd === 0 && idx > 0) {
      e.preventDefault();
      const prev = inputRefs[idx - 1]?.current;
      if (prev) {
        prev.focus();
        const len = prev.value.length;
        prev.setSelectionRange(len, len);
      }
      return;
    }

    // Left arrow at start moves to previous octet
    if (key === "ArrowLeft" && input.selectionStart === 0 && input.selectionEnd === 0 && idx > 0) {
      e.preventDefault();
      const prev = inputRefs[idx - 1]?.current;
      if (prev) {
        prev.focus();
        const len = prev.value.length;
        prev.setSelectionRange(len, len);
      }
      return;
    }

    // Right arrow at end moves to next octet
    if (
      key === "ArrowRight" &&
      input.selectionStart === input.value.length &&
      input.selectionEnd === input.value.length &&
      idx < 3
    ) {
      e.preventDefault();
      const nextEl = inputRefs[idx + 1]?.current;
      if (nextEl) {
        nextEl.focus();
        nextEl.setSelectionRange(0, 0);
      }
      return;
    }

    // Block non-digit characters (except navigation/shortcut keys)
    const allowedControlKeys = [
      "Backspace",
      "Delete",
      "Tab",
      "ArrowLeft",
      "ArrowRight",
      "Home",
      "End",
      "Enter",
    ];
    if (e.ctrlKey || e.metaKey || e.altKey || allowedControlKeys.includes(key)) {
      return;
    }
    if (!/^\d$/.test(key)) {
      e.preventDefault();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").trim();
    if (!pasted) return;

    // Extract IPv4 address from pasted text (supports CIDR like 192.168.10.2/24)
    const ipMatch = pasted.match(/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})/);
    if (ipMatch) {
      e.preventDefault();
      const next: [string, string, string, string] = [
        String(Math.min(255, Number(ipMatch[1]))),
        String(Math.min(255, Number(ipMatch[2]))),
        String(Math.min(255, Number(ipMatch[3]))),
        String(Math.min(255, Number(ipMatch[4]))),
      ];
      emitOctets(next);
      focusOctet(3);
      return;
    }

    // Partial dotted paste (e.g. "192.168")
    if (pasted.includes(".")) {
      e.preventDefault();
      const parts = pasted.split(".");
      const next: [string, string, string, string] = ["", "", "", ""];
      for (let i = 0; i < Math.min(4, parts.length); i++) {
        const d = parts[i].replace(/\D/g, "").slice(0, 3);
        if (d) next[i] = String(Math.min(255, Number(d)));
      }
      emitOctets(next);
      const focusTarget = Math.min(3, parts.length - 1);
      focusOctet(focusTarget);
    }
  };

  return (
    <div
      className={`group flex items-center h-10 px-2.5 bg-slate-50 dark:bg-slate-800/70 border rounded-xl transition-all ${
        focusedIdx !== null
          ? "bg-white dark:bg-slate-900 border-mainetti-800 ring-2 ring-mainetti-800/15"
          : "border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600"
      } ${disabled ? "opacity-60 pointer-events-none" : ""} ${className}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const firstEmpty = octets.findIndex((o) => o === "");
          focusOctet(firstEmpty === -1 ? 3 : firstEmpty);
        }
      }}
    >
      {/* Hidden input keeps native FormData compatibility if a parent reads formData.get(name) */}
      {name && <input type="hidden" name={name} value={value} />}

      <div className="flex items-center flex-1 min-w-0">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="flex items-center flex-1 min-w-0">
            <input
              ref={inputRefs[idx]}
              id={idx === 0 ? id : undefined}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              disabled={disabled}
              aria-label={`IP address octet ${idx + 1}`}
              value={octets[idx]}
              placeholder={placeholderParts[idx] || "0"}
              onFocus={() => setFocusedIdx(idx)}
              onBlur={() => {
                setFocusedIdx((prev) => (prev === idx ? null : prev));
                if (octets[idx].length > 1 && octets[idx].startsWith("0")) {
                  const next: [string, string, string, string] = [...octets] as [string, string, string, string];
                  next[idx] = String(Math.min(255, Number(octets[idx])));
                  emitOctets(next);
                }
              }}
              onChange={(e) => handleOctetChange(idx, e.target.value)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              onPaste={handlePaste}
              className="w-full min-w-0 text-center bg-transparent text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-300 dark:placeholder:text-slate-600 outline-none py-1"
            />
            {idx < 3 && (
              <span
                aria-hidden="true"
                className={`font-mono font-bold text-sm select-none px-0.5 transition-colors ${
                  octets[idx]
                    ? "text-slate-700 dark:text-slate-300"
                    : "text-slate-300 dark:text-slate-600"
                }`}
              >
                .
              </span>
            )}
          </div>
        ))}
      </div>

      {hasAnyValue && !disabled && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChange("");
            focusOctet(0);
          }}
          title="Clear IP Address"
          aria-label="Clear IP Address"
          className="ml-1 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors cursor-pointer shrink-0"
        >
          <X size={13} />
        </button>
      )}
      {!hasAnyValue && isComplete === false && <span className="w-1 shrink-0" />}
    </div>
  );
}
