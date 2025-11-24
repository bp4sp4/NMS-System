"use client";

import React from "react";

interface FieldComparison {
  old: any;
  new: any;
}

interface CustomerComparisonViewProps {
  customerId: string;
  currentData: any;
  changedFields?: Record<string, FieldComparison>;
  onClose?: () => void;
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

export default function CustomerComparisonView({
  customerId,
  currentData,
  changedFields,
  onClose,
}: CustomerComparisonViewProps) {
  // 변경된 필드가 없으면 메시지 표시
  if (!changedFields || Object.keys(changedFields).length === 0) {
    return (
      <div className="p-6 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
        <div className="text-center py-8">
          <div className="text-gray-400 text-4xl mb-4">📋</div>
          <h3 className="text-lg font-medium text-gray-900 dark:text-gray-100 mb-2">
            변경된 항목이 없습니다
          </h3>
          <p className="text-gray-500 dark:text-gray-400">
            이 고객의 최근 수정 이력이 없거나 변경된 필드가 없습니다.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
      <div className="flex justify-between items-center mb-6">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          변경 내역 비교
        </h3>
        {onClose && (
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            ✕
          </button>
        )}
      </div>

      <div className="space-y-4">
        {Object.entries(changedFields).map(([fieldName, comparison]) => {
          const label = fieldLabels[fieldName] || fieldName;
          const oldValue = formatValue(comparison.old, fieldName);
          const newValue = formatValue(comparison.new, fieldName);

          return (
            <div
              key={fieldName}
              className="border border-gray-200 dark:border-gray-700 rounded-lg p-4 bg-gray-50 dark:bg-gray-900"
            >
              <div className="font-medium text-sm text-gray-700 dark:text-gray-300 mb-3">
                {label}
              </div>
              <div className="grid grid-cols-2 gap-4">
                {/* 이전 값 */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                    이전 값
                  </div>
                  <div className="p-3 bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-md">
                    <div className="text-sm text-gray-900 dark:text-gray-100">
                      {oldValue}
                    </div>
                  </div>
                </div>

                {/* 현재 값 */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                    현재 값
                  </div>
                  <div className="p-3 bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-md">
                    <div className="text-sm text-gray-900 dark:text-gray-100">
                      {newValue}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

