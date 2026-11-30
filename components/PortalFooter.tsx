"use client";

import { useRouter } from "next/navigation";
import { Headphones } from "lucide-react";
import BrandLogo from "@/components/BrandLogo";
import { useSettings } from "@/context/SettingsContext";
import { formatPortalSubtitle } from "@/lib/utils";

export default function PortalFooter() {
  const router = useRouter();
  const { settings } = useSettings();

  return (
    <footer className="mt-8 print:hidden rounded-2xl bg-[#0B2239] border border-white/10 text-slate-300 px-5 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs shadow-sm">
      <div className="flex items-center gap-2.5 flex-wrap justify-center sm:justify-start">
        <BrandLogo size={22} tone="white" className="w-5 h-5 shrink-0" />
        <span className="font-bold text-white">
          Mainetti Bangladesh
        </span>
        <span className="text-slate-600" aria-hidden="true">
          |
        </span>
        <span>
          {formatPortalSubtitle(settings.portalSubtitle) || "ITSM Portal"}
        </span>
        <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
          |
        </span>
        <span className="hidden sm:inline text-slate-400">
          IT Asset &amp; Service Operations
        </span>
      </div>

      <div className="flex items-center gap-4 text-slate-300 shrink-0">
        <button
          type="button"
          onClick={() => router.push("/tickets")}
          className="inline-flex items-center gap-1.5 hover:text-white transition-colors font-semibold cursor-pointer whitespace-nowrap"
        >
          <Headphones size={14} className="text-rose-400" />
          <span>IT Helpdesk</span>
        </button>
      </div>
    </footer>
  );
}
