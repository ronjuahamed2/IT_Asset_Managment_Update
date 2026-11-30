"use client";

import Image from "next/image";
import { useSettings } from "@/context/SettingsContext";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  size?: number;
  className?: string;
  alt?: string;
  tone?: "auto" | "burgundy" | "white";
}

export default function BrandLogo({
  size = 36,
  className,
  alt,
  tone = "auto",
}: BrandLogoProps) {
  const { settings } = useSettings();
  const label = alt || `${settings.companyName || "Mainetti IT"} Logo`;

  if (settings.logoDataUrl) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={settings.logoDataUrl}
        alt={label}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        className={cn("object-contain bg-transparent", className)}
      />
    );
  }

  const toneFilterClass =
    tone === "white"
      ? "brightness-0 invert"
      : tone === "auto"
      ? "dark:brightness-0 dark:invert"
      : "";

  return (
    <Image
      src="/assets/aistudio/Mainetti_Logo_7668abb0.png"
      alt={label}
      width={size}
      height={size}
      className={cn("object-contain bg-transparent select-none", toneFilterClass, className)}
      referrerPolicy="no-referrer"
    />
  );
}
