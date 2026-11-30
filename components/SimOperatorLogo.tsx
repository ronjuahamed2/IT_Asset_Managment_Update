"use client";

import { cn } from "@/lib/utils";

export type BdSimOperator =
  | "Grameenphone"
  | "Robi"
  | "Banglalink"
  | "Airtel"
  | "Teletalk";

interface OperatorVisualMeta {
  name: BdSimOperator;
  emblemBg: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  ringColor: string;
}

const OPERATOR_META: Record<BdSimOperator, OperatorVisualMeta> = {
  Grameenphone: {
    name: "Grameenphone",
    emblemBg: "bg-white border border-sky-200 text-[#00A3E0] shadow-sky-500/20",
    badgeBg: "bg-[#0078CF]/10 dark:bg-[#00A3E0]/15",
    badgeText: "text-[#005FA3] dark:text-[#56C8FF]",
    badgeBorder: "border-[#0078CF]/25 dark:border-[#00A3E0]/30",
    ringColor: "ring-[#0078CF]",
  },
  Robi: {
    name: "Robi",
    emblemBg: "bg-white border border-red-200 text-[#E31837] shadow-red-500/20",
    badgeBg: "bg-[#E31837]/10 dark:bg-[#F01E3C]/15",
    badgeText: "text-[#B80F2A] dark:text-[#FF6B81]",
    badgeBorder: "border-[#E31837]/25 dark:border-[#F01E3C]/30",
    ringColor: "ring-[#E31837]",
  },
  Banglalink: {
    name: "Banglalink",
    emblemBg: "bg-gradient-to-br from-[#FF7A00] to-[#C94600] text-white shadow-[#FF7A00]/30",
    badgeBg: "bg-[#FF7A00]/10 dark:bg-[#FF8500]/15",
    badgeText: "text-[#C2410C] dark:text-[#FFB067]",
    badgeBorder: "border-[#FF7A00]/30 dark:border-[#FF8500]/30",
    ringColor: "ring-[#FF7A00]",
  },
  Airtel: {
    name: "Airtel",
    emblemBg: "bg-gradient-to-br from-[#ED1C24] to-[#9E0B12] text-white shadow-[#ED1C24]/30",
    badgeBg: "bg-[#ED1C24]/10 dark:bg-[#ED1C24]/15",
    badgeText: "text-[#B70911] dark:text-[#FF787D]",
    badgeBorder: "border-[#ED1C24]/25 dark:border-[#ED1C24]/30",
    ringColor: "ring-[#ED1C24]",
  },
  Teletalk: {
    name: "Teletalk",
    emblemBg: "bg-gradient-to-br from-[#00A859] to-[#005C2E] text-white shadow-[#00A859]/30",
    badgeBg: "bg-[#008B47]/10 dark:bg-[#00A859]/15",
    badgeText: "text-[#006B37] dark:text-[#5EE09E]",
    badgeBorder: "border-[#008B47]/25 dark:border-[#00A859]/30",
    ringColor: "ring-[#008B47]",
  },
};

export function normalizeOperatorName(raw?: string | null): BdSimOperator {
  const clean = (raw || "").trim().toLowerCase();
  if (clean.includes("robi") || clean === "018") return "Robi";
  if (clean.includes("banglalink") || clean === "bl" || clean === "019" || clean === "014")
    return "Banglalink";
  if (clean.includes("airtel") || clean === "016") return "Airtel";
  if (clean.includes("teletalk") || clean === "tt" || clean === "015") return "Teletalk";
  return "Grameenphone";
}

export function getOperatorMeta(raw?: string | null): OperatorVisualMeta {
  return OPERATOR_META[normalizeOperatorName(raw)];
}

function OperatorLogoImage({ name }: { name: BdSimOperator }) {
  if (name === "Grameenphone") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/assets/aistudio/image_d335302d.png"
        alt="Grameenphone Logo"
        className="w-full h-full object-contain p-0.5"
      />
    );
  }
  if (name === "Robi") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/assets/aistudio/image_11c4cb89.png"
        alt="Robi Logo"
        className="w-full h-full object-contain p-0.5 filter drop-shadow-xs"
      />
    );
  }
  if (name === "Banglalink") {
    return <span className="font-black uppercase tracking-tight text-[0.75em] text-white">BL</span>;
  }
  if (name === "Airtel") {
    return <span className="font-extrabold lowercase italic tracking-tighter text-[0.68em] text-white">airtel</span>;
  }
  if (name === "Teletalk") {
    return <span className="font-black uppercase tracking-tight text-[0.75em] text-white">TT</span>;
  }
  return <span className="font-bold text-[8px] text-white">SIM</span>;
}

interface SimOperatorLogoProps {
  operator?: string | null;
  variant?: "badge" | "icon" | "card";
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

export default function SimOperatorLogo({
  operator,
  variant = "badge",
  size = "sm",
  className,
}: SimOperatorLogoProps) {
  const meta = getOperatorMeta(operator);
  const operatorName = normalizeOperatorName(operator);

  if (variant === "icon") {
    const dim =
      size === "xs"
        ? "w-4 h-4 rounded-[5px]"
        : size === "sm"
        ? "w-5 h-5 rounded-md"
        : size === "lg"
        ? "w-9 h-9 rounded-xl"
        : "w-7 h-7 rounded-lg";

    return (
      <span
        title={meta.name}
        aria-label={meta.name}
        className={cn(
          "inline-flex items-center justify-center shrink-0 shadow-2xs select-none leading-none overflow-hidden",
          meta.emblemBg,
          dim,
          className
        )}
      >
        <OperatorLogoImage name={operatorName} />
      </span>
    );
  }

  if (variant === "card") {
    return (
      <div
        title={meta.name}
        className={cn(
          "w-11 h-11 rounded-2xl flex flex-col items-center justify-center shrink-0 shadow-sm select-none leading-none overflow-hidden p-1",
          meta.emblemBg,
          className
        )}
      >
        <div className="w-6 h-6 flex items-center justify-center">
          <OperatorLogoImage name={operatorName} />
        </div>
        <span className="text-[7px] font-bold uppercase tracking-widest text-slate-700 dark:text-slate-200 mt-0.5">
          SIM
        </span>
      </div>
    );
  }

  // Default: "badge" (branded emblem + operator company name)
  const emblemSize =
    size === "xs"
      ? "w-4 h-4 rounded-[4px]"
      : size === "md"
      ? "w-6 h-6 rounded-md"
      : size === "lg"
      ? "w-7 h-7 rounded-lg"
      : "w-5 h-5 rounded-[5px]";

  const textSize =
    size === "xs"
      ? "text-[10px]"
      : size === "md"
      ? "text-xs"
      : size === "lg"
      ? "text-xs"
      : "text-[11px]";

  const pad =
    size === "xs"
      ? "pl-1 pr-1.5 py-0.5 gap-1"
      : size === "md"
      ? "pl-1.5 pr-2.5 py-1 gap-2"
      : "pl-1 pr-2 py-0.5 gap-1.5";

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-lg border font-bold whitespace-nowrap shrink-0",
        meta.badgeBg,
        meta.badgeText,
        meta.badgeBorder,
        pad,
        className
      )}
    >
      <span
        className={cn(
          "inline-flex items-center justify-center shrink-0 shadow-2xs select-none leading-none overflow-hidden",
          meta.emblemBg,
          emblemSize
        )}
      >
        <OperatorLogoImage name={operatorName} />
      </span>
      <span className={cn("leading-none", textSize)}>{meta.name}</span>
    </span>
  );
}
