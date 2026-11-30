"use client";

import { useState, useEffect } from "react";
import { 
  CreditCard, 
  TrendingUp, 
  TrendingDown, 
  Banknote, 
  BarChart3, 
  Calendar, 
  Lock, 
  LogIn,
  Building2,
  Package,
  FileText,
  Clock,
  AlertTriangle,
  Download,
  Calculator,
  ShieldCheck,
  CheckCircle2,
  Wifi
} from "lucide-react";
import Card from "@/components/Card";
import TablePagination, { usePagination } from "@/components/TablePagination";
import { useSettings } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";
import { collection, onSnapshot } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { cn, matchesSisterConcern } from "@/lib/utils";

interface Asset {
  id: string;
  name: string;
  serialNumber: string;
  category: string;
  sisterConcern?: string;
  purchaseCost: number;
  purchaseDate: string;
  depreciationLife?: number; // In years (default 5)
  status: string;
  location?: string;
}

interface License {
  id: string;
  name: string;
  licenseKey: string;
  sisterConcern?: string;
  cost: number;
  expiryDate: string;
  complianceStatus: string;
  maxInstallations: number;
  installations: number;
}

interface IspConnection {
  id: string;
  providerName: string;
  connectionLabel?: string;
  sisterConcern?: string;
  location: string;
  role?: string;
  bandwidth?: string;
  monthlyCost: number;
  contractExpiry?: string;
  status: string;
}

export default function Financials() {
  const { formatCurrency, formatDate, settings, activeSisterConcern, setActiveSisterConcern } = useSettings();
  const { user, signIn } = useAuth();
  
  const [assets, setAssets] = useState<Asset[]>([]);
  const [licenses, setLicenses] = useState<License[]>([]);
  const [ispConnections, setIspConnections] = useState<IspConnection[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"overview" | "depreciation" | "renewals">("overview");

  const defaultCompany = settings.sisterConcerns?.[0]?.name || settings.companyName || "Mainetti Bangladesh Ltd.";

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    setLoading(true);

    const unsubAssets = onSnapshot(collection(db, "assets"), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Asset));
      setAssets(data);
      setLoading(false);
    }, (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, "assets");
      } catch {}
      setLoading(false);
    });

    const unsubLicenses = onSnapshot(collection(db, "licenses"), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as License));
      setLicenses(data);
      setLoading(false);
    }, (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, "licenses");
      } catch {}
      setLoading(false);
    });

    const unsubIsps = onSnapshot(collection(db, "isp_connections"), (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        monthlyCost: Number(doc.data().monthlyCost) || 0,
      } as IspConnection));
      setIspConnections(data);
    }, (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, "isp_connections");
      } catch {}
    });

    return () => {
      unsubAssets();
      unsubLicenses();
      unsubIsps();
    };
  }, [user]);

  // Filter items by active Sister Concern
  const companyAssets = assets.filter(a =>
    matchesSisterConcern(a.sisterConcern, activeSisterConcern, defaultCompany)
  );

  const companyLicenses = licenses.filter(l => {
    const comp = l.sisterConcern || defaultCompany;
    return matchesSisterConcern(comp, activeSisterConcern, defaultCompany) || comp === "Enterprise Shared";
  });

  const companyIsps = ispConnections.filter(isp =>
    matchesSisterConcern(isp.sisterConcern, activeSisterConcern, defaultCompany) && isp.status !== "Disconnected"
  );

  // Calculate Asset Financials & Straight-Line Depreciation
  const now = new Date();
  let totalOriginalCost = 0;
  let totalAccumulatedDepreciation = 0;
  let totalNetBookValue = 0;
  let totalAnnualDepreciation = 0;

  const depreciatedAssets = companyAssets.map(asset => {
    const cost = Number(asset.purchaseCost) || 0;
    const usefulLife = Number(asset.depreciationLife) || 5; // default 5 years
    const purchaseTime = asset.purchaseDate ? new Date(asset.purchaseDate).getTime() : now.getTime();
    const ageInYears = Math.max(0, (now.getTime() - purchaseTime) / (365.25 * 24 * 3600 * 1000));
    
    // Straight-line depreciation calculation
    const annualDepreciation = cost / usefulLife;
    const accumulatedDepreciation = Math.min(cost, annualDepreciation * ageInYears);
    const netBookValue = Math.max(0, cost - accumulatedDepreciation);

    totalOriginalCost += cost;
    totalAccumulatedDepreciation += accumulatedDepreciation;
    totalNetBookValue += netBookValue;
    totalAnnualDepreciation += annualDepreciation;

    return {
      ...asset,
      cost,
      usefulLife,
      ageInYears: Number(ageInYears.toFixed(1)),
      annualDepreciation,
      accumulatedDepreciation,
      netBookValue,
      depreciationPercent: cost > 0 ? Math.min(100, Math.round((accumulatedDepreciation / cost) * 100)) : 0
    };
  });

  // Software License Spending & Renewals
  const totalLicenseCost = companyLicenses.reduce((acc, l) => acc + (Number(l.cost) || 0), 0);
  const monthlySpend = totalLicenseCost / 12;

  // ISP Connectivity Spending (OpEx)
  const monthlyIspSpend = companyIsps.reduce((acc, isp) => acc + (Number(isp.monthlyCost) || 0), 0);
  const annualIspSpend = monthlyIspSpend * 12;

  const ispRenewals = [...companyIsps]
    .filter((isp) => Boolean(isp.contractExpiry))
    .map((isp) => {
      const expDate = new Date(isp.contractExpiry!);
      const daysUntil = Math.ceil((expDate.getTime() - now.getTime()) / (24 * 3600 * 1000));
      return {
        ...isp,
        daysUntil,
        isExpired: daysUntil <= 0,
        isCritical: daysUntil > 0 && daysUntil <= 30,
      };
    })
    .sort((a, b) => a.daysUntil - b.daysUntil);

  // Real upcoming renewals sorted by closest expiry
  const upcomingRenewals = [...companyLicenses].map(l => {
    const expDate = l.expiryDate ? new Date(l.expiryDate) : new Date(now.getTime() + 90 * 24 * 3600 * 1000);
    const daysUntil = Math.ceil((expDate.getTime() - now.getTime()) / (24 * 3600 * 1000));
    return {
      ...l,
      daysUntil,
      isExpired: daysUntil <= 0,
      isCritical: daysUntil > 0 && daysUntil <= 30
    };
  }).sort((a, b) => a.daysUntil - b.daysUntil);

  const depreciationPagination = usePagination(depreciatedAssets, 25);
  const renewalsPagination = usePagination(upcomingRenewals, 25);
  const ispPagination = usePagination(companyIsps, 25);

  // Dynamic percentage calculations for spending breakdown
  const grandTotalExpenditure = totalOriginalCost + totalLicenseCost + annualIspSpend;
  const hardwareSpendPercent = grandTotalExpenditure > 0 ? Math.round((totalOriginalCost / grandTotalExpenditure) * 100) : 0;
  const softwareSpendPercent = grandTotalExpenditure > 0 ? Math.round((totalLicenseCost / grandTotalExpenditure) * 100) : 0;
  const ispSpendPercent = grandTotalExpenditure > 0 ? Math.max(0, 100 - hardwareSpendPercent - softwareSpendPercent) : 0;

  // Company count mapping for filter tabs
  const getCompanyCount = (companyName: string) => {
    if (companyName === "All") return assets.length;
    return assets.filter(a => matchesSisterConcern(a.sisterConcern, companyName, defaultCompany)).length;
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="sticky-page-header flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <Banknote className="text-mainetti-800 dark:text-rose-400" size={26} />
            <span>Financials &amp; Asset Depreciation</span>
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 dark:text-slate-400 font-medium mt-1">
            Track hardware capital expenditure (CapEx), straight-line depreciation, software OpEx, and ISP connectivity bills.
          </p>
        </div>
      </div>

      {!user && (
        <Card className="p-8 text-center bg-mainetti-50/50 dark:bg-rose-950/20 border border-mainetti-200 dark:border-rose-900/50 rounded-2xl space-y-4">
          <div className="w-12 h-12 bg-mainetti-100 dark:bg-rose-900/40 text-mainetti-800 dark:text-rose-300 rounded-xl flex items-center justify-center mx-auto shadow-sm">
            <Lock size={24} />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-gray-900 dark:text-white">Sign in to view financial valuation</h3>
            <p className="text-xs text-gray-500 dark:text-slate-400 max-w-md mx-auto">
              Hardware asset valuation, straight-line depreciation, and connectivity expenditures are protected. Sign in with your account to view live data.
            </p>
          </div>
          <button
            onClick={signIn}
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-mainetti-950/20 cursor-pointer"
          >
            <LogIn size={16} /> Sign In
          </button>
        </Card>
      )}

      {/* Sister Concern / Company Filter Bar */}
      <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-gray-100 dark:border-slate-800 shadow-xs space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase text-gray-400 tracking-wider flex items-center gap-1.5">
            <Building2 size={13} className="text-mainetti-800 dark:text-rose-400" />
            Filter Financial Ledger by Sister Concern
          </span>
          <span className="text-xs font-semibold text-gray-500 dark:text-slate-400">
            Active: {activeSisterConcern}
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
          <button
            onClick={() => setActiveSisterConcern("All")}
            className={cn(
              "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer",
              activeSisterConcern === "All"
                ? "bg-mainetti-800 text-white shadow-sm shadow-mainetti-950/20"
                : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-700"
            )}
          >
            <span>All Companies</span>
            <span className={cn(
              "px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums",
              activeSisterConcern === "All" ? "bg-white/20 text-white" : "bg-white dark:bg-slate-700 text-gray-700 dark:text-slate-200"
            )}>
              {assets.length}
            </span>
          </button>

          {(settings.sisterConcerns || []).map((sc) => {
            const count = getCompanyCount(sc.name);
            const isSelected = activeSisterConcern === sc.name;
            return (
              <button
                key={sc.id}
                onClick={() => setActiveSisterConcern(sc.name)}
                className={cn(
                  "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer",
                  isSelected
                    ? "bg-mainetti-800 text-white shadow-sm shadow-mainetti-950/20"
                    : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-700"
                )}
              >
                <span>{sc.name}</span>
                <span className={cn(
                  "px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums",
                  isSelected ? "bg-white/20 text-white" : "bg-white dark:bg-slate-700 text-gray-700 dark:text-slate-200"
                )}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Financial Metrics Cards Grid (Clean bordered cards, no border-l-4) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-gray-400 tracking-wider">Original CapEx</span>
            <div className="p-1.5 rounded-lg bg-mainetti-50 dark:bg-rose-950/40 text-mainetti-800 dark:text-rose-400">
              <Package size={15} />
            </div>
          </div>
          {loading ? (
            <div className="h-7 w-28 bg-gray-100 dark:bg-slate-800 rounded-lg animate-pulse mt-2.5" />
          ) : (
            <p className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white mt-2 truncate tabular-nums">
              {formatCurrency(totalOriginalCost)}
            </p>
          )}
          <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5 tabular-nums">{companyAssets.length} hardware units</p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-gray-400 tracking-wider">Net Book Value</span>
            <div className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
              <TrendingUp size={15} />
            </div>
          </div>
          {loading ? (
            <div className="h-7 w-28 bg-gray-100 dark:bg-slate-800 rounded-lg animate-pulse mt-2.5" />
          ) : (
            <p className="text-xl sm:text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-2 truncate tabular-nums">
              {formatCurrency(totalNetBookValue)}
            </p>
          )}
          <p className="text-xs text-emerald-600 dark:text-emerald-400/80 font-medium mt-0.5">Current depreciated value</p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-gray-400 tracking-wider">Acc. Depreciation</span>
            <div className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400">
              <TrendingDown size={15} />
            </div>
          </div>
          {loading ? (
            <div className="h-7 w-28 bg-gray-100 dark:bg-slate-800 rounded-lg animate-pulse mt-2.5" />
          ) : (
            <p className="text-xl sm:text-2xl font-bold text-amber-700 dark:text-amber-400 mt-2 truncate tabular-nums">
              {formatCurrency(totalAccumulatedDepreciation)}
            </p>
          )}
          <p className="text-xs text-amber-600 dark:text-amber-400/80 font-medium mt-0.5 tabular-nums">
            ~{formatCurrency(totalAnnualDepreciation)}/yr
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-gray-400 tracking-wider">Software OpEx</span>
            <div className="p-1.5 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400">
              <CreditCard size={15} />
            </div>
          </div>
          {loading ? (
            <div className="h-7 w-28 bg-gray-100 dark:bg-slate-800 rounded-lg animate-pulse mt-2.5" />
          ) : (
            <p className="text-xl sm:text-2xl font-bold text-purple-700 dark:text-purple-400 mt-2 truncate tabular-nums">
              {formatCurrency(totalLicenseCost)}
            </p>
          )}
          <p className="text-xs text-purple-600 dark:text-purple-400/80 font-medium mt-0.5 tabular-nums">~{formatCurrency(monthlySpend)}/mo</p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-gray-400 tracking-wider">ISP OpEx (Annual)</span>
            <div className="p-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400">
              <Wifi size={15} />
            </div>
          </div>
          {loading ? (
            <div className="h-7 w-28 bg-gray-100 dark:bg-slate-800 rounded-lg animate-pulse mt-2.5" />
          ) : (
            <p className="text-xl sm:text-2xl font-bold text-sky-700 dark:text-sky-400 mt-2 truncate tabular-nums">
              {formatCurrency(annualIspSpend)}
            </p>
          )}
          <p className="text-xs text-sky-600 dark:text-sky-400/80 font-medium mt-0.5 tabular-nums">
            {formatCurrency(monthlyIspSpend)}/mo ({companyIsps.length} lines)
          </p>
        </Card>
      </div>

      {/* Navigation View Tabs */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 bg-gray-100 dark:bg-slate-900 border border-transparent dark:border-slate-800 rounded-2xl w-fit">
        <button
          onClick={() => setActiveTab("overview")}
          className={cn(
            "px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-2 cursor-pointer",
            activeTab === "overview"
              ? "bg-white dark:bg-slate-800 text-mainetti-900 dark:text-white shadow-xs"
              : "text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-200"
          )}
        >
          <BarChart3 size={14} />
          <span>Spending Breakdown</span>
        </button>

        <button
          onClick={() => setActiveTab("depreciation")}
          className={cn(
            "px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-2 cursor-pointer",
            activeTab === "depreciation"
              ? "bg-white dark:bg-slate-800 text-mainetti-900 dark:text-white shadow-xs"
              : "text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-200"
          )}
        >
          <Calculator size={14} />
          <span className="tabular-nums">Depreciation Ledger ({companyAssets.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("renewals")}
          className={cn(
            "px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-2 cursor-pointer",
            activeTab === "renewals"
              ? "bg-white dark:bg-slate-800 text-mainetti-900 dark:text-white shadow-xs"
              : "text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-200"
          )}
        >
          <Calendar size={14} />
          <span className="tabular-nums">Renewals &amp; Contracts ({upcomingRenewals.length + ispRenewals.length})</span>
        </button>
      </div>

      {/* Tab 1: Spending Overview & Real Renewals */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="p-6 space-y-6">
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white">Capital (CapEx) vs Operating (OpEx) Allocation</h3>
              <p className="text-xs text-gray-400 mt-0.5">Real-time breakdown of hardware investments, software subscriptions, and ISP connectivity</p>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-bold tabular-nums">
                  <span className="text-gray-700 dark:text-slate-200 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-mainetti-800" />
                    Hardware Assets (CapEx)
                  </span>
                  <span className="text-gray-900 dark:text-white">{formatCurrency(totalOriginalCost)} ({hardwareSpendPercent}%)</span>
                </div>
                <div className="h-3 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-mainetti-800 rounded-full transition-all duration-700" 
                    style={{ width: `${hardwareSpendPercent}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-bold tabular-nums">
                  <span className="text-gray-700 dark:text-slate-200 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-purple-600" />
                    Software &amp; SaaS Subscriptions (Annual OpEx)
                  </span>
                  <span className="text-gray-900 dark:text-white">{formatCurrency(totalLicenseCost)} ({softwareSpendPercent}%)</span>
                </div>
                <div className="h-3 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-purple-600 rounded-full transition-all duration-700" 
                    style={{ width: `${softwareSpendPercent}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-bold tabular-nums">
                  <span className="text-gray-700 dark:text-slate-200 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-600" />
                    ISP Information (Annualized OpEx)
                  </span>
                  <span className="text-gray-900 dark:text-white">{formatCurrency(annualIspSpend)} ({ispSpendPercent}%)</span>
                </div>
                <div className="h-3 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-sky-600 rounded-full transition-all duration-700" 
                    style={{ width: `${ispSpendPercent}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-gray-100 dark:border-slate-800 grid grid-cols-2 gap-4 text-xs tabular-nums">
              <div className="p-3 bg-gray-50 dark:bg-slate-800/70 rounded-xl">
                <p className="text-[10px] font-bold uppercase text-gray-400">Total Combined Spend</p>
                <p className="text-base font-bold text-gray-900 dark:text-white mt-1">{formatCurrency(grandTotalExpenditure)}</p>
              </div>
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl">
                <p className="text-[10px] font-bold uppercase text-emerald-800 dark:text-emerald-300">Remaining Equity (NBV)</p>
                <p className="text-base font-bold text-emerald-700 dark:text-emerald-400 mt-1">{formatCurrency(totalNetBookValue)}</p>
              </div>
            </div>
          </Card>

          {/* Real Upcoming License & ISP Renewals */}
          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white">Upcoming License &amp; ISP Renewals</h3>
                <p className="text-xs text-gray-400 mt-0.5">Live renewal schedule across software and internet contracts</p>
              </div>
              <span className="text-xs font-bold text-mainetti-800 dark:text-rose-300 bg-mainetti-50 dark:bg-rose-950/50 px-2.5 py-1 rounded-lg tabular-nums">
                {upcomingRenewals.length + ispRenewals.length} Items
              </span>
            </div>

            <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
              {upcomingRenewals.length === 0 && ispRenewals.length === 0 ? (
                <div className="py-12 text-center text-gray-400 text-xs">
                  No software license or ISP contract renewal dates recorded for this company.
                </div>
              ) : (
                <>
                  {ispRenewals.map((isp) => (
                    <div
                      key={`isp-${isp.id}`}
                      className={cn(
                        "flex items-center justify-between p-3.5 rounded-xl border transition-all text-xs",
                        isp.isCritical || isp.isExpired
                          ? "bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900"
                          : "bg-gray-50 dark:bg-slate-800/60 border-gray-100 dark:border-slate-800"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                          <Wifi size={17} />
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-gray-900 dark:text-white truncate">{isp.providerName} — {isp.location}</p>
                          <p className="text-[11px] text-gray-500 dark:text-slate-400 font-medium tabular-nums">
                            {isp.daysUntil <= 0 ? (
                              <span className="text-red-600 dark:text-rose-400 font-bold">Contract expired {Math.abs(isp.daysUntil)}d ago</span>
                            ) : (
                              <span>Contract renews in <strong className="text-gray-900 dark:text-white">{isp.daysUntil}d</strong> ({formatDate(isp.contractExpiry!)})</span>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="font-bold text-gray-900 dark:text-white">{formatCurrency(isp.monthlyCost)}</p>
                        <span className="text-[10px] font-bold text-gray-400 uppercase">Monthly</span>
                      </div>
                    </div>
                  ))}
                  {upcomingRenewals.map((lic) => (
                    <div 
                      key={lic.id} 
                      className={cn(
                        "flex items-center justify-between p-3.5 rounded-xl border transition-all text-xs",
                        lic.isCritical
                          ? "bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900"
                          : "bg-gray-50 dark:bg-slate-800/60 border-gray-100 dark:border-slate-800"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={cn(
                          "w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-bold",
                          lic.isCritical ? "bg-amber-200 text-amber-900" : "bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300"
                        )}>
                          <FileText size={17} />
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-gray-900 dark:text-white truncate">{lic.name}</p>
                          <p className="text-[11px] text-gray-500 dark:text-slate-400 font-medium tabular-nums">
                            {lic.daysUntil < 0 ? (
                              <span className="text-red-600 dark:text-rose-400 font-bold">Expired {Math.abs(lic.daysUntil)} days ago</span>
                            ) : lic.daysUntil === 0 ? (
                              <span className="text-amber-700 dark:text-amber-400 font-bold">Expires Today</span>
                            ) : (
                              <span>Expires in <strong className="text-gray-900 dark:text-white">{lic.daysUntil} days</strong> ({formatDate(lic.expiryDate)})</span>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0 tabular-nums">
                        <p className="font-bold text-gray-900 dark:text-white">{formatCurrency(lic.cost || 0)}</p>
                        <span className="text-[10px] font-bold text-gray-400 uppercase">Annual</span>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Tab 2: Straight-Line Depreciation Schedule Ledger */}
      {activeTab === "depreciation" && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white">Straight-Line Depreciation Ledger</h3>
              <p className="text-xs text-gray-400 mt-0.5">
                Accounting formula: Annual Depreciation = Cost / Useful Life. Net Book Value = Cost - Accumulated Depreciation.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto rounded-xl border border-gray-100 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-950/95 backdrop-blur-xs">
                <tr className="border-b border-gray-100 dark:border-slate-800 text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                  <th className="px-4 py-3">Asset Details</th>
                  <th className="px-4 py-3">Purchase Date</th>
                  <th className="px-4 py-3">Useful Life</th>
                  <th className="px-4 py-3">Asset Age</th>
                  <th className="px-4 py-3 text-right">Original Cost</th>
                  <th className="px-4 py-3 text-right">Annual Depr.</th>
                  <th className="px-4 py-3 text-right">Acc. Depr.</th>
                  <th className="px-4 py-3 text-right">Net Book Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-slate-800/80 tabular-nums">
                {depreciationPagination.paginatedItems.map((asset) => (
                  <tr key={asset.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-bold text-gray-900 dark:text-white">{asset.name}</p>
                      <p className="text-[10px] font-mono font-medium text-gray-400 uppercase">{asset.serialNumber}</p>
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-slate-300 font-medium">
                      {asset.purchaseDate ? formatDate(asset.purchaseDate) : "N/A"}
                    </td>
                    <td className="px-4 py-3 text-gray-700 dark:text-slate-200 font-semibold">
                      {asset.usefulLife} Years
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-slate-300 font-medium">
                      {asset.ageInYears} yrs
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-gray-900 dark:text-white">
                      {formatCurrency(asset.cost)}
                    </td>
                    <td className="px-4 py-3 text-right text-amber-700 dark:text-amber-400 font-semibold">
                      {formatCurrency(asset.annualDepreciation)}/yr
                    </td>
                    <td className="px-4 py-3 text-right text-gray-600 dark:text-slate-300 font-medium">
                      {formatCurrency(asset.accumulatedDepreciation)}
                      <span className="text-[10px] text-gray-400 ml-1">({asset.depreciationPercent}%)</span>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(asset.netBookValue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {depreciatedAssets.length === 0 && (
            <div className="py-12 text-center text-gray-400 text-xs">
              No hardware assets found for this company to calculate depreciation.
            </div>
          )}

          <TablePagination
            totalItems={depreciationPagination.totalItems}
            pageSize={depreciationPagination.pageSize}
            currentPage={depreciationPagination.currentPage}
            onPageChange={depreciationPagination.setCurrentPage}
            onPageSizeChange={depreciationPagination.setPageSize}
            itemLabel="assets"
          />
        </Card>
      )}

      {/* Tab 3: Detailed Software License & ISP Contracts Table */}
      {activeTab === "renewals" && (
        <div className="space-y-6">
          <Card className="p-6 space-y-4">
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white">Software License Subscriptions &amp; Contract Renewals</h3>
              <p className="text-xs text-gray-400 mt-0.5">Manage software license commitments, expiration calendars, and cost liabilities</p>
            </div>

            <div className="overflow-x-auto max-h-[68vh] overflow-y-auto rounded-xl border border-gray-100 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-950/95 backdrop-blur-xs">
                  <tr className="border-b border-gray-100 dark:border-slate-800 text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                    <th className="px-4 py-3">Software / SaaS</th>
                    <th className="px-4 py-3">License Key</th>
                    <th className="px-4 py-3">Company</th>
                    <th className="px-4 py-3">Renewal Date</th>
                    <th className="px-4 py-3">Time Remaining</th>
                    <th className="px-4 py-3">Seat Compliance</th>
                    <th className="px-4 py-3 text-right">Subscription Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 dark:divide-slate-800/80 tabular-nums">
                  {renewalsPagination.paginatedItems.map((lic) => (
                    <tr key={lic.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-3 font-bold text-gray-900 dark:text-white">{lic.name}</td>
                      <td className="px-4 py-3 font-mono text-gray-500 dark:text-slate-400">{lic.licenseKey}</td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 bg-gray-100 dark:bg-slate-800 text-mainetti-900 dark:text-slate-200 rounded font-bold text-[10px]">
                          {lic.sisterConcern || defaultCompany}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-700 dark:text-slate-300 font-semibold">{formatDate(lic.expiryDate)}</td>
                      <td className="px-4 py-3">
                        {lic.isExpired ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-red-50 dark:bg-rose-950/50 text-red-700 dark:text-rose-300">
                            Expired
                          </span>
                        ) : lic.isCritical ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
                            {lic.daysUntil} days left
                          </span>
                        ) : (
                          <span className="text-gray-600 dark:text-slate-300 font-medium">{lic.daysUntil} days left</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                          {lic.complianceStatus || "Compliant"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-gray-900 dark:text-white">
                        {formatCurrency(lic.cost || 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePagination
              totalItems={renewalsPagination.totalItems}
              pageSize={renewalsPagination.pageSize}
              currentPage={renewalsPagination.currentPage}
              onPageChange={renewalsPagination.setCurrentPage}
              onPageSizeChange={renewalsPagination.setPageSize}
              itemLabel="licenses"
            />
          </Card>

          <Card className="p-6 space-y-4">
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white">ISP Connectivity OpEx Schedule ({companyIsps.length})</h3>
              <p className="text-xs text-gray-400 mt-0.5">Active broadband, dedicated fiber, and backup link recurring charges</p>
            </div>
            <div className="overflow-x-auto max-h-[68vh] overflow-y-auto rounded-xl border border-gray-100 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-950/95 backdrop-blur-xs">
                  <tr className="border-b border-gray-100 dark:border-slate-800 text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                    <th className="px-4 py-3">ISP Provider</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Company</th>
                    <th className="px-4 py-3">Bandwidth</th>
                    <th className="px-4 py-3">Contract Expiry</th>
                    <th className="px-4 py-3 text-right">Monthly Bill</th>
                    <th className="px-4 py-3 text-right">Annualized</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 dark:divide-slate-800/80 tabular-nums">
                  {ispPagination.paginatedItems.map((isp) => (
                    <tr key={isp.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-3 font-bold text-gray-900 dark:text-white">{isp.providerName}</td>
                      <td className="px-4 py-3 text-gray-700 dark:text-slate-300">{isp.location}</td>
                      <td className="px-4 py-3 text-gray-600 dark:text-slate-400">{isp.sisterConcern || defaultCompany}</td>
                      <td className="px-4 py-3 text-gray-700 dark:text-slate-300">{isp.bandwidth || "—"}</td>
                      <td className="px-4 py-3 text-gray-600 dark:text-slate-400">
                        {isp.contractExpiry ? formatDate(isp.contractExpiry) : "Monthly / Rolling"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-gray-900 dark:text-white">
                        {formatCurrency(isp.monthlyCost)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-sky-700 dark:text-sky-400">
                        {formatCurrency(isp.monthlyCost * 12)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePagination
              totalItems={ispPagination.totalItems}
              pageSize={ispPagination.pageSize}
              currentPage={ispPagination.currentPage}
              onPageChange={ispPagination.setCurrentPage}
              onPageSizeChange={ispPagination.setPageSize}
              itemLabel="ISP connections"
            />
          </Card>
        </div>
      )}
    </div>
  );
}
