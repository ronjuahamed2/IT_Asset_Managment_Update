"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

interface EmployeeAvatarProps {
  name?: string | null;
  photoUrl?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}

export function getInitials(name?: string | null): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Center-crops and compresses an uploaded image file to a crisp 200x200 JPEG data URL
 * (~12-25KB) so it stores reliably inside Firestore documents & MS SQL without bloat.
 */
export function compressAvatarImage(file: File, targetSize = 200): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Please choose a valid image file (JPG, PNG, or WebP)."));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error("Image is too large (max 10 MB before compression)."));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Could not decode image file."));
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = targetSize;
          canvas.height = targetSize;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("Canvas is unavailable in this browser."));
            return;
          }

          // Center-crop square from original image
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;

          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, targetSize, targetSize);
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);

          const dataUrl = canvas.toDataURL("image/jpeg", 0.84);
          resolve(dataUrl);
        } catch (err: any) {
          reject(new Error(err?.message || "Image processing failed."));
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

const SIZE_CLASSES: Record<NonNullable<EmployeeAvatarProps["size"]>, string> = {
  xs: "w-6 h-6 rounded-lg text-[10px]",
  sm: "w-8 h-8 rounded-xl text-xs",
  md: "w-10 h-10 rounded-xl text-sm",
  lg: "w-12 h-12 rounded-2xl text-base",
  xl: "w-14 h-14 rounded-2xl text-lg",
};

export default function EmployeeAvatar({
  name,
  photoUrl,
  size = "md",
  className,
}: EmployeeAvatarProps) {
  const [imgError, setImgError] = useState(false);
  const validPhoto = Boolean(photoUrl && photoUrl.trim() && !imgError);
  const initials = getInitials(name);

  if (validPhoto) {
    return (
      <div
        className={cn(
          "relative overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-2xs",
          SIZE_CLASSES[size],
          className
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photoUrl!}
          alt={name || "Employee photo"}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "bg-mainetti-50 dark:bg-rose-950/50 text-mainetti-800 dark:text-rose-300 border border-mainetti-200/70 dark:border-rose-900/60 flex items-center justify-center font-bold shrink-0 shadow-2xs select-none",
        SIZE_CLASSES[size],
        className
      )}
    >
      {initials}
    </div>
  );
}
