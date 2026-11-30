"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Package,
  Hash,
  MapPin,
  Banknote,
  Calendar,
  Building2,
  Tag,
  Loader2,
  AlertCircle,
  Network,
  Wifi,
  Wand2,
  Laptop,
  Monitor,
  Server,
  Printer,
  Smartphone,
  Cpu,
  ChevronDown,
  ChevronUp,
  Check,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { collection, addDoc, updateDoc, doc, getDocs, serverTimestamp, getDoc } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { useAuth } from "@/context/AuthContext";
import { useSettings, DEFAULT_CATEGORIES } from "@/context/SettingsContext";
import { isValidAssetSerialNumber, isValidIpv4 } from "@/lib/utils";
import IpAddressInput from "@/components/IpAddressInput";

export interface SavedAssetSummary {
  name: string;
  sisterConcern: string;
  status: string;
  category: string;
  isEdit: boolean;
}

interface AssetFormProps {
  onSuccess: (saved?: SavedAssetSummary) => void;
  onCancel: () => void;
  initialData?: any;
  assetId?: string;
}

const formatMacAddress = (value: string, isDeleting = false): string => {
  const cleanHex = value.replace(/[^0-9a-fA-F]/g, "").toUpperCase().slice(0, 12);
  if (!cleanHex) return "";
  const pairs = cleanHex.match(/.{1,2}/g) || [];
  let formatted = pairs.join(":");
  if (!isDeleting && cleanHex.length < 12 && cleanHex.length % 2 === 0) {
    formatted += ":";
  }
  return formatted;
};

const getCategoryPrefix = (category: string): string => {
  const c = (category || "").toLowerCase();
  if (c.includes("laptop")) return "LPT";
  if (c.includes("desktop")) return "DSK";
  if (c.includes("monitor")) return "MON";
  if (c.includes("server")) return "SRV";
  if (c.includes("network") || c.includes("switch") || c.includes("router") || c.includes("firewall")) return "NET";
  if (c.includes("printer") || c.includes("scanner")) return "PRT";
  if (c.includes("mobile") || c.includes("phone") || c.includes("tablet")) return "MOB";
  if (c.includes("peripheral")) return "PRP";
  return "AST";
};

const getCategoryIcon = (category: string) => {
  const c = (category || "").toLowerCase();
  if (c.includes("laptop")) return Laptop;
  if (c.includes("desktop") || c.includes("monitor")) return Monitor;
  if (c.includes("server")) return Server;
  if (c.includes("network") || c.includes("switch") || c.includes("router") || c.includes("firewall")) return Network;
  if (c.includes("printer") || c.includes("scanner")) return Printer;
  if (c.includes("mobile") || c.includes("phone") || c.includes("tablet")) return Smartphone;
  if (c.includes("peripheral") || c.includes("component")) return Cpu;
  return Package;
};

const getCategoryPlaceholder = (category: string): string => {
  const c = (category || "").toLowerCase();
  if (c.includes("laptop")) return "e.g. Dell Latitude 5440 / ThinkPad X1 Carbon";
  if (c.includes("desktop")) return "e.g. Dell OptiPlex 7010 / HP ProDesk 600";
  if (c.includes("monitor")) return "e.g. Dell UltraSharp U2422H 24\" IPS";
  if (c.includes("server")) return "e.g. Dell PowerEdge R750 / HPE ProLiant DL380";
  if (c.includes("network") || c.includes("firewall") || c.includes("switch")) return "e.g. FortiGate 60F / Cisco Catalyst 2960X / UniFi U6 Pro";
  if (c.includes("printer")) return "e.g. HP LaserJet Pro M404dn / Epson EcoTank";
  if (c.includes("mobile") || c.includes("phone") || c.includes("tablet")) return "e.g. Samsung Galaxy Tab S9 / iPhone 15";
  return "e.g. Hardware Model / Device Description";
};

const toDateInput = (val?: any, fallbackToday = false): string => {
  if (!val) return fallbackToday ? new Date().toISOString().split("T")[0] : "";
  try {
    const d = new Date(val);
    if (!isNaN(d.getTime())) return d.toISOString().split("T")[0];
  } catch {}
  return fallbackToday ? new Date().toISOString().split("T")[0] : "";
};

const addYearsToDate = (baseDateStr: string, years: number): string => {
  const base = baseDateStr ? new Date(baseDateStr) : new Date();
  if (isNaN(base.getTime())) return "";
  const next = new Date(base);
  next.setFullYear(next.getFullYear() + years);
  return next.toISOString().split("T")[0];
};

const ASSET_STATUSES = [
  { value: "Purchased", label: "In Stock", activeClass: "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900" },
  { value: "Deployed", label: "Deployed", activeClass: "bg-emerald-600 text-white" },
  { value: "In Repair", label: "In Repair", activeClass: "bg-amber-600 text-white" },
  { value: "Damaged / Store", label: "Damaged", activeClass: "bg-rose-600 text-white" },
  { value: "Archived", label: "Archived", activeClass: "bg-slate-600 text-white" },
];

export default function AssetForm({ onSuccess, onCancel, initialData, assetId }: AssetFormProps) {
  const { user } = useAuth();
  const { settings, activeSisterConcern } = useSettings();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [locations, setLocations] = useState<{ id: string; name: string }[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(true);

  const defaultCompany =
    settings.sisterConcerns?.find((sc) => sc.isDefault)?.name ||
    settings.sisterConcerns?.[0]?.name ||
    settings.companyName ||
    "Mainetti Bangladesh Ltd.";

  const [selectedConcern, setSelectedConcern] = useState<string>(
    initialData?.sisterConcern || (activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany)
  );

  useEffect(() => {
    if (!assetId && !initialData?.sisterConcern) {
      setSelectedConcern(activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany);
    }
  }, [assetId, initialData?.sisterConcern, activeSisterConcern, defaultCompany]);

  // Controlled state for instant live preview & seamless collapsible sections
  const [assetName, setAssetName] = useState<string>(initialData?.name || "");
  const [serialNumber, setSerialNumber] = useState<string>(initialData?.serialNumber || "");
  const [assetTag, setAssetTag] = useState<string>(initialData?.assetTag || "");
  const [selectedCategory, setSelectedCategory] = useState<string>(initialData?.category || "Laptop");
  const [status, setStatus] = useState<string>(initialData?.status || "Purchased");
  const [locationVal, setLocationVal] = useState<string>(initialData?.location || "");
  const [purchaseCost, setPurchaseCost] = useState<string>(
    initialData?.purchaseCost !== undefined && initialData?.purchaseCost !== null
      ? String(initialData.purchaseCost)
      : "0"
  );
  const [purchaseDate, setPurchaseDate] = useState<string>(toDateInput(initialData?.purchaseDate, true));
  const [warrantyExpiry, setWarrantyExpiry] = useState<string>(toDateInput(initialData?.warrantyExpiry, false));
  const [assignedAt, setAssignedAt] = useState<string>(toDateInput(initialData?.assignedAt, false));
  const [vendor, setVendor] = useState<string>(initialData?.vendor || "Mainetti IT Approved");
  const [depreciationLife, setDepreciationLife] = useState<string>(String(initialData?.depreciationLife ?? "5"));

  // Network / Technical fields
  const [hostName, setHostName] = useState<string>(initialData?.hostName || "");
  const [ipAddress, setIpAddress] = useState<string>(initialData?.ipAddress || "");
  const [macAddress, setMacAddress] = useState<string>(
    initialData?.macAddress ? formatMacAddress(String(initialData.macAddress), true) : ""
  );
  const [rackPort, setRackPort] = useState<string>(initialData?.rackPort || "");
  const [notes, setNotes] = useState<string>(initialData?.notes || "");

  const isInfraCategory = useMemo(() => {
    const c = selectedCategory.toLowerCase();
    return c.includes("network") || c.includes("server") || c.includes("firewall") || c.includes("switch") || c.includes("router");
  }, [selectedCategory]);

  const hasNetworkData = Boolean(hostName.trim() || ipAddress.trim() || macAddress.trim() || rackPort.trim());
  const [showNetworkSpecs, setShowNetworkSpecs] = useState<boolean>(
    Boolean(initialData?.hostName || initialData?.ipAddress || initialData?.macAddress || initialData?.rackPort) || isInfraCategory
  );
  const [generatingTag, setGeneratingTag] = useState(false);

  // Auto-open network specs when user selects Network Equipment / Server
  useEffect(() => {
    if (isInfraCategory) {
      setShowNetworkSpecs(true);
    }
  }, [isInfraCategory]);

  const handleMacChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    const isDeleting = rawValue.length < macAddress.length;
    setMacAddress(formatMacAddress(rawValue, isDeleting));
  };

  const handleAutoGenerateTag = async () => {
    setGeneratingTag(true);
    try {
      const matchedConcern = (settings.sisterConcerns || []).find((sc) => sc.name === selectedConcern);
      const companyCode = (matchedConcern?.code || "MBD").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 4) || "MBD";
      const catCode = getCategoryPrefix(selectedCategory);
      const prefix = `${companyCode}-${catCode}-`;

      const snap = await getDocs(collection(db, "assets"));
      let maxNum = 0;
      snap.docs.forEach((d) => {
        const existingTag = String((d.data() as any)?.assetTag || "").toUpperCase();
        if (existingTag.startsWith(prefix)) {
          const suffix = parseInt(existingTag.slice(prefix.length), 10);
          if (!isNaN(suffix) && suffix > maxNum) {
            maxNum = suffix;
          }
        }
      });

      const nextNum = Math.max(maxNum + 1, 1);
      setAssetTag(`${prefix}${String(nextNum).padStart(4, "0")}`);
    } catch {
      const catCode = getCategoryPrefix(selectedCategory);
      setAssetTag(`MBD-${catCode}-${String(Math.floor(100 + Math.random() * 900)).padStart(4, "0")}`);
    } finally {
      setGeneratingTag(false);
    }
  };

  useEffect(() => {
    const fetchLocations = async () => {
      try {
        const snapshot = await getDocs(collection(db, "locations"));
        const data = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as any));
        setLocations(data);
        if (!initialData?.location && data.length > 0) {
          setLocationVal((prev) => prev || data[0].name);
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.GET, "locations");
        } catch {}
      } finally {
        setLoadingLocations(false);
      }
    };
    fetchLocations();
  }, [initialData?.location]);

  const availableLocations = useMemo(
    () =>
      Array.from(
        new Set([...locations.map((l) => l.name), ...(initialData?.location ? [initialData.location] : [])])
      ).filter(Boolean),
    [locations, initialData?.location]
  );

  const availableCategories =
    settings.categories && settings.categories.length > 0
      ? settings.categories.map((c) => c.name)
      : DEFAULT_CATEGORIES.map((c) => c.name);

  const categoryOptions = Array.from(
    new Set([...availableCategories, ...(initialData?.category ? [initialData.category] : [])])
  );

  const ActiveCategoryIcon = getCategoryIcon(selectedCategory);
  const currency = settings.currency || "BDT";
  const parsedCost = parseFloat(purchaseCost) || 0;
  const filledNetworkCount = [hostName, ipAddress, macAddress, rackPort].filter((v) => v.trim().length > 0).length;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) {
      setError("You are currently signed out. Please sign in to save hardware assets.");
      return;
    }

    setLoading(true);
    setError("");

    const trimmedName = assetName.trim();
    const rawSerial = serialNumber.trim();
    const trimmedSerial = isValidAssetSerialNumber(rawSerial) ? rawSerial : "";
    if (!trimmedName) {
      setError("Asset Name is required.");
      setLoading(false);
      return;
    }

    const trimmedMac = macAddress.replace(/:+$/, "").trim();
    if (trimmedMac && !/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(trimmedMac)) {
      setError("Invalid MAC Address. Please enter 12 hex characters (e.g. 74:AC:B9:11:22:33) or leave blank.");
      setLoading(false);
      return;
    }

    const trimmedIp = ipAddress.trim();
    if (trimmedIp && !isValidIpv4(trimmedIp)) {
      setError("Invalid IP Address. Please enter all 4 octets between 0 and 255 (e.g. 192.168.10.2) or leave blank.");
      setLoading(false);
      return;
    }

    try {
      if (trimmedSerial) {
        const existingAssetsSnap = await getDocs(collection(db, "assets"));
        const duplicateAsset = existingAssetsSnap.docs.find((d) => {
          if (assetId && d.id === assetId) return false;
          const existingSn = String((d.data() as any)?.serialNumber || "").trim().toLowerCase();
          return existingSn !== "" && existingSn === trimmedSerial.toLowerCase();
        });
        if (duplicateAsset) {
          const dupName = (duplicateAsset.data() as any)?.name || "another asset";
          setError(
            `Serial Number "${trimmedSerial}" is already assigned to "${dupName}". Leave blank or enter a unique S/N.`
          );
          setLoading(false);
          return;
        }
      }

      const assetData = {
        name: trimmedName,
        serialNumber: trimmedSerial,
        assetTag: assetTag.trim().toUpperCase(),
        category: selectedCategory || categoryOptions[0] || "Laptop",
        sisterConcern:
          selectedConcern ||
          initialData?.sisterConcern ||
          (activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany),
        status: status || "Purchased",
        location: locationVal.trim() || availableLocations[0] || "",
        purchaseCost: parseFloat(purchaseCost) || 0,
        purchaseDate: purchaseDate || new Date().toISOString().split("T")[0],
        warrantyExpiry: warrantyExpiry || new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().split("T")[0],
        assignedAt: assignedAt ? assignedAt : (status === "Deployed" ? (initialData?.assignedAt || new Date().toISOString().split("T")[0]) : null),
        vendor: vendor.trim() || "Mainetti IT Sourcing",
        depreciationLife: parseInt(depreciationLife, 10) || 5,
        hostName: hostName.trim(),
        ipAddress: ipAddress.trim(),
        macAddress: trimmedMac,
        rackPort: rackPort.trim(),
        notes: notes.trim(),
        updatedAt: serverTimestamp(),
      };

      if (assetId) {
        const assetRef = doc(db, "assets", assetId);
        const assetSnap = await getDoc(assetRef);
        const oldData = assetSnap.data() as any;

        await updateDoc(assetRef, assetData);

        if (oldData && oldData.status !== assetData.status) {
          try {
            await addDoc(collection(db, "asset_history"), {
              assetId,
              asset: {
                name: assetData.name,
                serialNumber: assetData.serialNumber,
              },
              action: `Status changed: ${oldData.status} -> ${assetData.status}`,
              timestamp: serverTimestamp(),
            });
          } catch {}
        }
      } else {
        const docRef = await addDoc(collection(db, "assets"), {
          ...assetData,
          createdAt: serverTimestamp(),
        });

        try {
          await addDoc(collection(db, "asset_history"), {
            assetId: docRef.id,
            asset: {
              name: assetData.name,
              serialNumber: assetData.serialNumber,
            },
            action: "Asset Created",
            timestamp: serverTimestamp(),
          });
        } catch {}
      }

      onSuccess({
        name: assetData.name,
        sisterConcern: assetData.sisterConcern,
        status: assetData.status,
        category: assetData.category,
        isEdit: Boolean(assetId),
      });
    } catch (err: any) {
      try {
        handleFirestoreError(
          err,
          assetId ? OperationType.UPDATE : OperationType.CREATE,
          assetId ? `assets/${assetId}` : "assets"
        );
      } catch {}
      const msg = String(err?.message || "");
      if (msg.toLowerCase().includes("unique constraint") || msg.toLowerCase().includes("duplicate")) {
        setError("An asset with this Serial Number already exists. Please use a unique S/N.");
      } else {
        setError(msg || "Failed to save asset. Please check required fields and network connection.");
      }
    } finally {
      setLoading(false);
    }
  };

  const inputBase =
    "w-full h-10 pl-10 pr-3.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-mainetti-800 focus:ring-2 focus:ring-mainetti-800/15 outline-none transition-all";

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Live Dynamic Hardware Preview Strip */}
      <div className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-mainetti-800 text-white flex items-center justify-center shrink-0 shadow-xs">
            <ActiveCategoryIcon size={19} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {assetName.trim() || `New ${selectedCategory}`}
            </p>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              <span>{selectedCategory}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{selectedConcern}</span>
              {(assetTag.trim() || serialNumber.trim()) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    {assetTag.trim() || serialNumber.trim()}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {parsedCost > 0 ? `${currency} ${parsedCost.toLocaleString()}` : `${currency} 0`}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {ASSET_STATUSES.find((s) => s.value === status)?.label || status}
          </p>
        </div>
      </div>

      {!user && (
        <div className="px-4 py-3 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 rounded-xl text-xs font-medium border border-amber-200 dark:border-amber-800">
          You are currently signed out. Please sign in to create or update assets.
        </div>
      )}
      {error && (
        <div className="px-4 py-3 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 rounded-xl text-xs font-semibold border border-red-200 dark:border-red-800 flex items-center gap-2.5">
          <AlertCircle size={16} className="text-red-600 dark:text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Section 1: Category & Identity */}
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Hardware Category *
            </label>
            <span className="text-xs text-slate-400 dark:text-slate-500">
              Adapts tag prefix &amp; technical fields
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {categoryOptions.map((cat) => {
              const Icon = getCategoryIcon(cat);
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-left text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? "bg-mainetti-800 text-white border-mainetti-800 shadow-xs"
                      : "bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <Icon size={15} className="shrink-0" />
                  <span className="truncate">{cat}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2 space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Asset Model / Name *
            </label>
            <div className="relative">
              <ActiveCategoryIcon
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                size={16}
              />
              <input
                required
                name="name"
                value={assetName}
                onChange={(e) => setAssetName(e.target.value)}
                placeholder={getCategoryPlaceholder(selectedCategory)}
                className={inputBase}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Corporate Asset Tag
              </label>
              <button
                type="button"
                onClick={handleAutoGenerateTag}
                disabled={generatingTag}
                className="inline-flex items-center gap-1 text-xs font-semibold text-mainetti-800 dark:text-mainetti-300 hover:underline cursor-pointer disabled:opacity-50"
              >
                {generatingTag ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
                <span>Auto-Generate</span>
              </button>
            </div>
            <div className="relative">
              <Tag className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                name="assetTag"
                value={assetTag}
                onChange={(e) => setAssetTag(e.target.value.toUpperCase())}
                placeholder={`e.g. MBD-${getCategoryPrefix(selectedCategory)}-0001`}
                className={`${inputBase} font-mono uppercase`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Serial Number (S/N)
              </label>
              <span className="text-xs text-slate-400 dark:text-slate-500">Optional</span>
            </div>
            <div className="relative">
              <Hash className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                name="serialNumber"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="e.g. 5CD2418KLP"
                className={`${inputBase} font-mono`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Sister Concern / Company *
            </label>
            <div className="relative">
              <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
              <select
                required
                name="sisterConcern"
                value={selectedConcern}
                onChange={(e) => setSelectedConcern(e.target.value)}
                className={`${inputBase} pr-9 appearance-none cursor-pointer`}
              >
                {(settings.sisterConcerns && settings.sisterConcerns.length > 0
                  ? settings.sisterConcerns
                  : [{ id: "def", name: settings.companyName || "Mainetti IT", code: "DEF", location: "HQ" }]
                ).map((sc) => (
                  <option key={sc.id} value={sc.name}>
                    {sc.name} ({sc.code}) — {sc.location}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={15}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Location / Plant *
            </label>
            <div className="relative">
              <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
              {availableLocations.length > 0 ? (
                <>
                  <select
                    required
                    name="location"
                    value={locationVal || availableLocations[0]}
                    onChange={(e) => setLocationVal(e.target.value)}
                    className={`${inputBase} pr-9 appearance-none cursor-pointer`}
                  >
                    {availableLocations.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={15}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                </>
              ) : (
                <input
                  required
                  name="location"
                  value={locationVal}
                  onChange={(e) => setLocationVal(e.target.value)}
                  placeholder={loadingLocations ? "Loading locations..." : "Enter location name"}
                  className={inputBase}
                />
              )}
            </div>
          </div>
        </div>

        {/* Interactive Status Segmented Control */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Lifecycle Status *
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
            {ASSET_STATUSES.map((st) => {
              const active = status === st.value;
              return (
                <button
                  key={st.value}
                  type="button"
                  onClick={() => setStatus(st.value)}
                  className={`py-2 px-2.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    active
                      ? `${st.activeClass} shadow-xs`
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Section 2: Financials & Warranty */}
      <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
            Procurement, Cost &amp; Warranty
          </h4>
          <span className="text-xs text-slate-400 dark:text-slate-500">
            Used for depreciation &amp; expiry tracking
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Purchase Cost ({currency})
            </label>
            <div className="relative">
              <Banknote className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                name="purchaseCost"
                type="number"
                step="0.01"
                value={purchaseCost}
                onChange={(e) => setPurchaseCost(e.target.value)}
                placeholder="0.00"
                className={`${inputBase} tabular-nums`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Vendor / Supplier
            </label>
            <div className="relative">
              <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                name="vendor"
                value={vendor}
                onChange={(e) => setVendor(e.target.value)}
                placeholder="e.g. Dell Technologies / Star Tech"
                className={inputBase}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Purchase Date
            </label>
            <div className="relative">
              <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                name="purchaseDate"
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className={`${inputBase} tabular-nums`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Warranty Expiry
              </label>
              <div className="flex items-center gap-1">
                {[1, 2, 3].map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setWarrantyExpiry(addYearsToDate(purchaseDate, yr))}
                    className="px-1.5 py-0.5 text-[11px] font-semibold text-mainetti-800 dark:text-mainetti-300 bg-mainetti-50 dark:bg-mainetti-900/30 hover:bg-mainetti-100 dark:hover:bg-mainetti-900/50 rounded-md transition-colors cursor-pointer"
                  >
                    +{yr}y
                  </button>
                ))}
              </div>
            </div>
            <div className="relative">
              <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                name="warrantyExpiry"
                type="date"
                value={warrantyExpiry}
                onChange={(e) => setWarrantyExpiry(e.target.value)}
                className={`${inputBase} tabular-nums`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Assigned / Deployment Date
              </label>
              <span className="text-xs text-slate-400">Optional</span>
            </div>
            <div className="relative">
              <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                name="assignedAt"
                type="date"
                value={assignedAt}
                onChange={(e) => setAssignedAt(e.target.value)}
                className={`${inputBase} tabular-nums`}
              />
            </div>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Depreciation Life (Years)
              </label>
              <div className="flex items-center gap-1">
                {["3", "4", "5", "7"].map((y) => (
                  <button
                    key={y}
                    type="button"
                    onClick={() => setDepreciationLife(y)}
                    className={`px-2 py-0.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                      depreciationLife === y
                        ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                    }`}
                  >
                    {y} yrs
                  </button>
                ))}
              </div>
            </div>
            <div className="relative">
              <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                name="depreciationLife"
                type="number"
                min={1}
                max={20}
                value={depreciationLife}
                onChange={(e) => setDepreciationLife(e.target.value)}
                className={`${inputBase} tabular-nums`}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Section 3: Collapsible Network & Infrastructure Specs */}
      <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
        <button
          type="button"
          onClick={() => setShowNetworkSpecs((prev) => !prev)}
          className="w-full flex items-center justify-between gap-3 py-1 text-left group cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Network
              size={16}
              className={isInfraCategory || hasNetworkData ? "text-sky-600 dark:text-sky-400" : "text-slate-400"}
            />
            <div className="min-w-0">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Network &amp; Infrastructure Specs
              </span>
              <span className="ml-2 text-xs text-slate-400 dark:text-slate-500">
                {filledNetworkCount > 0
                  ? `${filledNetworkCount} of 4 filled`
                  : "Host name, IP, MAC, switch port · Optional"}
              </span>
            </div>
          </div>
          <span className="text-xs font-semibold text-slate-500 group-hover:text-slate-900 dark:group-hover:text-slate-100 flex items-center gap-1 shrink-0">
            <span>{showNetworkSpecs ? "Hide" : "Expand"}</span>
            {showNetworkSpecs ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
        </button>

        <AnimatePresence initial={false}>
          {showNetworkSpecs && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1"
            >
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Host Name / Computer Name
                </label>
                <input
                  name="hostName"
                  value={hostName}
                  onChange={(e) => setHostName(e.target.value)}
                  placeholder="e.g. MNT-BD-LTP042"
                  className="w-full h-10 px-3.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:border-mainetti-800 focus:ring-2 focus:ring-mainetti-800/15 outline-none transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    IP Address / Mgmt IP
                  </label>
                  <span className="text-[11px] text-slate-400">IPv4 · Auto-dot</span>
                </div>
                <IpAddressInput
                  name="ipAddress"
                  value={ipAddress}
                  onChange={setIpAddress}
                  placeholder="192.168.10.2"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    MAC Address
                  </label>
                  <span className="text-[11px] text-slate-400">Auto-formats</span>
                </div>
                <input
                  name="macAddress"
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={17}
                  value={macAddress}
                  onChange={handleMacChange}
                  placeholder="AA:BB:CC:DD:EE:FF"
                  className="w-full h-10 px-3.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:border-mainetti-800 focus:ring-2 focus:ring-mainetti-800/15 outline-none transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Rack / Floor / Uplink Port
                </label>
                <div className="relative">
                  <Wifi size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    name="rackPort"
                    value={rackPort}
                    onChange={(e) => setRackPort(e.target.value)}
                    placeholder="e.g. Server Rack 1 · Port Gi0/24"
                    className="w-full h-10 pl-9 pr-3.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:border-mainetti-800 focus:ring-2 focus:ring-mainetti-800/15 outline-none transition-all"
                  />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Section 4: Notes */}
      <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Condition / Store / Fault Notes
          </label>
          <span className="text-xs text-slate-400 dark:text-slate-500">Optional</span>
        </div>
        <textarea
          name="notes"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Stored in Shelf B2 or hardware condition remarks..."
          className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-mainetti-800 focus:ring-2 focus:ring-mainetti-800/15 outline-none transition-all resize-none"
        />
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
          <span>{loading ? (assetId ? "Updating..." : "Adding...") : assetId ? "Update Asset" : "Add Hardware Asset"}</span>
        </button>
      </div>
    </form>
  );
}
