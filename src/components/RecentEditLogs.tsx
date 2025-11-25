"use client";

import React, { useEffect, useState } from "react";
import { getCustomerEditLogs, CustomerEditLog } from "@/lib/customerEditLog";
import { logger } from "@/lib/logger";

interface RecentEditLogsProps {
  limit?: number;
}

// 필드명 매핑
const fieldLabels: Record<string, string> = {
  customer_name: "고객명",
  contact: "연락처",
  institution: "등록기관",
  course_type: "과정유형",
  detail_course: "과정",
  education: "학력",
  region: "지역",
  sub_region: "세부지역",
  payment_date: "결제일",
  payment_amount: "결제금액",
  class_start_date: "개강일",
  student_id: "학생ID",
  subject_theory_count: "이론과목수",
  subject_face_to_face_count: "대면과목수",
  subject_practice_count: "실습과목수",
  inflow_path: "유입경로",
  notes: "기재사항",
  special_note: "특이사항",
  manager: "담당자",
  team: "팀",
  branch: "지점",
};

// 값 포맷팅 함수
const formatValue = (value: any, fieldName: string): string => {
  if (value === null || value === undefined || value === "") {
    return "-";
  }

  // 날짜 필드
  if (fieldName.includes("date") || fieldName.includes("Date")) {
    if (typeof value === "string") {
      return value.split("T")[0];
    }
    return String(value);
  }

  // 금액 필드
  if (fieldName.includes("amount") || fieldName.includes("Amount")) {
    return new Intl.NumberFormat("ko-KR").format(Number(value));
  }

  // 숫자 필드
  if (typeof value === "number") {
    return String(value);
  }

  return String(value);
};

export default function RecentEditLogs({ limit = 10 }: RecentEditLogsProps) {
  const [editLogs, setEditLogs] = useState<CustomerEditLog[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    fetchRecentEditLogs();
  }, []);

  const fetchRecentEditLogs = async () => {
    setIsLoading(true);
    try {
      const logs = await getCustomerEditLogs(undefined, limit);
      setEditLogs(logs);
    } catch (error) {
      logger.error("최근 수정 내역 조회 오류:", error);
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
          최근 수정 내역
        </h3>
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
          <span className="ml-2 text-gray-600 dark:text-gray-400">로딩 중...</span>
        </div>
      </div>
    );
  }

  if (editLogs.length === 0) {
    return (
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
          최근 수정 내역
        </h3>
        <div className="text-center py-8">
          <div className="text-gray-400 text-4xl mb-4">📋</div>
          <p className="text-gray-500 dark:text-gray-400">
            최근 수정 내역이 없습니다.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
      <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
        최근 수정 내역
      </h3>
      <div className="space-y-4 max-h-96 overflow-y-auto">
        {editLogs.map((log) => {
          const changedFields = log.changed_fields || {};
          const changedFieldsCount = Object.keys(changedFields).length;

          return (
            <div
              key={log.id}
              className="border border-gray-200 dark:border-gray-700 rounded-lg p-4 bg-gray-50 dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              <div className="flex justify-between items-start mb-3">
                <div>
                  <div className="text-sm font-medium text-gray-900 dark:text-gray-100">
                    고객 ID: {log.customer_id?.substring(0, 8)}...
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    {log.edited_by_name} ({log.edited_by_branch || "-"} / {log.edited_by_team || "-"})
                  </div>
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400">
                  {log.edited_at
                    ? new Date(log.edited_at).toLocaleString("ko-KR", {
                        year: "numeric",
                        month: "2-digit",
                        day: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "-"}
                </div>
              </div>

              {changedFieldsCount > 0 && (
                <div className="mt-3 space-y-2">
                  <div className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">
                    변경된 항목 ({changedFieldsCount}개):
                  </div>
                  <div className="space-y-1">
                    {Object.entries(changedFields).slice(0, 3).map(([fieldName, comparison]: [string, any]) => {
                      const label = fieldLabels[fieldName] || fieldName;
                      const oldValue = formatValue(comparison.old, fieldName);
                      const newValue = formatValue(comparison.new, fieldName);

                      return (
                        <div key={fieldName} className="text-xs text-gray-600 dark:text-gray-400">
                          <span className="font-medium">{label}:</span>{" "}
                          <span className="line-through text-gray-500">{oldValue}</span> →{" "}
                          <span className="font-medium text-blue-600 dark:text-blue-400">{newValue}</span>
                        </div>
                      );
                    })}
                    {changedFieldsCount > 3 && (
                      <div className="text-xs text-gray-500 dark:text-gray-500">
                        외 {changedFieldsCount - 3}개 항목 변경됨
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

