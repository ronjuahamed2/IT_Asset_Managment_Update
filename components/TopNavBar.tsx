"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  type LucideIcon,
} from "lucide-react";
import { cn, matchesSisterConcern } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { PermissionModuleId } from "@/lib/permissions";
import { collection, doc, onSnapshot } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { getSupportThreadId, isItDepartmentRole } from "@/lib/chat";
import { NAVIGATION_GROUPS, NavGroup, NavItem } from "@/lib/navigation";

export default function TopNavBar() {
  const pathname = usePathname();
  const { user, userRole, isAdmin, canRead } = useAuth();
  const { settings, activeSisterConcern } = useSettings();
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [openTicketCount, setOpenTicketCount] = useState<number>(0);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const navRef = useRef<HTMLElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const defaultCompany =
    settings.sisterConcerns?.find((sc) => sc.isDefault)?.name ||
    settings.sisterConcerns?.[0]?.name ||
    settings.companyName ||
    "Mainetti Bangladesh Ltd.";

  // Close dropdown whenever route changes
  useEffect(() => {
    setOpenMenuId(null);
  }, [pathname]);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenMenuId(null);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Cleanup hover timeout on unmount
  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  // Subscribe to open ticket count for live badge on Ticketing System
  useEffect(() => {
    if (!user || !canRead("tickets")) {
      setOpenTicketCount(0);
      return;
    }

    const unsubscribe = onSnapshot(
      collection(db, "tickets"),
      (snapshot) => {
        let count = 0;
        snapshot.docs.forEach((docSnap) => {
          const t = docSnap.data() as any;
          if (!matchesSisterConcern(t.company, activeSisterConcern, defaultCompany, settings.sisterConcerns)) {
            return;
          }
          const status = String(t.status || "").toLowerCase();
          if (status !== "resolved" && status !== "closed") {
            count += 1;
          }
        });
        setOpenTicketCount(count);
      },
      () => {
        setOpenTicketCount(0);
      }
    );

    return () => unsubscribe();
  }, [user, canRead, activeSisterConcern, defaultCompany, settings.sisterConcerns]);

  // Subscribe to unread IT Support Chat count
  useEffect(() => {
    if (!user || !canRead("support_chat")) {
      setUnreadChatCount(0);
      return;
    }
    const isItStaff = isItDepartmentRole(userRole, isAdmin);
    if (isItStaff) {
      return onSnapshot(
        collection(db, "support_threads"),
        (snapshot) => {
          const total = snapshot.docs.reduce(
            (sum, d) => sum + Number((d.data() as any)?.unreadByIT || 0),
            0
          );
          setUnreadChatCount(total);
        },
        (err) => console.warn("Notice: TopNavBar support_threads snapshot:", err)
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
      (err) => console.warn("Notice: TopNavBar support_thread doc snapshot:", err)
    );
  }, [user, userRole, isAdmin, canRead]);

  const visibleGroups = useMemo(() => {
    return NAVIGATION_GROUPS.map((group) => {
      const allowedItems = group.items.filter(
        (item) => item.alwaysVisible || canRead(item.module)
      );
      if (allowedItems.length === 0) return null;
      return { ...group, items: allowedItems };
    }).filter(Boolean) as NavGroup[];
  }, [canRead]);

  const isRouteActive = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href === "/assets") return pathname === "/assets";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const isGroupActive = (group: NavGroup) => {
    return Boolean(group.items.some((item) => isRouteActive(item.href)));
  };

  const handleMouseEnter = (title: string) => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setOpenMenuId(title);
  };

  const handleMouseLeave = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setOpenMenuId(null);
    }, 140);
  };

  return (
    <nav
      ref={navRef}
      aria-label="Primary Top Navigation"
      className="hidden lg:block bg-[#73102B] dark:bg-[#5B0C22] border-b border-[#5a0b20] dark:border-rose-950/80 text-white relative z-30 shrink-0 shadow-xs transition-colors"
    >
      <div className="px-4 sm:px-6 lg:px-8 h-12 flex items-center gap-1 xl:gap-2">
        {visibleGroups.map((group) => {
          const Icon = group.icon;
          const active = isGroupActive(group);
          const isOpen = openMenuId === group.title;
          const hasUnreadTickets = group.items.some((item) => item.href === "/tickets") && openTicketCount > 0;
          const hasUnreadChat = group.items.some((item) => item.href === "/support-chat") && unreadChatCount > 0;
          const combinedBadge =
            (hasUnreadTickets ? openTicketCount : 0) +
            (hasUnreadChat ? unreadChatCount : 0);

          return (
            <div
              key={group.title}
              className="relative"
              onMouseEnter={() => handleMouseEnter(group.title)}
              onMouseLeave={handleMouseLeave}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                aria-haspopup="menu"
                onClick={() => setOpenMenuId((prev) => (prev === group.title ? null : group.title))}
                className={cn(
                  "inline-flex items-center gap-2 px-3.5 xl:px-4 h-9 rounded-lg text-[13px] font-semibold tracking-tight whitespace-nowrap shrink-0 transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/70",
                  active
                    ? "bg-[#A3163D] text-white shadow-sm"
                    : isOpen
                    ? "bg-white/15 text-white"
                    : "text-white/90 hover:text-white hover:bg-white/10"
                )}
              >
                <Icon size={16} className="shrink-0 opacity-95" />
                <span>{group.title}</span>
                {combinedBadge > 0 && (
                  <span className="min-w-[19px] h-[19px] px-1.5 rounded-full bg-red-500 text-white text-[10px] font-extrabold inline-flex items-center justify-center shadow-xs tabular-nums leading-none">
                    {combinedBadge > 99 ? "99+" : combinedBadge}
                  </span>
                )}
                <ChevronDown
                  size={14}
                  className={cn(
                    "shrink-0 opacity-80 transition-transform duration-150",
                    isOpen && "rotate-180"
                  )}
                />
              </button>

              {isOpen && group.items && (
                <div
                  role="menu"
                  className="absolute top-full left-0 mt-1.5 w-72 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-2xl p-2 z-40 animate-in fade-in zoom-in-95 duration-150"
                >
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const ItemIcon = item.icon;
                      const itemActive = isRouteActive(item.href);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          prefetch={false}
                          role="menuitem"
                          onClick={() => setOpenMenuId(null)}
                          className={cn(
                            "flex items-start gap-3 px-3 py-2.5 rounded-xl transition-all group",
                            itemActive
                              ? "bg-rose-50 dark:bg-rose-950/50 text-[#73102B] dark:text-rose-300"
                              : "text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80"
                          )}
                        >
                          <div
                            className={cn(
                              "w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-colors",
                              itemActive
                                ? "bg-[#73102B] text-white"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 group-hover:bg-rose-50 dark:group-hover:bg-rose-950/50 group-hover:text-[#73102B] dark:group-hover:text-rose-300"
                            )}
                          >
                            <ItemIcon size={16} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p
                                className={cn(
                                  "text-[13px] font-bold leading-snug truncate",
                                  itemActive
                                    ? "text-[#73102B] dark:text-rose-300"
                                    : "text-slate-900 dark:text-slate-100"
                                )}
                              >
                                {item.label}
                              </p>
                              {item.href === "/tickets" && openTicketCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950 text-[#73102B] dark:text-rose-300 text-[10px] font-bold tabular-nums shrink-0">
                                  {openTicketCount} open
                                </span>
                              )}
                              {item.href === "/support-chat" && unreadChatCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold tabular-nums shrink-0">
                                  {unreadChatCount} new
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug truncate mt-0.5">
                              {item.description}
                            </p>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </nav>
  );
}
