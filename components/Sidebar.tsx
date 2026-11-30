"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LogOut,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  X,
  Pencil,
} from "lucide-react";
import { cn, formatPortalSubtitle } from "@/lib/utils";
import { useSettings } from "@/context/SettingsContext";
import { useAuth } from "@/context/AuthContext";
import { getActiveDbMode, DbMode, collection, doc, onSnapshot } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { getSupportThreadId, isItDepartmentRole } from "@/lib/chat";
import BrandLogo from "@/components/BrandLogo";
import { NAVIGATION_GROUPS, NavGroup } from "@/lib/navigation";

interface SidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  mobileOnly?: boolean;
}

export default function Sidebar({
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
  mobileOnly = false,
}: SidebarProps) {
  const pathname = usePathname();
  const { settings } = useSettings();
  const { user, userRole, isAdmin, logout, canRead, canEdit } = useAuth();
  const router = useRouter();
  const [dbMode, setDbMode] = useState<DbMode>("firestore");
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  // Collapsible category groups state, persisted in localStorage
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const saved = localStorage.getItem("mainetti_sidebar_collapsed_groups");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    getActiveDbMode().then(setDbMode).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user || !canRead("support_chat")) {
      setUnreadChatCount(0);
      return;
    }
    const isItStaff = isItDepartmentRole(userRole, isAdmin);
    if (isItStaff) {
      return onSnapshot(
        collection(db, "support_threads"),
        (snap) => {
          const sum = snap.docs.reduce(
            (acc, d) => acc + Number((d.data() as any)?.unreadByIT || 0),
            0
          );
          setUnreadChatCount(sum);
        },
        (err) => console.warn("Notice: Sidebar support_threads snapshot:", err)
      );
    }
    const myThreadId = getSupportThreadId(user?.email, user?.uid);
    return onSnapshot(
      doc(db, "support_threads", myThreadId),
      (snap) => {
        setUnreadChatCount(
          snap.exists() ? Number((snap.data() as any)?.unreadByUser || 0) : 0
        );
      },
      (err) => console.warn("Notice: Sidebar support_thread doc snapshot:", err)
    );
  }, [user, userRole, isAdmin, canRead]);

  const theme = settings.sidebarTheme || "light";
  const isDarkSidebar = theme === "slate" || theme === "burgundy";

  const handleLogout = async () => {
    try {
      await logout();
      router.push("/");
    } catch (error) {
      console.error("Error logging out:", error);
    }
  };

  const isGroupActive = (group: NavGroup) => {
    return group.items.some((item) => {
      if (item.href === "/") return pathname === "/";
      return pathname === item.href || pathname.startsWith(`${item.href}/`);
    });
  };

  const toggleGroupCollapse = (groupTitle: string, groupActive: boolean) => {
    if (groupActive) return; // Prevent collapsing active group if desired, or allow toggling
    setCollapsedGroups((prev) => {
      const next = { ...prev, [groupTitle]: !prev[groupTitle] };
      try {
        localStorage.setItem("mainetti_sidebar_collapsed_groups", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  return (
    <>
      {/* Mobile Drawer Backdrop Overlay */}
      <div
        onClick={onCloseMobile}
        aria-hidden="true"
        className={cn(
          "fixed inset-0 bg-slate-950/50 backdrop-blur-sm z-40 lg:hidden transition-opacity duration-300",
          isMobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
      />

      {/* Main Sidebar / Mobile Drawer */}
      <aside
        className={cn(
          "flex flex-col p-3.5 h-screen z-40 transition-all duration-300 ease-in-out shrink-0 border-r",
          mobileOnly && "lg:hidden",
          theme === "slate"
            ? "bg-slate-950 border-slate-800/80 text-slate-200"
            : theme === "burgundy"
            ? "bg-gradient-to-b from-[#450719] via-[#5c0b22] to-[#3a0514] border-rose-950/70 text-rose-50"
            : "bg-white dark:bg-slate-900 border-gray-100 dark:border-slate-800 text-gray-800 dark:text-slate-100",
          // Mobile Off-canvas Drawer styles:
          "fixed top-0 bottom-0 left-0 w-72 shadow-2xl lg:shadow-none",
          isMobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          // Desktop positioning:
          "lg:static lg:h-screen lg:z-30",
          isCollapsed ? "lg:w-20" : "lg:w-64"
        )}
      >
        {/* Desktop Collapse / Expand Toggle Button */}
        <button
          onClick={onToggleCollapse}
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={cn(
            "hidden lg:flex w-7 h-7 border rounded-full items-center justify-center transition-all shadow-md cursor-pointer active:scale-95 lg:absolute lg:-right-3.5 lg:top-6 lg:z-50",
            isDarkSidebar
              ? "bg-slate-900 border-slate-700 text-white/80 hover:text-white hover:bg-mainetti-800 hover:border-mainetti-600"
              : "bg-white dark:bg-slate-900 border-gray-200 dark:border-slate-700 hover:border-mainetti-300 text-gray-600 dark:text-slate-300 hover:text-mainetti-800 hover:bg-mainetti-50"
          )}
          title={isCollapsed ? "Expand menu" : "Collapse menu"}
        >
          {isCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
        </button>

        {/* Brand / Logo Header */}
        <div
          className={cn(
            "flex items-center justify-between py-2.5 mb-3 relative min-h-[52px]",
            isCollapsed ? "lg:justify-center lg:px-0 px-1.5" : "px-1.5"
          )}
        >
          <div
            className={cn(
              "flex items-center gap-2 min-w-0 flex-1",
              isCollapsed && "lg:justify-center lg:flex-none"
            )}
          >
            <Link
              href="/"
              onClick={onCloseMobile}
              title={isCollapsed ? "Mainetti Bangladesh" : undefined}
              className={cn(
                "flex items-center gap-2.5 overflow-hidden group outline-none min-w-0",
                isCollapsed && "lg:justify-center"
              )}
            >
              <div className="w-9 h-9 flex items-center justify-center overflow-hidden shrink-0 group-hover:scale-105 transition-transform bg-transparent">
                <BrandLogo
                  size={36}
                  tone={isDarkSidebar ? "white" : "auto"}
                  className="w-9 h-9"
                />
              </div>
              <div className={cn("flex flex-col min-w-0", isCollapsed && "lg:hidden")}>
                <span
                  className={cn(
                    "text-[14px] font-extrabold tracking-tight leading-tight whitespace-nowrap",
                    isDarkSidebar ? "text-white" : "text-gray-900 dark:text-white"
                  )}
                >
                  Mainetti Bangladesh
                </span>
                <span
                  className={cn(
                    "text-[9.5px] font-medium tracking-[0.04em] truncate leading-tight mt-0.5",
                    isDarkSidebar ? "text-rose-200/80" : "text-[#8b152d]/80 dark:text-rose-300/80"
                  )}
                >
                  {formatPortalSubtitle(settings.portalSubtitle)}
                </span>
              </div>
            </Link>
            {canEdit("settings") && (
              <Link
                href="/settings?tab=general"
                onClick={onCloseMobile}
                title="Customize Company Name & Logo"
                className={cn(
                  "p-1.5 rounded-lg transition-colors shrink-0",
                  isCollapsed && "lg:hidden",
                  isDarkSidebar
                    ? "text-white/40 hover:text-white hover:bg-white/10"
                    : "text-gray-300 hover:text-mainetti-800 hover:bg-mainetti-50"
                )}
              >
                <Pencil size={13} />
              </Link>
            )}
          </div>

          {/* Mobile Drawer Close Button */}
          <button
            onClick={onCloseMobile}
            aria-label="Close menu"
            className={cn(
              "flex lg:hidden p-2 rounded-xl transition-all active:scale-95 cursor-pointer",
              isDarkSidebar
                ? "text-white/70 hover:text-white hover:bg-white/10"
                : "text-gray-400 hover:text-gray-700 hover:bg-gray-100"
            )}
          >
            <X size={20} />
          </button>
        </div>

        {/* Grouped Navigation Items List with Collapse/Expand */}
        <nav
          aria-label="Sidebar Navigation"
          className="flex-1 space-y-3 overflow-y-auto overflow-x-hidden pr-1 no-scrollbar"
        >
          {NAVIGATION_GROUPS
            .map((group) => ({
              ...group,
              items: group.items.filter((item) => item.alwaysVisible || canRead(item.module)),
            }))
            .filter((group) => group.items.length > 0)
            .map((group, groupIndex) => {
              const groupActive = isGroupActive(group);
              const isGroupCollapsed = !groupActive && Boolean(collapsedGroups[group.title]);

              return (
                <div
                  key={group.title}
                  className={cn(
                    "space-y-1",
                    groupIndex > 0 &&
                      (isDarkSidebar
                        ? "pt-3 border-t border-white/10"
                        : "pt-3 border-t border-gray-100 dark:border-slate-800")
                  )}
                >
                  {!isCollapsed && (
                    <button
                      type="button"
                      onClick={() => toggleGroupCollapse(group.title, groupActive)}
                      className={cn(
                        "w-full flex items-center justify-between px-3 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-widest mb-1 transition-colors cursor-pointer group",
                        isDarkSidebar
                          ? "text-rose-200/60 hover:text-white hover:bg-white/5"
                          : "text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-800/50"
                      )}
                      title={groupActive ? "Active group (always expanded)" : "Click to collapse/expand group"}
                    >
                      <span className="truncate">{group.title}</span>
                      <ChevronDown
                        size={12}
                        className={cn(
                          "transition-transform duration-200 opacity-70 group-hover:opacity-100",
                          isGroupCollapsed ? "-rotate-90" : "rotate-0"
                        )}
                      />
                    </button>
                  )}

                  <div
                    className={cn(
                      "grid transition-all duration-300 ease-in-out",
                      !isCollapsed && isGroupCollapsed ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100"
                    )}
                  >
                    <div className="overflow-hidden space-y-1">
                      {group.items.map((item) => {
                        const isActive =
                          item.href === "/"
                            ? pathname === "/"
                            : pathname === item.href || pathname.startsWith(`${item.href}/`);
                        return (
                          <div key={item.href} className="relative group">
                            <Link
                              href={item.href}
                              prefetch={false}
                              onClick={onCloseMobile}
                              className={cn(
                                "flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-150 active:scale-[0.98] outline-none focus-visible:ring-2 focus-visible:ring-mainetti-500",
                                isActive
                                  ? isDarkSidebar
                                    ? "bg-white text-mainetti-900 shadow-md font-bold"
                                    : "bg-mainetti-800 text-white shadow-sm shadow-mainetti-900/20 font-bold"
                                  : isDarkSidebar
                                  ? "text-white/75 hover:bg-white/10 hover:text-white font-medium"
                                  : "text-gray-600 dark:text-slate-300 hover:bg-mainetti-50/70 dark:hover:bg-slate-800 hover:text-mainetti-950 dark:hover:text-white font-semibold",
                                isCollapsed && "lg:justify-center lg:px-2"
                              )}
                            >
                              <item.icon
                                size={18}
                                className={cn(
                                  "transition-colors shrink-0",
                                  isActive
                                    ? isDarkSidebar
                                      ? "text-mainetti-800"
                                      : "text-white"
                                    : isDarkSidebar
                                    ? "text-white/55 group-hover:text-white"
                                    : "text-gray-400 group-hover:text-mainetti-800"
                                )}
                              />

                              <span
                                className={cn(
                                  "text-[13px] tracking-tight whitespace-nowrap flex-1 truncate",
                                  isCollapsed ? "lg:hidden" : "block"
                                )}
                              >
                                {item.label}
                              </span>

                              {item.href === "/support-chat" && unreadChatCount > 0 && (
                                <span
                                  className={cn(
                                    "min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-extrabold inline-flex items-center justify-center tabular-nums shrink-0",
                                    isCollapsed && "lg:absolute lg:top-1.5 lg:right-1.5 lg:min-w-[14px] lg:h-[14px] lg:text-[9px]"
                                  )}
                                >
                                  {unreadChatCount > 99 ? "99+" : unreadChatCount}
                                </span>
                              )}
                            </Link>

                            {/* Floating Tooltip when collapsed on desktop */}
                            {isCollapsed && (
                              <div className="hidden lg:block absolute left-full top-1/2 -translate-y-1/2 ml-3 px-3 py-1.5 bg-gray-900 text-white text-xs font-bold rounded-xl shadow-xl whitespace-nowrap opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity duration-150 z-50">
                                {item.label}
                                <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-gray-900" />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
        </nav>

        {/* Footer Area: Logout */}
        <div
          className={cn(
            "mt-auto pt-3 border-t space-y-2",
            isDarkSidebar ? "border-white/10" : "border-gray-100"
          )}
        >
          <button
            onClick={() => {
              onCloseMobile();
              handleLogout();
            }}
            className={cn(
              "flex items-center gap-3 w-full px-3 py-2.5 rounded-xl transition-all duration-150 active:scale-[0.98] cursor-pointer group",
              isDarkSidebar
                ? "text-white/70 hover:text-rose-200 hover:bg-white/10"
                : "text-gray-500 hover:text-red-600 hover:bg-red-50",
              isCollapsed && "lg:justify-center lg:px-2"
            )}
            title={isCollapsed ? "Sign Out" : undefined}
          >
            <LogOut size={18} className="shrink-0 group-hover:rotate-6 transition-transform" />
            <span className={cn("text-[13px] font-bold tracking-tight", isCollapsed ? "lg:hidden" : "block")}>
              Sign Out
            </span>
          </button>
        </div>
      </aside>
    </>
  );
}
