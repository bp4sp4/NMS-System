import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/components/AuthContext";
import { ThemeProvider } from "@/components/ThemeContext";
import PopupManager from "@/components/PopupManager";

export const metadata: Metadata = {
  title: "한평생 eduvisor - 교육 관리 시스템",
  description: "교육 기관을 위한 종합 관리 시스템",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <head></head>
      <body className="antialiased">
        <AuthProvider>
          {children}
          <PopupManager />
        </AuthProvider>
      </body>
    </html>
  );
}
