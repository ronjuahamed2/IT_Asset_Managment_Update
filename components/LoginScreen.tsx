"use client";

import { useState } from "react";
import Image from "next/image";
import { useAuth, UserLookupResult } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import {
  ShieldCheck,
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  LogIn,
  KeyRound,
  ArrowLeft,
  Search,
  Smartphone,
  MailCheck,
  Copy,
  Check,
  RefreshCw,
} from "lucide-react";

type LoginViewMode = "login" | "forgot_user" | "password_hub";
type PasswordTab = "change" | "forgot";

export default function LoginScreen() {
  const {
    loginWithCredentials,
    verifyLogin2FA,
    cancelPending2FA,
    pending2FA,
    lookupAccountForRecovery,
    changePasswordSelfService,
    resetPasswordWithVerification,
    requestAdminPasswordReset,
    signIn,
    authError,
    clearAuthError,
  } = useAuth();
  const { settings } = useSettings();
  const brandName = settings.companyName || "Mainetti IT";

  // View State
  const [viewMode, setViewMode] = useState<LoginViewMode>("login");
  const [passwordTab, setPasswordTab] = useState<PasswordTab>("change");

  // Standard Login State
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);

  // 2FA Verification State
  const [totpCode, setTotpCode] = useState("");
  const [isVerifying2FA, setIsVerifying2FA] = useState(false);

  // Forgot Username Lookup State
  const [lookupInput, setLookupInput] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState<UserLookupResult | null>(null);
  const [copiedUsername, setCopiedUsername] = useState(false);

  // Self-Service Change Password State
  const [cpIdentifier, setCpIdentifier] = useState("");
  const [cpCurrentPassword, setCpCurrentPassword] = useState("");
  const [cpNewPassword, setCpNewPassword] = useState("");
  const [cpConfirmPassword, setCpConfirmPassword] = useState("");
  const [cpShowPasswords, setCpShowPasswords] = useState(false);
  const [cpLoading, setCpLoading] = useState(false);
  const [cpFeedback, setCpFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Forgot Password Reset State
  const [fpIdentifier, setFpIdentifier] = useState("");
  const [fpLookupUser, setFpLookupUser] = useState<UserLookupResult | null>(null);
  const [fpEmail, setFpEmail] = useState("");
  const [fpFullName, setFpFullName] = useState("");
  const [fpTwoFactorCode, setFpTwoFactorCode] = useState("");
  const [fpNewPassword, setFpNewPassword] = useState("");
  const [fpConfirmPassword, setFpConfirmPassword] = useState("");
  const [fpLoading, setFpLoading] = useState(false);
  const [fpFeedback, setFpFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [adminReqSent, setAdminReqSent] = useState<string | null>(null);

  const switchMode = (next: LoginViewMode, tab?: PasswordTab) => {
    clearAuthError();
    setCpFeedback(null);
    setFpFeedback(null);
    setAdminReqSent(null);
    if (tab) setPasswordTab(tab);
    setViewMode(next);
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password.trim()) return;

    setIsLoggingIn(true);
    try {
      const res = await loginWithCredentials(identifier, password);
      if (res.requires2FA) {
        setTotpCode("");
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handle2FASubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totpCode.trim()) return;
    setIsVerifying2FA(true);
    try {
      await verifyLogin2FA(totpCode);
    } finally {
      setIsVerifying2FA(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsGoogleSigningIn(true);
    try {
      await signIn();
    } finally {
      setIsGoogleSigningIn(false);
    }
  };

  const fillDefaultAdmin = () => {
    setIdentifier("admin");
    setPassword("admin123456");
    clearAuthError();
  };

  const handleLookupUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupLoading(true);
    setLookupResult(null);
    setAdminReqSent(null);
    try {
      const res = await lookupAccountForRecovery(lookupInput);
      setLookupResult(res);
    } finally {
      setLookupLoading(false);
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCpFeedback(null);
    if (cpNewPassword.trim() !== cpConfirmPassword.trim()) {
      setCpFeedback({ type: "error", text: "New password and confirmation do not match." });
      return;
    }

    setCpLoading(true);
    try {
      const res = await changePasswordSelfService({
        identifier: cpIdentifier,
        currentPassword: cpCurrentPassword,
        newPassword: cpNewPassword,
      });
      if (res.ok) {
        setCpFeedback({
          type: "success",
          text: "Password changed successfully! You can now sign in with your new password.",
        });
        setIdentifier(cpIdentifier.trim());
        setPassword("");
        setCpCurrentPassword("");
        setCpNewPassword("");
        setCpConfirmPassword("");
      } else {
        setCpFeedback({ type: "error", text: res.error || "Could not update password." });
      }
    } finally {
      setCpLoading(false);
    }
  };

  const handleForgotAccountCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setFpFeedback(null);
    setAdminReqSent(null);
    setFpLoading(true);
    try {
      const res = await lookupAccountForRecovery(fpIdentifier);
      if (res.found) {
        setFpLookupUser(res);
      } else {
        setFpLookupUser(null);
        setFpFeedback({
          type: "error",
          text: res.error || "Account not found. Try 'Forgot Username' or send an Admin Recovery Request.",
        });
      }
    } finally {
      setFpLoading(false);
    }
  };

  const handleForgotResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFpFeedback(null);
    if (fpNewPassword.trim() !== fpConfirmPassword.trim()) {
      setFpFeedback({ type: "error", text: "New password and confirmation do not match." });
      return;
    }

    setFpLoading(true);
    try {
      const res = await resetPasswordWithVerification({
        identifier: fpIdentifier,
        email: fpEmail,
        fullName: fpFullName,
        twoFactorCode: fpTwoFactorCode,
        newPassword: fpNewPassword,
      });
      if (res.ok) {
        setFpFeedback({
          type: "success",
          text: "Password reset successfully! Sign in with your new password.",
        });
        setIdentifier(fpLookupUser?.username || fpIdentifier.trim());
        setPassword("");
        setFpNewPassword("");
        setFpConfirmPassword("");
        setFpTwoFactorCode("");
      } else {
        setFpFeedback({ type: "error", text: res.error || "Reset verification failed." });
      }
    } finally {
      setFpLoading(false);
    }
  };

  const handleSendAdminRecoveryRequest = async (idValue: string) => {
    setFpLoading(true);
    setFpFeedback(null);
    try {
      const res = await requestAdminPasswordReset(
        idValue || "Unknown User",
        "Requested account/password assistance from Login Screen."
      );
      if (res.ok) {
        setAdminReqSent(
          `Recovery ticket ${res.ticketNumber} created! IT Administrator will reset your credentials shortly.`
        );
      } else {
        setFpFeedback({ type: "error", text: res.error || "Could not submit request." });
      }
    } finally {
      setFpLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#1a050b] flex flex-col justify-between px-4 py-4 sm:px-6 sm:py-5 relative overflow-y-auto">
      {/* Uploaded Background Image (Fixed Full-Bleed) */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <Image
          src="/assets/aistudio/login-bg_7d92768b.jpg"
          alt="Corporate Hanger Background"
          fill
          priority
          sizes="100vw"
          referrerPolicy="no-referrer"
          className="object-cover object-center select-none"
        />
        {/* Subtle scrim & vignette for text/card contrast */}
        <div className="absolute inset-0 bg-gradient-to-br from-black/45 via-[#1e0710]/25 to-black/65" />
      </div>

      {/* Top Spacer to keep card vertically centered */}
      <div className="h-1 z-10" aria-hidden="true" />

      {/* Center Compact Auth Card */}
      <main className="w-full max-w-[392px] mx-auto my-auto z-10 py-2">
        <div className="bg-white/95 backdrop-blur-xl rounded-[26px] p-6 sm:p-7 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.65)] border border-white/30 space-y-4 animate-in fade-in zoom-in-95 duration-200">
          {/* ------------------------------------------------------------- */}
          {/* VIEW A: 2FA CHALLENGE STEP (When 2FA is active for logging user) */}
          {/* ------------------------------------------------------------- */}
          {pending2FA ? (
            <div className="space-y-5 animate-in fade-in">
              <div className="text-center space-y-2">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-mainetti-50 text-mainetti-800 border border-mainetti-100 flex items-center justify-center shadow-sm">
                  <Smartphone size={26} />
                </div>
                <h1 className="text-xl font-black text-gray-900 tracking-tight">
                  Two-Factor Verification
                </h1>
                <p className="text-xs text-gray-500 font-medium">
                  Signing in as <span className="font-bold text-gray-800">{pending2FA.displayName}</span>
                </p>
              </div>

              {authError && (
                <div className="p-3 bg-red-50 text-red-800 rounded-2xl text-xs font-semibold border border-red-200 flex items-start gap-2">
                  <AlertTriangle size={16} className="text-red-600 shrink-0 mt-0.5" />
                  <p>{authError}</p>
                </div>
              )}

              <form onSubmit={handle2FASubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-black text-gray-700 uppercase tracking-wider block">
                    6-Digit Authenticator Code or Backup Code
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="000000 or XXXX-XXXX"
                    className="w-full px-4 py-3.5 bg-gray-50 border border-gray-200 rounded-2xl text-center font-mono text-base font-black tracking-[0.22em] text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all placeholder:tracking-normal placeholder:text-xs placeholder:font-sans placeholder:font-normal"
                  />
                  <p className="text-[10.5px] text-gray-400 text-center">
                    Open Google Authenticator, Microsoft Authenticator, or Duo Mobile.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={isVerifying2FA}
                  className="w-full py-3.5 px-6 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-2xl font-black text-xs uppercase tracking-wider transition-all shadow-lg shadow-mainetti-950/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isVerifying2FA ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                  <span>{isVerifying2FA ? "Verifying Code..." : "Verify & Complete Sign In"}</span>
                </button>
              </form>

              <button
                type="button"
                onClick={() => {
                  cancelPending2FA();
                  setTotpCode("");
                }}
                className="w-full py-2.5 text-xs font-bold text-gray-500 hover:text-gray-800 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft size={14} />
                <span>Back to Username &amp; Password</span>
              </button>
            </div>
          ) : viewMode === "forgot_user" ? (
            /* ------------------------------------------------------------- */
            /* VIEW B: FORGOT USERNAME RECOVERY                              */
            /* ------------------------------------------------------------- */
            <div className="space-y-5 animate-in fade-in">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-mainetti-800 cursor-pointer"
                >
                  <ArrowLeft size={14} />
                  <span>Back to Login</span>
                </button>
                <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-mainetti-50 text-mainetti-800">
                  Account Lookup
                </span>
              </div>

              <div>
                <h2 className="text-xl font-black text-gray-900 tracking-tight">Recover Forgotten Username</h2>
                <p className="text-xs text-gray-500 font-medium mt-0.5">
                  Enter your registered corporate email or full name to find your login username.
                </p>
              </div>

              <form onSubmit={handleLookupUsername} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-black text-gray-700 uppercase tracking-wider block">
                    Corporate Email or Full Name
                  </label>
                  <div className="relative">
                    <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      required
                      value={lookupInput}
                      onChange={(e) => setLookupInput(e.target.value)}
                      placeholder="e.g. john@mainetti.com or John Doe"
                      className="w-full pl-11 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-2xl text-xs font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800 focus:border-mainetti-800 outline-none transition-all"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="w-full py-3 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-2xl font-black text-xs uppercase tracking-wider transition-all shadow-md shadow-mainetti-950/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {lookupLoading ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
                  <span>{lookupLoading ? "Searching Directory..." : "Find My Username"}</span>
                </button>
              </form>

              {lookupResult && lookupResult.found && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-3 animate-in fade-in">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-black uppercase tracking-wider text-emerald-700 flex items-center gap-1">
                        <CheckCircle2 size={13} /> Account Verified
                      </p>
                      <p className="text-xs font-bold text-gray-900 mt-1">{lookupResult.displayName}</p>
                      <p className="text-[11px] text-gray-500">{lookupResult.email}</p>
                    </div>
                    {lookupResult.twoFactorEnabled && (
                      <span className="text-[10px] font-bold bg-white text-emerald-700 px-2 py-0.5 rounded-md border border-emerald-200">
                        2FA Active
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between bg-white px-3.5 py-2.5 rounded-xl border border-emerald-200">
                    <div>
                      <span className="text-[10px] font-bold text-gray-400 uppercase block">Your Username</span>
                      <span className="font-mono text-sm font-black text-gray-900">{lookupResult.username}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(lookupResult.username || "");
                        setCopiedUsername(true);
                        setTimeout(() => setCopiedUsername(false), 2000);
                      }}
                      className="p-2 text-gray-500 hover:text-mainetti-800 rounded-lg hover:bg-gray-50 cursor-pointer"
                      title="Copy Username"
                    >
                      {copiedUsername ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIdentifier(lookupResult.username || "");
                        switchMode("login");
                      }}
                      className="py-2.5 px-3 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl text-[11px] font-black uppercase tracking-wider cursor-pointer"
                    >
                      Use for Login
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFpIdentifier(lookupResult.username || "");
                        setFpLookupUser(lookupResult);
                        switchMode("password_hub", "forgot");
                      }}
                      className="py-2.5 px-3 bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 rounded-xl text-[11px] font-bold cursor-pointer"
                    >
                      Reset Password
                    </button>
                  </div>
                </div>
              )}

              {lookupResult && !lookupResult.found && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl space-y-2.5">
                  <p className="text-xs font-semibold text-amber-900">{lookupResult.error}</p>
                  <button
                    type="button"
                    onClick={() => handleSendAdminRecoveryRequest(lookupInput)}
                    disabled={fpLoading}
                    className="w-full py-2 px-3 bg-white hover:bg-amber-100/60 border border-amber-300 text-amber-900 rounded-xl text-[11px] font-bold cursor-pointer"
                  >
                    {fpLoading ? "Sending..." : "Send Account Recovery Request to IT Admin"}
                  </button>
                </div>
              )}

              {adminReqSent && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-semibold text-emerald-800 flex items-start gap-2">
                  <MailCheck size={16} className="shrink-0 mt-0.5 text-emerald-600" />
                  <span>{adminReqSent}</span>
                </div>
              )}
            </div>
          ) : viewMode === "password_hub" ? (
            /* ------------------------------------------------------------- */
            /* VIEW C: SELF-SERVICE CHANGE PASSWORD & FORGOT PASSWORD RESET  */
            /* ------------------------------------------------------------- */
            <div className="space-y-4 animate-in fade-in">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-mainetti-800 cursor-pointer"
                >
                  <ArrowLeft size={14} />
                  <span>Back to Login</span>
                </button>
                <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-mainetti-50 text-mainetti-800">
                  Password Self-Service
                </span>
              </div>

              {/* Tab Switcher: Change Password vs Forgot Password */}
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-gray-100 rounded-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setPasswordTab("change");
                    setCpFeedback(null);
                  }}
                  className={`py-2 px-3 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    passwordTab === "change"
                      ? "bg-white text-mainetti-900 shadow-xs"
                      : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  Change Password
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPasswordTab("forgot");
                    setFpFeedback(null);
                  }}
                  className={`py-2 px-3 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    passwordTab === "forgot"
                      ? "bg-white text-mainetti-900 shadow-xs"
                      : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  Forgot Password
                </button>
              </div>

              {passwordTab === "change" ? (
                <form onSubmit={handleChangePasswordSubmit} className="space-y-3">
                  <p className="text-xs text-gray-500 font-medium">
                    Update your own portal password anytime using your current password.
                  </p>

                  {cpFeedback && (
                    <div
                      className={`p-3 rounded-2xl text-xs font-semibold border flex items-start gap-2 ${
                        cpFeedback.type === "success"
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : "bg-red-50 border-red-200 text-red-800"
                      }`}
                    >
                      {cpFeedback.type === "success" ? (
                        <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                      )}
                      <span>{cpFeedback.text}</span>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-[10.5px] font-black text-gray-600 uppercase tracking-wider">
                      Username or Corporate Email
                    </label>
                    <input
                      type="text"
                      required
                      value={cpIdentifier}
                      onChange={(e) => setCpIdentifier(e.target.value)}
                      placeholder="e.g. jdoe or john@mainetti.com"
                      className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[10.5px] font-black text-gray-600 uppercase tracking-wider">
                        Current Password
                      </label>
                      <button
                        type="button"
                        onClick={() => setCpShowPasswords((s) => !s)}
                        className="text-[10px] font-bold text-mainetti-800 hover:underline cursor-pointer"
                      >
                        {cpShowPasswords ? "Hide" : "Show"}
                      </button>
                    </div>
                    <input
                      type={cpShowPasswords ? "text" : "password"}
                      required
                      value={cpCurrentPassword}
                      onChange={(e) => setCpCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[10.5px] font-black text-gray-600 uppercase tracking-wider">
                        New Password
                      </label>
                      <input
                        type={cpShowPasswords ? "text" : "password"}
                        required
                        minLength={6}
                        value={cpNewPassword}
                        onChange={(e) => setCpNewPassword(e.target.value)}
                        placeholder="Min 6 chars"
                        className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10.5px] font-black text-gray-600 uppercase tracking-wider">
                        Confirm Password
                      </label>
                      <input
                        type={cpShowPasswords ? "text" : "password"}
                        required
                        minLength={6}
                        value={cpConfirmPassword}
                        onChange={(e) => setCpConfirmPassword(e.target.value)}
                        placeholder="Re-enter new"
                        className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={cpLoading}
                    className="w-full py-3 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-2xl font-black text-xs uppercase tracking-wider transition-all shadow-md shadow-mainetti-950/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {cpLoading ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
                    <span>{cpLoading ? "Updating..." : "Update My Password"}</span>
                  </button>
                </form>
              ) : (
                <div className="space-y-3">
                  {fpFeedback && (
                    <div
                      className={`p-3 rounded-2xl text-xs font-semibold border flex items-start gap-2 ${
                        fpFeedback.type === "success"
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : "bg-red-50 border-red-200 text-red-800"
                      }`}
                    >
                      {fpFeedback.type === "success" ? (
                        <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                      )}
                      <span>{fpFeedback.text}</span>
                    </div>
                  )}

                  {!fpLookupUser ? (
                    <form onSubmit={handleForgotAccountCheck} className="space-y-3">
                      <p className="text-xs text-gray-500 font-medium">
                        Verify your account with 2FA or your registered profile details to set a new password.
                      </p>
                      <div className="space-y-1">
                        <label className="text-[10.5px] font-black text-gray-600 uppercase tracking-wider">
                          Username or Corporate Email
                        </label>
                        <input
                          type="text"
                          required
                          value={fpIdentifier}
                          onChange={(e) => setFpIdentifier(e.target.value)}
                          placeholder="e.g. jdoe or john@mainetti.com"
                          className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={fpLoading}
                        className="w-full py-3 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-2xl font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        {fpLoading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
                        <span>{fpLoading ? "Checking..." : "Continue Reset Verification"}</span>
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleForgotResetSubmit} className="space-y-3">
                      <div className="p-2.5 bg-gray-50 border border-gray-200 rounded-xl flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-gray-900">{fpLookupUser.displayName}</span>
                          <span className="text-gray-400 font-mono ml-1.5">(@{fpLookupUser.username})</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFpLookupUser(null);
                            setFpFeedback(null);
                          }}
                          className="text-[10px] font-bold text-mainetti-800 hover:underline cursor-pointer"
                        >
                          Change User
                        </button>
                      </div>

                      {fpLookupUser.twoFactorEnabled ? (
                        <div className="space-y-1">
                          <label className="text-[10.5px] font-black text-gray-600 uppercase tracking-wider flex items-center gap-1">
                            <Smartphone size={12} className="text-emerald-600" />
                            <span>2FA Authenticator / Backup Code</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={fpTwoFactorCode}
                            onChange={(e) => setFpTwoFactorCode(e.target.value)}
                            placeholder="6-digit code or XXXX-XXXX"
                            className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
                          />
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <label className="text-[10.5px] font-black text-gray-600 uppercase tracking-wider">
                              Registered Email
                            </label>
                            <input
                              type="email"
                              required
                              value={fpEmail}
                              onChange={(e) => setFpEmail(e.target.value)}
                              placeholder="Confirm your email"
                              className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10.5px] font-black text-gray-600 uppercase tracking-wider">
                              Registered Full Name
                            </label>
                            <input
                              type="text"
                              required
                              value={fpFullName}
                              onChange={(e) => setFpFullName(e.target.value)}
                              placeholder="Confirm full name"
                              className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
                            />
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[10.5px] font-black text-gray-600 uppercase tracking-wider">
                            New Password
                          </label>
                          <input
                            type="password"
                            required
                            minLength={6}
                            value={fpNewPassword}
                            onChange={(e) => setFpNewPassword(e.target.value)}
                            placeholder="Min 6 chars"
                            className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10.5px] font-black text-gray-600 uppercase tracking-wider">
                            Confirm New
                          </label>
                          <input
                            type="password"
                            required
                            minLength={6}
                            value={fpConfirmPassword}
                            onChange={(e) => setFpConfirmPassword(e.target.value)}
                            placeholder="Re-enter password"
                            className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800 outline-none"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={fpLoading}
                        className="w-full py-3 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-2xl font-black text-xs uppercase tracking-wider transition-all shadow-md shadow-mainetti-950/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        {fpLoading ? <Loader2 size={15} className="animate-spin" /> : <Lock size={15} />}
                        <span>{fpLoading ? "Resetting..." : "Reset Password Now"}</span>
                      </button>
                    </form>
                  )}

                  <div className="pt-2 border-t border-gray-100 text-center">
                    <button
                      type="button"
                      onClick={() => handleSendAdminRecoveryRequest(fpIdentifier)}
                      disabled={fpLoading}
                      className="text-[11px] font-bold text-gray-500 hover:text-mainetti-800 underline cursor-pointer"
                    >
                      Need help? Request IT Admin Password Reset
                    </button>
                  </div>

                  {adminReqSent && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-semibold text-emerald-800 flex items-start gap-2">
                      <MailCheck size={16} className="shrink-0 mt-0.5 text-emerald-600" />
                      <span>{adminReqSent}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* ------------------------------------------------------------- */
            /* VIEW D: PRIMARY LOGIN CARD                                    */
            /* ------------------------------------------------------------- */
            <>
              {/* Logo & Headline */}
              <div className="text-center space-y-2.5">
                <div className="mx-auto inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-[#6e102a] to-[#8f1637] px-4 py-2.5 shadow-md shadow-mainetti-950/15 border border-mainetti-900/20">
                  <Image
                    src="/assets/aistudio/login-logo_1a8bdc78.png"
                    alt="Mainetti Retail Solutions Worldwide"
                    width={431}
                    height={76}
                    priority
                    referrerPolicy="no-referrer"
                    className="h-9 w-auto object-contain select-none"
                  />
                </div>
                <div>
                  <h1 className="text-lg font-extrabold text-gray-900 tracking-tight">
                    IT Asset Portal Login
                  </h1>
                  <p className="text-[11.5px] text-gray-500 font-medium">
                    Sign in with your corporate credentials
                  </p>
                </div>
              </div>

              {/* Auth Error Banner if present */}
              {authError && (
                <div className="p-3 bg-red-50 text-red-800 rounded-xl text-[11.5px] font-semibold border border-red-200 space-y-1.5 animate-in fade-in">
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={15} className="text-red-600 shrink-0 mt-0.5" />
                    <p className="leading-snug">{authError}</p>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={clearAuthError}
                      className="text-[11px] font-bold text-red-700 hover:text-red-900 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

              {/* Primary Form: Username & Password Login */}
              <form onSubmit={handleCredentialsSubmit} className="space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[10.5px] font-bold text-gray-700 uppercase tracking-wider block">
                      Username or Email
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode("forgot_user")}
                      className="text-[11px] font-semibold text-mainetti-800 hover:text-mainetti-950 hover:underline cursor-pointer"
                    >
                      Forgot Username?
                    </button>
                  </div>
                  <div className="relative">
                    <UserIcon size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="e.g. admin or john@mainetti.com"
                      autoComplete="username"
                      className="w-full pl-10 pr-3.5 py-2.5 bg-gray-50/90 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800/20 focus:border-mainetti-800 outline-none transition-all placeholder:text-gray-400 placeholder:font-normal"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[10.5px] font-bold text-gray-700 uppercase tracking-wider block">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode("password_hub", "forgot")}
                      className="text-[11px] font-semibold text-mainetti-800 hover:text-mainetti-950 hover:underline cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      autoComplete="current-password"
                      className="w-full pl-10 pr-10 py-2.5 bg-gray-50/90 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 focus:bg-white focus:ring-2 focus:ring-mainetti-800/20 focus:border-mainetti-800 outline-none transition-all placeholder:text-gray-400 placeholder:font-normal"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 p-1 cursor-pointer"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoggingIn}
                  className="w-full py-2.5 px-5 bg-gradient-to-r from-[#7b122f] to-[#99183b] hover:from-[#640d25] hover:to-[#7b122f] text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-md shadow-mainetti-950/25 flex items-center justify-center gap-2 active:scale-[0.99] cursor-pointer disabled:opacity-60 mt-1"
                >
                  {isLoggingIn ? (
                    <Loader2 size={15} className="animate-spin text-white" />
                  ) : (
                    <LogIn size={15} />
                  )}
                  <span>{isLoggingIn ? "Signing In..." : "Sign In"}</span>
                </button>
              </form>

              {/* Self-Service Password Change Action */}
              <div className="flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setCpIdentifier(identifier);
                    switchMode("password_hub", "change");
                  }}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-gray-500 hover:text-mainetti-800 transition-colors cursor-pointer"
                >
                  <KeyRound size={12} className="text-mainetti-800" />
                  <span>Change Own Password</span>
                </button>
              </div>

              {/* Optional Quick Admin Helper Box (Only shown if explicitly enabled in Settings) */}
              {settings.showDemoLoginHelper && (
                <div className="p-2.5 bg-gray-50 rounded-xl border border-gray-100 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 text-gray-600">
                    <KeyRound size={14} className="text-mainetti-800 shrink-0" />
                    <div>
                      <p className="text-[11px] font-bold text-gray-900">Admin Helper</p>
                      <p className="text-[10px] text-gray-400">Toggle in Settings</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={fillDefaultAdmin}
                    className="text-[10px] font-black uppercase text-mainetti-800 hover:text-mainetti-950 bg-white px-2.5 py-1 rounded-lg border border-gray-200 cursor-pointer"
                  >
                    Auto Fill
                  </button>
                </div>
              )}

              {/* Divider */}
              <div className="relative flex items-center justify-center py-0.5">
                <div className="w-full border-t border-gray-200/80"></div>
                <span className="bg-white px-2.5 text-[10px] font-bold text-gray-400 uppercase tracking-widest absolute">
                  or
                </span>
              </div>

              {/* Google SSO Button Alternative */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isGoogleSigningIn}
                className="w-full py-2.5 px-4 bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 hover:border-gray-300 rounded-xl font-semibold text-xs transition-all shadow-2xs flex items-center justify-center gap-2.5 active:scale-[0.99] cursor-pointer disabled:opacity-60"
              >
                {isGoogleSigningIn ? (
                  <Loader2 size={15} className="animate-spin text-mainetti-800" />
                ) : (
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                  </svg>
                )}
                <span>{isGoogleSigningIn ? "Connecting to Google..." : "Sign In with Google Account"}</span>
              </button>
            </>
          )}
        </div>
      </main>

      {/* Compact Footer */}
      <footer className="w-full max-w-6xl mx-auto text-center z-10 py-1">
        <p className="text-[10.5px] text-white/65 font-medium">
          &copy; {new Date().getFullYear()} {brandName}. Authorized Personnel Only.
        </p>
      </footer>
    </div>
  );
}
