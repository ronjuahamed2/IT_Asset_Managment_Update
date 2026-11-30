import {
  LayoutDashboard,
  Package,
  Boxes,
  QrCode,
  CheckCircle2,
  FileText,
  MailCheck,
  BookOpen,
  Users,
  Smartphone,
  Ticket,
  LifeBuoy,
  MessageSquare,
  Monitor,
  Building2,
  Layers,
  MapPin,
  Wifi,
  Network,
  CreditCard,
  BarChart3,
  Sparkles,
  FileSpreadsheet,
  Settings,
  Shield,
  type LucideIcon,
} from "lucide-react";
import { PermissionModuleId } from "@/lib/permissions";

export interface NavItem {
  icon: LucideIcon;
  label: string;
  description?: string;
  href: string;
  module: PermissionModuleId;
  alwaysVisible?: boolean;
}

export interface NavGroup {
  title: string;
  icon: LucideIcon;
  items: NavItem[];
}

export const NAVIGATION_GROUPS: NavGroup[] = [
  {
    title: "Overview & Inventory",
    icon: Package,
    items: [
      { icon: LayoutDashboard, label: "Dashboard", description: "System overview & quick metrics", href: "/", module: "dashboard", alwaysVisible: true },
      { icon: Package, label: "Asset List", description: "Hardware & IT device registry", href: "/assets", module: "assets" },
      { icon: Boxes, label: "Accessories & Stock", description: "Peripherals & spare inventory", href: "/accessories", module: "accessories" },
      { icon: QrCode, label: "Scan QR Tag", description: "Camera QR & barcode lookup", href: "/assets/scan", module: "assets" },
      { icon: CheckCircle2, label: "Physical Audit", description: "Floor verification & asset audit", href: "/audit", module: "audit" },
    ],
  },
  {
    title: "Security & Software",
    icon: Shield,
    items: [
      { icon: FileText, label: "Software", description: "Licenses & seat compliance", href: "/software", module: "software" },
      { icon: MailCheck, label: "Email & Security", description: "Corporate mailboxes & security", href: "/emails", module: "emails" },
    ],
  },
  {
    title: "People & Organization",
    icon: Users,
    items: [
      { icon: Users, label: "Employees", description: "Staff directory & device custody", href: "/employees", module: "employees" },
      { icon: Smartphone, label: "SIM & Telecom", description: "Corporate SIMs & mobile plans", href: "/sim-cards", module: "sim_cards" },
      { icon: Building2, label: "Vendors", description: "IT suppliers & AMC contacts", href: "/vendors", module: "vendors" },
      { icon: Layers, label: "Departments", description: "Business units & cost centers", href: "/departments", module: "departments" },
      { icon: MapPin, label: "Locations", description: "Offices, factories & sites", href: "/locations", module: "locations" },
    ],
  },
  {
    title: "Support & Service Desk",
    icon: Ticket,
    items: [
      { icon: Ticket, label: "Ticketing System", description: "Active incidents & IT queue", href: "/tickets", module: "tickets" },
      { icon: MessageSquare, label: "IT Support Chat", description: "Live 1:1 messaging & error screenshots", href: "/support-chat", module: "support_chat" },
      { icon: LifeBuoy, label: "Help Desk", description: "Submit & manage support requests", href: "/support", module: "help_desk" },
      { icon: BookOpen, label: "Knowledge Base", description: "IT guides, policies & SOPs", href: "/knowledge-base", module: "knowledge_base" },
      { icon: Monitor, label: "Maintenance", description: "Repair & service schedules", href: "/maintenance", module: "maintenance" },
    ],
  },
  {
    title: "Network & Infrastructure",
    icon: Network,
    items: [
      { icon: Wifi, label: "ISP Information", description: "Internet links & bandwidth", href: "/internet", module: "internet" },
      { icon: Network, label: "Network & IPAM", description: "Subnets, VLANs & core devices", href: "/network", module: "network" },
    ],
  },
  {
    title: "Finance & System",
    icon: Settings,
    items: [
      { icon: CreditCard, label: "Financials", description: "IT expenditure & capex ledger", href: "/financials", module: "financials" },
      { icon: BarChart3, label: "Reporting", description: "Executive reports & exports", href: "/reporting", module: "reporting" },
      { icon: Sparkles, label: "AI & Forecasts", description: "AI insights & predictive asset lifecycle", href: "/ai-insights", module: "ai_insights" },
      { icon: FileSpreadsheet, label: "Google Sheets", description: "Live spreadsheet sync & export", href: "/sheets", module: "sheets" },
      { icon: Settings, label: "Settings", description: "Branding, RBAC & security", href: "/settings", module: "settings", alwaysVisible: true },
    ],
  },
];
