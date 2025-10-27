"use client";

import { useTheme } from "./ThemeContext";
import { Sun, Moon } from "lucide-react";

export default function ThemeToggle() {
  const themeContext = useTheme();
  
  // ThemeProvider가 없을 때는 아무것도 렌더링하지 않음
  if (!themeContext) {
    return null;
  }

  const { theme, toggleTheme } = themeContext;

  const handleToggle = () => {
    console.log("테마 토글 클릭됨, 현재 테마:", theme);
    toggleTheme();
  };

  return (
    <button
      onClick={handleToggle}
      className="flex items-center justify-center w-10 h-10 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors duration-200"
      aria-label={theme === "light" ? "다크모드로 전환" : "라이트모드로 전환"}
    >
      {theme === "light" ? (
        <Moon className="w-5 h-5 text-gray-600 dark:text-gray-300" />
      ) : (
        <Sun className="w-5 h-5 text-yellow-500" />
      )}
    </button>
  );
}
