"use client";

import React, { createContext, useContext, useState, useEffect, useRef } from "react";
import { db } from "@/lib/firebase";
import { doc, onSnapshot, setDoc } from "@/lib/data-client";
import { useAuth } from "@/context/AuthContext";
import { formatPortalSubtitle, normalizeCompanyKey } from "@/lib/utils";
import {
  cascadeRenameSisterConcern,
  SisterConcernSyncResult,
} from "@/lib/sister-concern-sync";

export interface SisterConcernItem {
  id: string;
  name: string;
  code: string;
  location: string;
  industry?: string;
  isDefault?: boolean;
  previousNames?: string[];
}

export interface CategoryItem {
  id: string;
  name: string;
  code?: string;
  description?: string;
}

export interface Settings {
  companyName: string;
  portalSubtitle?: string;
  divisionName?: string;
  logoDataUrl?: string;
  sidebarTheme?: "light" | "slate" | "burgundy";
  showDemoLoginHelper?: boolean;
  currency: string;
  dateFormat: string;
  timezone: string;
  emailNotifications: boolean;
  lowStockAlerts: boolean;
  maintenanceMode: boolean;
  autoBackup: boolean;
  sisterConcerns: SisterConcernItem[];
  categories: CategoryItem[];
  designations?: string[];
  updatedAt?: string;
}

export type NavLayoutMode = "top" | "sidebar";

interface SettingsContextType {
  settings: Settings;
  loading: boolean;
  activeSisterConcern: string; // "All" or specific name
  setActiveSisterConcern: (company: string) => void;
  navLayout: NavLayoutMode;
  setNavLayout: (mode: NavLayoutMode) => void;
  toggleNavLayout: () => void;
  updateSettings: (newSettings: Partial<Settings>) => Promise<void>;
  addSisterConcern: (item: Omit<SisterConcernItem, "id">) => Promise<void>;
  updateSisterConcern: (
    idOrName: string,
    item: Partial<SisterConcernItem>
  ) => Promise<SisterConcernSyncResult | null>;
  syncLegacySisterConcernName: (
    oldName: string,
    targetName: string
  ) => Promise<SisterConcernSyncResult>;
  deleteSisterConcern: (id: string) => Promise<void>;
  addCategory: (item: Omit<CategoryItem, "id">) => Promise<void>;
  updateCategory: (id: string, item: Partial<CategoryItem>) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  addDesignation: (title: string) => Promise<void>;
  updateDesignation: (oldTitle: string, newTitle: string) => Promise<void>;
  deleteDesignation: (title: string) => Promise<void>;
  resetDesignations: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  formatCurrency: (amount: number) => string;
  formatDate: (date: string | Date) => string;
}

export const DEFAULT_SISTER_CONCERNS: SisterConcernItem[] = [
  { id: "sc_1", name: "Mainetti Bangladesh Ltd.", code: "MBD", location: "Dhaka HQ", industry: "Garment Accessories", isDefault: true },
  { id: "sc_2", name: "Mainetti Packaging & Retail Solutions", code: "MPL", location: "Gazipur Unit", industry: "Packaging & Boxes" },
  { id: "sc_3", name: "Mainetti Care & Logistics", code: "MCL", location: "Chittagong Hub", industry: "Supply Chain & Logistics" },
];

export const DEFAULT_CATEGORIES: CategoryItem[] = [
  { id: "cat_1", name: "Laptop", code: "LPT", description: "Portable laptops & business notebooks" },
  { id: "cat_2", name: "Desktop", code: "DSK", description: "Workstations & desktop computers" },
  { id: "cat_3", name: "Monitor", code: "MON", description: "Displays & external monitors" },
  { id: "cat_4", name: "Mobile", code: "MOB", description: "Company cellphones & smartphones" },
  { id: "cat_5", name: "Tablet", code: "TAB", description: "iPads & Android tablets" },
  { id: "cat_6", name: "Printer", code: "PRT", description: "Office & label printers" },
  { id: "cat_7", name: "Scanner", code: "SCN", description: "Barcode & document scanners" },
  { id: "cat_8", name: "Server", code: "SRV", description: "Rack servers & storage nodes" },
  { id: "cat_9", name: "Network Equipment", code: "NET", description: "Routers, switches & access points" },
  { id: "cat_10", name: "Peripheral", code: "PER", description: "Keyboards, mice & headsets" },
  { id: "cat_11", name: "Other", code: "OTH", description: "Miscellaneous IT hardware" },
];

export const DEFAULT_DESIGNATIONS: string[] = [
  // Top Management & Executive
  "Managing Director",
  "Country Director",
  "Director",
  "Chief Executive Officer (CEO)",
  "Chief Technology Officer (CTO)",
  "Chief Financial Officer (CFO)",
  "Chief Operating Officer (COO)",
  "General Manager (GM)",
  "Deputy General Manager (DGM)",
  "Assistant General Manager (AGM)",
  // Management
  "Senior Manager",
  "Manager",
  "Deputy Manager",
  "Assistant Manager",
  // Officers & Executives
  "Senior Executive",
  "Executive",
  "Junior Executive",
  "Senior Officer",
  "Officer",
  "Junior Officer",
  "Management Trainee (MT)",
  "Intern",
  // IT & Infrastructure
  "Head of IT",
  "IT Manager",
  "Senior System Administrator",
  "System Administrator",
  "Senior Network Engineer",
  "Network Engineer",
  "Senior IT Support Specialist",
  "IT Support Specialist",
  "IT Support Engineer",
  "Helpdesk Support Officer",
  "Software Engineer",
  "Senior Software Engineer",
  "DevOps Engineer",
  "Database Administrator (DBA)",
  "Cybersecurity Specialist",
  "Infrastructure Engineer",
  // Commercial, Merchandising & Supply Chain
  "Commercial Manager",
  "Senior Merchandiser",
  "Merchandiser",
  "Assistant Merchandiser",
  "Procurement Officer",
  "Supply Chain Officer",
  // Operations, HR & Finance
  "HR Manager",
  "HR Executive",
  "HR Officer",
  "Accounts Manager",
  "Senior Accountant",
  "Accountant",
  "Finance Officer",
  "Admin Officer",
  "Administrative Assistant",
  "Store In-charge",
  "Inventory Controller",
  "Quality Assurance (QA) Officer",
  "Production Manager",
  "Floor Supervisor",
  "Data Entry Operator",
  "Staff Member",
];

const defaultSettings: Settings = {
  companyName: "Mainetti IT",
  portalSubtitle: "IT Portal",
  divisionName: "Enterprise Technology & Infrastructure",
  logoDataUrl: "",
  sidebarTheme: "slate",
  showDemoLoginHelper: false,
  currency: "BDT",
  dateFormat: "MM/DD/YYYY",
  timezone: "UTC",
  emailNotifications: true,
  lowStockAlerts: true,
  maintenanceMode: false,
  autoBackup: true,
  sisterConcerns: DEFAULT_SISTER_CONCERNS,
  categories: DEFAULT_CATEGORIES,
  designations: DEFAULT_DESIGNATIONS,
};

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const settingsRef = useRef<Settings>(defaultSettings);
  const [loading, setLoading] = useState(true);
  const [activeSisterConcern, setActiveSisterConcernState] = useState<string>("All");
  const activeSisterConcernRef = useRef<string>("All");
  const [navLayout, setNavLayoutState] = useState<NavLayoutMode>("top");
  const { user } = useAuth();

  const applySettingsState = (next: Settings) => {
    settingsRef.current = next;
    setSettings(next);
  };

  const setActiveSisterConcern = (company: string) => {
    activeSisterConcernRef.current = company;
    setActiveSisterConcernState(company);
    if (typeof window !== "undefined") {
      localStorage.setItem("mainetti_active_sister_concern", company);
    }
  };

  const setNavLayout = (mode: NavLayoutMode) => {
    setNavLayoutState(mode);
    if (typeof window !== "undefined") {
      localStorage.setItem("mainetti_nav_layout", mode);
    }
  };

  const toggleNavLayout = () => {
    setNavLayoutState((prev) => {
      const next: NavLayoutMode = prev === "top" ? "sidebar" : "top";
      if (typeof window !== "undefined") {
        localStorage.setItem("mainetti_nav_layout", next);
      }
      return next;
    });
  };

  useEffect(() => {
    // Read saved active sister concern, nav layout & cached brand name from localStorage
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("mainetti_active_sister_concern");
      if (saved) {
        activeSisterConcernRef.current = saved;
        setActiveSisterConcernState(saved);
      }
      const savedLayout = localStorage.getItem("mainetti_nav_layout");
      if (savedLayout === "top" || savedLayout === "sidebar") {
        setNavLayoutState(savedLayout);
      }
      try {
        const cachedBrand = localStorage.getItem("itam_brand_cache");
        if (cachedBrand) {
          const parsed = JSON.parse(cachedBrand);
          const merged = {
            ...settingsRef.current,
            companyName: parsed.companyName || settingsRef.current.companyName,
            portalSubtitle: formatPortalSubtitle(parsed.portalSubtitle || settingsRef.current.portalSubtitle),
            divisionName: parsed.divisionName || settingsRef.current.divisionName,
            logoDataUrl: parsed.logoDataUrl ?? settingsRef.current.logoDataUrl,
            sidebarTheme: parsed.sidebarTheme || settingsRef.current.sidebarTheme,
          };
          applySettingsState(merged);
        }
      } catch {}
    }

    const settingsDoc = doc(db, "settings", "default");
    const unsubscribe = onSnapshot(settingsDoc, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as any;
        const normalizedConcerns: SisterConcernItem[] =
          Array.isArray(data.sisterConcerns) && data.sisterConcerns.length > 0
            ? data.sisterConcerns.map((sc: any, idx: number) => ({
                ...sc,
                id: sc.id || `sc_${idx + 1}_${normalizeCompanyKey(sc.name).replace(/\s+/g, "_")}`,
              }))
            : DEFAULT_SISTER_CONCERNS;

        const normalized: Settings = {
          ...defaultSettings,
          ...data,
          companyName: data.companyName && data.companyName !== "ITAM Pro" ? data.companyName : "Mainetti IT",
          portalSubtitle: formatPortalSubtitle(data.portalSubtitle || "IT Portal"),
          sisterConcerns: normalizedConcerns,
          categories: Array.isArray(data.categories) && data.categories.length > 0
            ? data.categories
            : DEFAULT_CATEGORIES,
          designations: Array.isArray(data.designations) && data.designations.length > 0
            ? Array.from(new Set(data.designations.map((d: any) => String(d || "").trim()).filter(Boolean)))
            : DEFAULT_DESIGNATIONS,
        };
        applySettingsState(normalized);

        // Keep activeSisterConcern synced if another tab/user renamed the selected company
        const currentActive = activeSisterConcernRef.current;
        if (currentActive && currentActive !== "All") {
          const activeKey = normalizeCompanyKey(currentActive);
          const exactMatch = normalizedConcerns.find(
            (sc) => normalizeCompanyKey(sc.name) === activeKey
          );
          if (exactMatch) {
            if (exactMatch.name !== currentActive) {
              setActiveSisterConcern(exactMatch.name);
            }
          } else {
            const renamedMatch = normalizedConcerns.find((sc) =>
              (sc.previousNames || []).some(
                (prev) => normalizeCompanyKey(prev) === activeKey
              )
            );
            if (renamedMatch) {
              setActiveSisterConcern(renamedMatch.name);
            } else {
              setActiveSisterConcern("All");
            }
          }
        }

        if (typeof window !== "undefined") {
          try {
            localStorage.setItem("itam_brand_cache", JSON.stringify({
              companyName: normalized.companyName,
              portalSubtitle: normalized.portalSubtitle,
              divisionName: normalized.divisionName,
              logoDataUrl: normalized.logoDataUrl || "",
              sidebarTheme: normalized.sidebarTheme || "light",
            }));
          } catch {}
        }
      } else if (user) {
        // Initialize default settings if they don't exist
        setDoc(settingsDoc, defaultSettings).catch(() => {});
      }
      setLoading(false);
    }, (error) => {
      console.warn("Firestore Warning (Settings):", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (typeof document !== "undefined" && settings.companyName) {
      document.title = `${settings.companyName} - Asset & Service Management Portal`;
    }
  }, [settings.companyName]);

  const updateSettings = async (newSettings: Partial<Settings>) => {
    const normalizedPatch: Partial<Settings> = {
      ...newSettings,
      ...(newSettings.portalSubtitle !== undefined
        ? { portalSubtitle: formatPortalSubtitle(newSettings.portalSubtitle) }
        : {}),
    };
    // Always merge against latest ref to prevent stale-closure overwrites
    const updated: Settings = {
      ...settingsRef.current,
      ...normalizedPatch,
      updatedAt: new Date().toISOString(),
    };
    applySettingsState(updated);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("itam_brand_cache", JSON.stringify({
          companyName: updated.companyName,
          portalSubtitle: updated.portalSubtitle,
          divisionName: updated.divisionName,
          logoDataUrl: updated.logoDataUrl || "",
          sidebarTheme: updated.sidebarTheme || "light",
        }));
      } catch {}
    }
    try {
      await setDoc(doc(db, "settings", "default"), updated);
    } catch (e) {
      console.error("Error updating settings:", e);
      throw e;
    }
  };

  const addSisterConcern = async (item: Omit<SisterConcernItem, "id">) => {
    const newItem: SisterConcernItem = {
      ...item,
      name: item.name.trim(),
      id: `sc_${Date.now()}`,
    };
    const currentList = settingsRef.current.sisterConcerns || [];
    const baseList = newItem.isDefault
      ? currentList.map((sc) => ({ ...sc, isDefault: false }))
      : currentList;
    const updatedList = [...baseList, newItem];
    await updateSettings({
      sisterConcerns: updatedList,
      ...(newItem.isDefault ? { companyName: newItem.name } : {}),
    });
  };

  const updateSisterConcern = async (
    idOrName: string,
    updatedFields: Partial<SisterConcernItem>
  ): Promise<SisterConcernSyncResult | null> => {
    const currentSettings = settingsRef.current;
    const currentList = currentSettings.sisterConcerns || [];
    const targetIndex = currentList.findIndex(
      (sc) => sc.id === idOrName || sc.name === idOrName
    );
    if (targetIndex === -1) return null;

    const existing = currentList[targetIndex];
    const oldName = (existing.name || "").trim();
    const newName = (updatedFields.name ?? existing.name ?? "").trim();
    const nameChanged = Boolean(oldName && newName && oldName !== newName);

    // Track previous names so aliases/old bookmarks/other tabs resolve seamlessly
    const mergedPreviousNames = Array.from(
      new Set([
        ...(existing.previousNames || []),
        ...(nameChanged ? [oldName] : []),
      ])
    ).filter((n) => n && normalizeCompanyKey(n) !== normalizeCompanyKey(newName));

    const nextIsDefault =
      updatedFields.isDefault !== undefined ? updatedFields.isDefault : existing.isDefault;

    const updatedList: SisterConcernItem[] = currentList.map((sc, idx) => {
      if (idx === targetIndex) {
        return {
          ...sc,
          ...updatedFields,
          name: newName,
          isDefault: Boolean(nextIsDefault),
          ...(mergedPreviousNames.length > 0 ? { previousNames: mergedPreviousNames } : {}),
        };
      }
      // Ensure only one sister concern holds isDefault=true when promoted
      return nextIsDefault ? { ...sc, isDefault: false } : sc;
    });

    // Atomically sync companyName if this concern is default or previously matched companyName
    const shouldSyncCompanyName =
      Boolean(nextIsDefault) ||
      Boolean(existing.isDefault) ||
      (nameChanged &&
        normalizeCompanyKey(currentSettings.companyName) === normalizeCompanyKey(oldName));

    await updateSettings({
      sisterConcerns: updatedList,
      ...(shouldSyncCompanyName && newName ? { companyName: newName } : {}),
    });

    // Immediately sync the active header filter if it was pointing to the old name
    if (
      nameChanged &&
      activeSisterConcernRef.current &&
      normalizeCompanyKey(activeSisterConcernRef.current) === normalizeCompanyKey(oldName)
    ) {
      setActiveSisterConcern(newName);
    }

    // Cascade rename across ALL 17 collections in Firestore / MS SQL
    if (nameChanged) {
      const namesToCascade = Array.from(new Set([oldName, ...mergedPreviousNames]));
      return await cascadeRenameSisterConcern(namesToCascade, newName);
    }

    return { totalUpdated: 0, perCollection: [], errors: [] };
  };

  const syncLegacySisterConcernName = async (
    oldName: string,
    targetName: string
  ): Promise<SisterConcernSyncResult> => {
    const cleanOld = (oldName || "").trim();
    const cleanTarget = (targetName || "").trim();
    if (!cleanOld || !cleanTarget) {
      return { totalUpdated: 0, perCollection: [], errors: [] };
    }

    const result = await cascadeRenameSisterConcern([cleanOld], cleanTarget);

    // Record oldName in target concern's previousNames so future imports/tabs stay synced
    const currentList = settingsRef.current.sisterConcerns || [];
    const targetIdx = currentList.findIndex(
      (sc) => normalizeCompanyKey(sc.name) === normalizeCompanyKey(cleanTarget)
    );
    if (targetIdx !== -1) {
      const targetItem = currentList[targetIdx];
      const existingPrev = targetItem.previousNames || [];
      if (
        normalizeCompanyKey(cleanOld) !== normalizeCompanyKey(cleanTarget) &&
        !existingPrev.some((p) => normalizeCompanyKey(p) === normalizeCompanyKey(cleanOld))
      ) {
        const updatedList = currentList.map((sc, idx) =>
          idx === targetIdx
            ? { ...sc, previousNames: [...existingPrev, cleanOld] }
            : sc
        );
        await updateSettings({ sisterConcerns: updatedList });
      }
    }

    if (
      activeSisterConcernRef.current &&
      normalizeCompanyKey(activeSisterConcernRef.current) === normalizeCompanyKey(cleanOld)
    ) {
      setActiveSisterConcern(cleanTarget);
    }

    return result;
  };

  const deleteSisterConcern = async (idOrName: string) => {
    const currentSettings = settingsRef.current;
    const currentList = currentSettings.sisterConcerns || [];
    const updatedList = currentList.filter(sc => sc.id !== idOrName && sc.name !== idOrName);
    
    // If the deleted sister concern was active or default, update cleanly
    let newCompanyName = currentSettings.companyName;
    const deletedItem = currentList.find(sc => sc.id === idOrName || sc.name === idOrName);
    if (deletedItem) {
      if (currentSettings.companyName === deletedItem.name || deletedItem.isDefault) {
        newCompanyName = updatedList[0]?.name || "Mainetti IT";
        if (updatedList[0]) {
          updatedList[0] = { ...updatedList[0], isDefault: true };
        }
      }
      if (activeSisterConcernRef.current === deletedItem.name || activeSisterConcernRef.current === idOrName) {
        setActiveSisterConcern("All");
      }
    }

    await updateSettings({ 
      companyName: newCompanyName,
      sisterConcerns: updatedList 
    });
  };

  const addCategory = async (item: Omit<CategoryItem, "id">) => {
    const newItem: CategoryItem = {
      ...item,
      id: `cat_${Date.now()}`,
    };
    const updatedList = [...(settingsRef.current.categories || []), newItem];
    await updateSettings({ categories: updatedList });
  };

  const updateCategory = async (id: string, updatedFields: Partial<CategoryItem>) => {
    const updatedList = (settingsRef.current.categories || []).map(cat => 
      cat.id === id ? { ...cat, ...updatedFields } : cat
    );
    await updateSettings({ categories: updatedList });
  };

  const deleteCategory = async (idOrName: string) => {
    const currentList = settingsRef.current.categories || [];
    const updatedList = currentList.filter(cat => cat.id !== idOrName && cat.name !== idOrName);
    await updateSettings({ categories: updatedList });
  };

  const addDesignation = async (title: string) => {
    const clean = title.trim();
    if (!clean) return;
    const current =
      settingsRef.current.designations && settingsRef.current.designations.length > 0
        ? settingsRef.current.designations
        : DEFAULT_DESIGNATIONS;
    if (current.some((d) => d.toLowerCase() === clean.toLowerCase())) return;
    await updateSettings({ designations: [...current, clean] });
  };

  const updateDesignation = async (oldTitle: string, newTitle: string) => {
    const cleanNew = newTitle.trim();
    if (!cleanNew) return;
    const current =
      settingsRef.current.designations && settingsRef.current.designations.length > 0
        ? settingsRef.current.designations
        : DEFAULT_DESIGNATIONS;
    const updatedList = current.map((d) => (d === oldTitle ? cleanNew : d));
    await updateSettings({ designations: Array.from(new Set(updatedList)) });
  };

  const deleteDesignation = async (title: string) => {
    const current =
      settingsRef.current.designations && settingsRef.current.designations.length > 0
        ? settingsRef.current.designations
        : DEFAULT_DESIGNATIONS;
    const updatedList = current.filter((d) => d !== title);
    await updateSettings({ designations: updatedList });
  };

  const resetDesignations = async () => {
    await updateSettings({ designations: DEFAULT_DESIGNATIONS });
  };

  const fetchSettings = async () => {
    setLoading(true);
    setLoading(false);
  };

  const formatCurrency = (amount: number) => {
    if (settings.currency === "BDT") {
      return `৳${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
    }
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: settings.currency || "USD",
      minimumFractionDigits: 2,
    }).format(amount);
  };

  const formatDate = (date: string | Date) => {
    const d = new Date(date);
    if (isNaN(d.getTime())) return "Invalid Date";

    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const year = d.getFullYear();

    switch (settings.dateFormat) {
      case "DD/MM/YYYY":
        return `${day}/${month}/${year}`;
      case "YYYY-MM-DD":
        return `${year}-${month}-${day}`;
      case "MM/DD/YYYY":
      default:
        return `${month}/${day}/${year}`;
    }
  };

  return (
    <SettingsContext.Provider 
      value={{ 
        settings, 
        loading, 
        activeSisterConcern,
        setActiveSisterConcern,
        navLayout,
        setNavLayout,
        toggleNavLayout,
        updateSettings,
        addSisterConcern,
        updateSisterConcern,
        syncLegacySisterConcernName,
        deleteSisterConcern,
        addCategory,
        updateCategory,
        deleteCategory,
        addDesignation,
        updateDesignation,
        deleteDesignation,
        resetDesignations,
        refreshSettings: fetchSettings,
        formatCurrency,
        formatDate
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) {
    return {
      settings: defaultSettings,
      loading: true,
      activeSisterConcern: "All",
      setActiveSisterConcern: () => {},
      navLayout: "top",
      setNavLayout: () => {},
      toggleNavLayout: () => {},
      updateSettings: async () => {},
      addSisterConcern: async () => {},
      updateSisterConcern: async () => null,
      syncLegacySisterConcernName: async () => ({ success: true, count: 0, namesUpdated: [] }),
      deleteSisterConcern: async () => {},
      addCategory: async () => {},
      updateCategory: async () => {},
      deleteCategory: async () => {},
      addDesignation: async () => {},
      updateDesignation: async () => {},
      deleteDesignation: async () => {},
      resetDesignations: async () => {},
      refreshSettings: async () => {},
      formatCurrency: (n) => `$${n}`,
      formatDate: (d) => String(d),
    } as any;
  }
  return context;
}
