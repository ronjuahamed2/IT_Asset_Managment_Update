"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged, User, signInWithPopup, GoogleAuthProvider, signOut } from "firebase/auth";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
  serverTimestamp,
  collection,
  getDocs,
  query,
  where,
  limit,
  onSnapshot,
} from "@/lib/data-client";
import { verifyTotpCode } from "@/lib/totp";
import {
  PermissionAction,
  PermissionMatrix,
  PermissionModuleId,
  createEmptyMatrix,
  createFullMatrix,
  parsePermissionMatrix,
  serializePermissionMatrix,
} from "@/lib/permissions";

export const GOOGLE_WORKSPACE_SCOPES = [
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/spreadsheets.readonly",
];

// In-memory token storage (Do NOT store in localStorage or sessionStorage per security guidelines)
let inMemoryAccessToken: string | null = null;

export interface CustomAppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  username?: string;
  role?: string;
  status?: string;
  permissions?: string;
  twoFactorEnabled?: boolean;
  photoUrl?: string;
}

export interface Pending2FAState {
  docId: string;
  secret: string;
  backupCodes: string[];
  sessionUser: CustomAppUser;
  isUserAdmin: boolean;
  matrix: PermissionMatrix;
}

export interface CredentialLoginResult {
  success: boolean;
  requires2FA?: boolean;
  userLabel?: string;
}

export interface UserLookupResult {
  found: boolean;
  docId?: string;
  username?: string;
  displayName?: string;
  email?: string;
  status?: string;
  twoFactorEnabled?: boolean;
  error?: string;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  ticketNumber?: string;
}

export interface UserSecuritySummary {
  docId: string | null;
  username: string;
  email: string;
  hasLocalPassword: boolean;
  twoFactorEnabled: boolean;
  twoFactorMethod: string;
  backupCodesRemaining: number;
  twoFactorEnabledAt?: string;
}

interface AuthContextType {
  user: User | CustomAppUser | null;
  loading: boolean;
  isAdmin: boolean;
  userRole: string;
  permissionMatrix: PermissionMatrix;
  hasPermission: (module: PermissionModuleId, action?: PermissionAction) => boolean;
  canRead: (module: PermissionModuleId) => boolean;
  canView: (module: PermissionModuleId) => boolean;
  canEdit: (module: PermissionModuleId) => boolean;
  refreshUserPermissions: () => Promise<void>;
  accessToken: string | null;
  hasSheetsAccess: boolean;
  authError: string | null;
  clearAuthError: () => void;
  isAuthorized: boolean;
  pending2FA: { displayName: string; username: string; email: string } | null;
  signIn: () => Promise<string | null>;
  loginWithCredentials: (identifier: string, password: string) => Promise<CredentialLoginResult>;
  verifyLogin2FA: (code: string) => Promise<boolean>;
  cancelPending2FA: () => void;
  lookupAccountForRecovery: (identifierOrEmail: string) => Promise<UserLookupResult>;
  changePasswordSelfService: (params: {
    identifier?: string;
    currentPassword: string;
    newPassword: string;
  }) => Promise<ActionResult>;
  resetPasswordWithVerification: (params: {
    identifier: string;
    email?: string;
    fullName?: string;
    twoFactorCode?: string;
    newPassword: string;
  }) => Promise<ActionResult>;
  requestAdminPasswordReset: (identifierOrEmail: string, note?: string) => Promise<ActionResult>;
  getUserSecuritySummary: () => Promise<UserSecuritySummary>;
  enableTwoFactor: (params: {
    secret: string;
    verificationCode: string;
    backupCodes: string[];
  }) => Promise<ActionResult>;
  disableTwoFactor: (verificationCodeOrPassword: string) => Promise<ActionResult>;
  updateUserPhoto: (photoUrl: string) => Promise<ActionResult>;
  logout: () => Promise<string | void>;
  getAccessToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const DEFAULT_ADMIN_EMAIL = "ronjuahamed24@gmail.com";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | CustomAppUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userRole, setUserRole] = useState("User");
  const [permissionMatrix, setPermissionMatrix] = useState<PermissionMatrix>(() => createEmptyMatrix());
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pending2FAState, setPending2FAState] = useState<Pending2FAState | null>(null);

  const applyResolvedPermissions = useCallback(
    (rawPerms: unknown, role?: string, email?: string | null, username?: string | null) => {
      const cleanEmail = (email || "").toLowerCase().trim();
      const cleanUser = (username || "").toLowerCase().trim();
      const isSuper =
        cleanEmail === DEFAULT_ADMIN_EMAIL ||
        cleanUser === "admin" ||
        (role || "").trim().toLowerCase() === "admin";
      const resolvedRole = isSuper ? "Admin" : role || "User";
      setUserRole(resolvedRole);
      setIsAdmin(isSuper);
      setPermissionMatrix(parsePermissionMatrix(rawPerms, resolvedRole, isSuper));
    },
    []
  );

  // Auto-seed default Super Admin account in Firestore if not present
  const seedDefaultAdminIfMissing = async () => {
    try {
      const adminDocRef = doc(db, "users", "admin_super");
      const adminDoc = await getDoc(adminDocRef);
      if (!adminDoc.exists()) {
        await setDoc(adminDocRef, {
          name: "Ronju Ahamed",
          username: "admin",
          email: DEFAULT_ADMIN_EMAIL,
          role: "Admin",
          status: "Active",
          password: "admin123456",
          twoFactorEnabled: false,
          permissions: serializePermissionMatrix(createFullMatrix()),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (e) {
      console.warn("Notice checking default admin account:", e);
    }
  };

  useEffect(() => {
    seedDefaultAdminIfMissing();

    // 1. Check for stored custom username/password session in localStorage
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("mainetti_auth_session");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && parsed.uid) {
            setUser(parsed);
            applyResolvedPermissions(parsed.permissions, parsed.role, parsed.email, parsed.username);
            setIsAuthorized(parsed.status !== "Inactive");
            setLoading(false);
            return;
          }
        }
      } catch (err) {
        console.warn("Notice reading saved session:", err);
      }
    }

    // 2. Firebase Auth Listener (Google OAuth)
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        setUser(currentUser);
        const email = currentUser.email?.toLowerCase().trim() || "";
        const isDefaultAdmin = email === DEFAULT_ADMIN_EMAIL;

        try {
          const userDocRef = doc(db, "users", currentUser.uid);
          const userDoc = await getDoc(userDocRef);

          if (userDoc.exists()) {
            const data = userDoc.data();
            const admin = data.role === "Admin" || isDefaultAdmin;
            const authorized = admin || data.status === "Active";
            applyResolvedPermissions(data.permissions, data.role, currentUser.email, data.username);
            setIsAuthorized(authorized);
            setUser({ ...currentUser, photoUrl: data.photoUrl || currentUser.photoURL || "" });
          } else {
            // Check if an admin-created doc already exists for this email
            const byEmailSnap = email
              ? await getDocs(query(collection(db, "users"), where("email", "==", email), limit(1)))
              : null;
            if (byEmailSnap && !byEmailSnap.empty) {
              const data = byEmailSnap.docs[0].data();
              const admin = data.role === "Admin" || isDefaultAdmin;
              const authorized = admin || data.status === "Active";
              applyResolvedPermissions(data.permissions, data.role, currentUser.email, data.username);
              setIsAuthorized(authorized);
              setUser({ ...currentUser, photoUrl: data.photoUrl || currentUser.photoURL || "" });
            } else {
              const initialRole = isDefaultAdmin ? "Admin" : "User";
              const initialMatrix = parsePermissionMatrix(null, initialRole, isDefaultAdmin);
              const userData = {
                name: currentUser.displayName || (isDefaultAdmin ? "Ronju Ahamed" : "IT Specialist"),
                email: currentUser.email || "",
                username: email.split("@")[0].toLowerCase(),
                role: initialRole,
                status: "Active",
                twoFactorEnabled: false,
                permissions: serializePermissionMatrix(initialMatrix),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              };
              await setDoc(userDocRef, userData);
              applyResolvedPermissions(userData.permissions, initialRole, currentUser.email, userData.username);
              setIsAuthorized(true);
              setUser({ ...currentUser, photoUrl: currentUser.photoURL || "" });
            }
          }
        } catch (err) {
          console.warn("User profile record notice:", err);
          if (isDefaultAdmin) {
            applyResolvedPermissions(null, "Admin", currentUser.email, "admin");
            setIsAuthorized(true);
          } else {
            applyResolvedPermissions(null, "User", currentUser.email, null);
            setIsAuthorized(true);
          }
        }
      } else {
        if (typeof window !== "undefined" && !localStorage.getItem("mainetti_auth_session")) {
          inMemoryAccessToken = null;
          setAccessToken(null);
          setIsAdmin(false);
          setUserRole("User");
          setPermissionMatrix(createEmptyMatrix());
          setIsAuthorized(false);
          setUser(null);
        }
      }

      setLoading(false);
    });

    return () => unsubscribe();
  }, [applyResolvedPermissions]);

  const clearAuthError = () => {
    setAuthError(null);
  };

  /**
   * Helper: Find a user doc by uid, username, or email
   */
  const findUserDoc = useCallback(
    async (
      identifier?: string,
      fallbackUid?: string | null,
      fallbackEmail?: string | null
    ): Promise<{ id: string; data: Record<string, any> } | null> => {
      const candidateUid = fallbackUid === "super_admin_ronju" ? "admin_super" : fallbackUid;
      if (!identifier && candidateUid) {
        const directSnap = await getDoc(doc(db, "users", candidateUid));
        if (directSnap.exists()) {
          return { id: directSnap.id, data: directSnap.data() };
        }
      }

      const rawClean = (identifier || fallbackEmail || "").toLowerCase().trim();
      if (!rawClean) return null;

      const usersRef = collection(db, "users");
      const [byUsernameSnap, byEmailSnap] = await Promise.all([
        getDocs(query(usersRef, where("username", "==", rawClean), limit(1))),
        getDocs(query(usersRef, where("email", "==", rawClean), limit(1))),
      ]);

      const foundDoc = byUsernameSnap.docs[0] || byEmailSnap.docs[0];
      if (foundDoc) {
        return { id: foundDoc.id, data: foundDoc.data() };
      }

      // Case-insensitive scan fallback for legacy docs
      const allSnap = await getDocs(usersRef);
      for (const d of allSnap.docs) {
        const data = d.data();
        const uName = (data.username || "").toLowerCase().trim();
        const uEmail = (data.email || "").toLowerCase().trim();
        if (uName === rawClean || uEmail === rawClean) {
          return { id: d.id, data };
        }
      }

      return null;
    },
    []
  );

  const finalizeSession = (
    sessionUser: CustomAppUser,
    adminFlag: boolean,
    matrix?: PermissionMatrix
  ) => {
    setUser(sessionUser);
    setIsAdmin(adminFlag);
    setUserRole(adminFlag ? "Admin" : sessionUser.role || "User");
    setPermissionMatrix(
      matrix ||
        parsePermissionMatrix(
          sessionUser.permissions,
          sessionUser.role,
          adminFlag
        )
    );
    setIsAuthorized(sessionUser.status !== "Inactive");
    setPending2FAState(null);
    if (typeof window !== "undefined") {
      localStorage.setItem("mainetti_auth_session", JSON.stringify(sessionUser));
    }
  };

  /**
   * Log in with Username or Email & Password created by Administrator
   */
  const loginWithCredentials = async (
    identifier: string,
    passwordInput: string
  ): Promise<CredentialLoginResult> => {
    setAuthError(null);
    const cleanId = (identifier || "").toLowerCase().trim();
    const cleanPass = (passwordInput || "").trim();

    if (!cleanId || !cleanPass) {
      setAuthError("Please enter both username/email and password.");
      return { success: false };
    }

    try {
      const found = await findUserDoc(cleanId);

      if (found) {
        const userData = found.data;

        if (userData.status === "Inactive") {
          setAuthError("Your account has been deactivated. Please contact your system administrator.");
          return { success: false };
        }

        const storedPassword = userData.password || "admin123456";
        const isBuiltInAdminAlias =
          (cleanId === "admin" || cleanId === "admin@mainetti.com" || cleanId === DEFAULT_ADMIN_EMAIL) &&
          found.id === "admin_super";

        const passwordMatches =
          storedPassword === cleanPass ||
          (isBuiltInAdminAlias && storedPassword === "admin123456" && cleanPass === "mainetti@2026");

        if (!passwordMatches) {
          setAuthError("Incorrect password. Please verify your credentials and try again.");
          return { success: false };
        }

        const isUserAdmin =
          userData.role === "Admin" ||
          (userData.email || "").toLowerCase() === DEFAULT_ADMIN_EMAIL ||
          cleanId === "admin";

        const resolvedMatrix = parsePermissionMatrix(
          userData.permissions,
          userData.role,
          isUserAdmin
        );

        const sessionUser: CustomAppUser = {
          uid: found.id,
          email: userData.email || `${cleanId}@mainetti.com`,
          displayName: userData.name || cleanId,
          username: userData.username || cleanId,
          role: userData.role || "User",
          status: userData.status || "Active",
          permissions: serializePermissionMatrix(resolvedMatrix),
          twoFactorEnabled: Boolean(userData.twoFactorEnabled),
          photoUrl: userData.photoUrl || "",
        };

        // Check if 2FA is active on this account
        if (userData.twoFactorEnabled && userData.twoFactorSecret) {
          setPending2FAState({
            docId: found.id,
            secret: String(userData.twoFactorSecret),
            backupCodes: Array.isArray(userData.twoFactorBackupCodes)
              ? userData.twoFactorBackupCodes
              : [],
            sessionUser,
            isUserAdmin,
            matrix: resolvedMatrix,
          });
          return {
            success: false,
            requires2FA: true,
            userLabel: sessionUser.displayName || sessionUser.username || cleanId,
          };
        }

        finalizeSession(sessionUser, isUserAdmin, resolvedMatrix);
        return { success: true };
      }

      // Fallback built-in Admin check only if admin_super doc does not exist yet
      if (
        (cleanId === "admin" || cleanId === "admin@mainetti.com" || cleanId === DEFAULT_ADMIN_EMAIL) &&
        (cleanPass === "admin123456" || cleanPass === "mainetti@2026")
      ) {
        const fullMatrix = createFullMatrix();
        const adminSession: CustomAppUser = {
          uid: "admin_super",
          email: DEFAULT_ADMIN_EMAIL,
          displayName: "Ronju Ahamed (Admin)",
          username: "admin",
          role: "Admin",
          status: "Active",
          permissions: serializePermissionMatrix(fullMatrix),
          twoFactorEnabled: false,
        };
        finalizeSession(adminSession, true, fullMatrix);
        return { success: true };
      }

      setAuthError("Account not found. Use 'Forgot Username?' below or contact Administrator.");
      return { success: false };
    } catch (err: any) {
      console.error("Credentials login error:", err);
      setAuthError(err?.message || "Failed to log in. Please try again.");
      return { success: false };
    }
  };

  /**
   * Verify 6-digit TOTP or 8-char Backup Code to complete 2FA login
   */
  const verifyLogin2FA = async (codeInput: string): Promise<boolean> => {
    setAuthError(null);
    if (!pending2FAState) {
      setAuthError("2FA session expired. Please sign in again.");
      return false;
    }

    const clean = (codeInput || "").trim().toUpperCase();
    if (!clean) {
      setAuthError("Please enter the 6-digit authenticator code or a backup code.");
      return false;
    }

    try {
      const isTotpValid = await verifyTotpCode(pending2FAState.secret, clean, 1);
      if (isTotpValid) {
        finalizeSession(
          pending2FAState.sessionUser,
          pending2FAState.isUserAdmin,
          pending2FAState.matrix
        );
        return true;
      }

      // Check single-use backup codes (with or without hyphen)
      const normalizedClean = clean.replace(/[^A-Z0-9]/g, "");
      const matchedBackup = pending2FAState.backupCodes.find(
        (b) => b.toUpperCase().replace(/[^A-Z0-9]/g, "") === normalizedClean
      );

      if (matchedBackup) {
        const remaining = pending2FAState.backupCodes.filter((b) => b !== matchedBackup);
        try {
          await updateDoc(doc(db, "users", pending2FAState.docId), {
            twoFactorBackupCodes: remaining,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          console.warn("Could not consume backup code in Firestore:", err);
        }
        finalizeSession(
          pending2FAState.sessionUser,
          pending2FAState.isUserAdmin,
          pending2FAState.matrix
        );
        return true;
      }

      setAuthError("Invalid verification code. Please check your Authenticator app and try again.");
      return false;
    } catch (err: any) {
      setAuthError(err?.message || "Failed to verify 2FA code.");
      return false;
    }
  };

  const cancelPending2FA = () => {
    setPending2FAState(null);
    setAuthError(null);
  };

  /**
   * Forgot Username / Account Lookup by Email or Full Name
   */
  const lookupAccountForRecovery = async (identifierOrEmail: string): Promise<UserLookupResult> => {
    const clean = (identifierOrEmail || "").toLowerCase().trim();
    if (!clean) {
      return { found: false, error: "Please enter your corporate email or full name." };
    }

    try {
      const usersSnap = await getDocs(collection(db, "users"));
      for (const d of usersSnap.docs) {
        const data = d.data();
        const uEmail = (data.email || "").toLowerCase().trim();
        const uName = (data.name || "").toLowerCase().trim();
        const uUsername = (data.username || "").toLowerCase().trim();

        if (uEmail === clean || uUsername === clean || (clean.length >= 3 && uName === clean)) {
          return {
            found: true,
            docId: d.id,
            username: data.username || uEmail.split("@")[0] || "user",
            displayName: data.name || "Portal User",
            email: data.email || "",
            status: data.status || "Active",
            twoFactorEnabled: Boolean(data.twoFactorEnabled),
          };
        }
      }

      return {
        found: false,
        error: "No matching portal user found. Please contact IT Administrator to verify your account.",
      };
    } catch (err: any) {
      return {
        found: false,
        error: err?.message || "Unable to look up account right now.",
      };
    }
  };

  /**
   * Self-service password change (works from Login Page or Settings Security Center)
   */
  const changePasswordSelfService = async ({
    identifier,
    currentPassword,
    newPassword,
  }: {
    identifier?: string;
    currentPassword: string;
    newPassword: string;
  }): Promise<ActionResult> => {
    const cleanCurrent = (currentPassword || "").trim();
    const cleanNew = (newPassword || "").trim();

    if (!cleanCurrent || !cleanNew) {
      return { ok: false, error: "Please enter both your current password and a new password." };
    }
    if (cleanNew.length < 6) {
      return { ok: false, error: "New password must be at least 6 characters long." };
    }
    if (cleanCurrent === cleanNew) {
      return { ok: false, error: "New password must be different from your current password." };
    }

    try {
      const targetUser = await findUserDoc(
        identifier,
        user?.uid || null,
        user?.email || null
      );

      if (!targetUser) {
        return {
          ok: false,
          error: "Account not found. Please check your username or corporate email.",
        };
      }

      const uData = targetUser.data;
      if (uData.status === "Inactive") {
        return { ok: false, error: "This account is inactive. Contact IT Administrator." };
      }

      if (!uData.password && targetUser.id !== "admin_super") {
        // Google SSO user without local password yet
        return {
          ok: false,
          error:
            "This account uses Google SSO without a local portal password. Ask Administrator to set an initial portal password or use Sign In with Google.",
        };
      }

      const expectedPass = uData.password || "admin123456";
      const isValidCurrent =
        cleanCurrent === expectedPass ||
        (targetUser.id === "admin_super" &&
          expectedPass === "admin123456" &&
          cleanCurrent === "mainetti@2026");

      if (!isValidCurrent) {
        return { ok: false, error: "Current password is incorrect." };
      }

      await updateDoc(doc(db, "users", targetUser.id), {
        password: cleanNew,
        passwordUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Failed to update password." };
    }
  };

  /**
   * Forgot Password Reset with Identity Verification (2FA Code OR Registered Email + Full Name)
   */
  const resetPasswordWithVerification = async ({
    identifier,
    email,
    fullName,
    twoFactorCode,
    newPassword,
  }: {
    identifier: string;
    email?: string;
    fullName?: string;
    twoFactorCode?: string;
    newPassword: string;
  }): Promise<ActionResult> => {
    const cleanNew = (newPassword || "").trim();
    if (cleanNew.length < 6) {
      return { ok: false, error: "New password must be at least 6 characters long." };
    }

    try {
      const found = await findUserDoc(identifier);
      if (!found) {
        return { ok: false, error: "No user account matched that username or email." };
      }

      const data = found.data;
      if (data.status === "Inactive") {
        return { ok: false, error: "This account is inactive. Please contact Administrator." };
      }

      // If 2FA is enabled on this account, require 6-digit TOTP or Backup Recovery Code
      if (data.twoFactorEnabled && data.twoFactorSecret) {
        const cleanCode = (twoFactorCode || "").trim().toUpperCase();
        if (!cleanCode) {
          return {
            ok: false,
            error: "2FA is active on this account. Enter your 6-digit Authenticator or Backup Code.",
          };
        }

        const isTotpValid = await verifyTotpCode(String(data.twoFactorSecret), cleanCode, 1);
        const backupCodes: string[] = Array.isArray(data.twoFactorBackupCodes)
          ? data.twoFactorBackupCodes
          : [];
        const norm = cleanCode.replace(/[^A-Z0-9]/g, "");
        const matchedBackup = backupCodes.find(
          (b) => b.toUpperCase().replace(/[^A-Z0-9]/g, "") === norm
        );

        if (!isTotpValid && !matchedBackup) {
          return { ok: false, error: "Invalid 2FA verification code or backup code." };
        }

        const updates: Record<string, any> = {
          password: cleanNew,
          passwordUpdatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (matchedBackup) {
          updates.twoFactorBackupCodes = backupCodes.filter((b) => b !== matchedBackup);
        }

        await updateDoc(doc(db, "users", found.id), updates);
        return { ok: true };
      }

      // Without 2FA: verify both registered corporate email AND full name match
      const cleanEmailInput = (email || "").toLowerCase().trim();
      const cleanNameInput = (fullName || "").toLowerCase().trim();
      const storedEmail = (data.email || "").toLowerCase().trim();
      const storedName = (data.name || "").toLowerCase().trim();

      if (!cleanEmailInput || !cleanNameInput) {
        return {
          ok: false,
          error: "Please enter both your registered Corporate Email and Full Name to verify your identity.",
        };
      }

      if (cleanEmailInput !== storedEmail || cleanNameInput !== storedName) {
        return {
          ok: false,
          error:
            "Verification failed. Registered Corporate Email and Full Name did not match our records. You can request an Admin Reset instead.",
        };
      }

      await updateDoc(doc(db, "users", found.id), {
        password: cleanNew,
        passwordUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Failed to reset password." };
    }
  };

  /**
   * Submit an Admin Password / Account Recovery Request into Support Tickets
   */
  const requestAdminPasswordReset = async (
    identifierOrEmail: string,
    note?: string
  ): Promise<ActionResult> => {
    const clean = (identifierOrEmail || "").trim();
    if (!clean) {
      return { ok: false, error: "Please enter your username, email, or name." };
    }

    try {
      const ticketNumber = `PWD-${Math.floor(100000 + Math.random() * 900000)}`;
      await addDoc(collection(db, "tickets"), {
        ticketNumber,
        title: `Account / Password Recovery Request (${clean})`,
        description: `User requested password or username recovery from Login Page.\nIdentifier Provided: ${clean}\nDetails: ${note?.trim() || "Forgot credentials / needs IT reset."}`,
        category: "Access",
        priority: "High",
        status: "Open",
        requesterName: clean,
        requesterEmail: clean.includes("@") ? clean : "",
        requesterDepartment: "IT Access Recovery",
        sisterConcern: "Mainetti Bangladesh Ltd.",
        assignedTo: "IT Admin",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { ok: true, ticketNumber };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Failed to send recovery request." };
    }
  };

  /**
   * Fetch current logged-in user's security & 2FA status from Firestore
   */
  const getUserSecuritySummary = useCallback(async (): Promise<UserSecuritySummary> => {
    if (!user) {
      return {
        docId: null,
        username: "",
        email: "",
        hasLocalPassword: false,
        twoFactorEnabled: false,
        twoFactorMethod: "totp",
        backupCodesRemaining: 0,
      };
    }

    const found = await findUserDoc(
      (user as CustomAppUser).username || undefined,
      user.uid,
      user.email
    );

    if (!found) {
      return {
        docId: null,
        username: (user as CustomAppUser).username || (user.email ? user.email.split("@")[0] : "user"),
        email: user.email || "",
        hasLocalPassword: false,
        twoFactorEnabled: false,
        twoFactorMethod: "totp",
        backupCodesRemaining: 0,
      };
    }

    const d = found.data;
    return {
      docId: found.id,
      username: d.username || (d.email ? String(d.email).split("@")[0] : "user"),
      email: d.email || user.email || "",
      hasLocalPassword: Boolean(d.password) || found.id === "admin_super",
      twoFactorEnabled: Boolean(d.twoFactorEnabled),
      twoFactorMethod: d.twoFactorMethod || "totp",
      backupCodesRemaining: Array.isArray(d.twoFactorBackupCodes) ? d.twoFactorBackupCodes.length : 0,
      twoFactorEnabledAt: d.twoFactorEnabledAt || undefined,
    };
  }, [user, findUserDoc]);

  /**
   * Enable TOTP 2FA on current logged-in user after verifying 6-digit code
   */
  const enableTwoFactor = async ({
    secret,
    verificationCode,
    backupCodes,
  }: {
    secret: string;
    verificationCode: string;
    backupCodes: string[];
  }): Promise<ActionResult> => {
    if (!user) return { ok: false, error: "You must be signed in to enable 2FA." };

    const valid = await verifyTotpCode(secret, verificationCode, 1);
    if (!valid) {
      return {
        ok: false,
        error: "The 6-digit verification code did not match. Ensure your device clock is synced and try again.",
      };
    }

    try {
      const found = await findUserDoc(
        (user as CustomAppUser).username || undefined,
        user.uid,
        user.email
      );
      const targetDocId =
        found?.id || (user.uid === "super_admin_ronju" ? "admin_super" : user.uid);

      const enabledAtIso = new Date().toISOString();
      await setDoc(
        doc(db, "users", targetDocId),
        {
          twoFactorEnabled: true,
          twoFactorMethod: "totp",
          twoFactorSecret: secret,
          twoFactorBackupCodes: backupCodes,
          twoFactorEnabledAt: enabledAtIso,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      // Update local session if custom auth session is active
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem("mainetti_auth_session");
        if (stored) {
          try {
            const parsed = JSON.parse(stored);
            const updatedSession = { ...parsed, twoFactorEnabled: true };
            localStorage.setItem("mainetti_auth_session", JSON.stringify(updatedSession));
            setUser(updatedSession);
          } catch {
            // ignore
          }
        }
      }

      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Failed to activate 2FA." };
    }
  };

  const updateUserPhoto = async (photoUrl: string): Promise<ActionResult> => {
    if (!user) return { ok: false, error: "You must be signed in." };
    try {
      const found = await findUserDoc(
        (user as CustomAppUser).username || undefined,
        user.uid,
        user.email
      );
      const targetDocId =
        found?.id || (user.uid === "super_admin_ronju" ? "admin_super" : user.uid);
      const displayName = (user as any).displayName || (user as any).name || found?.data?.name || "Portal User";
      const userEmail = (user as any).email || found?.data?.email || `${targetDocId}@mainetti.local`;
      const userName = (user as CustomAppUser).username || found?.data?.username || targetDocId;

      await setDoc(
        doc(db, "users", targetDocId),
        {
          name: displayName,
          email: userEmail,
          username: userName,
          photoUrl,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      const updatedUser = { ...user, photoUrl };
      setUser(updatedUser);
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem("mainetti_auth_session");
        if (stored) {
          try {
            const parsed = JSON.parse(stored);
            const updatedSession = { ...parsed, photoUrl };
            localStorage.setItem("mainetti_auth_session", JSON.stringify(updatedSession));
            setUser(updatedSession);
          } catch {}
        }
      }
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Failed to update profile picture." };
    }
  };

  /**
   * Disable 2FA after confirming valid 6-digit TOTP code or current password
   */
  const disableTwoFactor = async (verificationCodeOrPassword: string): Promise<ActionResult> => {
    if (!user) return { ok: false, error: "You must be signed in." };
    const clean = (verificationCodeOrPassword || "").trim();
    if (!clean) {
      return {
        ok: false,
        error: "Enter your current 6-digit Authenticator code or account password to disable 2FA.",
      };
    }

    try {
      const found = await findUserDoc(
        (user as CustomAppUser).username || undefined,
        user.uid,
        user.email
      );
      if (!found) {
        return { ok: false, error: "User record not found." };
      }

      const d = found.data;
      const totpValid = d.twoFactorSecret ? await verifyTotpCode(String(d.twoFactorSecret), clean, 1) : false;
      const expectedPass = d.password || "admin123456";
      const passValid =
        clean === expectedPass ||
        (found.id === "admin_super" && expectedPass === "admin123456" && clean === "mainetti@2026");

      if (!totpValid && !passValid) {
        return { ok: false, error: "Incorrect 2FA code or password." };
      }

      await updateDoc(doc(db, "users", found.id), {
        twoFactorEnabled: false,
        twoFactorSecret: "",
        twoFactorBackupCodes: [],
        updatedAt: serverTimestamp(),
      });

      if (typeof window !== "undefined") {
        const stored = localStorage.getItem("mainetti_auth_session");
        if (stored) {
          try {
            const parsed = JSON.parse(stored);
            const updatedSession = { ...parsed, twoFactorEnabled: false };
            localStorage.setItem("mainetti_auth_session", JSON.stringify(updatedSession));
            setUser(updatedSession);
          } catch {
            // ignore
          }
        }
      }

      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Failed to disable 2FA." };
    }
  };

  /**
   * Log in with Google SSO
   */
  const signIn = async (): Promise<string | null> => {
    setAuthError(null);
    const provider = new GoogleAuthProvider();
    GOOGLE_WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));

    try {
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        inMemoryAccessToken = credential.accessToken;
        setAccessToken(credential.accessToken);
        return credential.accessToken;
      }
      return null;
    } catch (error: any) {
      console.error("Error signing in with Google:", error);
      const code = error?.code;
      const hostname = typeof window !== "undefined" ? window.location.hostname : "your domain";

      if (code === "auth/unauthorized-domain") {
        const msg = `Domain Unauthorized: '${hostname}' is not authorized in Firebase. Please add '${hostname}' to Firebase Console > Authentication > Settings > Authorized Domains.`;
        setAuthError(msg);
      } else if (code === "auth/popup-blocked") {
        setAuthError(
          "Sign-in popup was blocked by your browser. Please allow popups for this site or use Username & Password login above."
        );
      } else if (code === "auth/cancelled-popup-request" || code === "auth/popup-closed-by-user") {
        // User closed popup
      } else {
        setAuthError(error?.message || "Failed to sign in with Google.");
      }
      throw error;
    }
  };

  const refreshUserPermissions = useCallback(async () => {
    if (!user) return;
    try {
      const found = await findUserDoc(
        (user as CustomAppUser).username || undefined,
        user.uid,
        user.email
      );
      if (found) {
        const d = found.data;
        const isSuper =
          d.role === "Admin" ||
          (d.email || "").toLowerCase() === DEFAULT_ADMIN_EMAIL ||
          (d.username || "").toLowerCase() === "admin";
        applyResolvedPermissions(d.permissions, d.role, d.email || user.email, d.username);
        setIsAuthorized(isSuper || d.status !== "Inactive");
      }
    } catch (err) {
      console.warn("Could not refresh user permissions:", err);
    }
  }, [user, findUserDoc, applyResolvedPermissions]);

  // Real-time permission listener so admin edits to Read/View/Edit reflect immediately
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(collection(db, "users"), (snapshot) => {
      const targetUid = user.uid === "super_admin_ronju" ? "admin_super" : user.uid;
      const targetUsername = ((user as CustomAppUser).username || "").toLowerCase().trim();
      const targetEmail = (user.email || "").toLowerCase().trim();

      const matched = snapshot.docs.find((d) => {
        if (d.id === targetUid) return true;
        const data = d.data();
        const uName = (data.username || "").toLowerCase().trim();
        const uEmail = (data.email || "").toLowerCase().trim();
        return (targetUsername && uName === targetUsername) || (targetEmail && uEmail === targetEmail);
      });

      if (matched) {
        const d = matched.data();
        const isSuper =
          d.role === "Admin" ||
          (d.email || "").toLowerCase() === DEFAULT_ADMIN_EMAIL ||
          (d.username || "").toLowerCase() === "admin";
        applyResolvedPermissions(d.permissions, d.role, d.email || user.email, d.username);
        setIsAuthorized(isSuper || d.status !== "Inactive");
      }
    });
    return () => unsub();
  }, [user, applyResolvedPermissions]);

  const hasPermission = useCallback(
    (module: PermissionModuleId, action: PermissionAction = "read"): boolean => {
      if (isAdmin) return true;
      const perm = permissionMatrix[module];
      if (!perm) return false;
      if (action === "edit") return Boolean(perm.edit);
      if (action === "view") return Boolean(perm.view || perm.edit);
      return Boolean(perm.read || perm.view || perm.edit);
    },
    [isAdmin, permissionMatrix]
  );

  const canRead = useCallback(
    (module: PermissionModuleId) => hasPermission(module, "read"),
    [hasPermission]
  );

  const canView = useCallback(
    (module: PermissionModuleId) => hasPermission(module, "view"),
    [hasPermission]
  );

  const canEdit = useCallback(
    (module: PermissionModuleId) => hasPermission(module, "edit"),
    [hasPermission]
  );

  const logout = async () => {
    try {
      if (typeof window !== "undefined") {
        localStorage.removeItem("mainetti_auth_session");
      }
      await signOut(auth);
      inMemoryAccessToken = null;
      setAccessToken(null);
      setPending2FAState(null);
      setUser(null);
      setIsAdmin(false);
      setUserRole("User");
      setPermissionMatrix(createEmptyMatrix());
      setIsAuthorized(false);
    } catch (error) {
      console.error("Error signing out:", error);
    }
  };

  const getAccessToken = async (): Promise<string | null> => {
    return inMemoryAccessToken;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAdmin,
        userRole,
        permissionMatrix,
        hasPermission,
        canRead,
        canView,
        canEdit,
        refreshUserPermissions,
        isAuthorized,
        accessToken,
        hasSheetsAccess: Boolean(accessToken),
        authError,
        clearAuthError,
        pending2FA: pending2FAState
          ? {
              displayName: pending2FAState.sessionUser.displayName || "User",
              username: pending2FAState.sessionUser.username || "",
              email: pending2FAState.sessionUser.email || "",
            }
          : null,
        signIn,
        loginWithCredentials,
        verifyLogin2FA,
        cancelPending2FA,
        lookupAccountForRecovery,
        changePasswordSelfService,
        resetPasswordWithVerification,
        requestAdminPasswordReset,
        getUserSecuritySummary,
        enableTwoFactor,
        disableTwoFactor,
        updateUserPhoto,
        logout,
        getAccessToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    return {
      user: null,
      loading: true,
      isAdmin: false,
      userRole: "Viewer",
      permissionMatrix: createEmptyMatrix(),
      hasPermission: () => false,
      canRead: () => false,
      canView: () => false,
      canEdit: () => false,
      refreshUserPermissions: async () => {},
      isAuthorized: () => false,
      accessToken: null,
      hasSheetsAccess: false,
      authError: null,
      clearAuthError: () => {},
      pending2FA: null,
      signIn: async () => {},
      loginWithCredentials: async () => ({ success: false }),
      verifyLogin2FA: async () => ({ success: false }),
      cancelPending2FA: () => {},
      lookupAccountForRecovery: async () => ({ found: false }),
      changePasswordSelfService: async () => ({ ok: false }),
      resetPasswordWithVerification: async () => ({ ok: false }),
      requestAdminPasswordReset: async () => ({ ok: false }),
      getUserSecuritySummary: async () => ({ docId: null, username: "", email: "", hasLocalPassword: false, twoFactorEnabled: false, twoFactorMethod: "", backupCodesRemaining: 0 }),
      enableTwoFactor: async () => ({ ok: false }),
      disableTwoFactor: async () => ({ ok: false }),
      updateUserPhoto: async () => {},
      logout: async () => {},
      getAccessToken: async () => null,
    } as any;
  }
  return context;
}
