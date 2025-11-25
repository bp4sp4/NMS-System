"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState, useMemo } from "react";
import { getCustomerEditLogs, CustomerEditLog } from "@/lib/customerEditLog";
import { formatPhoneNumber } from "@/lib/utils";
import Pagination from "@/components/Pagination";
import { supabase } from "@/lib/supabase";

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

export default function CustomerEditLogsPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [editLogs, setEditLogs] = useState<CustomerEditLog[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [selectedLog, setSelectedLog] = useState<CustomerEditLog | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [lastViewedTime, setLastViewedTime] = useState<string | null>(null);

  // 어드민 권한 체크
  useEffect(() => {
    if (!isLoading && (!user || (!user.is_admin && !user.is_super_admin))) {
      router.push("/");
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (user && (user.is_admin || user.is_super_admin)) {
      // 페이지를 보면 즉시 마지막 조회 시간 업데이트 (빨간 점 제거)
      const currentTime = new Date().toISOString();
      localStorage.setItem('customer-edit-logs-last-viewed', currentTime);
      setLastViewedTime(currentTime);
      
      fetchEditLogs();
    }
  }, [user]);

  const fetchEditLogs = async () => {
    setIsLoadingLogs(true);
    try {
      const logs = await getCustomerEditLogs(undefined, 1000);
      setEditLogs(logs);
    } catch (error) {
      logger.error("수정 내역 조회 오류:", error);
    } finally {
      setIsLoadingLogs(false);
    }
  };

  // 수정 요청 해제 함수
  const handleCancelModificationRequest = async (customerId: string, e: React.MouseEvent) => {
    e.stopPropagation(); // 로그 항목 클릭 이벤트 방지
    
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
        // 목록 새로고침
        fetchEditLogs();
      } catch (error) {
        logger.error("수정요청 해제 오류:", error);
        alert("수정요청 해제 중 오류가 발생했습니다.");
      }
    }
  };

  // 페이징 처리
  const paginatedLogs = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    return editLogs.slice(startIndex, endIndex);
  }, [editLogs, currentPage, pageSize]);

  const totalPages = Math.ceil(editLogs.length / pageSize);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    setSelectedLog(null); // 페이지 변경 시 선택 해제
  };

  const handlePageSizeChange = (newPageSize: number) => {
    setPageSize(newPageSize);
    setCurrentPage(1);
    setSelectedLog(null);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">로딩 중...</p>
        </div>
      </div>
    );
  }

  if (!user || (!user.is_admin && !user.is_super_admin)) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-500 text-6xl mb-4">🚫</div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">
            접근 권한이 없습니다
          </h1>
          <p className="text-gray-600">
            관리자만 접근할 수 있는 페이지입니다.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="p-8">
        <div className="max-w-7xl mx-auto">
          {/* 헤더 */}
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900 mb-2">
              최근 고객 수정 내역
            </h1>
            <p className="text-gray-600">
              고객 정보 수정 이력을 확인할 수 있습니다.
            </p>
          </div>

          {/* 수정 내역 목록 */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200">
            {isLoadingLogs ? (
              <div className="flex items-center justify-center py-12">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                <span className="ml-2 text-gray-600">로딩 중...</span>
              </div>
            ) : editLogs.length === 0 ? (
              <div className="text-center py-12">
                <div className="text-gray-400 text-4xl mb-4">📋</div>
                <h3 className="text-lg font-medium text-gray-900 mb-2">
                  수정 내역이 없습니다
                </h3>
                <p className="text-gray-500">아직 고객 정보 수정 이력이 없습니다.</p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-gray-200">
                  {paginatedLogs.map((log) => {
                    const changedFields = log.edited_fields || {};
                    const changedFieldsCount = Object.keys(changedFields).length;
                    const isExpanded = selectedLog?.id === log.id;
                    
                    // 새로 추가된 항목인지 확인 (마지막 조회 시간 이후에 추가된 항목)
                    let isNew = false;
                    if (log.edited_at) {
                      const logTime = new Date(log.edited_at).getTime();
                      
                      if (lastViewedTime) {
                        // 마지막 조회 시간 이후의 항목
                        const lastViewed = new Date(lastViewedTime).getTime();
                        isNew = logTime > lastViewed;
                      } else {
                        // 첫 방문 시 최근 30분 내 항목을 새 항목으로 표시
                        const thirtyMinutesAgo = Date.now() - 30 * 60 * 1000;
                        isNew = logTime > thirtyMinutesAgo;
                      }
                    }

                    return (
                      <div
                        key={log.id}
                        className="p-6 hover:bg-gray-50 transition-colors cursor-pointer relative"
                        onClick={() => setSelectedLog(isExpanded ? null : log)}
                      >
                        {/* 새 항목 표시 빨간 점 */}
                        {isNew && (
                          <div className="absolute top-3 left-3 w-3 h-3 bg-red-500 rounded-full animate-pulse shadow-lg z-10"></div>
                        )}
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-4 flex-wrap">
                              {isNew && <div className="w-2"></div>}
                              <div className="text-sm font-medium text-gray-900 whitespace-nowrap">
                                고객 ID: {log.customer_id?.substring(0, 8)}...
                              </div>
                              <div className="text-xs text-gray-500 whitespace-nowrap">
                                {log.edited_by_name} ({log.edited_by_branch || "-"} / {log.edited_by_team || "-"})
                              </div>
                              <div className="text-xs text-gray-500 whitespace-nowrap">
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
                              {changedFieldsCount > 0 && (
                                <div className="text-xs text-gray-600 flex items-center gap-2 flex-wrap">
                                  <span className="font-medium text-gray-700">변경된 항목 ({changedFieldsCount}개):</span>
                                  {Object.entries(changedFields)
                                    .slice(0, isExpanded ? undefined : 3)
                                    .map(([fieldName, comparison]: [string, any]) => {
                                      const label = fieldLabels[fieldName] || fieldName;
                                      const oldValue = formatValue(comparison.old, fieldName);
                                      const newValue = formatValue(comparison.new, fieldName);

                                      return (
                                        <span key={fieldName} className="whitespace-nowrap">
                                          <span className="font-medium">{label}:</span>{" "}
                                          <span className="line-through text-gray-500">{oldValue}</span> →{" "}
                                          <span className="font-medium text-blue-600">{newValue}</span>
                                        </span>
                                      );
                                    })}
                                  {changedFieldsCount > 3 && !isExpanded && (
                                    <span className="text-gray-500">
                                      외 {changedFieldsCount - 3}개 항목 변경됨
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                          
                          {/* 수정 요청 해제 버튼 */}
                          <div className="flex-shrink-0">
                            <button
                              onClick={(e) => handleCancelModificationRequest(log.customer_id, e)}
                              className="px-4 py-2 bg-yellow-500 text-white text-sm font-medium rounded-lg hover:bg-yellow-600 transition-colors whitespace-nowrap"
                              title="수정 요청 해제"
                            >
                              수정 요청 해제
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 페이지네이션 */}
                {editLogs.length > 0 && (
                  <div className="bg-white px-4 py-3 border-t border-gray-200">
                    <Pagination
                      currentPage={currentPage}
                      totalPages={totalPages}
                      totalCount={editLogs.length}
                      pageSize={pageSize}
                      onPageChange={handlePageChange}
                      onPageSizeChange={handlePageSizeChange}
                      pageSizeOptions={[10, 20, 50, 100]}
                      showPageSizeSelector={true}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

