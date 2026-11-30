"use client";

import { useState, useEffect, useMemo } from "react";
import {
  UserPlus,
  Search,
  Shield,
  Mail,
  Pencil,
  Trash2,
  ShieldCheck,
  Copy,
  Check,
  Eye,
  EyeOff,
  Sparkles,
  AlertTriangle,
  Loader2,
  ShieldAlert,
  RotateCcw,
  CheckCheck,
  BookOpen,
  Lock,
} from "lucide-react";
import Modal from "@/components/Modal";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot, serverTimestamp, query, orderBy } from "@/lib/data-client";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestore-errors";
import {
  PERMISSION_MODULES,
  PORTAL_ROLE_OPTIONS,
  PermissionAction,
  PermissionMatrix,
  PermissionModuleDefinition,
  PermissionModuleId,
  applyPermissionCascade,
  createEmptyMatrix,
  createFullMatrix,
  createUniformMatrix,
  getDefaultMatrixForRole,
  parsePermissionMatrix,
  serializePermissionMatrix,
  summarizePermissionMatrix,
} from "@/lib/permissions";
import { cn } from "@/lib/utils";

interface UserItem {
  id: string;
  name: string;
  username?: string;
  email: string;
  password?: string;
  role: string;
  permissions: string;
  status: string;
  twoFactorEnabled?: boolean;
  createdAt: any;
}

const GROUP_ORDER: PermissionModuleDefinition["group"][] = [
  "Overview & Inventory",
  "Security & Software",
  "Operations & People",
  "Finance & Administration",
];

export default function UserManagement() {
  const { user, canEdit, isAdmin } = useAuth();
  const { settings } = useSettings();
  const canManageUsers = isAdmin || canEdit("users");

  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showPasswordMap, setShowPasswordMap] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [formData, setFormData] = useState<{
    name: string;
    username: string;
    email: string;
    password: string;
    role: string;
    status: string;
    permissionMatrix: PermissionMatrix;
  }>({
    name: "",
    username: "",
    email: "",
    password: "",
    role: "User",
    status: "Active",
    permissionMatrix: getDefaultMatrixForRole("User"),
  });

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    const q = query(collection(db, "users"), orderBy("name", "asc"));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const data = snapshot.docs.map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            ...raw,
            permissions: typeof raw.permissions === "string" ? raw.permissions : JSON.stringify(raw.permissions || []),
          } as UserItem;
        });
        setUsers(data);
        setLoading(false);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, "users");
        } catch {}
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user]);

  const generateRandomPassword = () => {
    const chars = "abcdefghjkmnpqrstuvwxyz23456789";
    let rand = "";
    for (let i = 0; i < 4; i++) {
      rand += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    const generated = `Mainetti@${rand}`;
    setFormData((prev) => ({ ...prev, password: generated }));
  };

  const isEditingSuperAdmin = Boolean(
    editingUser &&
      (editingUser.username?.toLowerCase() === "admin" ||
        editingUser.email?.toLowerCase() === "ronjuahamed24@gmail.com")
  );

  const isLockedAdmin = isEditingSuperAdmin || formData.role === "Admin";

  const handleRoleChange = (nextRole: string) => {
    if (isEditingSuperAdmin) return;
    setFormData((prev) => ({
      ...prev,
      role: nextRole,
      permissionMatrix:
        nextRole === "Admin"
          ? createFullMatrix()
          : !editingUser
          ? getDefaultMatrixForRole(nextRole)
          : prev.permissionMatrix,
    }));
  };

  const handleToggleModulePermission = (
    moduleId: PermissionModuleId,
    action: PermissionAction
  ) => {
    if (isLockedAdmin) return;
    setFormData((prev) => {
      const currentVal = Boolean(prev.permissionMatrix[moduleId]?.[action]);
      return {
        ...prev,
        permissionMatrix: applyPermissionCascade(
          prev.permissionMatrix,
          moduleId,
          action,
          !currentVal
        ),
      };
    });
  };

  const handleToggleRowFull = (moduleId: PermissionModuleId) => {
    if (isLockedAdmin) return;
    setFormData((prev) => {
      const cur = prev.permissionMatrix[moduleId];
      const isFull = Boolean(cur?.read && cur?.view && cur?.edit);
      return {
        ...prev,
        permissionMatrix: isFull
          ? applyPermissionCascade(prev.permissionMatrix, moduleId, "read", false)
          : applyPermissionCascade(prev.permissionMatrix, moduleId, "edit", true),
      };
    });
  };

  const handleToggleColumn = (action: PermissionAction) => {
    if (isLockedAdmin) return;
    setFormData((prev) => {
      const allChecked = PERMISSION_MODULES.every(
        (m) => prev.permissionMatrix[m.id]?.[action]
      );
      let nextMatrix = { ...prev.permissionMatrix };
      for (const mod of PERMISSION_MODULES) {
        nextMatrix = applyPermissionCascade(nextMatrix, mod.id, action, !allChecked);
      }
      return {
        ...prev,
        permissionMatrix: nextMatrix,
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageUsers) return;
    setFormError(null);
    setSaving(true);

    try {
      const cleanUsername = (formData.username || formData.email.split("@")[0] || "user")
        .toLowerCase()
        .trim();
      const effectiveRole = isEditingSuperAdmin ? "Admin" : formData.role;
      const effectiveMatrix =
        effectiveRole === "Admin" || isEditingSuperAdmin
          ? createFullMatrix()
          : formData.permissionMatrix;

      const userData: Record<string, any> = {
        name: formData.name.trim(),
        username: cleanUsername,
        email: formData.email.toLowerCase().trim(),
        role: effectiveRole,
        status: isEditingSuperAdmin ? "Active" : formData.status,
        permissions: serializePermissionMatrix(effectiveMatrix),
        updatedAt: serverTimestamp(),
      };

      if (formData.password.trim()) {
        userData.password = formData.password.trim();
      } else if (!editingUser) {
        userData.password = "admin123456";
      }

      if (editingUser) {
        await updateDoc(doc(db, "users", editingUser.id), userData);
      } else {
        await addDoc(collection(db, "users"), {
          ...userData,
          createdAt: serverTimestamp(),
        });
      }

      setIsModalOpen(false);
      setEditingUser(null);
    } catch (error: any) {
      setFormError(error?.message || "Failed to save user account.");
      try {
        handleFirestoreError(
          error,
          editingUser ? OperationType.UPDATE : OperationType.CREATE,
          editingUser ? `users/${editingUser.id}` : "users"
        );
      } catch {}
    } finally {
      setSaving(false);
    }
  };

  const [userToDelete, setUserToDelete] = useState<UserItem | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);
  const [deleteUserWarning, setDeleteUserWarning] = useState<string | null>(null);

  const confirmDeleteUser = async () => {
    if (!userToDelete || !canManageUsers) return;
    setIsDeletingUser(true);
    try {
      await deleteDoc(doc(db, "users", userToDelete.id));
      setUserToDelete(null);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `users/${userToDelete.id}`);
      } catch {}
    } finally {
      setIsDeletingUser(false);
    }
  };

  const handleDelete = (userItem: UserItem) => {
    if (!canManageUsers) return;
    if (
      userItem.username?.toLowerCase() === "admin" ||
      userItem.email?.toLowerCase() === "ronjuahamed24@gmail.com"
    ) {
      setDeleteUserWarning("Super Admin account (admin) is protected and cannot be deleted.");
      setTimeout(() => setDeleteUserWarning(null), 4000);
      return;
    }
    setUserToDelete(userItem);
  };

  const handleEdit = (userItem: UserItem) => {
    if (!canManageUsers) return;
    const isSuper =
      userItem.username?.toLowerCase() === "admin" ||
      userItem.email?.toLowerCase() === "ronjuahamed24@gmail.com";
    setEditingUser(userItem);
    setFormError(null);
    setFormData({
      name: userItem.name,
      username: userItem.username || userItem.email?.split("@")[0] || "",
      email: userItem.email,
      password: userItem.password || "",
      role: userItem.role || "User",
      status: userItem.status || "Active",
      permissionMatrix: parsePermissionMatrix(userItem.permissions, userItem.role, isSuper),
    });
    setIsModalOpen(true);
  };

  const copyCredentials = (userItem: UserItem) => {
    const brandName = settings.companyName || "Mainetti IT";
    const text = `${brandName} Portal Login:\nUsername: ${userItem.username || userItem.email}\nPassword: ${userItem.password || "admin123456"}\nURL: ${window.location.origin}`;
    navigator.clipboard.writeText(text);
    setCopiedId(userItem.id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  const togglePasswordVisibility = (userId: string) => {
    setShowPasswordMap((prev) => ({ ...prev, [userId]: !prev[userId] }));
  };

  const filteredUsers = users.filter(
    (u) =>
      u.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.username?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.role?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const groupedModules = useMemo(() => {
    return GROUP_ORDER.map((group) => ({
      group,
      modules: PERMISSION_MODULES.filter((m) => m.group === group),
    }));
  }, []);

  const modalMatrixSummary = useMemo(
    () => summarizePermissionMatrix(formData.permissionMatrix, formData.role),
    [formData.permissionMatrix, formData.role]
  );

  const columnStates = useMemo(() => {
    const checkAll = (action: PermissionAction) =>
      PERMISSION_MODULES.every((m) => formData.permissionMatrix[m.id]?.[action]);
    return {
      read: checkAll("read"),
      view: checkAll("view"),
      edit: checkAll("edit"),
    };
  }, [formData.permissionMatrix]);

  const roleBadgeClass = (role: string) => {
    switch (role) {
      case "Admin":
        return "bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/80";
      case "Manager":
        return "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/80";
      case "IT Support":
        return "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/80";
      case "Viewer":
        return "bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/80";
      default:
        return "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700";
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 py-3 px-4 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-2xs">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
          <input
            type="text"
            placeholder="Search by name, username, role, or email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-mainetti-800/20 focus:border-mainetti-800 outline-none transition-all shadow-2xs"
          />
        </div>

        {canManageUsers && (
          <button
            type="button"
            onClick={() => {
              setEditingUser(null);
              setFormError(null);
              setFormData({
                name: "",
                username: "",
                email: "",
                password: "",
                role: "User",
                status: "Active",
                permissionMatrix: getDefaultMatrixForRole("User"),
              });
              generateRandomPassword();
              setIsModalOpen(true);
            }}
            className="flex items-center justify-center gap-2 px-5 py-2.5 bg-mainetti-800 text-white rounded-xl font-semibold text-xs hover:bg-mainetti-900 transition-all shadow-sm active:scale-95 cursor-pointer shrink-0"
          >
            <UserPlus size={15} />
            <span>Add User Account</span>
          </button>
        )}
      </div>

      {/* User List Table */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50/95 dark:bg-slate-800/95 backdrop-blur-xs">
                <tr className="border-b border-slate-200/70 dark:border-slate-800">
                  <th className="px-5 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400">User Details</th>
                  <th className="px-5 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400">Username</th>
                  <th className="px-5 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400">Password</th>
                  <th className="px-5 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400">Role</th>
                  <th className="px-5 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400">Permissions (R / V / E)</th>
                  <th className="px-5 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400">2FA</th>
                  <th className="px-5 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400">Status</th>
                  <th className="px-5 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUsers.map((item) => {
                  const isVisible = showPasswordMap[item.id];
                  const isCopied = copiedId === item.id;
                  const isSuperAdmin =
                    item.username?.toLowerCase() === "admin" ||
                    item.email?.toLowerCase() === "ronjuahamed24@gmail.com";
                  const parsedMatrix = parsePermissionMatrix(item.permissions, item.role, isSuperAdmin);
                  const permSummary = summarizePermissionMatrix(parsedMatrix, item.role);

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors group">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 bg-mainetti-50 dark:bg-rose-950/60 text-mainetti-800 dark:text-rose-300 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 border border-mainetti-100 dark:border-rose-900/50">
                            {item.name ? item.name.charAt(0).toUpperCase() : "U"}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                              <span>{item.name}</span>
                              {isSuperAdmin && (
                                <span className="text-[10px] bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 font-semibold px-1.5 py-0.5 rounded-md">
                                  Primary Admin
                                </span>
                              )}
                            </p>
                            <div className="flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
                              <Mail size={11} />
                              <span className="truncate">{item.email}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-3.5">
                        <span className="font-mono text-slate-800 dark:text-slate-200 font-semibold bg-slate-50 dark:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px]">
                          {item.username || item.email?.split("@")[0] || "user"}
                        </span>
                      </td>

                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700">
                            {isVisible ? item.password || "admin123456" : "••••••••"}
                          </span>
                          <button
                            type="button"
                            onClick={() => togglePasswordVisibility(item.id)}
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md transition-colors cursor-pointer"
                            title={isVisible ? "Hide Password" : "Show Password"}
                          >
                            {isVisible ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                        </div>
                      </td>

                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border",
                            roleBadgeClass(item.role)
                          )}
                        >
                          <Shield size={11} />
                          {item.role}
                        </span>
                      </td>

                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {permSummary.isFullAdmin ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
                            <ShieldCheck size={12} />
                            Full Access ({permSummary.totalModules}/{permSummary.totalModules})
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                            <span
                              className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                              title="Modules with Read Access"
                            >
                              {permSummary.readCount}R
                            </span>
                            <span
                              className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-900"
                              title="Modules with View / Export Access"
                            >
                              {permSummary.viewCount}V
                            </span>
                            <span
                              className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-mainetti-800 dark:text-rose-300 border border-rose-200 dark:border-rose-900"
                              title="Modules with Edit Access"
                            >
                              {permSummary.editCount}E
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border",
                            item.twoFactorEnabled
                              ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                          )}
                        >
                          {item.twoFactorEnabled ? "Active" : "Off"}
                        </span>
                      </td>

                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border",
                            item.status === "Active"
                              ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900"
                              : "bg-red-50 dark:bg-rose-950/60 text-red-700 dark:text-rose-300 border-red-200 dark:border-rose-900"
                          )}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              item.status === "Active" ? "bg-emerald-500" : "bg-red-500"
                            }`}
                          />
                          {item.status}
                        </span>
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {canManageUsers && (
                            <button
                              type="button"
                              onClick={() => copyCredentials(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 hover:bg-mainetti-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 hover:border-mainetti-200 text-slate-700 dark:text-slate-200 hover:text-mainetti-800 dark:hover:text-white rounded-lg text-[11px] font-semibold transition-all cursor-pointer"
                              title="Copy Login Credentials to Clipboard"
                            >
                              {isCopied ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                              <span>{isCopied ? "Copied!" : "Share"}</span>
                            </button>
                          )}

                          {canManageUsers && (
                            <button
                              type="button"
                              onClick={() => handleEdit(item)}
                              className="p-1.5 text-slate-400 hover:text-mainetti-800 dark:hover:text-rose-300 hover:bg-mainetti-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                              title="Edit User & Permissions"
                            >
                              <Pencil size={15} />
                            </button>
                          )}

                          {canManageUsers && !isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/50 rounded-lg transition-colors cursor-pointer"
                              title="Delete User"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit User Modal with Granular Read / View / Edit Matrix */}
      <Modal
        isOpen={isModalOpen && canManageUsers}
        onClose={() => !saving && setIsModalOpen(false)}
        maxWidth="3xl"
        title={editingUser ? "Edit User & Permissions" : "Create User & Assign Permissions"}
        subtitle="Configure login credentials, role preset, and per-module Read / View / Edit privileges"
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          {formError && (
            <div className="p-3 bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-900 rounded-xl text-xs font-semibold text-red-700 dark:text-rose-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Full Name *</label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/20 focus:border-mainetti-800 outline-none transition-all"
                placeholder="e.g. Md. Karim Ahmed"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Username (For Login) *</label>
              <input
                type="text"
                required
                disabled={isEditingSuperAdmin}
                value={formData.username}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    username: e.target.value.toLowerCase().replace(/\s+/g, "_"),
                  })
                }
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/20 focus:border-mainetti-800 outline-none transition-all disabled:opacity-60"
                placeholder="e.g. k_ahmed"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Corporate Email *</label>
              <input
                type="email"
                required
                disabled={isEditingSuperAdmin}
                value={formData.email}
                onChange={(e) => {
                  const em = e.target.value;
                  setFormData((prev) => ({
                    ...prev,
                    email: em,
                    username: prev.username ? prev.username : em.split("@")[0].toLowerCase(),
                  }));
                }}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/20 focus:border-mainetti-800 outline-none transition-all disabled:opacity-60"
                placeholder="karim@mainetti.com"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Password</label>
                <button
                  type="button"
                  onClick={generateRandomPassword}
                  className="text-[11px] font-semibold text-mainetti-800 dark:text-rose-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles size={11} />
                  <span>Generate</span>
                </button>
              </div>
              <input
                type="text"
                required={!editingUser}
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/20 focus:border-mainetti-800 outline-none transition-all"
                placeholder={editingUser ? "Leave blank to keep existing password" : "Enter password"}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Portal Role</label>
              <select
                value={formData.role}
                disabled={isEditingSuperAdmin}
                onChange={(e) => handleRoleChange(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/20 focus:border-mainetti-800 outline-none transition-all disabled:opacity-60"
              >
                {PORTAL_ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Account Status</label>
              <select
                value={formData.status}
                disabled={isEditingSuperAdmin}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-mainetti-800/20 focus:border-mainetti-800 outline-none transition-all disabled:opacity-60"
              >
                <option value="Active">Active (Can Log In)</option>
                <option value="Inactive">Inactive (Login Blocked)</option>
              </select>
            </div>
          </div>

          {editingUser?.twoFactorEnabled && (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl flex items-center justify-between gap-3">
              <div className="text-xs">
                <p className="font-semibold text-amber-950 dark:text-amber-200">
                  Two-Factor Authentication (2FA) is Active
                </p>
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  Reset if user lost their Authenticator device.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await updateDoc(doc(db, "users", editingUser.id), {
                    twoFactorEnabled: false,
                    twoFactorSecret: "",
                    twoFactorBackupCodes: [],
                    updatedAt: serverTimestamp(),
                  });
                  setEditingUser({ ...editingUser, twoFactorEnabled: false });
                }}
                className="px-3 py-1.5 bg-white dark:bg-slate-900 hover:bg-red-50 dark:hover:bg-rose-950 text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-900 rounded-lg text-[11px] font-semibold cursor-pointer shrink-0"
              >
                Reset 2FA
              </button>
            </div>
          )}

          {/* Granular Read / View / Edit Permission Matrix */}
          <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck size={15} className="text-mainetti-800 dark:text-rose-400" />
                  <span>Module Permission Matrix (Read / View / Edit)</span>
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {modalMatrixSummary.readCount}/{modalMatrixSummary.totalModules} Read ·{" "}
                  {modalMatrixSummary.viewCount}/{modalMatrixSummary.totalModules} View ·{" "}
                  {modalMatrixSummary.editCount}/{modalMatrixSummary.totalModules} Edit
                </p>
              </div>

              {!isLockedAdmin && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        permissionMatrix: getDefaultMatrixForRole(prev.role),
                      }))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    <RotateCcw size={11} />
                    <span>Apply {formData.role} Preset</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({ ...prev, permissionMatrix: createFullMatrix() }))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    <CheckCheck size={11} />
                    <span>Full Access</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        permissionMatrix: createUniformMatrix({
                          read: true,
                          view: true,
                          edit: false,
                        }),
                      }))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-900 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    <Eye size={11} />
                    <span>View Only</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        permissionMatrix: createUniformMatrix({
                          read: true,
                          view: false,
                          edit: false,
                        }),
                      }))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    <BookOpen size={11} />
                    <span>Read Only</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({ ...prev, permissionMatrix: createEmptyMatrix() }))
                    }
                    className="px-2.5 py-1 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    Clear All
                  </button>
                </div>
              )}
            </div>

            {isLockedAdmin && (
              <div className="p-3 bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-900 rounded-xl flex items-center gap-2.5 text-xs text-purple-900 dark:text-purple-200 font-medium">
                <Lock size={14} className="shrink-0" />
                <span>
                  {isEditingSuperAdmin
                    ? "Primary Super Admin retains full Read, View & Edit access across all modules."
                    : "Admin role automatically grants full Read, View & Edit access across all modules."}
                </span>
              </div>
            )}

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
              <div className="max-h-[320px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold text-slate-600 dark:text-slate-300">
                        Module
                      </th>
                      <th className="px-2.5 py-2.5 text-center w-20">
                        <button
                          type="button"
                          disabled={isLockedAdmin}
                          onClick={() => handleToggleColumn("read")}
                          className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200 hover:text-mainetti-800 cursor-pointer disabled:cursor-default"
                          title="Toggle Read on all modules"
                        >
                          <span>Read</span>
                          <span className="text-[10px] text-slate-400">
                            {columnStates.read ? "✓" : "○"}
                          </span>
                        </button>
                      </th>
                      <th className="px-2.5 py-2.5 text-center w-20">
                        <button
                          type="button"
                          disabled={isLockedAdmin}
                          onClick={() => handleToggleColumn("view")}
                          className="inline-flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer disabled:cursor-default"
                          title="Toggle View on all modules"
                        >
                          <span>View</span>
                          <span className="text-[10px] text-sky-400">
                            {columnStates.view ? "✓" : "○"}
                          </span>
                        </button>
                      </th>
                      <th className="px-2.5 py-2.5 text-center w-20">
                        <button
                          type="button"
                          disabled={isLockedAdmin}
                          onClick={() => handleToggleColumn("edit")}
                          className="inline-flex items-center gap-1 font-semibold text-mainetti-800 dark:text-rose-300 hover:underline cursor-pointer disabled:cursor-default"
                          title="Toggle Edit on all modules"
                        >
                          <span>Edit</span>
                          <span className="text-[10px] text-rose-400">
                            {columnStates.edit ? "✓" : "○"}
                          </span>
                        </button>
                      </th>
                      <th className="px-2.5 py-2.5 text-center w-16 font-semibold text-slate-500 dark:text-slate-400">
                        Full
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {groupedModules.map((section) => (
                      <FragmentGroup
                        key={section.group}
                        group={section.group}
                        modules={section.modules}
                        matrix={formData.permissionMatrix}
                        disabled={isLockedAdmin}
                        onToggleAction={handleToggleModulePermission}
                        onToggleRowFull={handleToggleRowFull}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              Read = open route &amp; see list · View = inspect details, QR tags &amp; export · Edit = create, modify, assign &amp; delete.
            </p>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => setIsModalOpen(false)}
              className="flex-1 py-2.5 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-semibold text-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 px-4 bg-mainetti-800 hover:bg-mainetti-900 text-white rounded-xl font-semibold text-xs transition-all shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              <span>{saving ? "Saving..." : editingUser ? "Save User & Permissions" : "Create Account"}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete User Confirmation Modal */}
      <Modal
        isOpen={!!userToDelete}
        onClose={() => !isDeletingUser && setUserToDelete(null)}
        title="Delete User Account"
      >
        <div className="space-y-4">
          <div className="p-4 bg-red-50 dark:bg-rose-950/40 text-red-800 dark:text-rose-200 rounded-2xl flex items-start gap-3 border border-red-100 dark:border-rose-900">
            <AlertTriangle className="text-red-600 dark:text-rose-400 shrink-0 mt-0.5" size={20} />
            <div className="text-xs space-y-1">
              <p className="font-bold">Are you sure you want to delete this user?</p>
              <p className="text-red-700 dark:text-rose-300">
                User <strong>{userToDelete?.name}</strong> (Username: {userToDelete?.username || userToDelete?.email}) will lose access to the system.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setUserToDelete(null)}
              disabled={isDeletingUser}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmDeleteUser}
              disabled={isDeletingUser}
              className="px-5 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
            >
              {isDeletingUser && <Loader2 size={14} className="animate-spin" />}
              <span>{isDeletingUser ? "Deleting..." : "Yes, Delete User"}</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Protected Super Admin Notice */}
      {deleteUserWarning && (
        <div className="fixed bottom-6 right-6 z-50 p-4 bg-rose-900 text-white rounded-2xl shadow-2xl border border-rose-700 flex items-center gap-3 text-xs font-semibold animate-in fade-in slide-in-from-bottom-2">
          <ShieldAlert size={18} className="text-rose-300 shrink-0" />
          <span>{deleteUserWarning}</span>
        </div>
      )}
    </div>
  );
}

function FragmentGroup({
  group,
  modules,
  matrix,
  disabled,
  onToggleAction,
  onToggleRowFull,
}: {
  group: string;
  modules: PermissionModuleDefinition[];
  matrix: PermissionMatrix;
  disabled: boolean;
  onToggleAction: (moduleId: PermissionModuleId, action: PermissionAction) => void;
  onToggleRowFull: (moduleId: PermissionModuleId) => void;
}) {
  return (
    <>
      <tr className="bg-slate-50/70 dark:bg-slate-800/40">
        <td
          colSpan={5}
          className="px-3.5 py-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400 tracking-wide"
        >
          {group}
        </td>
      </tr>
      {modules.map((mod) => {
        const perm = matrix[mod.id] || { read: false, view: false, edit: false };
        const isFull = perm.read && perm.view && perm.edit;
        return (
          <tr
            key={mod.id}
            className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors"
          >
            <td className="px-3.5 py-2.5">
              <p className="font-semibold text-slate-800 dark:text-slate-100 leading-tight">
                {mod.label}
              </p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 line-clamp-1">
                {mod.description}
              </p>
            </td>

            <td className="px-2.5 py-2.5 text-center">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onToggleAction(mod.id, "read")}
                aria-label={`${mod.label} Read`}
                aria-pressed={perm.read}
                className={cn(
                  "w-7 h-7 rounded-lg border inline-flex items-center justify-center transition-all cursor-pointer disabled:cursor-default",
                  perm.read
                    ? "bg-slate-800 dark:bg-slate-200 border-slate-800 dark:border-slate-200 text-white dark:text-slate-900"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-transparent hover:border-slate-400"
                )}
              >
                <Check size={13} />
              </button>
            </td>

            <td className="px-2.5 py-2.5 text-center">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onToggleAction(mod.id, "view")}
                aria-label={`${mod.label} View`}
                aria-pressed={perm.view}
                className={cn(
                  "w-7 h-7 rounded-lg border inline-flex items-center justify-center transition-all cursor-pointer disabled:cursor-default",
                  perm.view
                    ? "bg-sky-600 border-sky-600 text-white"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-transparent hover:border-sky-400"
                )}
              >
                <Check size={13} />
              </button>
            </td>

            <td className="px-2.5 py-2.5 text-center">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onToggleAction(mod.id, "edit")}
                aria-label={`${mod.label} Edit`}
                aria-pressed={perm.edit}
                className={cn(
                  "w-7 h-7 rounded-lg border inline-flex items-center justify-center transition-all cursor-pointer disabled:cursor-default",
                  perm.edit
                    ? "bg-mainetti-800 border-mainetti-800 text-white"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-transparent hover:border-mainetti-500"
                )}
              >
                <Check size={13} />
              </button>
            </td>

            <td className="px-2.5 py-2.5 text-center">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onToggleRowFull(mod.id)}
                className={cn(
                  "px-2 py-1 rounded-md text-[10px] font-semibold transition-all cursor-pointer disabled:cursor-default",
                  isFull
                    ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                )}
              >
                {isFull ? "Full" : "Set"}
              </button>
            </td>
          </tr>
        );
      })}
    </>
  );
}
