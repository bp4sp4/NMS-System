import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/components/AuthContext";
import { ThemeProvider } from "@/components/ThemeContext";
import PopupManager from "@/components/PopupManager";
import InstitutionManagerGuard from "@/components/InstitutionManagerGuard";
import ChatBot from "@/components/ChatBot";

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
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  const theme = localStorage.getItem('theme') || 'light';
                  if (theme === 'dark') {
                    document.documentElement.classList.add('dark');
                    document.documentElement.setAttribute('data-theme', 'dark');
                  } else {
                    document.documentElement.classList.remove('dark');
                    document.documentElement.setAttribute('data-theme', 'light');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="antialiased">
        <AuthProvider>
          <InstitutionManagerGuard>
            {children}
          </InstitutionManagerGuard>
          <PopupManager />
          <ChatBot />
        </AuthProvider>
      </body>
    </html>
  );
}
