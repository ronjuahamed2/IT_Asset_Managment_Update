"use client";

import { useState, useEffect } from "react";
import { 
  Building2, 
  Plus, 
  Search, 
  Mail, 
  Phone, 
  Globe, 
  MapPin, 
  Edit, 
  Trash2, 
  Package, 
  User,
  AlertTriangle,
  Loader2,
  ExternalLink
} from "lucide-react";
import Card from "@/components/Card";
import Modal from "@/components/Modal";
import VendorForm from "@/components/VendorForm";
import TablePagination, { usePagination } from "@/components/TablePagination";
import { useAuth } from "@/context/AuthContext";
import { collection, onSnapshot, query, orderBy, deleteDoc, doc } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";

interface Vendor {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  tinNumber?: string | null;
  binNumber?: string | null;
  tradeLicense?: string | null;
  _count?: { assets: number };
}

export default function VendorsPage() {
  const { user } = useAuth();
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [allAssets, setAllAssets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);

  // In-app delete modal state
  const [vendorToDelete, setVendorToDelete] = useState<Vendor | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    // Subscribe to assets to compute live asset counts accurately
    const unsubAssets = onSnapshot(collection(db, "assets"), (snap) => {
      const aData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setAllAssets(aData);
    });

    const qVendors = query(collection(db, "vendors"), orderBy("name", "asc"));
    const unsubVendors = onSnapshot(qVendors, (snapshot) => {
      const data = snapshot.docs.map(docSnap => ({
        id: docSnap.id,
        ...docSnap.data()
      } as Vendor));
      setVendors(data);
      setLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.GET, "vendors");
      setLoading(false);
    });

    return () => {
      unsubAssets();
      unsubVendors();
    };
  }, [user]);

  const confirmDeleteVendor = async () => {
    if (!vendorToDelete) return;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(db, "vendors", vendorToDelete.id));
      setVendorToDelete(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `vendors/${vendorToDelete.id}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const getAssetCountForVendor = (vendorName: string, vendorId: string) => {
    return allAssets.filter(a => 
      a.vendorId === vendorId || 
      (a.vendor && a.vendor.toLowerCase() === vendorName.toLowerCase())
    ).length;
  };

  const filteredVendors = vendors.filter(v => 
    v.name.toLowerCase().includes(search.toLowerCase()) || 
    v.contactName?.toLowerCase().includes(search.toLowerCase()) ||
    v.email?.toLowerCase().includes(search.toLowerCase()) ||
    v.address?.toLowerCase().includes(search.toLowerCase())
  );

  const vendorsPagination = usePagination(filteredVendors, 25);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="sticky-page-header flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <Building2 size={26} />
            <span>Vendors &amp; Suppliers Directory</span>
          </h1>
          <p className="text-xs sm:text-sm font-medium mt-1">
            Manage your hardware suppliers, authorized service providers, and procurement contacts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingVendor(null);
            setIsModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl font-bold text-xs transition-all shadow-md shadow-black/20 active:scale-95 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus size={15} />
          <span>Add Vendor</span>
        </button>
      </div>

      {/* Search Input Bar */}
      <div className="flex items-center gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-gray-100 dark:border-slate-800 shadow-xs text-gray-900 dark:text-white">
        <Search className="text-gray-400" size={20} />
        <input 
          type="text"
          placeholder="Search by vendor name, contact person, email, or address..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 bg-transparent border-none focus:ring-0 text-sm font-medium outline-none text-gray-900 dark:text-white placeholder:text-gray-400"
        />
        {search && (
          <button 
            onClick={() => setSearch("")} 
            className="text-xs font-bold text-gray-400 hover:text-gray-600 px-2"
          >
            Clear
          </button>
        )}
      </div>

      {/* Delete Confirmation Modal (Safe in Iframe) */}
      <Modal
        isOpen={!!vendorToDelete}
        onClose={() => !isDeleting && setVendorToDelete(null)}
        title="Delete Supplier Profile"
      >
        <div className="space-y-4">
          <div className="p-4 bg-red-50 text-red-800 rounded-2xl flex items-start gap-3 border border-red-100">
            <AlertTriangle className="text-red-600 shrink-0 mt-0.5" size={20} />
            <div className="text-xs space-y-1">
              <p className="font-bold">Are you sure you want to delete this vendor?</p>
              <p className="text-red-700">
                Vendor <strong>{vendorToDelete?.name}</strong> will be permanently removed.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
            <button
              onClick={() => setVendorToDelete(null)}
              disabled={isDeleting}
              className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={confirmDeleteVendor}
              disabled={isDeleting}
              className="px-5 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition-colors flex items-center gap-2 cursor-pointer shadow-sm shadow-red-900/20 disabled:opacity-50"
            >
              {isDeleting && <Loader2 size={14} className="animate-spin" />}
              <span>{isDeleting ? "Deleting..." : "Yes, Delete Vendor"}</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Vendor Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 bg-gray-100 rounded-3xl animate-pulse" />
          ))}
        </div>
      ) : filteredVendors.length === 0 ? (
        <div className="py-20 text-center bg-white dark:bg-slate-900 rounded-3xl border border-gray-100 dark:border-slate-800 space-y-2">
          <Building2 size={40} className="mx-auto text-gray-300 dark:text-slate-600" />
          <p className="text-sm font-bold text-gray-600 dark:text-slate-300">No vendors found</p>
          <p className="text-xs text-gray-400">Click &apos;Add Vendor&apos; to register hardware and IT equipment suppliers.</p>
        </div>
      ) : (
        <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {vendorsPagination.paginatedItems.map((vendor) => {
            const assetCount = getAssetCountForVendor(vendor.name, vendor.id);
            return (
              <Card 
                key={vendor.id} 
                className="p-6 border border-gray-100 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 rounded-3xl hover:shadow-md transition-all group flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-2xl bg-mainetti-50 dark:bg-slate-800 text-mainetti-800 dark:text-rose-400 flex items-center justify-center font-bold text-lg group-hover:bg-mainetti-100 dark:group-hover:bg-slate-700 transition-colors shrink-0 border border-mainetti-100/60 dark:border-slate-700">
                        {vendor.name.charAt(0)}
                      </div>
                      <div>
                        <h3 className="text-base font-black text-gray-900 dark:text-white leading-tight">{vendor.name}</h3>
                        {vendor.contactName && (
                          <p className="text-xs text-gray-500 dark:text-slate-400 font-semibold flex items-center gap-1 mt-0.5">
                            <User size={12} className="text-gray-400" />
                            <span>{vendor.contactName}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button 
                        onClick={() => {
                          setEditingVendor(vendor);
                          setIsModalOpen(true);
                        }}
                        className="p-1.5 text-gray-400 hover:text-green-600 hover:bg-green-50 rounded-xl transition-all cursor-pointer"
                        title="Edit Vendor"
                      >
                        <Edit size={16} />
                      </button>
                      <button 
                        onClick={() => setVendorToDelete(vendor)}
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all cursor-pointer"
                        title="Delete Vendor"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 py-3 border-y border-gray-100 dark:border-slate-800 text-xs text-gray-600 dark:text-slate-300">
                    {vendor.email && (
                      <div className="flex items-center gap-2">
                        <Mail size={13} className="text-gray-400 shrink-0" />
                        <a href={`mailto:${vendor.email}`} className="hover:text-mainetti-800 truncate font-medium">
                          {vendor.email}
                        </a>
                      </div>
                    )}
                    {vendor.phone && (
                      <div className="flex items-center gap-2">
                        <Phone size={13} className="text-gray-400 shrink-0" />
                        <span className="font-medium">{vendor.phone}</span>
                      </div>
                    )}
                    {vendor.website && (
                      <div className="flex items-center gap-2">
                        <Globe size={13} className="text-gray-400 shrink-0" />
                        <a 
                          href={vendor.website.startsWith("http") ? vendor.website : `https://${vendor.website}`} 
                          target="_blank" 
                          rel="noreferrer" 
                          className="hover:text-mainetti-800 truncate font-medium flex items-center gap-1"
                        >
                          <span>{vendor.website.replace(/^https?:\/\//, '')}</span>
                          <ExternalLink size={10} />
                        </a>
                      </div>
                    )}
                    {vendor.address && (
                      <div className="flex items-center gap-2">
                        <MapPin size={13} className="text-gray-400 shrink-0" />
                        <span className="font-medium truncate">{vendor.address}</span>
                      </div>
                    )}
                    {vendor.tinNumber && (
                      <div className="flex items-center gap-2 font-mono text-[11px] pt-1 border-t border-gray-50">
                        <span className="text-gray-400 font-sans font-semibold">TIN:</span>
                        <span className="text-gray-700 dark:text-slate-300">{vendor.tinNumber}</span>
                      </div>
                    )}
                    {vendor.binNumber && (
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="text-gray-400 font-sans font-semibold">BIN:</span>
                        <span className="text-gray-700 dark:text-slate-300">{vendor.binNumber}</span>
                      </div>
                    )}
                    {vendor.tradeLicense && (
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="text-gray-400 font-sans font-semibold">Trade Lic:</span>
                        <span className="text-gray-700 dark:text-slate-300 truncate">{vendor.tradeLicense}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-4 flex items-center justify-between text-xs mt-2">
                  <div className="flex items-center gap-1.5 font-bold text-gray-700 dark:text-slate-300 bg-gray-50 dark:bg-slate-800 px-2.5 py-1 rounded-xl">
                    <Package size={13} className="text-mainetti-800" />
                    <span>{assetCount} Sourced Assets</span>
                  </div>
                  <span className="text-[10px] font-black uppercase text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                    Verified
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
        <TablePagination
          totalItems={vendorsPagination.totalItems}
          pageSize={vendorsPagination.pageSize}
          currentPage={vendorsPagination.currentPage}
          onPageChange={vendorsPagination.setCurrentPage}
          onPageSizeChange={vendorsPagination.setPageSize}
          itemLabel="vendors"
        />
        </div>
      )}

      {/* Add / Edit Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingVendor(null);
        }}
        maxWidth="2xl"
        title={editingVendor ? "Edit Vendor Profile" : "Register New Supplier"}
        subtitle="Manage approved IT hardware, software, and service vendor contacts"
      >
        <VendorForm
          initialData={editingVendor}
          onSuccess={() => {
            setIsModalOpen(false);
            setEditingVendor(null);
          }}
          onCancel={() => {
            setIsModalOpen(false);
            setEditingVendor(null);
          }}
        />
      </Modal>
    </div>
  );
}
