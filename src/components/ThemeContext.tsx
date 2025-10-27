"use client";

import { createContext, useContext, useEffect, useState } from "react";

type Theme = "light" | "dark";

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    // localStorage에서 테마 설정 불러오기
    const savedTheme = localStorage.getItem("theme") as Theme;
    if (savedTheme) {
      setTheme(savedTheme);
    } else {
      // 시스템 설정 확인
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      setTheme(prefersDark ? "dark" : "light");
    }
  }, []);

  useEffect(() => {
    if (mounted) {
      console.log("테마 적용 중:", theme);
      localStorage.setItem("theme", theme);
      // HTML 요소에 다크모드 클래스 추가/제거
      if (theme === "dark") {
        document.documentElement.classList.add("dark");
        document.documentElement.setAttribute("data-theme", "dark");
        console.log("다크모드 적용됨");
      } else {
        document.documentElement.classList.remove("dark");
        document.documentElement.setAttribute("data-theme", "light");
        console.log("라이트모드 적용됨");
      }
    }
  }, [theme, mounted]);

  const toggleTheme = () => {
    console.log("토글 함수 호출됨, 현재 테마:", theme);
    setTheme(prev => {
      const newTheme = prev === "light" ? "dark" : "light";
      console.log("테마 변경:", prev, "->", newTheme);
      return newTheme;
    });
  };

  // 마운트되지 않은 경우 기본 테마로 렌더링
  if (!mounted) {
    return <>{children}</>;
  }

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    // ThemeProvider가 없을 때는 undefined를 반환
    return undefined;
  }
  return context;
}
