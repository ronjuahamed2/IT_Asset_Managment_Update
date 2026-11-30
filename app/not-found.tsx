"use client";

import Link from "next/link";
import { AlertCircle, ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-[500px] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-3xl p-8 shadow-xl border border-gray-100 text-center space-y-5">
        <div className="w-16 h-16 bg-mainetti-50 text-mainetti-800 rounded-2xl flex items-center justify-center mx-auto">
          <AlertCircle size={32} />
        </div>
        <div className="space-y-1">
          <h2 className="text-2xl font-black text-gray-900 tracking-tight">Page Not Found</h2>
          <p className="text-sm text-gray-500">
            The page or resource you are looking for does not exist.
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-6 py-3 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-mainetti-950/20"
        >
          <ArrowLeft size={16} /> Return to Dashboard
        </Link>
      </div>
    </div>
  );
}
