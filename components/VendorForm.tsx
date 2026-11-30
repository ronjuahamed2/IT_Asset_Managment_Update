"use client";

import { useState, useMemo } from "react";
import { Building2, User, Mail, Phone, Globe, MapPin, Loader2, AlertCircle, Check, FileText, Receipt, ShieldCheck } from "lucide-react";
import { collection, addDoc, updateDoc, doc, serverTimestamp } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";

interface VendorFormProps {
  initialData?: any;
  onSuccess: () => void;
  onCancel: () => void;
}

export default function VendorForm({ initialData, onSuccess, onCancel }: VendorFormProps) {
  const [formData, setFormData] = useState({
    name: initialData?.name || "",
    contactName: initialData?.contactName || "",
    email: initialData?.email || "",
    phone: initialData?.phone || "",
    website: initialData?.website || "",
    tinNumber: initialData?.tinNumber || "",
    binNumber: initialData?.binNumber || "",
    tradeLicense: initialData?.tradeLicense || "",
    address: initialData?.address || "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const monogram = useMemo(() => {
    const parts = formData.name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "VN";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }, [formData.name]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setError("Vendor Name is required.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const vendorData = {
        name: formData.name.trim(),
        contactName: formData.contactName.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        website: formData.website.trim(),
        tinNumber: formData.tinNumber.trim(),
        binNumber: formData.binNumber.trim(),
        tradeLicense: formData.tradeLicense.trim(),
        address: formData.address.trim(),
        updatedAt: serverTimestamp(),
      };

      if (initialData?.id) {
        await updateDoc(doc(db, "vendors", initialData.id), vendorData);
      } else {
        await addDoc(collection(db, "vendors"), {
          ...vendorData,
          createdAt: serverTimestamp(),
        });
      }
      onSuccess();
    } catch (err: any) {
      try {
        handleFirestoreError(
          err,
          initialData?.id ? OperationType.UPDATE : OperationType.CREATE,
          initialData?.id ? `vendors/${initialData.id}` : "vendors"
        );
      } catch {}
      setError(err?.message || "Failed to save vendor record.");
    } finally {
      setLoading(false);
    }
  };

  const inputBase =
    "w-full h-10 pl-10 pr-3.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-mainetti-800 focus:ring-2 focus:ring-mainetti-800/15 outline-none transition-all";

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Live Vendor Identity Strip */}
      <div className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-mainetti-800 text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-xs">
            {monogram}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {formData.name.trim() || "New Approved Supplier"}
            </p>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              <span>{formData.contactName.trim() || "Primary Account Rep"}</span>
              {formData.email.trim() && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{formData.email.trim()}</span>
                </>
              )}
            </div>
          </div>
        </div>
        {formData.phone.trim() && (
          <p className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300 shrink-0 tabular-nums">
            {formData.phone.trim()}
          </p>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 rounded-xl text-xs font-semibold border border-red-200 dark:border-red-800 flex items-center gap-2.5">
          <AlertCircle size={16} className="text-red-600 dark:text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="md:col-span-2 space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Vendor / Supplier Name *
          </label>
          <div className="relative">
            <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className={inputBase}
              placeholder="e.g. Dell Technologies / Star Tech Engineering"
              required
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Contact Person
          </label>
          <div className="relative">
            <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              value={formData.contactName}
              onChange={(e) => setFormData({ ...formData, contactName: e.target.value })}
              className={inputBase}
              placeholder="e.g. Tariqul Islam"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Email Address
          </label>
          <div className="relative">
            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="email"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              className={inputBase}
              placeholder="sales@vendor.com"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Phone Number
          </label>
          <div className="relative">
            <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              className={`${inputBase} tabular-nums`}
              placeholder="+880 1700-000000"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Website
          </label>
          <div className="relative">
            <Globe className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="url"
              value={formData.website}
              onChange={(e) => setFormData({ ...formData, website: e.target.value })}
              className={inputBase}
              placeholder="https://vendor.com"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            TIN Number
          </label>
          <div className="relative">
            <FileText className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              value={formData.tinNumber}
              onChange={(e) => setFormData({ ...formData, tinNumber: e.target.value })}
              className={`${inputBase} font-mono`}
              placeholder="e.g. 123456789012"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            BIN Number
          </label>
          <div className="relative">
            <Receipt className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              value={formData.binNumber}
              onChange={(e) => setFormData({ ...formData, binNumber: e.target.value })}
              className={`${inputBase} font-mono`}
              placeholder="e.g. 000123456-0101"
            />
          </div>
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Trade License Number
          </label>
          <div className="relative">
            <ShieldCheck className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              value={formData.tradeLicense}
              onChange={(e) => setFormData({ ...formData, tradeLicense: e.target.value })}
              className={`${inputBase} font-mono`}
              placeholder="e.g. TRAD/DNCC/123456/2026"
            />
          </div>
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Office / Billing Address
          </label>
          <div className="relative">
            <MapPin className="absolute left-3.5 top-3 text-slate-400" size={16} />
            <textarea
              rows={2}
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-mainetti-800 focus:ring-2 focus:ring-mainetti-800/15 outline-none transition-all resize-none"
              placeholder="Street address, area, city..."
            />
          </div>
        </div>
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
          <span>{loading ? "Saving..." : initialData ? "Update Vendor" : "Add Vendor"}</span>
        </button>
      </div>
    </form>
  );
}
