"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import {
  getPreviousMonthSetting,
  setPreviousMonthSetting,
  type PreviousMonthSetting,
} from "@/lib/previousMonthSettings";
import { logger } from "@/lib/logger";
import { Settings, Save, X } from "lucide-react";
import styles from "./page.module.css";

const MONTHS = [
  { value: 1, label: "1월" },
  { value: 2, label: "2월" },
  { value: 3, label: "3월" },
  { value: 4, label: "4월" },
  { value: 5, label: "5월" },
  { value: 6, label: "6월" },
  { value: 7, label: "7월" },
  { value: 8, label: "8월" },
  { value: 9, label: "9월" },
  { value: 10, label: "10월" },
  { value: 11, label: "11월" },
  { value: 12, label: "12월" },
];

export default function PreviousMonthSettingsPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [setting, setSetting] = useState<PreviousMonthSetting | null>(null);
  const [targetYear, setTargetYear] = useState<number | null>(null);
  const [targetMonth, setTargetMonth] = useState<number>(11);
  const [isActive, setIsActive] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // 인증 확인
  useEffect(() => {
    if (isLoading) return;
    if (!user || !user.is_super_admin) {
      router.replace("/");
      return;
    }
  }, [user, isLoading, router]);

  // 데이터 로드
  useEffect(() => {
    if (user?.is_super_admin) {
      loadSetting();
    }
  }, [user]);

  const loadSetting = async () => {
    try {
      setLoading(true);
      const result = await getPreviousMonthSetting();
      if (result.success && result.data) {
        setSetting(result.data);
        setTargetYear(result.data.target_year);
        setTargetMonth(result.data.target_month);
        setIsActive(result.data.is_active);
      } else {
        // 기본값 설정
        const currentYear = new Date().getFullYear();
        setTargetYear(currentYear);
        setTargetMonth(11);
      }
    } catch (error) {
      logger.error("전월처리 설정 로드 오류:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!user?.id) return;

    try {
      setSaving(true);
      setMessage(null);

      const result = await setPreviousMonthSetting(
        targetYear,
        targetMonth,
        isActive,
        user.id
      );

      if (result.success) {
        setMessage({
          type: "success",
          text: isActive
            ? `${targetYear}년 ${targetMonth}월로 전월처리 설정이 활성화되었습니다.`
            : "전월처리 설정이 비활성화되었습니다.",
        });
        await loadSetting();
      } else {
        setMessage({
          type: "error",
          text: result.error || "설정 저장에 실패했습니다.",
        });
      }
    } catch (error) {
      logger.error("전월처리 설정 저장 오류:", error);
      setMessage({
        type: "error",
        text: "설정 저장 중 오류가 발생했습니다.",
      });
    } finally {
      setSaving(false);
    }
  };

  if (isLoading || loading) {
    return (
      <div className="p-8">
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-8">
      <div className="max-w-4xl mx-auto">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Settings className="w-8 h-8" />
            전월처리 설정
          </h1>
          <p className="text-gray-600 dark:text-gray-400 mt-2">
            전월처리 기능을 활성화하고 대상 월을 설정할 수 있습니다.
          </p>
        </div>

        {message && (
          <div
            className={`mb-4 p-4 rounded-lg ${
              message.type === "success"
                ? "bg-green-50 dark:bg-green-900/20 text-black dark:text-black"
                : "bg-red-50 dark:bg-red-900/20 text-red-800 dark:text-red-200"
            }`}
          >
            {message.text}
          </div>
        )}

        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6">
          <div className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                활성화 여부
              </label>
              <div className="flex items-center space-x-4">
                <label className="flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="w-5 h-5 text-blue-600 rounded focus:ring-blue-500"
                  />
                  <span className="ml-2 text-gray-700 dark:text-gray-300">
                    전월처리 활성화
                  </span>
                </label>
              </div>
              <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                활성화 시, 전월처리 버튼을 통해 등록된 매출이 설정된 월에
                등록됩니다.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                대상 년도
              </label>
              <select
                value={targetYear || ""}
                onChange={(e) =>
                  setTargetYear(e.target.value ? Number(e.target.value) : null)
                }
                className="w-full px-2 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="">자동 계산 (현재 년도 기준)</option>
                {Array.from({ length: 5 }, (_, i) => {
                  const year = new Date().getFullYear() - 2 + i;
                  return (
                    <option key={year} value={year}>
                      {year}년
                    </option>
                  );
                })}
              </select>
              <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                전월처리로 등록된 매출이 이 년도에 등록됩니다. 비워두면 현재
                년도를 기준으로 자동 계산됩니다.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                대상 월
              </label>
              <select
                value={targetMonth}
                onChange={(e) => setTargetMonth(Number(e.target.value))}
                className="w-full px-2 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                {MONTHS.map((month) => (
                  <option key={month.value} value={month.value}>
                    {month.label}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                전월처리로 등록된 매출이 이 월에 등록됩니다. (예: 12월 매출을
                11월에 등록하려면 11월 선택)
              </p>
            </div>

            {setting && (
              <div className="mt-4 p-4 bg-gray-50 dark:bg-gray-900 rounded-lg">
                <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  현재 설정
                </h3>
                <div className="text-sm text-gray-600 dark:text-gray-400">
                  <p>
                    대상:{" "}
                    {setting.target_year ? `${setting.target_year}년 ` : ""}
                    {setting.target_month}월
                  </p>
                  <p>상태: {setting.is_active ? "활성화" : "비활성화"}</p>
                  {setting.updated_at && (
                    <p>
                      마지막 업데이트:{" "}
                      {new Date(setting.updated_at).toLocaleString("ko-KR")}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end space-x-3 pt-4 border-t border-gray-200 dark:border-gray-700">
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-2 px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Save className="w-4 h-4" />
                {saving ? "저장 중..." : "저장"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
