"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

type ToastVariant = "success" | "error" | "info";

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastContextType {
  toast: {
    success: (title: string, description?: string) => void;
    error: (title: string, description?: string) => void;
    info: (title: string, description?: string) => void;
  };
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const pushToast = useCallback((variant: ToastVariant, title: string, description?: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setItems((prev) => [...prev.slice(-3), { id, variant, title, description }]);
    setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  const dismiss = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const toastApi = {
    success: (title: string, description?: string) => pushToast("success", title, description),
    error: (title: string, description?: string) => pushToast("error", title, description),
    info: (title: string, description?: string) => pushToast("info", title, description),
  };

  return (
    <ToastContext.Provider value={{ toast: toastApi }}>
      {children}
      {items.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
        >
          {items.map((item) => (
            <div
              key={item.id}
              className={cn(
                "pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-lg transition-all duration-200 animate-in fade-in slide-in-from-bottom-2",
                "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100",
                item.variant === "success" && "border-emerald-200 dark:border-emerald-800/70",
                item.variant === "error" && "border-rose-200 dark:border-rose-800/70",
                item.variant === "info" && "border-slate-200 dark:border-slate-700"
              )}
            >
              <div className="mt-0.5 shrink-0">
                {item.variant === "success" && <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" />}
                {item.variant === "error" && <AlertTriangle size={16} className="text-rose-600 dark:text-rose-400" />}
                {item.variant === "info" && <Info size={16} className="text-mainetti-700 dark:text-rose-400" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                  {item.title}
                </p>
                {item.description && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {item.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md cursor-pointer shrink-0"
                aria-label="Dismiss notification"
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}
