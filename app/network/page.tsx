"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Network,
  Server,
  Router,
  Shield,
  Wifi,
  Plus,
  Search,
  Download,
  Pencil,
  Trash2,
  Building2,
  MapPin,
  Check,
  X,
  FileSpreadsheet,
  Loader2,
  Layers,
  Cpu,
  Globe,
} from "lucide-react";
import Card from "@/components/Card";
import Modal from "@/components/Modal";
import TablePagination, { usePagination } from "@/components/TablePagination";
import { db } from "@/lib/firebase";
import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
} from "@/lib/data-client";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { useToast } from "@/context/ToastContext";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import { downloadCsv } from "@/lib/google-sheets";
import { cn, matchesSisterConcern, isValidIpv4 } from "@/lib/utils";

interface NetworkDevice {
  id: string;
  deviceName: string;
  deviceType: "Core Router" | "Managed Switch" | "Firewall" | "Access Point" | "Patch Panel" | "Gateway" | "Server";
  brandModel: string;
  sisterConcern: string;
  location: string;
  ipAddress: string;
  macAddress?: string;
  vlanId?: string;
  rackUnit?: string;
  status: "Online" | "Maintenance" | "Offline" | "Spare";
  serialNumber?: string;
  notes?: string;
  createdAt?: any;
  updatedAt?: any;
}

interface IpSubnetRecord {
  id: string;
  subnetName: string;
  cidr: string; // e.g. 192.168.10.0/24
  vlanId: string;
  gatewayIp: string;
  sisterConcern: string;
  location: string;
  purpose: string;
  dhcpRange?: string;
  notes?: string;
}

const DEVICE_TYPES: NetworkDevice["deviceType"][] = [
  "Core Router",
  "Managed Switch",
  "Firewall",
  "Access Point",
  "Patch Panel",
  "Gateway",
  "Server",
];

const DEVICE_STATUSES: NetworkDevice["status"][] = [
  "Online",
  "Maintenance",
  "Offline",
  "Spare",
];

export default function NetworkInfrastructurePage() {
  const { user } = useAuth();
  const { settings, formatCurrency, activeSisterConcern, setActiveSisterConcern } = useSettings();
  const { toast } = useToast();

  const defaultCompany =
    settings.sisterConcerns?.find((sc) => sc.isDefault)?.name ||
    settings.sisterConcerns?.[0]?.name ||
    settings.companyName ||
    "Mainetti Bangladesh Ltd.";

  const [devices, setDevices] = useState<NetworkDevice[]>([]);
  const [subnets, setSubnets] = useState<IpSubnetRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<"devices" | "subnets" | "topology">("devices");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All");

  // Device Modal
  const [isDeviceModalOpen, setIsDeviceModalOpen] = useState(false);
  const [editingDevice, setEditingDevice] = useState<NetworkDevice | null>(null);
  const [savingDevice, setSavingDevice] = useState(false);
  const [deviceForm, setDeviceForm] = useState({
    deviceName: "",
    deviceType: "Managed Switch" as NetworkDevice["deviceType"],
    brandModel: "",
    sisterConcern: defaultCompany,
    location: "",
    ipAddress: "",
    macAddress: "",
    vlanId: "",
    rackUnit: "",
    status: "Online" as NetworkDevice["status"],
    serialNumber: "",
    notes: "",
  });

  // Subnet Modal
  const [isSubnetModalOpen, setIsSubnetModalOpen] = useState(false);
  const [editingSubnet, setEditingSubnet] = useState<IpSubnetRecord | null>(null);
  const [savingSubnet, setSavingSubnet] = useState(false);
  const [subnetForm, setSubnetForm] = useState({
    subnetName: "",
    cidr: "",
    vlanId: "",
    gatewayIp: "",
    sisterConcern: defaultCompany,
    location: "",
    purpose: "",
    dhcpRange: "",
    notes: "",
  });

  // Delete Target
  const [deleteTarget, setDeleteTarget] = useState<
    { type: "device"; item: NetworkDevice } | { type: "subnet"; item: IpSubnetRecord } | null
  >(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    const unsubDev = onSnapshot(
      collection(db, "network_devices"),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as NetworkDevice[];
        rows.sort((a, b) => (a.deviceName || "").localeCompare(b.deviceName || ""));
        setDevices(rows);
        setLoading(false);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, "network_devices");
        } catch {}
        setLoading(false);
      }
    );

    const unsubSub = onSnapshot(
      collection(db, "network_subnets"),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as IpSubnetRecord[];
        rows.sort((a, b) => (a.subnetName || "").localeCompare(b.subnetName || ""));
        setSubnets(rows);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, "network_subnets");
        } catch {}
      }
    );

    return () => {
      unsubDev();
      unsubSub();
    };
  }, [user]);

  const companyDevices = useMemo(() => {
    return devices.filter((d) =>
      matchesSisterConcern(d.sisterConcern, activeSisterConcern, defaultCompany)
    );
  }, [devices, activeSisterConcern, defaultCompany]);

  const companySubnets = useMemo(() => {
    return subnets.filter((s) =>
      matchesSisterConcern(s.sisterConcern, activeSisterConcern, defaultCompany)
    );
  }, [subnets, activeSisterConcern, defaultCompany]);

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companyDevices.filter((d) => {
      if (statusFilter !== "All" && d.status !== statusFilter) return false;
      if (typeFilter !== "All" && d.deviceType !== typeFilter) return false;
      if (!q) return true;
      return (
        d.deviceName?.toLowerCase().includes(q) ||
        d.brandModel?.toLowerCase().includes(q) ||
        d.ipAddress?.toLowerCase().includes(q) ||
        d.location?.toLowerCase().includes(q) ||
        d.macAddress?.toLowerCase().includes(q)
      );
    });
  }, [companyDevices, statusFilter, typeFilter, search]);

  const filteredSubnets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companySubnets.filter((s) => {
      if (!q) return true;
      return (
        s.subnetName?.toLowerCase().includes(q) ||
        s.cidr?.toLowerCase().includes(q) ||
        s.vlanId?.toLowerCase().includes(q) ||
        s.gatewayIp?.toLowerCase().includes(q) ||
        s.purpose?.toLowerCase().includes(q)
      );
    });
  }, [companySubnets, search]);

  const pDevices = usePagination(filteredDevices, 25);
  const pSubnets = usePagination(filteredSubnets, 25);

  const kpis = useMemo(() => {
    const onlineCount = companyDevices.filter((d) => d.status === "Online").length;
    const maintCount = companyDevices.filter((d) => d.status === "Maintenance").length;
    const offlineCount = companyDevices.filter((d) => d.status === "Offline").length;
    const switchesCount = companyDevices.filter((d) => d.deviceType.includes("Switch")).length;
    const routersCount = companyDevices.filter((d) => d.deviceType.includes("Router")).length;
    const firewallsCount = companyDevices.filter((d) => d.deviceType.includes("Firewall")).length;

    return {
      totalDevices: companyDevices.length,
      onlineCount,
      maintCount,
      offlineCount,
      switchesCount,
      routersCount,
      firewallsCount,
      totalSubnets: companySubnets.length,
    };
  }, [companyDevices, companySubnets]);

  // Device modal handlers
  const openAddDeviceModal = () => {
    setEditingDevice(null);
    setDeviceForm({
      deviceName: "",
      deviceType: "Managed Switch",
      brandModel: "",
      sisterConcern: activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany,
      location: "",
      ipAddress: "",
      macAddress: "",
      vlanId: "",
      rackUnit: "",
      status: "Online",
      serialNumber: "",
      notes: "",
    });
    setIsDeviceModalOpen(true);
  };

  const openEditDeviceModal = (d: NetworkDevice) => {
    setEditingDevice(d);
    setDeviceForm({
      deviceName: d.deviceName || "",
      deviceType: d.deviceType || "Managed Switch",
      brandModel: d.brandModel || "",
      sisterConcern: d.sisterConcern || defaultCompany,
      location: d.location || "",
      ipAddress: d.ipAddress || "",
      macAddress: d.macAddress || "",
      vlanId: d.vlanId || "",
      rackUnit: d.rackUnit || "",
      status: d.status || "Online",
      serialNumber: d.serialNumber || "",
      notes: d.notes || "",
    });
    setIsDeviceModalOpen(true);
  };

  const handleSaveDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deviceForm.deviceName.trim()) return;
    if (deviceForm.ipAddress.trim() && !isValidIpv4(deviceForm.ipAddress)) {
      toast.error("Invalid IP Address", "Please enter a valid IPv4 address.");
      return;
    }
    setSavingDevice(true);
    try {
      const payload = {
        deviceName: deviceForm.deviceName.trim(),
        deviceType: deviceForm.deviceType,
        brandModel: deviceForm.brandModel.trim(),
        sisterConcern: deviceForm.sisterConcern || defaultCompany,
        location: deviceForm.location.trim(),
        ipAddress: deviceForm.ipAddress.trim(),
        macAddress: deviceForm.macAddress.trim(),
        vlanId: deviceForm.vlanId.trim(),
        rackUnit: deviceForm.rackUnit.trim(),
        status: deviceForm.status,
        serialNumber: deviceForm.serialNumber.trim(),
        notes: deviceForm.notes.trim(),
        updatedAt: serverTimestamp(),
      };

      if (editingDevice) {
        await updateDoc(doc(db, "network_devices", editingDevice.id), payload);
        toast.success("Network device updated", payload.deviceName);
      } else {
        await addDoc(collection(db, "network_devices"), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast.success("Network device added", payload.deviceName);
      }
      setIsDeviceModalOpen(false);
    } catch (err: any) {
      toast.error("Failed to save network device", err?.message);
    } finally {
      setSavingDevice(false);
    }
  };

  // Subnet modal handlers
  const openAddSubnetModal = () => {
    setEditingSubnet(null);
    setSubnetForm({
      subnetName: "",
      cidr: "",
      vlanId: "",
      gatewayIp: "",
      sisterConcern: activeSisterConcern !== "All" ? activeSisterConcern : defaultCompany,
      location: "",
      purpose: "",
      dhcpRange: "",
      notes: "",
    });
    setIsSubnetModalOpen(true);
  };

  const openEditSubnetModal = (s: IpSubnetRecord) => {
    setEditingSubnet(s);
    setSubnetForm({
      subnetName: s.subnetName || "",
      cidr: s.cidr || "",
      vlanId: s.vlanId || "",
      gatewayIp: s.gatewayIp || "",
      sisterConcern: s.sisterConcern || defaultCompany,
      location: s.location || "",
      purpose: s.purpose || "",
      dhcpRange: s.dhcpRange || "",
      notes: s.notes || "",
    });
    setIsSubnetModalOpen(true);
  };

  const handleSaveSubnet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subnetForm.subnetName.trim() || !subnetForm.cidr.trim()) return;
    setSavingSubnet(true);
    try {
      const payload = {
        subnetName: subnetForm.subnetName.trim(),
        cidr: subnetForm.cidr.trim(),
        vlanId: subnetForm.vlanId.trim(),
        gatewayIp: subnetForm.gatewayIp.trim(),
        sisterConcern: subnetForm.sisterConcern || defaultCompany,
        location: subnetForm.location.trim(),
        purpose: subnetForm.purpose.trim(),
        dhcpRange: subnetForm.dhcpRange.trim(),
        notes: subnetForm.notes.trim(),
        updatedAt: serverTimestamp(),
      };

      if (editingSubnet) {
        await updateDoc(doc(db, "network_subnets", editingSubnet.id), payload);
        toast.success("IP Subnet updated", payload.subnetName);
      } else {
        await addDoc(collection(db, "network_subnets"), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast.success("IP Subnet added", payload.subnetName);
      }
      setIsSubnetModalOpen(false);
    } catch (err: any) {
      toast.error("Failed to save IP subnet", err?.message);
    } finally {
      setSavingSubnet(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      if (deleteTarget.type === "device") {
        await deleteDoc(doc(db, "network_devices", deleteTarget.item.id));
        toast.success("Network device deleted");
      } else {
        await deleteDoc(doc(db, "network_subnets", deleteTarget.item.id));
        toast.success("IP Subnet deleted");
      }
      setDeleteTarget(null);
    } catch (err: any) {
      toast.error("Delete failed", err?.message);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExportCsv = () => {
    if (activeTab === "devices") {
      const headers = [
        "Device Name",
        "Type",
        "Brand & Model",
        "Sister Concern",
        "Location",
        "IP Address",
        "MAC Address",
        "VLAN ID",
        "Rack Unit",
        "Status",
        "Serial Number",
        "Notes",
      ];
      const rows = filteredDevices.map((d) => [
        `"${d.deviceName || ""}"`,
        `"${d.deviceType || ""}"`,
        `"${d.brandModel || ""}"`,
        `"${d.sisterConcern || ""}"`,
        `"${d.location || ""}"`,
        `"${d.ipAddress || ""}"`,
        `"${d.macAddress || ""}"`,
        `"${d.vlanId || ""}"`,
        `"${d.rackUnit || ""}"`,
        `"${d.status || ""}"`,
        `"${d.serialNumber || ""}"`,
        `"${d.notes || ""}"`,
      ]);
      downloadCsv(`Network_Devices_${new Date().toISOString().split("T")[0]}.csv`, headers, rows);
      toast.success("Devices CSV exported");
    } else {
      const headers = [
        "Subnet Name",
        "CIDR",
        "VLAN ID",
        "Gateway IP",
        "Sister Concern",
        "Location",
        "Purpose",
        "DHCP Range",
        "Notes",
      ];
      const rows = filteredSubnets.map((s) => [
        `"${s.subnetName || ""}"`,
        `"${s.cidr || ""}"`,
        `"${s.vlanId || ""}"`,
        `"${s.gatewayIp || ""}"`,
        `"${s.sisterConcern || ""}"`,
        `"${s.location || ""}"`,
        `"${s.purpose || ""}"`,
        `"${s.dhcpRange || ""}"`,
        `"${s.notes || ""}"`,
      ]);
      downloadCsv(`IP_Subnets_${new Date().toISOString().split("T")[0]}.csv`, headers, rows);
      toast.success("Subnets CSV exported");
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Page Header */}
      <div className="sticky-page-header flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <Network size={26} />
            <span>Network Infrastructure &amp; IPAM</span>
          </h1>
          <p className="font-medium text-xs sm:text-sm mt-1">
            Manage core routers, managed switches, firewalls, Wi-Fi access points, VLANs, and IP subnets.
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center justify-start lg:justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl font-semibold text-xs backdrop-blur-sm whitespace-nowrap shrink-0 cursor-pointer transition-all"
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>
          {activeTab === "devices" ? (
            <button
              type="button"
              onClick={openAddDeviceModal}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl font-bold text-xs shadow-md shadow-black/20 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
            >
              <Plus size={15} />
              <span>Add Network Device</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={openAddSubnetModal}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#851435] hover:bg-[#6d102b] text-white rounded-xl font-bold text-xs shadow-md shadow-black/20 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
            >
              <Plus size={15} />
              <span>Add IP Subnet</span>
            </button>
          )}
        </div>
      </div>

      {/* Sister Concern Filter Bar */}
      <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-gray-100 dark:border-slate-800 shadow-xs space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase text-gray-400 tracking-wider flex items-center gap-1.5">
            <Building2 size={13} className="text-mainetti-800 dark:text-rose-400" />
            Filter By Sister Concern / Company
          </span>
          <span className="text-xs font-bold text-gray-500 dark:text-slate-400 tabular-nums">
            {companyDevices.length} Devices · {companySubnets.length} Subnets
          </span>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveSisterConcern("All")}
            className={cn(
              "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer",
              activeSisterConcern === "All"
                ? "bg-mainetti-800 text-white shadow-sm"
                : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-700"
            )}
          >
            All Companies ({devices.length})
          </button>
          {(settings.sisterConcerns || []).map((sc) => {
            const count = devices.filter((d) => matchesSisterConcern(d.sisterConcern, sc.name, defaultCompany)).length;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => setActiveSisterConcern(sc.name)}
                className={cn(
                  "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer",
                  activeSisterConcern === sc.name
                    ? "bg-mainetti-800 text-white shadow-sm"
                    : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-700"
                )}
              >
                {sc.name} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500 dark:text-slate-400">Total Network Hardware</span>
            <div className="p-2 bg-mainetti-50 dark:bg-rose-950/40 text-mainetti-800 dark:text-rose-400 rounded-xl">
              <Server size={18} />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2 tabular-nums">
            {kpis.totalDevices}
          </p>
          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
            {kpis.onlineCount} Online · {kpis.maintCount} Maintenance
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500 dark:text-slate-400">Switches &amp; Routers</span>
            <div className="p-2 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 rounded-xl">
              <Router size={18} />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2 tabular-nums">
            {kpis.switchesCount + kpis.routersCount}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            {kpis.switchesCount} Switches, {kpis.routersCount} Routers
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500 dark:text-slate-400">Firewalls &amp; Security</span>
            <div className="p-2 bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-400 rounded-xl">
              <Shield size={18} />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2 tabular-nums">
            {kpis.firewallsCount}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            Perimeter Security Gateways
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500 dark:text-slate-400">IP Subnets / VLANs</span>
            <div className="p-2 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 rounded-xl">
              <Globe size={18} />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2 tabular-nums">
            {kpis.totalSubnets}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            Active Subnets &amp; VLAN CIDRs
          </p>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-2xl w-fit shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveTab("devices")}
          className={cn(
            "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer",
            activeTab === "devices"
              ? "bg-mainetti-800 text-white shadow-xs"
              : "text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white"
          )}
        >
          <Server size={14} />
          <span>Network Devices ({filteredDevices.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("subnets")}
          className={cn(
            "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer",
            activeTab === "subnets"
              ? "bg-mainetti-800 text-white shadow-xs"
              : "text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white"
          )}
        >
          <Globe size={14} />
          <span>IPAM Subnets &amp; VLANs ({filteredSubnets.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("topology")}
          className={cn(
            "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer",
            activeTab === "topology"
              ? "bg-mainetti-800 text-white shadow-xs"
              : "text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white"
          )}
        >
          <Network size={14} />
          <span>Topology Map</span>
        </button>
      </div>

      {/* TAB 1: NETWORK DEVICES */}
      {activeTab === "devices" && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by device name, model, IP address, or location..."
                className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-gray-900 dark:text-slate-100 outline-none"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl text-xs font-bold text-gray-700 dark:text-slate-200 outline-none"
            >
              <option value="All">All Device Types</option>
              {DEVICE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl text-xs font-bold text-gray-700 dark:text-slate-200 outline-none"
            >
              <option value="All">All Statuses</option>
              {DEVICE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl animate-pulse" />
              ))}
            </div>
          ) : filteredDevices.length === 0 ? (
            <Card className="p-12 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-mainetti-50 dark:bg-rose-950/40 text-mainetti-800 dark:text-rose-400 flex items-center justify-center">
                <Network size={26} />
              </div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">No Network Devices Recorded</h3>
              <p className="text-xs text-gray-500 dark:text-slate-400 max-w-md mx-auto">
                Record your core routers, managed switches, firewalls, and Wi-Fi access points to maintain a full infrastructure inventory.
              </p>
              <button
                type="button"
                onClick={openAddDeviceModal}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                <Plus size={15} />
                <span>Add First Network Device</span>
              </button>
            </Card>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-950/95 backdrop-blur-xs">
                    <tr className="border-b border-gray-200/70 dark:border-slate-800 text-[10.5px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
                      <th className="px-5 py-3.5">Device Name &amp; Model</th>
                      <th className="px-5 py-3.5">Type &amp; VLAN</th>
                      <th className="px-5 py-3.5">Location &amp; Company</th>
                      <th className="px-5 py-3.5">IP &amp; MAC Address</th>
                      <th className="px-5 py-3.5">Rack Unit</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                    {pDevices.paginatedItems.map((d) => (
                      <tr key={d.id} className="hover:bg-gray-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-5 py-3.5">
                          <p className="font-bold text-gray-900 dark:text-white">{d.deviceName}</p>
                          <p className="text-[11px] text-gray-500 dark:text-slate-400">{d.brandModel || "No brand specified"}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="px-2 py-0.5 bg-mainetti-50 dark:bg-rose-950/40 text-mainetti-800 dark:text-rose-300 rounded font-bold text-[10.5px]">
                            {d.deviceType}
                          </span>
                          {d.vlanId && (
                            <p className="text-[11px] text-gray-400 mt-0.5">VLAN: {d.vlanId}</p>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-gray-800 dark:text-slate-200 flex items-center gap-1">
                            <MapPin size={12} className="text-mainetti-800 dark:text-rose-400 shrink-0" />
                            <span>{d.location || "HQ"}</span>
                          </p>
                          <p className="text-[11px] text-gray-400">{d.sisterConcern}</p>
                        </td>
                        <td className="px-5 py-3.5 font-mono">
                          <p className="font-bold text-gray-900 dark:text-white">{d.ipAddress || "No IP"}</p>
                          <p className="text-[11px] text-gray-400">{d.macAddress || ""}</p>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-gray-600 dark:text-slate-300">
                          {d.rackUnit || "—"}
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={cn(
                              "px-2 py-0.5 rounded text-[10px] font-bold uppercase",
                              d.status === "Online"
                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                                : d.status === "Maintenance"
                                ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                                : "bg-red-50 text-red-700 dark:bg-rose-950/40 dark:text-rose-300"
                            )}
                          >
                            {d.status}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditDeviceModal(d)}
                              className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg cursor-pointer"
                              title="Edit Device"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: "device", item: d })}
                              className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                              title="Delete Device"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <TablePagination
            totalItems={filteredDevices.length}
            pageSize={pDevices.pageSize}
            currentPage={pDevices.currentPage}
            onPageChange={pDevices.setCurrentPage}
            onPageSizeChange={pDevices.setPageSize}
            itemLabel="network devices"
          />
        </div>
      )}

      {/* TAB 2: IP SUBNETS & VLANS (IPAM) */}
      {activeTab === "subnets" && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by subnet name, CIDR, VLAN ID, or purpose..."
                className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-gray-900 dark:text-slate-100 outline-none"
              />
            </div>
          </div>

          {filteredSubnets.length === 0 ? (
            <Card className="p-12 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                <Globe size={26} />
              </div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">No IP Subnets Recorded</h3>
              <p className="text-xs text-gray-500 dark:text-slate-400 max-w-md mx-auto">
                Record your IP address blocks (CIDR), VLAN numbers, and gateway routers to keep an organized IPAM registry.
              </p>
              <button
                type="button"
                onClick={openAddSubnetModal}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                <Plus size={15} />
                <span>Add First IP Subnet</span>
              </button>
            </Card>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-gray-50/95 dark:bg-slate-950/95 backdrop-blur-xs">
                    <tr className="border-b border-gray-200/70 dark:border-slate-800 text-[10.5px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
                      <th className="px-5 py-3.5">Subnet Name &amp; CIDR</th>
                      <th className="px-5 py-3.5">VLAN ID &amp; Gateway</th>
                      <th className="px-5 py-3.5">Location &amp; Company</th>
                      <th className="px-5 py-3.5">Purpose</th>
                      <th className="px-5 py-3.5">DHCP Range</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                    {pSubnets.paginatedItems.map((s) => (
                      <tr key={s.id} className="hover:bg-gray-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-5 py-3.5">
                          <p className="font-bold text-gray-900 dark:text-white">{s.subnetName}</p>
                          <p className="font-mono text-xs text-mainetti-800 dark:text-rose-400 font-bold mt-0.5">{s.cidr}</p>
                        </td>
                        <td className="px-5 py-3.5 font-mono">
                          <p className="font-semibold text-gray-800 dark:text-slate-200">VLAN {s.vlanId || "N/A"}</p>
                          <p className="text-[11px] text-gray-400">GW: {s.gatewayIp || "N/A"}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-gray-800 dark:text-slate-200">{s.location || "HQ"}</p>
                          <p className="text-[11px] text-gray-400">{s.sisterConcern}</p>
                        </td>
                        <td className="px-5 py-3.5 text-gray-700 dark:text-slate-300 font-medium">
                          {s.purpose || "General LAN"}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-gray-500">
                          {s.dhcpRange || "Static / Unspecified"}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditSubnetModal(s)}
                              className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg cursor-pointer"
                              title="Edit Subnet"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: "subnet", item: s })}
                              className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                              title="Delete Subnet"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <TablePagination
            totalItems={filteredSubnets.length}
            pageSize={pSubnets.pageSize}
            currentPage={pSubnets.currentPage}
            onPageChange={pSubnets.setCurrentPage}
            onPageSizeChange={pSubnets.setPageSize}
            itemLabel="IP subnets"
          />
        </div>
      )}

      {/* TAB 3: INTERACTIVE NETWORK TOPOLOGY MAP */}
      {activeTab === "topology" && (
        <Card className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Network size={20} className="text-mainetti-800 dark:text-rose-400" />
                <span>Interactive Network Topology Map</span>
              </h3>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                Visualizing core gateway, managed switches, firewalls, and Wi-Fi access points across {activeSisterConcern === "All" ? "all sister concerns" : activeSisterConcern}.
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 rounded-full">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Online ({companyDevices.filter(d => d.status === "Online").length})
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 rounded-full">
                <span className="w-2 h-2 rounded-full bg-amber-500" /> Maintenance ({companyDevices.filter(d => d.status === "Maintenance").length})
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-red-50 text-red-700 dark:bg-rose-950/40 dark:text-rose-300 rounded-full">
                <span className="w-2 h-2 rounded-full bg-red-500" /> Offline ({companyDevices.filter(d => d.status === "Offline").length})
              </span>
            </div>
          </div>

          {companyDevices.length === 0 ? (
            <div className="p-12 text-center space-y-3 bg-gray-50 dark:bg-slate-900/50 rounded-2xl border border-dashed border-gray-200 dark:border-slate-800">
              <p className="text-sm font-bold text-gray-700 dark:text-slate-300">No Network Devices Available for Topology</p>
              <p className="text-xs text-gray-400">Add network devices in the Devices tab to generate the live topology diagram.</p>
            </div>
          ) : (
            <div className="relative p-6 sm:p-10 bg-gradient-to-b from-slate-900 via-slate-950 to-slate-900 rounded-3xl border border-slate-800 text-white space-y-8 overflow-x-auto min-h-[480px] flex flex-col items-center justify-center">
              {/* Core Router / Gateway Root Node */}
              <div className="flex flex-col items-center space-y-2 relative z-10">
                <div className="px-6 py-4 bg-mainetti-900/90 border-2 border-rose-500/60 rounded-2xl shadow-xl shadow-rose-950/50 text-center min-w-[220px]">
                  <div className="flex items-center justify-center gap-2 mb-1">
                    <Router size={20} className="text-rose-400" />
                    <span className="text-xs font-bold uppercase tracking-wider text-rose-300">Core Gateway &amp; Router</span>
                  </div>
                  <p className="text-sm font-bold text-white">
                    {companyDevices.find(d => d.deviceType.includes("Router"))?.deviceName || "HQ-Core-Router-01"}
                  </p>
                  <p className="text-[11px] font-mono text-slate-300 mt-0.5">
                    IP: {companyDevices.find(d => d.deviceType.includes("Router"))?.ipAddress || "192.168.1.1"}
                  </p>
                </div>
                {/* Connecting Vertical Line */}
                <div className="w-0.5 h-10 bg-gradient-to-b from-rose-500 to-emerald-500" />
              </div>

              {/* Secondary Layer: Firewalls & Switches */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6 w-full max-w-4xl relative z-10">
                {companyDevices.slice(0, 6).map((dev) => (
                  <div
                    key={dev.id}
                    onClick={() => openEditDeviceModal(dev)}
                    className="p-4 bg-slate-800/90 hover:bg-slate-800 border border-slate-700 hover:border-emerald-500/60 rounded-2xl shadow-lg cursor-pointer transition-all transform hover:-translate-y-1 space-y-2 relative group"
                  >
                    <div className="flex items-center justify-between">
                      <span className="px-2 py-0.5 bg-slate-900 text-slate-300 text-[10px] font-bold uppercase rounded">
                        {dev.deviceType}
                      </span>
                      <span className={cn(
                        "w-2.5 h-2.5 rounded-full",
                        dev.status === "Online" ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" : dev.status === "Maintenance" ? "bg-amber-400" : "bg-red-400"
                      )} title={dev.status} />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-white truncate">{dev.deviceName}</p>
                      <p className="text-[11px] font-mono text-emerald-400 mt-0.5">{dev.ipAddress || "No IP"}</p>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-700/60">
                      <span>{dev.location || "HQ"}</span>
                      <span className="text-rose-300 group-hover:underline">Configure →</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="absolute inset-0 bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:24px_24px] opacity-25 pointer-events-none" />
            </div>
          )}
        </Card>
      )}

      {/* ADD / EDIT DEVICE MODAL */}
      <Modal
        isOpen={isDeviceModalOpen}
        onClose={() => !savingDevice && setIsDeviceModalOpen(false)}
        title={editingDevice ? "Edit Network Device" : "Add Network Infrastructure Device"}
        maxWidth="2xl"
      >
        <form onSubmit={handleSaveDevice} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Device Name *
              </label>
              <input
                required
                type="text"
                placeholder="e.g. Core-Switch-Floor3"
                value={deviceForm.deviceName}
                onChange={(e) => setDeviceForm((f) => ({ ...f, deviceName: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Device Type *
              </label>
              <select
                value={deviceForm.deviceType}
                onChange={(e) => setDeviceForm((f) => ({ ...f, deviceType: e.target.value as any }))}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
              >
                {DEVICE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Brand &amp; Model
              </label>
              <input
                type="text"
                placeholder="e.g. Cisco Catalyst 9300 / Mikrotik CCR1036"
                value={deviceForm.brandModel}
                onChange={(e) => setDeviceForm((f) => ({ ...f, brandModel: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Sister Concern / Company *
              </label>
              <select
                value={deviceForm.sisterConcern}
                onChange={(e) => setDeviceForm((f) => ({ ...f, sisterConcern: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
              >
                {(settings.sisterConcerns || []).map((sc) => (
                  <option key={sc.id} value={sc.name}>
                    {sc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Location / Plant *
              </label>
              <input
                required
                type="text"
                placeholder="e.g. Dhaka HQ Server Room"
                value={deviceForm.location}
                onChange={(e) => setDeviceForm((f) => ({ ...f, location: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Management IP Address
              </label>
              <input
                type="text"
                placeholder="e.g. 192.168.10.2"
                value={deviceForm.ipAddress}
                onChange={(e) => setDeviceForm((f) => ({ ...f, ipAddress: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-mono font-bold outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                MAC Address
              </label>
              <input
                type="text"
                placeholder="e.g. AA:BB:CC:DD:EE:FF"
                value={deviceForm.macAddress}
                onChange={(e) => setDeviceForm((f) => ({ ...f, macAddress: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-mono outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                VLAN ID
              </label>
              <input
                type="text"
                placeholder="e.g. VLAN 10 / Server Farm"
                value={deviceForm.vlanId}
                onChange={(e) => setDeviceForm((f) => ({ ...f, vlanId: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Rack Unit (RU) / Slot
              </label>
              <input
                type="text"
                placeholder="e.g. Rack A - RU 24"
                value={deviceForm.rackUnit}
                onChange={(e) => setDeviceForm((f) => ({ ...f, rackUnit: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Status
              </label>
              <select
                value={deviceForm.status}
                onChange={(e) => setDeviceForm((f) => ({ ...f, status: e.target.value as any }))}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
              >
                {DEVICE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
              Notes / Uplink Details
            </label>
            <textarea
              rows={2}
              placeholder="Connected to Core Switch Port 24..."
              value={deviceForm.notes}
              onChange={(e) => setDeviceForm((f) => ({ ...f, notes: e.target.value }))}
              className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-medium outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setIsDeviceModalOpen(false)}
              disabled={savingDevice}
              className="px-4 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 text-xs font-bold text-gray-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingDevice}
              className="px-5 py-2.5 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {savingDevice && <Loader2 size={14} className="animate-spin" />}
              <span>{editingDevice ? "Update Device" : "Save Device"}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* ADD / EDIT SUBNET MODAL */}
      <Modal
        isOpen={isSubnetModalOpen}
        onClose={() => !savingSubnet && setIsSubnetModalOpen(false)}
        title={editingSubnet ? "Edit IP Subnet" : "Add IP Subnet / VLAN"}
        maxWidth="xl"
      >
        <form onSubmit={handleSaveSubnet} className="space-y-4">
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Subnet Name *
              </label>
              <input
                required
                type="text"
                placeholder="e.g. Server Farm / Production LAN"
                value={subnetForm.subnetName}
                onChange={(e) => setSubnetForm((f) => ({ ...f, subnetName: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                CIDR Block *
              </label>
              <input
                required
                type="text"
                placeholder="e.g. 192.168.10.0/24"
                value={subnetForm.cidr}
                onChange={(e) => setSubnetForm((f) => ({ ...f, cidr: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-mono font-bold outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                  VLAN ID
                </label>
                <input
                  type="text"
                  placeholder="e.g. 10"
                  value={subnetForm.vlanId}
                  onChange={(e) => setSubnetForm((f) => ({ ...f, vlanId: e.target.value }))}
                  className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-mono outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                  Gateway IP
                </label>
                <input
                  type="text"
                  placeholder="e.g. 192.168.10.1"
                  value={subnetForm.gatewayIp}
                  onChange={(e) => setSubnetForm((f) => ({ ...f, gatewayIp: e.target.value }))}
                  className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-mono outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                  Company / Sister Concern
                </label>
                <select
                  value={subnetForm.sisterConcern}
                  onChange={(e) => setSubnetForm((f) => ({ ...f, sisterConcern: e.target.value }))}
                  className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
                >
                  {(settings.sisterConcerns || []).map((sc) => (
                    <option key={sc.id} value={sc.name}>
                      {sc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                  Location / Plant
                </label>
                <input
                  type="text"
                  placeholder="e.g. Dhaka HQ"
                  value={subnetForm.location}
                  onChange={(e) => setSubnetForm((f) => ({ ...f, location: e.target.value }))}
                  className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Purpose / Department
              </label>
              <input
                type="text"
                placeholder="e.g. Staff WiFi & IP Phones"
                value={subnetForm.purpose}
                onChange={(e) => setSubnetForm((f) => ({ ...f, purpose: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-medium outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setIsSubnetModalOpen(false)}
              disabled={savingSubnet}
              className="px-4 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 text-xs font-bold text-gray-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingSubnet}
              className="px-5 py-2.5 rounded-xl bg-mainetti-800 hover:bg-mainetti-900 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {savingSubnet && <Loader2 size={14} className="animate-spin" />}
              <span>{editingSubnet ? "Update Subnet" : "Save Subnet"}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* CONFIRM DELETE MODAL */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !isDeleting && setDeleteTarget(null)}
        title="Confirm Deletion"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-gray-600 dark:text-slate-300">
            Are you sure you want to delete{" "}
            <strong className="text-gray-900 dark:text-white">
              {deleteTarget?.item && ("deviceName" in deleteTarget.item ? deleteTarget.item.deviceName : deleteTarget.item.subnetName)}
            </strong>
            ? This action cannot be undone.
          </p>
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              disabled={isDeleting}
              className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmDelete}
              disabled={isDeleting}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isDeleting && <Loader2 size={13} className="animate-spin" />}
              <span>Delete</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
