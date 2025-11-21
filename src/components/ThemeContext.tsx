"use client";

import { createContext, useContext, useEffect, useState } from "react";

type Theme = "light" | "dark";

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // 초기 테마를 스크립트에서 이미 적용된 상태로 시작
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof window !== "undefined") {
      const savedTheme = localStorage.getItem("theme") as Theme;
      return savedTheme || "light";
    }
    return "light";
  });
  const [mounted, setMounted] = useState(() => {
    // 클라이언트 사이드에서는 즉시 마운트된 것으로 간주
    return typeof window !== "undefined";
  });

  useEffect(() => {
    // localStorage에서 테마 설정 불러오기 (스크립트에서 이미 적용되었을 수 있음)
    const savedTheme = localStorage.getItem("theme") as Theme;
    const currentTheme = savedTheme || "light";
    
    // 현재 HTML에 적용된 테마와 일치시키기
    const htmlHasDark = document.documentElement.classList.contains("dark");
    if (htmlHasDark && currentTheme !== "dark") {
      setTheme("dark");
    } else if (!htmlHasDark && currentTheme !== "light") {
      setTheme("light");
    } else {
      setTheme(currentTheme);
    }
    
    setMounted(true);
  }, []);

  useEffect(() => {
    if (mounted) {
      localStorage.setItem("theme", theme);
      // HTML 요소에 다크모드 클래스 추가/제거
      if (theme === "dark") {
        document.documentElement.classList.add("dark");
        document.documentElement.setAttribute("data-theme", "dark");
      } else {
        document.documentElement.classList.remove("dark");
        document.documentElement.setAttribute("data-theme", "light");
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
