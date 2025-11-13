"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import Pagination from "@/components/Pagination";

interface ActivityLog {
  id: string;
  customer_id: string | null;
  action: "CREATE" | "UPDATE" | "DELETE";
  actor_id: string;
  actor_name: string;
  actor_branch?: string;
  actor_team?: string;
  customer_data?: any;
  changed_fields?: any;
  created_at: string;
}

export default function ActivityLogsPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [filters, setFilters] = useState({
    action: "전체",
    actorName: "",
    dateFrom: "",
    dateTo: "",
  });

  useEffect(() => {
    if (!isLoading && (!user || (!user.is_admin && !user.is_super_admin))) {
      router.push("/");
    }
  }, [user, isLoading, router]);

  // 로그 데이터 가져오기
  const fetchLogs = useCallback(async () => {
    setIsLoadingLogs(true);
    try {
      // API 엔드포인트를 통해 로그 조회
      const response = await fetch('/api/customer-activity-logs?limit=1000');
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        logger.error("활동 로그 조회 오류:", errorData);
        setLogs([]);
        return;
      }

      const result = await response.json();
      let allLogs = result.logs || [];
      
      logger.log("활동 로그 조회 성공:", { count: allLogs.length });

      // 필터 적용 (클라이언트 측에서)
      if (filters.action !== "전체") {
        allLogs = allLogs.filter(log => log.action === filters.action);
      }

      if (filters.actorName) {
        allLogs = allLogs.filter(log => 
          log.actor_name?.toLowerCase().includes(filters.actorName.toLowerCase())
        );
      }

      if (filters.dateFrom) {
        allLogs = allLogs.filter(log => 
          new Date(log.created_at) >= new Date(filters.dateFrom)
        );
      }

      if (filters.dateTo) {
        allLogs = allLogs.filter(log => 
          new Date(log.created_at) <= new Date(filters.dateTo + "T23:59:59")
        );
      }

      // created_at 기준 내림차순 정렬
      allLogs.sort((a, b) => 
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );

      setLogs(allLogs);
    } catch (error) {
      logger.error("활동 로그 조회 오류:", error);
      setLogs([]);
    } finally {
      setIsLoadingLogs(false);
    }
  }, [filters]);

  useEffect(() => {
    if (user && (user.is_admin || user.is_super_admin)) {
      fetchLogs();
    }
  }, [user, fetchLogs]);

  // 페이지네이션
  const totalPages = Math.ceil(logs.length / pageSize);
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const paginatedLogs = logs.slice(startIndex, endIndex);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  const handlePageSizeChange = (newPageSize: number) => {
    setPageSize(newPageSize);
    setCurrentPage(1);
  };

  // 액션 타입 색상
  const getActionColor = (action: string) => {
    switch (action) {
      case "CREATE":
        return "bg-gray-200 text-black";
      case "UPDATE":
        return "bg-gray-200 text-black";
      case "DELETE":
        return "bg-gray-200 text-black ";
      default:
        return "bg-gray-200 text-black ";
    }
  };

  // 액션 타입 한글
  const getActionText = (action: string) => {
    switch (action) {
      case "CREATE":
        return "생성";
      case "UPDATE":
        return "수정";
      case "DELETE":
        return "삭제";
      default:
        return action;
    }
  };

  // 필드명 한글 변환
  const getFieldNameKorean = (fieldName: string) => {
    const fieldMap: { [key: string]: string } = {
      branch: "지점",
      team: "팀",
      manager: "담당자",
      customer_type: "고객 유형",
      course_type: "과정 유형",
      detail_course: "상세 과정",
      institution: "기관",
      customer_name: "고객명",
      contact: "연락처",
      education: "학력",
      region: "지역",
      sub_region: "상세 지역",
      payment_date: "납입일",
      class_start_date: "개강일",
      student_id: "학생 아이디",
      payment_amount: "납입금액",
      commission: "수수료",
      subject_theory_count: "이론과목 수",
      subject_face_to_face_count: "대면과목 수",
      subject_practice_count: "실습과목 수",
      inflow_path: "유입경로",
      notes: "비고",
      status: "상태",
      refund_status: "환불 상태",
      modification_request: "수정 요청",
    };
    return fieldMap[fieldName] || fieldName;
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">로딩 중...</p>
        </div>
      </div>
    );
  }

  if (!user || (!user.is_admin && !user.is_super_admin)) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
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
              활동 로그
            </h1>
            <p className="text-gray-600">
              고객 데이터의 생성, 수정, 삭제 이력을 확인할 수 있습니다.
            </p>
          </div>

          {/* 필터 */}
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 mb-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  작업 유형
                </label>
                <select
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  value={filters.action}
                  onChange={(e) =>
                    setFilters({ ...filters, action: e.target.value })
                  }
                >
                  <option value="전체">전체</option>
                  <option value="CREATE">생성</option>
                  <option value="UPDATE">수정</option>
                  <option value="DELETE">삭제</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  담당자
                </label>
                <input
                  type="text"
                  placeholder="담당자 이름"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  value={filters.actorName}
                  onChange={(e) =>
                    setFilters({ ...filters, actorName: e.target.value })
                  }
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  시작일
                </label>
                <input
                  type="date"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  value={filters.dateFrom}
                  onChange={(e) =>
                    setFilters({ ...filters, dateFrom: e.target.value })
                  }
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  종료일
                </label>
                <input
                  type="date"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  value={filters.dateTo}
                  onChange={(e) =>
                    setFilters({ ...filters, dateTo: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
                onClick={() =>
                  setFilters({
                    action: "전체",
                    actorName: "",
                    dateFrom: "",
                    dateTo: "",
                  })
                }
              >
                초기화
              </button>
            </div>
          </div>

          {/* 로그 목록 */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            {isLoadingLogs ? (
              <div className="flex items-center justify-center py-12">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                <span className="ml-2 text-gray-600">로딩 중...</span>
              </div>
            ) : logs.length === 0 ? (
              <div className="text-center py-12">
                <div className="text-gray-400 text-4xl mb-4">📋</div>
                <h3 className="text-lg font-medium text-gray-900 mb-2">
                  로그가 없습니다
                </h3>
                <p className="text-gray-500">조회 조건을 변경해보세요.</p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          시간
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          작업 유형
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          담당자
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          지점/팀
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          고객명
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          변경 사항
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {paginatedLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-gray-50">
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {new Date(log.created_at).toLocaleString("ko-KR", {
                              year: "numeric",
                              month: "2-digit",
                              day: "2-digit",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getActionColor(
                                log.action
                              )}`}
                            >
                              {getActionText(log.action)}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                            {log.actor_name}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            <div>{log.actor_branch || "-"}</div>
                            <div className="text-gray-500">
                              {log.actor_team || "-"}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {log.customer_data?.customer_name || "-"}
                          </td>
                          <td className="px-6 py-4 text-sm text-gray-900">
                            {log.action === "UPDATE" &&
                            log.changed_fields &&
                            Object.keys(log.changed_fields).length > 0 ? (
                              <div className="max-w-xs">
                                <details className="cursor-pointer">
                                  <summary className=" text-black px-2 py-1 rounded">
                                    변경 사항 보기
                                  </summary>
                                  <div className="mt-2 text-xs">
                                    {Object.entries(log.changed_fields).map(
                                      ([key, value]: [string, any]) => (
                                        <div key={key} className="mb-1">
                                          <span className="font-semibold">
                                            {getFieldNameKorean(key)}:
                                          </span>{" "}
                                          <span className="text-gray-600">
                                            {JSON.stringify(value.old)} →{" "}
                                            {JSON.stringify(value.new)}
                                          </span>
                                        </div>
                                      )
                                    )}
                                  </div>
                                </details>
                              </div>
                            ) : log.action === "CREATE" ? (
                              <span className="bg-gray-200 text-black px-2 py-1 rounded">신규 생성</span>
                            ) : log.action === "DELETE" ? (
                              <span className="bg-gray-200 text-black px-2 py-1 rounded">삭제됨</span>
                            ) : (
                              "-"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* 페이지네이션 */}
                <div className="bg-white px-4 py-3 border-t border-gray-200">
                  <Pagination
                    currentPage={currentPage}
                    totalPages={totalPages}
                    totalCount={logs.length}
                    pageSize={pageSize}
                    onPageChange={handlePageChange}
                    onPageSizeChange={handlePageSizeChange}
                    pageSizeOptions={[10, 20, 50, 100]}
                    showPageSizeSelector={true}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
