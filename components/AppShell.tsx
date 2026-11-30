"use client";

import { useState, useEffect, Suspense } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, Lock, ShieldAlert, ArrowLeft } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import Header from "@/components/Header";
import TopNavBar from "@/components/TopNavBar";
import LoadingBar from "@/components/LoadingBar";
import LoginScreen from "@/components/LoginScreen";
import BrandLogo from "@/components/BrandLogo";
import PortalFooter from "@/components/PortalFooter";
import SupportChatWidget from "@/components/SupportChatWidget";
import ErrorBoundary from "@/components/ErrorBoundary";
import { SettingsProvider, useSettings } from "@/context/SettingsContext";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { ToastProvider } from "@/context/ToastContext";
import { getModuleFromPath, PERMISSION_MODULES } from "@/lib/permissions";

function AppContent({ children }: { children: React.ReactNode }) {
  const { user, loading, isAuthorized, logout, canRead } = useAuth();
  const { settings, navLayout } = useSettings();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-slate-950 flex flex-col items-center justify-center p-4 space-y-4">
        <div className="w-16 h-16 flex items-center justify-center animate-pulse bg-transparent">
          <BrandLogo size={52} tone="white" />
        </div>
        <div className="flex items-center gap-2 text-white/70 text-xs font-bold">
          <Loader2 size={16} className="animate-spin text-mainetti-400" />
          <span>Verifying security credentials...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen w-full bg-slate-950 flex flex-col items-center justify-center p-4">
        <div className="bg-white rounded-[32px] p-8 max-w-md w-full shadow-2xl text-center space-y-5 animate-in fade-in">
          <div className="w-14 h-14 bg-red-100 text-red-600 rounded-2xl mx-auto flex items-center justify-center font-bold">
            <Lock size={26} />
          </div>
          <div>
            <h2 className="text-xl font-black text-gray-900">Access Restricted</h2>
            <p className="text-xs text-gray-500 font-medium mt-1">
              Your account ({user.email}) is not authorized to access the {settings.companyName || "Mainetti IT"} Portal.
            </p>
          </div>
          <div className="p-4 bg-gray-50 rounded-2xl text-xs text-gray-600 font-medium text-left space-y-1">
            <p className="font-bold text-gray-900">How to get access:</p>
            <p>
              Please contact the system administrator (Ronju Ahamed: <span className="font-bold text-mainetti-800">ronjuahamed24@gmail.com</span>) to approve your account.
            </p>
          </div>
          <button
            type="button"
            onClick={() => logout()}
            className="w-full py-3 px-4 bg-gray-900 hover:bg-black text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all cursor-pointer"
          >
            Sign Out & Switch Account
          </button>
        </div>
      </div>
    );
  }

  const isSettingsRoute = pathname === "/settings" || pathname.startsWith("/settings/");
  const currentModule = getModuleFromPath(pathname);
  const currentModuleDef = PERMISSION_MODULES.find((m) => m.id === currentModule);
  const hasRouteRead = isSettingsRoute || canRead(currentModule);
  const fallbackModule = PERMISSION_MODULES.find((m) => canRead(m.id));
  const fallbackHref = fallbackModule?.href || "/settings?tab=security";

  return (
    <div className="flex w-full h-screen overflow-hidden">
      <Sidebar
        isCollapsed={isCollapsed}
        onToggleCollapse={() => setIsCollapsed((prev) => !prev)}
        isMobileOpen={isMobileOpen}
        onCloseMobile={() => setIsMobileOpen(false)}
        mobileOnly={navLayout === "top"}
      />

      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden bg-slate-50 dark:bg-slate-950 transition-colors">
        <Header onToggleSidebar={() => setIsMobileOpen((prev) => !prev)} />
        {navLayout === "top" && <TopNavBar />}
        <main className="flex-1 overflow-y-auto relative p-4 sm:p-6 lg:p-8 text-slate-900 dark:text-slate-100">
          <div className="min-h-full flex flex-col">
            <div className="flex-1">
              {hasRouteRead ? (
                children
              ) : (
                <div className="min-h-[60vh] flex items-center justify-center p-4">
                  <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 text-center space-y-4 shadow-sm">
                    <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-mainetti-800 dark:text-rose-400 flex items-center justify-center mx-auto">
                      <ShieldAlert size={24} />
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                        Access Restricted
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                        Your account does not have <strong className="text-slate-800 dark:text-slate-200">Read</strong> permission for{" "}
                        <strong className="text-slate-800 dark:text-slate-200">{currentModuleDef?.label || currentModule}</strong>.
                        Contact an administrator to request Read, View, or Edit access.
                      </p>
                    </div>
                    <div className="pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
                      <button
                        type="button"
                        onClick={() => router.push(fallbackHref)}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <ArrowLeft size={14} />
                        <span>{fallbackModule ? `Go to ${fallbackModule.label}` : "Open Account Security"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <PortalFooter />
          </div>
        </main>
      </div>
      <SupportChatWidget />
    </div>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <SettingsProvider>
            <ErrorBoundary>
              <Suspense fallback={null}>
                <LoadingBar />
              </Suspense>
              <AppContent>{children}</AppContent>
            </ErrorBoundary>
          </SettingsProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
