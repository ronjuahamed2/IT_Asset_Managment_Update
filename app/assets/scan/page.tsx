"use client";

export const dynamic = "force-dynamic";

import { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { 
  Building2, 
  Package, 
  User, 
  MapPin, 
  Calendar, 
  ShieldCheck, 
  LifeBuoy, 
  Wrench, 
  ArrowLeft, 
  Camera, 
  Search, 
  CheckCircle2, 
  AlertCircle, 
  Tag, 
  ExternalLink,
  Laptop,
  Monitor,
  Smartphone,
  Server,
  QrCode,
  Phone,
  Mail,
  MessageSquare,
  HelpCircle,
  Clock,
  Shield,
  Info
} from "lucide-react";
import { doc, getDoc, collection, query, where, getDocs } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { useSettings } from "@/context/SettingsContext";
import Card from "@/components/Card";
import Badge from "@/components/Badge";

interface AssetData {
  id: string;
  name: string;
  serialNumber: string;
  assetTag?: string;
  category: string;
  sisterConcern?: string;
  status: string;
  location: string;
  employeeId?: string | null;
  employee?: { name: string; email?: string; department?: string };
  purchaseDate?: string;
  warrantyExpiry?: string;
  purchaseCost?: number;
  vendor?: string;
}

interface ITStaff {
  name: string;
  role: string;
  email: string;
  phone?: string;
  company?: string;
}

function AssetScanContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { formatDate, formatCurrency, settings } = useSettings();

  const assetIdParam = searchParams.get("id");
  const serialParam = searchParams.get("serial");

  const [asset, setAsset] = useState<AssetData | null>(null);
  const [itPersonnel, setItPersonnel] = useState<ITStaff[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Scanner state
  const [isScanning, setIsScanning] = useState(false);
  const [manualInput, setManualInput] = useState("");
  const [searchingManual, setSearchingManual] = useState(false);
  const html5QrCodeRef = useRef<any>(null);

  const defaultCompany = settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";

  useEffect(() => {
    async function loadData() {
      if (!assetIdParam && !serialParam) {
        setLoading(false);
        setIsScanning(true);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        let loadedAsset: AssetData | null = null;
        if (assetIdParam) {
          const docRef = doc(db, "assets", assetIdParam);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            loadedAsset = { id: docSnap.id, ...docSnap.data() } as AssetData;
          } else {
            setError(`Asset with ID "${assetIdParam}" was not found.`);
          }
        } else if (serialParam) {
          const q = query(collection(db, "assets"), where("serialNumber", "==", serialParam));
          const snap = await getDocs(q);
          if (!snap.empty) {
            const first = snap.docs[0];
            loadedAsset = { id: first.id, ...first.data() } as AssetData;
          } else {
            setError(`Asset with serial number "${serialParam}" was not found.`);
          }
        }

        setAsset(loadedAsset);

        // Fetch IT personnel from Firestore users / employees
        const itList: ITStaff[] = [];
        try {
          const usersSnap = await getDocs(collection(db, "users"));
          usersSnap.forEach(d => {
            const uData = d.data();
            const role = (uData.role || "").toLowerCase();
            if (role.includes("admin") || role.includes("it") || role.includes("tech") || role.includes("support")) {
              itList.push({
                name: uData.name || uData.username || "IT Administrator",
                role: uData.role || "IT Administrator",
                email: uData.email || "ronjuahamed24@gmail.com",
                phone: uData.phone || "+880 1700-000000",
                company: loadedAsset?.sisterConcern || defaultCompany
              });
            }
          });
        } catch (e) {
          console.warn("Could not load users collection:", e);
        }

        // If no IT users found in users collection, provide primary IT Admin contact
        if (itList.length === 0) {
          itList.push({
            name: "Md. Ronju Ahamed",
            role: "Lead IT Administrator & Systems In-Charge",
            email: "ronjuahamed24@gmail.com",
            phone: "+880 1711-234567",
            company: loadedAsset?.sisterConcern || defaultCompany
          });
        }

        setItPersonnel(itList);

      } catch (err: any) {
        console.error("Error fetching scanned asset:", err);
        setError("Failed to load asset details. Please check connection.");
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, [assetIdParam, serialParam, defaultCompany]);

  // Live Camera Scanner
  useEffect(() => {
    let qrScanner: any = null;

    if (isScanning && !asset) {
      import("html5-qrcode").then(({ Html5Qrcode }) => {
        const qrCodeRegionId = "qr-reader-container";
        const container = document.getElementById(qrCodeRegionId);
        if (!container) return;

        qrScanner = new Html5Qrcode(qrCodeRegionId);
        html5QrCodeRef.current = qrScanner;

        qrScanner.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: { width: 250, height: 250 }
          },
          (decodedText: string) => {
            try {
              let targetId = decodedText;
              if (decodedText.includes("scan?id=")) {
                targetId = decodedText.split("scan?id=")[1].split("&")[0];
              } else if (decodedText.includes("/assets/")) {
                const parts = decodedText.split("/assets/");
                targetId = parts[1].split("?")[0];
              }
              qrScanner.stop().then(() => {
                router.push(`/assets/scan?id=${targetId}`);
              });
            } catch (e) {
              console.error("Failed to parse scanned text:", e);
            }
          },
          () => {}
        ).catch((err: any) => {
          console.warn("Camera start warning/fallback:", err);
        });
      });
    }

    return () => {
      if (html5QrCodeRef.current) {
        try {
          html5QrCodeRef.current.stop().catch(() => {});
        } catch {}
      }
    };
  }, [isScanning, asset, router]);

  const handleManualSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    setSearchingManual(true);
    setError(null);
    try {
      const term = manualInput.trim();
      const upperTerm = term.toUpperCase();
      const q = query(collection(db, "assets"), where("serialNumber", "==", term));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const first = snap.docs[0];
        setAsset({ id: first.id, ...first.data() } as AssetData);
        setIsScanning(false);
      } else {
        const docRef = doc(db, "assets", term);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          setAsset({ id: docSnap.id, ...docSnap.data() } as AssetData);
          setIsScanning(false);
        } else {
          // Also check by Corporate Asset Tag (stored in extraJson on MS SQL / document field on Firestore)
          const allSnap = await getDocs(collection(db, "assets"));
          const matchedByTag = allSnap.docs.find((d) => {
            const data = d.data() as any;
            return (
              String(data.assetTag || "").toUpperCase() === upperTerm ||
              String(data.serialNumber || "").toUpperCase() === upperTerm
            );
          });
          if (matchedByTag) {
            setAsset({ id: matchedByTag.id, ...matchedByTag.data() } as AssetData);
            setIsScanning(false);
          } else {
            setError(`No asset found with Asset Tag, Serial Number, or ID "${term}".`);
          }
        }
      }
    } catch (err: any) {
      setError("Search failed: " + err.message);
    } finally {
      setSearchingManual(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "Deployed":
        return <Badge variant="success">Deployed</Badge>;
      case "Purchased":
        return <Badge variant="info">In Stock / Available</Badge>;
      case "In Repair":
        return <Badge variant="warning">Under Repair</Badge>;
      case "Damaged / Store":
        return <Badge variant="danger">Damaged / In Store</Badge>;
      case "Archived":
        return <Badge variant="info">Archived</Badge>;
      default:
        return <Badge variant="info">{status}</Badge>;
    }
  };

  const primaryIT = itPersonnel[0] || {
    name: "Md. Ronju Ahamed",
    role: "Lead IT Administrator",
    email: "ronjuahamed24@gmail.com",
    phone: "+880 1711-234567",
    company: asset?.sisterConcern || defaultCompany
  };

  return (
    <div className="min-h-screen max-w-2xl mx-auto py-8 px-4 space-y-6">
      {/* Top Navbar */}
      <div className="flex items-center justify-between pb-2 border-b border-gray-100">
        <Link 
          href="/assets" 
          className="inline-flex items-center gap-2 text-xs font-bold text-gray-500 hover:text-mainetti-800 transition-colors"
        >
          <ArrowLeft size={16} />
          <span>Back to Assets Inventory</span>
        </Link>
        <div className="flex items-center gap-1.5 text-xs font-black text-mainetti-800">
          <Building2 size={16} />
          <span>{settings.companyName || "Mainetti IT"} Helpdesk</span>
        </div>
      </div>

      {loading && (
        <Card className="p-12 text-center border-none shadow-sm bg-white rounded-3xl space-y-4">
          <div className="w-12 h-12 border-4 border-mainetti-800 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-bold text-gray-600">Verifying IT Support Credentials & Asset Tag...</p>
        </Card>
      )}

      {error && !loading && (
        <Card className="p-8 border-none shadow-sm bg-white rounded-3xl space-y-4 text-center">
          <div className="w-14 h-14 bg-red-50 text-red-600 rounded-2xl flex items-center justify-center mx-auto">
            <AlertCircle size={28} />
          </div>
          <h3 className="text-lg font-black text-gray-900">Asset Record Not Found</h3>
          <p className="text-xs text-gray-500 font-bold max-w-sm mx-auto">{error}</p>
          <div className="pt-2">
            <button
              onClick={() => {
                setAsset(null);
                setError(null);
                setIsScanning(true);
              }}
              className="px-6 py-2.5 bg-mainetti-800 text-white rounded-xl text-xs font-black uppercase tracking-wider hover:bg-mainetti-900 transition-all cursor-pointer"
            >
              Scan Another Tag
            </button>
          </div>
        </Card>
      )}

      {/* Main Asset & IT Personnel View */}
      {asset && !loading && (
        <div className="space-y-6">
          {/* PRIMARY HERO: IT PERSONNEL & HELPDESK CONTACT INFORMATION */}
          <Card className="border-none shadow-xl bg-gradient-to-br from-mainetti-900 via-mainetti-800 to-mainetti-950 text-white rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest bg-white/15 text-white backdrop-blur-sm border border-white/20">
                  <ShieldCheck size={13} className="text-emerald-300" />
                  Official IT Personnel In-Charge
                </span>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white pt-1">
                  আইটি সাপোর্ট ও দায়িত্বপ্রাপ্ত কর্মকর্তা
                </h2>
                <p className="text-xs text-mainetti-100 font-medium">
                  এই ডিভাইসের যেকোনো সমস্যা, সফটওয়্যার বা হার্ডওয়্যার অনুসন্ধানের জন্য দায়িত্বপ্রাপ্ত আইটি টিমের সাথে সরাসরি যোগাযোগ করুন।
                </p>
              </div>
              <div className="w-14 h-14 bg-white/10 rounded-2xl flex items-center justify-center shrink-0 border border-white/10">
                <User size={30} className="text-white" />
              </div>
            </div>

            {/* Primary IT In-Charge Person Card */}
            <div className="p-5 bg-white/10 backdrop-blur-md rounded-2xl border border-white/20 space-y-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-mainetti-200">
                  Lead IT Officer / Administrator
                </p>
                <h3 className="text-xl font-black text-white mt-0.5">
                  {primaryIT.name}
                </h3>
                <p className="text-xs font-bold text-mainetti-200">
                  {primaryIT.role} • {asset.sisterConcern || defaultCompany}
                </p>
              </div>

              {/* Direct Quick Contact Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {primaryIT.email && (
                  <a
                    href={`mailto:${primaryIT.email}?subject=IT Support Request: ${asset.name} (${asset.serialNumber})&body=Hello ${primaryIT.name},%0D%0A%0D%0AI am reporting an inquiry regarding asset ${asset.name} (S/N: ${asset.serialNumber}) under ${asset.sisterConcern || defaultCompany}.%0D%0A%0D%0ADetails:%0D%0A`}
                    className="flex items-center justify-center gap-2 p-3 bg-white text-mainetti-900 rounded-xl font-black text-xs uppercase tracking-wider hover:bg-mainetti-50 transition-all shadow-md"
                  >
                    <Mail size={16} className="text-mainetti-800" />
                    <span>Email: {primaryIT.email.split("@")[0]}</span>
                  </a>
                )}

                {primaryIT.phone && (
                  <a
                    href={`tel:${primaryIT.phone}`}
                    className="flex items-center justify-center gap-2 p-3 bg-emerald-500 text-white rounded-xl font-black text-xs uppercase tracking-wider hover:bg-emerald-600 transition-all shadow-md"
                  >
                    <Phone size={16} />
                    <span>Call IT: {primaryIT.phone}</span>
                  </a>
                )}
              </div>
            </div>

            {/* Other IT Team Members if present */}
            {itPersonnel.length > 1 && (
              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-widest text-mainetti-200">
                  Other IT Support Personnel & Engineers
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {itPersonnel.slice(1).map((staff, idx) => (
                    <div key={idx} className="p-3 bg-white/5 rounded-xl border border-white/10 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-black text-white">{staff.name}</p>
                        <p className="text-[10px] text-mainetti-200">{staff.role}</p>
                      </div>
                      <a 
                        href={`mailto:${staff.email}`}
                        className="p-1.5 bg-white/10 hover:bg-white/20 rounded-lg text-white"
                        title="Send Email"
                      >
                        <Mail size={14} />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Direct Ticket Button */}
            <Link
              href={`/tickets?assetId=${asset.id}`}
              className="w-full flex items-center justify-center gap-2 p-4 bg-white text-mainetti-900 rounded-2xl font-black text-sm uppercase tracking-wider hover:bg-gray-100 transition-all shadow-lg active:scale-95"
            >
              <LifeBuoy size={18} className="text-mainetti-800" />
              <span>আইটি সাপোর্ট টিকিট ওপেন করুন (Open IT Ticket)</span>
            </Link>
          </Card>

          {/* ASSET SPECIFICATION SUMMARY */}
          <Card className="border-none shadow-sm bg-white rounded-3xl p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between pb-4 border-b border-gray-100">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-mainetti-800 bg-mainetti-50 px-2 py-0.5 rounded-md border border-mainetti-100 inline-flex items-center gap-1">
                  <Building2 size={11} />
                  {asset.sisterConcern || defaultCompany}
                </span>
                <h3 className="text-xl font-black text-gray-900 tracking-tight mt-1.5">
                  {asset.name}
                </h3>
                <p className="text-xs font-mono font-bold text-gray-500">
                  Serial Number: <span className="text-black font-black">{asset.serialNumber}</span>
                </p>
              </div>
              <div>{getStatusBadge(asset.status)}</div>
            </div>

            {/* Assigned Custodian info */}
            <div className="p-3.5 bg-gray-50 rounded-xl flex items-center gap-3">
              <div className="w-9 h-9 bg-mainetti-50 text-mainetti-800 rounded-lg flex items-center justify-center shrink-0">
                <User size={18} />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase text-gray-400">Current Equipment Custodian</p>
                <p className="text-xs font-black text-gray-900">
                  {asset.employee?.name || "In Stock / IT Pool Storage"}
                </p>
                {asset.employee?.department && (
                  <p className="text-[11px] font-medium text-gray-500">{asset.employee.department}</p>
                )}
              </div>
            </div>

            {/* Specifications Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="p-3 bg-gray-50/70 rounded-xl">
                <span className="text-[9px] font-black text-gray-400 uppercase">Category</span>
                <p className="text-xs font-black text-gray-800 mt-0.5">{asset.category}</p>
              </div>
              <div className="p-3 bg-gray-50/70 rounded-xl">
                <span className="text-[9px] font-black text-gray-400 uppercase">Location</span>
                <p className="text-xs font-black text-gray-800 mt-0.5">{asset.location || "Office"}</p>
              </div>
              <div className="p-3 bg-gray-50/70 rounded-xl">
                <span className="text-[9px] font-black text-gray-400 uppercase">Warranty</span>
                <p className="text-xs font-black text-gray-800 mt-0.5">
                  {asset.warrantyExpiry ? formatDate(asset.warrantyExpiry) : "N/A"}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                onClick={() => {
                  setAsset(null);
                  setIsScanning(true);
                }}
                className="text-xs font-bold text-gray-500 hover:text-gray-900 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Camera size={14} />
                <span>অন্য কোনো অ্যাসেট স্ক্যান করুন (Scan Another)</span>
              </button>

              <Link
                href={`/assets?search=${asset.serialNumber}`}
                className="text-xs font-bold text-mainetti-800 hover:underline flex items-center gap-1"
              >
                <span>Inventory View</span>
                <ExternalLink size={12} />
              </Link>
            </div>
          </Card>
        </div>
      )}

      {/* Live Camera Scanner & Manual Lookup */}
      {isScanning && !asset && (
        <Card className="border-none shadow-sm bg-white rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-1">
            <div className="w-12 h-12 bg-mainetti-50 text-mainetti-800 rounded-2xl flex items-center justify-center mx-auto mb-2">
              <QrCode size={24} />
            </div>
            <h2 className="text-xl font-black text-gray-900">Scan Equipment QR Tag</h2>
            <p className="text-xs text-gray-500 font-bold">
              ক্যামেরা দিয়ে অ্যাসেটের কিউআর কোড স্ক্যান করুন, আইটি দায়িত্বপ্রাপ্ত কর্মকর্তার বিস্তারিত তথ্য দেখতে পাবেন।
            </p>
          </div>

          <div className="w-full max-w-sm mx-auto overflow-hidden rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50">
            <div id="qr-reader-container" className="w-full min-h-[260px]" />
          </div>

          <div className="space-y-3 pt-2 border-t border-gray-100">
            <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest text-center block">
              বা সিরিয়াল নম্বর দিয়ে সরাসরি সার্চ করুন
            </span>
            <form onSubmit={handleManualSearch} className="flex gap-2">
              <input
                type="text"
                placeholder="e.g. SN-882194 or Asset ID..."
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                className="flex-1 bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:ring-2 focus:ring-mainetti-800"
              />
              <button
                type="submit"
                disabled={searchingManual}
                className="px-5 py-2.5 bg-mainetti-800 text-white rounded-xl text-xs font-black uppercase tracking-wider hover:bg-mainetti-900 transition-all shadow-md disabled:opacity-50 cursor-pointer"
              >
                {searchingManual ? "..." : "খুঁজুন"}
              </button>
            </form>
          </div>
        </Card>
      )}
    </div>
  );
}

export default function AssetScanPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-mainetti-800 border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <AssetScanContent />
    </Suspense>
  );
}
