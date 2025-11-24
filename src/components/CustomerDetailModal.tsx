"use client";

import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { logger } from "@/lib/logger";
import { getCustomerActivityLogs, CustomerActivityLog } from "@/lib/customerActivityLog";
import CustomerComparisonView from "./CustomerComparisonView";

interface CustomerDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  customerId: string;
  customerData: any;
  onModificationRequestCancel?: () => void;
}

export default function CustomerDetailModal({
  isOpen,
  onClose,
  customerId,
  customerData,
  onModificationRequestCancel,
}: CustomerDetailModalProps) {
  const [activityLogs, setActivityLogs] = useState<CustomerActivityLog[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [selectedLog, setSelectedLog] = useState<CustomerActivityLog | null>(null);

  useEffect(() => {
    if (isOpen && customerId) {
      fetchActivityLogs();
    }
  }, [isOpen, customerId]);

  const fetchActivityLogs = async () => {
    setIsLoadingLogs(true);
    try {
      const logs = await getCustomerActivityLogs(customerId, 10);
      setActivityLogs(logs);
      
      // 가장 최근 UPDATE 로그를 기본으로 선택
      const latestUpdateLog = logs.find(log => log.action === "UPDATE");
      if (latestUpdateLog) {
        setSelectedLog(latestUpdateLog);
      }
    } catch (error) {
      logger.error("활동 로그 조회 오류:", error);
    } finally {
      setIsLoadingLogs(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 flex items-center justify-center z-50"
      style={{
        backgroundColor: "rgba(0, 0, 0, 0.5)",
      }}
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-[95%] max-w-6xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="flex justify-between items-center p-6 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex-shrink-0">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            고객 상세 정보
          </h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          >
            <span className="text-2xl text-gray-500 dark:text-gray-400">×</span>
          </button>
        </div>

        {/* 내용 */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 왼쪽: 현재 고객 정보 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
                현재 정보
              </h3>
              <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-4 space-y-3">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                      고객명
                    </div>
                    <div className="text-sm text-gray-900 dark:text-gray-100">
                      {customerData?.customerName || "-"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                      연락처
                    </div>
                    <div className="text-sm text-gray-900 dark:text-gray-100">
                      {customerData?.contact || "-"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                      등록기관
                    </div>
                    <div className="text-sm text-gray-900 dark:text-gray-100">
                      {customerData?.institution || "-"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                      결제금액
                    </div>
                    <div className="text-sm text-gray-900 dark:text-gray-100">
                      {customerData?.paymentAmount
                        ? new Intl.NumberFormat("ko-KR").format(customerData.paymentAmount)
                        : "-"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                      결제일
                    </div>
                    <div className="text-sm text-gray-900 dark:text-gray-100">
                      {customerData?.paymentDate || "-"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                      담당자
                    </div>
                    <div className="text-sm text-gray-900 dark:text-gray-100">
                      {customerData?.manager || "-"}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 오른쪽: 변경 내역 비교 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
                변경 내역
              </h3>
              
              {isLoadingLogs ? (
                <div className="flex items-center justify-center py-8">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                  <span className="ml-2 text-gray-600 dark:text-gray-400">로딩 중...</span>
                </div>
              ) : activityLogs.length === 0 ? (
                <div className="text-center py-8 bg-gray-50 dark:bg-gray-900 rounded-lg">
                  <div className="text-gray-400 text-4xl mb-4">📋</div>
                  <p className="text-gray-500 dark:text-gray-400">
                    변경 이력이 없습니다.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* 로그 선택 드롭다운 */}
                  <div>
                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">
                      비교할 수정 이력 선택
                    </label>
                    <select
                      value={selectedLog?.id || ""}
                      onChange={(e) => {
                        const log = activityLogs.find(l => l.id === e.target.value);
                        setSelectedLog(log || null);
                      }}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 text-sm"
                    >
                      {activityLogs
                        .filter(log => log.action === "UPDATE")
                        .map((log) => (
                          <option key={log.id} value={log.id}>
                            {log.created_at
                              ? new Date(log.created_at).toLocaleString("ko-KR")
                              : "날짜 없음"} - {log.actor_name}
                          </option>
                        ))}
                    </select>
                  </div>

                  {/* 비교 뷰 */}
                  {selectedLog && selectedLog.changed_fields && (
                    <CustomerComparisonView
                      customerId={customerId}
                      currentData={customerData}
                      changedFields={selectedLog.changed_fields}
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 푸터 */}
        <div className="flex justify-between items-center p-6 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex-shrink-0">
          {customerData?.modification_request === "requested" && onModificationRequestCancel && (
            <button
              onClick={async () => {
                if (confirm("수정 요청을 해제하시겠습니까?")) {
                  try {
                    const { error } = await supabase
                      .from("customers")
                      .update({ modification_request: "none" })
                      .eq("id", customerId);

                    if (error) {
                      logger.error("수정요청 해제 오류:", error);
                      alert("수정요청 해제 중 오류가 발생했습니다.");
                      return;
                    }

                    alert("수정 요청이 해제되었습니다.");
                    onModificationRequestCancel();
                    onClose();
                  } catch (error) {
                    logger.error("수정요청 해제 오류:", error);
                    alert("수정요청 해제 중 오류가 발생했습니다.");
                  }
                }
              }}
              className="px-6 py-2 bg-yellow-500 text-white rounded-lg hover:bg-yellow-600 transition-colors font-medium"
            >
              수정 요청 해제
            </button>
          )}
          <div className="ml-auto">
            <button
              onClick={onClose}
              className="px-6 py-2 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
            >
              닫기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

