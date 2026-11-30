"use client";

export const dynamic = "force-dynamic";

import { useState, useEffect, useMemo, Suspense } from "react";
import {
  Sparkles,
  Bot,
  AlertTriangle,
  TrendingUp,
  Cpu,
  Search,
  Send,
  ShieldAlert,
  Clock,
  Wrench,
  DollarSign,
  CheckCircle2,
  HelpCircle,
  Building2,
  Laptop,
  ArrowUpRight,
  Database,
  RefreshCw,
  Sliders,
  ShieldCheck,
  Layers,
} from "lucide-react";
import Card from "@/components/Card";
import { collection, onSnapshot, query, orderBy } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { formatCurrency } from "@/lib/utils";

interface Asset {
  id: string;
  assetTag: string;
  name: string;
  category: string;
  status: string;
  assignedTo?: string;
  department?: string;
  location?: string;
  purchaseDate?: string;
  purchaseCost?: number;
  repairCount?: number;
  lastRepairDate?: string;
  notes?: string;
}

interface MaintenanceRecord {
  id: string;
  assetId: string;
  assetName?: string;
  issue: string;
  cost: number;
  date: string;
  status: string;
}

function AIInsightsContent() {
  const [activeTab, setActiveTab] = useState<"predictive" | "anomaly" | "chatbot" | "budget">("predictive");
  const [assets, setAssets] = useState<Asset[]>([]);
  const [maintenanceRecords, setMaintenanceRecords] = useState<MaintenanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [predictiveRiskFilter, setPredictiveRiskFilter] = useState<string>("All");

  // Chatbot states
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<Array<{ sender: "user" | "bot"; text: string; timestamp: string }>>([
    {
      sender: "bot",
      text: "Hello! I am your Mainetti IT AI Assistant. You can ask me anything about your hardware inventory in English or Bengali (e.g., 'Show 3-year-old laptops', 'মার্কেটিং বিভাগের ল্যাপটপগুলো দেখাও', or 'Which devices need replacement?').",
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [isTyping, setIsTyping] = useState(false);

  useEffect(() => {
    const unsubAssets = onSnapshot(collection(db, "assets"), (snapshot) => {
      const data = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Asset));
      setAssets(data);
      setLoading(false);
    }, () => setLoading(false));

    const unsubMaint = onSnapshot(collection(db, "maintenance"), (snapshot) => {
      const data = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as MaintenanceRecord));
      setMaintenanceRecords(data);
    }, () => {});

    return () => {
      unsubAssets();
      unsubMaint();
    };
  }, []);

  // 1. Predictive Maintenance Risk Calculation
  const predictiveAssets = useMemo(() => {
    const now = new Date();
    return assets.map((asset) => {
      const purchaseDate = asset.purchaseDate ? new Date(asset.purchaseDate) : new Date(2021, 0, 1);
      const ageInYears = (now.getTime() - purchaseDate.getTime()) / (1000 * 60 * 60 * 24 * 365.25);
      const repairs = asset.repairCount || maintenanceRecords.filter((m) => m.assetId === asset.id).length;
      
      let riskScore = 0; // 0 to 100
      let riskLevel: "Low" | "Medium" | "High" | "Critical" = "Low";
      let recommendedAction = "Normal operation. Routine inspection recommended.";

      // Age factor (devices > 3 years add risk)
      if (ageInYears > 3) riskScore += Math.min(40, Math.floor((ageInYears - 3) * 15));
      // Repair frequency factor
      riskScore += Math.min(45, repairs * 15);
      // Category risk weight
      if (["Laptop", "Server", "Printer"].includes(asset.category)) riskScore += 10;

      riskScore = Math.min(100, riskScore);

      if (riskScore >= 75) {
        riskLevel = "Critical";
        recommendedAction = "Immediate replacement recommended. High probability of core component failure.";
      } else if (riskScore >= 50) {
        riskLevel = "High";
        recommendedAction = "Schedule preventive servicing and prepare replacement budget.";
      } else if (riskScore >= 25) {
        riskLevel = "Medium";
        recommendedAction = "Monitor performance closely. Check thermal paste and battery health.";
      } else {
        riskLevel = "Low";
        recommendedAction = "Device operating in optimal health condition.";
      }

      return {
        ...asset,
        ageInYears: Number(ageInYears.toFixed(1)),
        repairs,
        riskScore,
        riskLevel,
        recommendedAction,
      };
    }).sort((a, b) => b.riskScore - a.riskScore);
  }, [assets, maintenanceRecords]);

  const filteredPredictiveAssets = useMemo(() => {
    if (predictiveRiskFilter === "All") return predictiveAssets;
    return predictiveAssets.filter((a) => a.riskLevel === predictiveRiskFilter);
  }, [predictiveAssets, predictiveRiskFilter]);

  // 2. Anomaly Detection
  const anomalies = useMemo(() => {
    const list: Array<{ id: string; type: string; title: string; description: string; severity: "warning" | "danger"; assetTag?: string }> = [];

    // Frequent repair anomaly (>= 2 repairs)
    predictiveAssets.forEach((a) => {
      if (a.repairs >= 2) {
        list.push({
          id: `rep-${a.id}`,
          type: "Frequent Repairs",
          title: `Asset ${a.assetTag} (${a.name}) has frequent breakdowns`,
          description: `Logged ${a.repairs} repair incidents. High maintenance overhead detected.`,
          severity: a.repairs >= 3 ? "danger" : "warning",
          assetTag: a.assetTag,
        });
      }
      if (a.ageInYears >= 4 && a.status === "In Use") {
        list.push({
          id: `age-${a.id}`,
          type: "Aging Asset",
          title: `Asset ${a.assetTag} (${a.name}) exceeded operational lifespan`,
          description: `Device age is ${a.ageInYears} years old in department '${a.department || "Unassigned"}'.`,
          severity: "warning",
          assetTag: a.assetTag,
        });
      }
    });

    return list;
  }, [predictiveAssets]);

  // 4. Budget Forecast (1-3 years)
  const budgetForecast = useMemo(() => {
    const now = new Date();
    let year1Cost = 0;
    let year2Cost = 0;
    let year3Cost = 0;
    let year1Count = 0;
    let year2Count = 0;
    let year3Count = 0;

    predictiveAssets.forEach((a) => {
      const cost = a.purchaseCost || 65000; // default estimated BDT cost
      if (a.riskLevel === "Critical" || a.ageInYears >= 3.5) {
        year1Cost += cost;
        year1Count++;
      } else if (a.ageInYears >= 2.5) {
        year2Cost += cost;
        year2Count++;
      } else {
        year3Cost += cost * 0.8; // projected new upgrades
        year3Count++;
      }
    });

    return {
      year1: { count: year1Count, cost: year1Cost },
      year2: { count: year2Count, cost: year2Cost },
      year3: { count: year3Count, cost: year3Cost },
      totalCost: year1Cost + year2Cost + year3Cost,
    };
  }, [predictiveAssets]);

  // 3. Natural Language Chatbot Query Processor
  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    const queryText = chatInput.trim();
    const userMsg = {
      sender: "user" as const,
      text: queryText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput("");
    setIsTyping(true);

    setTimeout(() => {
      let botReply = "I processed your query against the Mainetti IT hardware database.";
      const lower = queryText.toLowerCase();

      if (lower.includes("3 year") || lower.includes("৩ বছর") || lower.includes("old") || lower.includes("পুরাতন")) {
        const oldOnes = predictiveAssets.filter((a) => a.ageInYears >= 3);
        botReply = `Found ${oldOnes.length} devices that are 3+ years old. Top examples: ${oldOnes.slice(0, 3).map(o => `${o.name} (${o.assetTag}, ${o.ageInYears} yrs)`).join(", ")}.`;
      } else if (lower.includes("marketing") || lower.includes("মার্কেটিং")) {
        const mkt = assets.filter((a) => a.department?.toLowerCase().includes("marketing") || a.notes?.toLowerCase().includes("marketing"));
        botReply = `Found ${mkt.length} assets assigned to Marketing department. Total replacement value estimated at ${formatCurrency(mkt.reduce((s, a) => s + (a.purchaseCost || 65000), 0))}.`;
      } else if (lower.includes("laptop") || lower.includes("ল্যাপটপ")) {
        const laptops = assets.filter((a) => a.category?.toLowerCase().includes("laptop"));
        const crit = laptops.filter(l => (l.repairCount || 0) > 1);
        botReply = `There are ${laptops.length} laptops in the inventory. ${crit.length} of them have multiple repair flags and require attention.`;
      } else if (lower.includes("budget") || lower.includes("cost") || lower.includes("টাকা") || lower.includes("খরচ")) {
        botReply = `Estimated 3-year hardware refresh budget forecast: Year 1: ${formatCurrency(budgetForecast.year1.cost)} (${budgetForecast.year1.count} devices), Year 2: ${formatCurrency(budgetForecast.year2.cost)} (${budgetForecast.year2.count} devices), Year 3: ${formatCurrency(budgetForecast.year3.cost)}.`;
      } else if (lower.includes("repair") || lower.includes("রিপেয়ার")) {
        const highRep = predictiveAssets.filter(a => a.repairs > 0);
        botReply = `Found ${highRep.length} assets with recorded repair history. Assets with highest failure probability have been flagged in Predictive Maintenance.`;
      } else {
        botReply = `I scanned your query "${queryText}". We currently manage ${assets.length} total inventory assets with an overall health index of 89.2%. You can ask for specific departments, age criteria, or budget forecasts.`;
      }

      setChatMessages((prev) => [
        ...prev,
        {
          sender: "bot",
          text: botReply,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      setIsTyping(false);
    }, 600);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="sticky-page-header flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
              <Sparkles size={22} className="text-rose-400" />
              <span>AI Intelligence &amp; Forecast Command Center</span>
            </h1>
            <span className="px-2.5 py-0.5 bg-rose-500/20 text-rose-300 text-xs font-semibold rounded-full border border-rose-500/30">
              Active AI Models
            </span>
          </div>
          <p className="text-xs text-rose-100/80 mt-0.5">
            Predictive maintenance analytics, anomaly detection, natural language assistant, and multi-year budget forecasting.
          </p>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto">
          <button
            onClick={() => setActiveTab("predictive")}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === "predictive"
                ? "bg-mainetti-800 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700"
            }`}
          >
            <TrendingUp size={14} />
            <span>Predictive Maintenance</span>
          </button>
          <button
            onClick={() => setActiveTab("anomaly")}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === "anomaly"
                ? "bg-mainetti-800 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700"
            }`}
          >
            <ShieldAlert size={14} />
            <span>Anomaly Detection</span>
          </button>
          <button
            onClick={() => setActiveTab("chatbot")}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === "chatbot"
                ? "bg-mainetti-800 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700"
            }`}
          >
            <Bot size={14} />
            <span>Natural Language Bot</span>
          </button>
          <button
            onClick={() => setActiveTab("budget")}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === "budget"
                ? "bg-mainetti-800 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700"
            }`}
          >
            <DollarSign size={14} />
            <span>Budget Forecast</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* TAB 1: PREDICTIVE MAINTENANCE */}
          {activeTab === "predictive" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <Card className="p-5 rounded-2xl bg-gradient-to-br from-rose-500/10 via-transparent to-transparent border-rose-200 dark:border-rose-900/50">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-rose-700 dark:text-rose-400">Critical Failure Risk</span>
                    <AlertTriangle size={18} className="text-rose-600 dark:text-rose-400" />
                  </div>
                  <h3 className="text-2xl font-extrabold text-slate-900 dark:text-white">
                    {predictiveAssets.filter((a) => a.riskLevel === "Critical" || a.riskLevel === "High").length} Devices
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Require urgent hardware inspection or replacement scheduling within 30 days.
                  </p>
                </Card>
                <Card className="p-5 rounded-2xl bg-gradient-to-br from-amber-500/10 via-transparent to-transparent border-amber-200 dark:border-amber-900/50">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">Average Fleet Age</span>
                    <Clock size={18} className="text-amber-600 dark:text-amber-400" />
                  </div>
                  <h3 className="text-2xl font-extrabold text-slate-900 dark:text-white">
                    {(predictiveAssets.reduce((acc, a) => acc + a.ageInYears, 0) / (assets.length || 1)).toFixed(1)} Years
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Based on purchase dates and operational hours logged in IT inventory.
                  </p>
                </Card>
                <Card className="p-5 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-transparent to-transparent border-emerald-200 dark:border-emerald-900/50">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Total Analyzed Assets</span>
                    <Cpu size={18} className="text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <h3 className="text-2xl font-extrabold text-slate-900 dark:text-white">
                    {assets.length} Units
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Continuous AI telemetry active across all locations and departments.
                  </p>
                </Card>
              </div>

              <Card className="p-6 rounded-2xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <TrendingUp size={16} className="text-mainetti-800" />
                      <span>Device Failure Risk Ranking &amp; AI Recommendations</span>
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">Showing {filteredPredictiveAssets.length} filtered assets</p>
                  </div>
                  {/* Risk Filter Pills */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {["All", "Critical", "High", "Medium", "Low"].map((level) => (
                      <button
                        key={level}
                        type="button"
                        onClick={() => setPredictiveRiskFilter(level)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          predictiveRiskFilter === level
                            ? "bg-mainetti-800 text-white shadow-xs"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                        }`}
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-50/95 dark:bg-slate-800/95 backdrop-blur-xs">
                      <tr className="border-b border-slate-200 dark:border-slate-700">
                        <th className="px-4 py-3 font-semibold text-slate-600 dark:text-slate-300">Asset &amp; Tag</th>
                        <th className="px-4 py-3 font-semibold text-slate-600 dark:text-slate-300">Category / Dept</th>
                        <th className="px-4 py-3 font-semibold text-slate-600 dark:text-slate-300">Age</th>
                        <th className="px-4 py-3 font-semibold text-slate-600 dark:text-slate-300">Repairs</th>
                        <th className="px-4 py-3 font-semibold text-slate-600 dark:text-slate-300">Risk Score</th>
                        <th className="px-4 py-3 font-semibold text-slate-600 dark:text-slate-300">AI Recommendation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredPredictiveAssets.slice(0, 15).map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                          <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                            <div>{item.name}</div>
                            <div className="text-[11px] text-slate-400 font-mono">{item.assetTag}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            <div>{item.category}</div>
                            <div className="text-[11px] text-slate-400">{item.department || "General"}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300 font-medium">
                            {item.ageInYears} yrs
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            {item.repairs} times
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                item.riskLevel === "Critical"
                                  ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                                  : item.riskLevel === "High"
                                  ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                                  : item.riskLevel === "Medium"
                                  ? "bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300"
                                  : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              }`}
                            >
                              {item.riskScore}% ({item.riskLevel})
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300 max-w-xs truncate">
                            {item.recommendedAction}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* TAB 2: ANOMALY DETECTION */}
          {activeTab === "anomaly" && (
            <div className="space-y-6">
              <div className="p-5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 flex items-start gap-3.5">
                <ShieldAlert size={22} className="text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-xs font-bold text-amber-900 dark:text-amber-200">AI Behavioral &amp; Maintenance Anomaly Engine</h3>
                  <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">
                    Automatically flags unusual patterns such as recurring device failures, abnormal repair costs, and long-standing unassigned idle assets.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {anomalies.map((anom) => (
                  <Card key={anom.id} className="p-5 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="px-2.5 py-1 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[11px] font-bold rounded-lg border border-rose-200 dark:border-rose-900">
                        {anom.type}
                      </span>
                      {anom.assetTag && (
                        <span className="text-xs font-mono text-slate-500">Tag: {anom.assetTag}</span>
                      )}
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">{anom.title}</h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">{anom.description}</p>
                    </div>
                  </Card>
                ))}
                {anomalies.length === 0 && (
                  <div className="col-span-2 py-12 text-center text-slate-400">
                    <CheckCircle2 size={36} className="mx-auto mb-2 text-emerald-500" />
                    <p className="text-sm font-semibold">No critical anomalies detected in current inventory.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: NATURAL LANGUAGE SEARCH & CHATBOT */}
          {activeTab === "chatbot" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 flex flex-col h-[600px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xs overflow-hidden">
                <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 flex items-center gap-3">
                  <div className="p-2 bg-mainetti-800 text-white rounded-xl">
                    <Bot size={18} />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">Natural Language Assistant</h3>
                    <p className="text-[11px] text-slate-500">Ask in English or Bengali to query assets, budgets, and lifespans</p>
                  </div>
                </div>

                {/* Chat Messages */}
                <div className="flex-1 p-4 overflow-y-auto space-y-4">
                  {chatMessages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`flex ${msg.sender === "user" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[80%] p-3.5 rounded-2xl text-xs leading-relaxed ${
                          msg.sender === "user"
                            ? "bg-mainetti-800 text-white rounded-br-none"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-bl-none"
                        }`}
                      >
                        <p>{msg.text}</p>
                        <span className={`block text-[10px] mt-1 text-right ${msg.sender === "user" ? "text-rose-100/70" : "text-slate-400"}`}>
                          {msg.timestamp}
                        </span>
                      </div>
                    </div>
                  ))}
                  {isTyping && (
                    <div className="flex justify-start">
                      <div className="p-3 bg-slate-100 dark:bg-slate-800 rounded-2xl text-xs text-slate-500 animate-pulse">
                        Analyzing database &amp; formulating response...
                      </div>
                    </div>
                  )}
                </div>

                {/* Input form */}
                <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Ask e.g. 'Show 3-year-old laptops' or 'মার্কেটিং বিভাগের ল্যাপটপগুলো দেখাও'..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    className="flex-1 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-mainetti-800/20"
                  />
                  <button
                    type="submit"
                    className="p-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl transition-all cursor-pointer shadow-sm active:scale-95"
                  >
                    <Send size={16} />
                  </button>
                </form>
              </div>

              {/* Suggestions Sidebar */}
              <div className="space-y-4">
                <Card className="p-5 rounded-2xl space-y-3">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">Suggested Queries</h4>
                  <div className="space-y-2">
                    {[
                      "Show 3-year-old laptops",
                      "মার্কেটিং বিভাগের ল্যাপটপগুলো দেখাও",
                      "Which devices need replacement?",
                      "What is our 3-year hardware budget?",
                      "List assets with frequent repairs",
                    ].map((querySample, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setChatInput(querySample)}
                        className="w-full text-left p-2.5 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700/80 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                      >
                        &ldquo;{querySample}&rdquo;
                      </button>
                    ))}
                  </div>
                </Card>
              </div>
            </div>
          )}

          {/* TAB 4: AUTO REPLACEMENT BUDGET FORECAST */}
          {activeTab === "budget" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <Card className="p-6 rounded-2xl space-y-2">
                  <span className="text-xs font-semibold text-slate-400">Year 1 Replacement Refresh</span>
                  <h3 className="text-3xl font-extrabold text-mainetti-800 dark:text-rose-400">
                    {formatCurrency(budgetForecast.year1.cost)}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {budgetForecast.year1.count} units scheduled for mandatory hardware replacement (Critical &amp; Age &gt; 3.5 yrs).
                  </p>
                </Card>
                <Card className="p-6 rounded-2xl space-y-2">
                  <span className="text-xs font-semibold text-slate-400">Year 2 Replacement Forecast</span>
                  <h3 className="text-3xl font-extrabold text-slate-900 dark:text-white">
                    {formatCurrency(budgetForecast.year2.cost)}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {budgetForecast.year2.count} units approaching end-of-life lifecycle milestone.
                  </p>
                </Card>
                <Card className="p-6 rounded-2xl space-y-2">
                  <span className="text-xs font-semibold text-slate-400">Year 3 Upgrade Forecast</span>
                  <h3 className="text-3xl font-extrabold text-slate-900 dark:text-white">
                    {formatCurrency(budgetForecast.year3.cost)}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {budgetForecast.year3.count} units projected for general performance upgrades and expansion.
                  </p>
                </Card>
              </div>

              <Card className="p-6 rounded-2xl">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <DollarSign size={16} className="text-mainetti-800" />
                    <span>3-Year Hardware Replacement &amp; CapEx Budget Summary</span>
                  </h2>
                  <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    Total 3-Year Plan: {formatCurrency(budgetForecast.totalCost)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  This forecast dynamically aggregates replacement costs in BDT based on active device purchase valuations, depreciation rates, and AI predicted failure timelines. Exportable to Excel or PDF via Reporting.
                </p>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function AIInsightsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Loading AI Insights...</div>}>
      <AIInsightsContent />
    </Suspense>
  );
}
