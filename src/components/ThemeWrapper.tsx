"use client";

import { ThemeProvider } from "@/components/ThemeContext";

export function ThemeWrapper({ children }: { children: React.ReactNode }) {
  return <ThemeProvider>{children}</ThemeProvider>;
}
