"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeMode = "light" | "dark";
export type TableDensity = "comfortable" | "compact";

interface ThemeContextType {
  theme: ThemeMode;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
  tableDensity: TableDensity;
  toggleTableDensity: () => void;
  setTableDensity: (density: TableDensity) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("light");
  const [tableDensity, setTableDensityState] = useState<TableDensity>("comfortable");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedTheme = localStorage.getItem("mainetti_ui_theme") as ThemeMode | null;
    const savedDensity = localStorage.getItem("mainetti_table_density") as TableDensity | null;

    if (savedTheme === "dark" || savedTheme === "light") {
      setThemeState(savedTheme);
      document.documentElement.classList.toggle("dark", savedTheme === "dark");
    }
    if (savedDensity === "compact" || savedDensity === "comfortable") {
      setTableDensityState(savedDensity);
    }
  }, []);

  const setTheme = (mode: ThemeMode) => {
    setThemeState(mode);
    if (typeof window !== "undefined") {
      localStorage.setItem("mainetti_ui_theme", mode);
      document.documentElement.classList.toggle("dark", mode === "dark");
    }
  };

  const toggleTheme = () => {
    setTheme(theme === "light" ? "dark" : "light");
  };

  const setTableDensity = (density: TableDensity) => {
    setTableDensityState(density);
    if (typeof window !== "undefined") {
      localStorage.setItem("mainetti_table_density", density);
    }
  };

  const toggleTableDensity = () => {
    setTableDensity(tableDensity === "comfortable" ? "compact" : "comfortable");
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        toggleTheme,
        setTheme,
        tableDensity,
        toggleTableDensity,
        setTableDensity,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      theme: "light",
      toggleTheme: () => {},
      setTheme: () => {},
      tableDensity: "comfortable",
      toggleTableDensity: () => {},
      setTableDensity: () => {},
    } as any;
  }
  return ctx;
}
