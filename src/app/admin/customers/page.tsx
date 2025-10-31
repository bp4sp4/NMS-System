"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { formatPhoneNumber } from "@/lib/utils";
import * as XLSX from "xlsx";
import Pagination from "@/components/Pagination";

interface CustomerData {
  id: string;
  branch: string;
  team: string;
  manager: string;
  customerType: string;
  courseType: string;
  course: string;
  institution: string;
  customerName: string;
  contact: string;
  education: string;
  region: string;
  status: string;
  registrationDate: string;
  paymentDate: string;
  paymentAmount: number;
  commission: number;
  subjectTheoryCount: number;
  subjectFaceToFaceCount: number;
  subjectPracticeCount: number;
  inflowPath: string;
  // 환불 상태
  refund_status?: string;
  // 수정요청 상태
  modification_request?: string;
}

export default function SuperAdminCustomersPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [filters, setFilters] = useState({
    year: "2025",
    month: "전체",
    branch: "전체",
    team: "전체",
    manager: "전체",
    courseType: "전체",
    institution: "전체",
    customerType: "전체",
  });
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [selectAll, setSelectAll] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [customersData, setCustomersData] = useState<CustomerData[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const itemsPerPage = pageSize;

  // 환불처리 함수
  const handleRefund = async (customerId: string, customerName: string) => {
    if (confirm(`${customerName}님의 환불처리를 진행하시겠습니까?`)) {
      try {
        // 해당 고객의 환불 상태를 완료로 업데이트
        const { error } = await supabase
          .from("customers")
          .update({ refund_status: "completed" })
          .eq("id", customerId);

        if (error) {
          logger.error("환불처리 오류:", error);
          alert("환불처리 중 오류가 발생했습니다.");
          return;
        }

        alert(`${customerName}님의 환불처리가 완료되었습니다.`);
        // 데이터 새로고침
        fetchCustomersData();
      } catch (error) {
        logger.error("환불처리 오류:", error);
        alert("환불처리 중 오류가 발생했습니다.");
      }
    }
  };

  // 환불처리 취소 함수
  const handleCancelRefund = async (customerId: string, customerName: string) => {
    if (confirm(`${customerName}님의 환불처리를 취소하시겠습니까?`)) {
      try {
        const { error } = await supabase
          .from("customers")
          .update({ refund_status: "none" })
          .eq("id", customerId);

        if (error) {
          logger.error("환불처리 취소 오류:", error);
          alert("환불처리 취소 중 오류가 발생했습니다.");
          return;
        }

        alert(`${customerName}님의 환불처리가 취소되었습니다.`);
        fetchCustomersData();
      } catch (error) {
        logger.error("환불처리 취소 오류:", error);
        alert("환불처리 취소 중 오류가 발생했습니다.");
      }
    }
  };

  // 수정요청 함수
  const handleModificationRequest = async (customerId: string, customerName: string) => {
    if (confirm(`${customerName}님의 수정요청을 처리하시겠습니까?`)) {
      try {
        // 해당 고객의 수정요청 상태를 요청으로 업데이트
        const { error } = await supabase
          .from("customers")
          .update({ modification_request: "requested" })
          .eq("id", customerId);

        if (error) {
          logger.error("수정요청 오류:", error);
          alert("수정요청 중 오류가 발생했습니다.");
          return;
        }

        alert(`${customerName}님의 수정요청이 등록되었습니다.`);
        // 데이터 새로고침
        fetchCustomersData();
      } catch (error) {
        logger.error("수정요청 오류:", error);
        alert("수정요청 중 오류가 발생했습니다.");
      }
    }
  };

  // 수정요청 취소 함수
  const handleCancelModificationRequest = async (customerId: string, customerName: string) => {
    if (confirm(`${customerName}님의 수정요청을 취소하시겠습니까?`)) {
      try {
        const { error } = await supabase
          .from("customers")
          .update({ modification_request: "none" })
          .eq("id", customerId);

        if (error) {
          logger.error("수정요청 취소 오류:", error);
          alert("수정요청 취소 중 오류가 발생했습니다.");
          return;
        }

        alert(`${customerName}님의 수정요청이 취소되었습니다.`);
        fetchCustomersData();
      } catch (error) {
        logger.error("수정요청 취소 오류:", error);
        alert("수정요청 취소 중 오류가 발생했습니다.");
      }
    }
  };

  // 일괄 환불처리/취소 함수
  const handleBulkRefund = async () => {
    if (selectedItems.length === 0) {
      alert("환불처리할 고객을 선택해주세요.");
      return;
    }

    const selectedCustomers = customersData.filter((item) =>
      selectedItems.includes(item.id)
    );
    const customerNames = selectedCustomers
      .map((item) => item.customerName)
      .join(", ");

    // 선택된 고객들의 환불 상태 확인
    const allCompleted = selectedCustomers.every(
      (item) => item.refund_status === "completed"
    );

    if (allCompleted) {
      // 모두 환불 완료 상태면 취소
      if (
        confirm(
          `선택된 ${selectedItems.length}명의 고객(${customerNames})의 환불처리를 취소하시겠습니까?`
        )
      ) {
        try {
          const { error } = await supabase
            .from("customers")
            .update({ refund_status: "none" })
            .in("id", selectedItems);

          if (error) {
            logger.error("일괄 환불 취소 오류:", error);
            alert("환불 취소 중 오류가 발생했습니다.");
            return;
          }

          alert(`${selectedItems.length}명의 고객 환불처리가 취소되었습니다.`);
          fetchCustomersData();
          setSelectedItems([]);
          setSelectAll(false);
        } catch (error) {
          logger.error("일괄 환불 취소 오류:", error);
          alert("환불 취소 중 오류가 발생했습니다.");
        }
      }
    } else {
      // 환불 미완료 상태면 처리
      if (
        confirm(
          `선택된 ${selectedItems.length}명의 고객(${customerNames})에 대한 환불처리를 진행하시겠습니까?`
        )
      ) {
        try {
          const { error } = await supabase
            .from("customers")
            .update({ refund_status: "completed" })
            .in("id", selectedItems);

          if (error) {
            logger.error("일괄 환불처리 오류:", error);
            alert("환불처리 중 오류가 발생했습니다.");
            return;
          }

          alert(`${selectedItems.length}명의 고객 환불처리가 완료되었습니다.`);
          fetchCustomersData();
          setSelectedItems([]);
          setSelectAll(false);
        } catch (error) {
          logger.error("일괄 환불처리 오류:", error);
          alert("환불처리 중 오류가 발생했습니다.");
        }
      }
    }
  };

  // 검색 텍스트 하이라이트 함수
  const highlightSearchTerm = (text: string, searchTerm: string) => {
    if (!searchTerm.trim()) return text;

    const regex = new RegExp(`(${searchTerm})`, "gi");
    const parts = text.split(regex);

    return parts.map((part, index) =>
      regex.test(part) ? (
        <span key={index} className="bg-yellow-200 text-yellow-900 font-medium">
          {part}
        </span>
      ) : (
        part
      )
    );
  };

  // 필터 옵션들을 위한 상태
  const [filterOptions, setFilterOptions] = useState({
    teams: [] as string[],
    managers: [] as string[],
    courseTypes: [] as string[],
    institutions: [] as string[],
  });

  // 어드민 권한 체크
  useEffect(() => {
    if (!isLoading && (!user || (!user.is_admin && !user.is_super_admin))) {
      router.push("/");
    }
  }, [user, isLoading, router]);

  // 전체 고객 데이터 가져오기
  const fetchCustomersData = useCallback(async () => {
    setIsLoadingData(true);
    try {
      const { data, error } = await supabase
        .from("customers")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        logger.error("고객 데이터 가져오기 오류:", error);
        return;
      }

      const mappedData =
        data?.map((item) => ({
          id: item.id,
          branch: item.branch || "",
          team: item.team || "",
          manager: item.manager || "",
          customerType: item.customer_type || "",
          courseType: item.course_type || "",
          course: item.course || "",
          institution: item.institution || "",
          customerName: item.customer_name || "",
          contact: item.contact || "",
          education: item.education || "",
          region: item.region || "",
          status: item.status || "",
          registrationDate: item.created_at?.split("T")[0] || "",
          paymentDate: item.payment_date || "",
          paymentAmount: item.payment_amount || 0,
          commission: item.commission || 0,
          subjectTheoryCount: item.subject_theory_count || 0,
          subjectFaceToFaceCount: item.subject_face_to_face_count || 0,
          subjectPracticeCount: item.subject_practice_count || 0,
          inflowPath: item.inflow_path || "",
          // 환불 상태
          refund_status: item.refund_status || "none",
          // 수정요청 상태
          modification_request: item.modification_request || "none",
        })) || [];

      setCustomersData(mappedData);

      // 필터 옵션들 추출
      const teams = [
        ...new Set(mappedData.map((item) => item.team).filter(Boolean)),
      ].sort();
      const managers = [
        ...new Set(mappedData.map((item) => item.manager).filter(Boolean)),
      ].sort();
      const courseTypes = [
        ...new Set(mappedData.map((item) => item.courseType).filter(Boolean)),
      ].sort();
      const institutions = [
        ...new Set(mappedData.map((item) => item.institution).filter(Boolean)),
      ].sort();

      setFilterOptions({
        teams,
        managers,
        courseTypes,
        institutions,
      });
    } catch (error) {
      logger.error("고객 데이터 가져오기 오류:", error);
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (user && user.is_super_admin) {
      fetchCustomersData();
    }
  }, [user, fetchCustomersData]);

  // 필터링된 데이터 계산
  const filteredCustomersData = customersData.filter((item) => {
    const searchLower = searchTerm.toLowerCase();
    const matchesSearch =
      item.customerName.toLowerCase().includes(searchLower) ||
      item.contact.includes(searchLower) ||
      item.institution.toLowerCase().includes(searchLower) ||
      item.manager.toLowerCase().includes(searchLower) ||
      item.branch.toLowerCase().includes(searchLower);

    // 날짜 필터링
    const itemDate = new Date(item.registrationDate);
    const itemYear = itemDate.getFullYear().toString();
    const itemMonth = (itemDate.getMonth() + 1).toString();

    const matchesYear = filters.year === "전체" || itemYear === filters.year;

    let matchesMonth = true;
    if (filters.month !== "전체") {
      const monthMap: { [key: string]: string } = {
        "1월": "1",
        "2월": "2",
        "3월": "3",
        "4월": "4",
        "5월": "5",
        "6월": "6",
        "7월": "7",
        "8월": "8",
        "9월": "9",
        "10월": "10",
        "11월": "11",
        "12월": "12",
      };
      const targetMonth = monthMap[filters.month];
      matchesMonth = targetMonth ? itemMonth === targetMonth : true;
    }

    const matchesBranch =
      filters.branch === "전체" || item.branch === filters.branch;
    const matchesTeam = filters.team === "전체" || item.team === filters.team;
    const matchesManager =
      filters.manager === "전체" || item.manager === filters.manager;
    const matchesCourseType =
      filters.courseType === "전체" || item.courseType === filters.courseType;
    const matchesInstitution =
      filters.institution === "전체" ||
      item.institution === filters.institution;
    const matchesCustomerType =
      filters.customerType === "전체" ||
      item.customerType === filters.customerType;

    return (
      matchesSearch &&
      matchesYear &&
      matchesMonth &&
      matchesBranch &&
      matchesTeam &&
      matchesManager &&
      matchesCourseType &&
      matchesInstitution &&
      matchesCustomerType
    );
  });

  // 통계 계산
  const totalCustomers = filteredCustomersData.length;
  const contractCustomers = filteredCustomersData.filter(
    (item) => item.customerType === "계약고객"
  ).length;
  const prospectCustomers = filteredCustomersData.filter(
    (item) => item.customerType === "가망고객"
  ).length;
  const totalPaymentAmount = filteredCustomersData.reduce(
    (sum, item) => sum + item.paymentAmount,
    0
  );
  const totalCommission = filteredCustomersData.reduce(
    (sum, item) => sum + item.commission,
    0
  );

  // 전체 선택/해제
  const handleSelectAll = () => {
    if (selectAll) {
      setSelectedItems([]);
    } else {
      setSelectedItems(filteredCustomersData.map((item) => item.id));
    }
    setSelectAll(!selectAll);
  };

  // 개별 항목 선택/해제
  const handleSelectItem = (id: string) => {
    if (selectedItems.includes(id)) {
      setSelectedItems(selectedItems.filter((item) => item !== id));
    } else {
      setSelectedItems([...selectedItems, id]);
    }
  };

  // 페이지네이션
  const totalPages = Math.ceil(filteredCustomersData.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedData = filteredCustomersData.slice(startIndex, endIndex);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    setSelectedItems([]);
    setSelectAll(false);
  };

  const handlePageSizeChange = (newPageSize: number) => {
    setPageSize(newPageSize);
    setCurrentPage(1); // 페이지 크기 변경 시 첫 페이지로 이동
    setSelectedItems([]);
    setSelectAll(false);
  };

  // 엑셀 다운로드
  const handleExcelDownload = () => {
    try {
      const excelData = filteredCustomersData.map((item) => ({
        지점: item.branch,
        팀: item.team,
        담당자: item.manager,
        고객분류: item.customerType,
        과정분류: item.courseType,
        과정: item.course,
        기관: item.institution,
        고객명: item.customerName,
        연락처: item.contact,
        학력: item.education,
        지역: item.region,
        상태: item.status,
        등록일: item.registrationDate,
        결제일: item.paymentDate,
        결제금액: item.paymentAmount,
        수수료: item.commission,
        과목분류:
          item.courseType === "학점은행제"
            ? `${
                item.subjectTheoryCount > 0
                  ? `이론:${item.subjectTheoryCount}`
                  : ""
              }${
                item.subjectFaceToFaceCount > 0
                  ? ` 대면:${item.subjectFaceToFaceCount}`
                  : ""
              }${
                item.subjectPracticeCount > 0
                  ? ` 실습:${item.subjectPracticeCount}`
                  : ""
              }`.trim()
            : "-",
        유입경로: item.inflowPath,
      }));

      const ws = XLSX.utils.json_to_sheet(excelData);

      const colWidths = [
        { wch: 10 },
        { wch: 8 },
        { wch: 10 },
        { wch: 10 },
        { wch: 12 },
        { wch: 15 },
        { wch: 15 },
        { wch: 10 },
        { wch: 15 },
        { wch: 12 },
        { wch: 12 },
        { wch: 10 },
        { wch: 12 },
        { wch: 12 },
        { wch: 12 },
        { wch: 10 },
        { wch: 15 },
        { wch: 10 },
      ];
      ws["!cols"] = colWidths;

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "전체고객관리");

      const now = new Date();
      const dateString = now.toISOString().split("T")[0];
      const fileName = `전체고객관리_${dateString}.xlsx`;

      XLSX.writeFile(wb, fileName);

      alert("엑셀 파일이 성공적으로 다운로드되었습니다.");
    } catch (error) {
      logger.error("엑셀 다운로드 오류:", error);
      alert("엑셀 파일 다운로드 중 오류가 발생했습니다.");
    }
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
            슈퍼 어드민만 접근할 수 있는 페이지입니다.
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
              전체 고객 관리
            </h1>
            <p className="text-gray-600">
              모든 지점의 고객 데이터를 조회하고 관리할 수 있습니다.
            </p>
          </div>

          {/* 통계 카드 */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6 mb-8">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
              <div className="text-2xl font-bold text-blue-600">
                {totalCustomers}
              </div>
              <div className="text-sm text-gray-600">전체 고객</div>
            </div>
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
              <div className="text-2xl font-bold text-green-600">
                {contractCustomers}
              </div>
              <div className="text-sm text-gray-600">계약고객</div>
            </div>
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
              <div className="text-2xl font-bold text-orange-600">
                {prospectCustomers}
              </div>
              <div className="text-sm text-gray-600">가망고객</div>
            </div>
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
              <div className="text-2xl font-bold text-blue-600">
                {totalPaymentAmount.toLocaleString()}
              </div>
              <div className="text-sm text-gray-600">총 결제금액</div>
            </div>
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
              <div className="text-2xl font-bold text-red-600">
                {totalCommission.toLocaleString()}
              </div>
              <div className="text-sm text-gray-600">총 수수료</div>
            </div>
          </div>

          {/* 필터 및 검색 */}
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 mb-6">
            <div className="flex flex-wrap gap-4 items-center">
              <select
                className="bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                value={filters.year}
                onChange={(e) =>
                  setFilters({ ...filters, year: e.target.value })
                }
              >
                <option value="2024">2024</option>
                <option value="2025">2025</option>
                <option value="2026">2026</option>
              </select>
              <select
                className="bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                value={filters.month}
                onChange={(e) =>
                  setFilters({ ...filters, month: e.target.value })
                }
              >
                <option value="전체">전체</option>
                <option value="1월">1월</option>
                <option value="2월">2월</option>
                <option value="3월">3월</option>
                <option value="4월">4월</option>
                <option value="5월">5월</option>
                <option value="6월">6월</option>
                <option value="7월">7월</option>
                <option value="8월">8월</option>
                <option value="9월">9월</option>
                <option value="10월">10월</option>
                <option value="11월">11월</option>
                <option value="12월">12월</option>
              </select>
              <select
                className="bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                value={filters.branch}
                onChange={(e) =>
                  setFilters({ ...filters, branch: e.target.value })
                }
              >
                <option value="전체">전체 지점</option>
                <option value="AIO지점">AIO지점</option>
                <option value="에듀바이저스">에듀바이저스</option>
              </select>
              <select
                className="bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                value={filters.team}
                onChange={(e) =>
                  setFilters({ ...filters, team: e.target.value })
                }
              >
                <option value="전체">전체 팀</option>
                {filterOptions.teams.map((team) => (
                  <option key={team} value={team}>
                    {team}
                  </option>
                ))}
              </select>
              <select
                className="bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                value={filters.manager}
                onChange={(e) =>
                  setFilters({ ...filters, manager: e.target.value })
                }
              >
                <option value="전체">전체 담당자</option>
                {filterOptions.managers.map((manager) => (
                  <option key={manager} value={manager}>
                    {manager}
                  </option>
                ))}
              </select>
              <select
                className="bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                value={filters.courseType}
                onChange={(e) =>
                  setFilters({ ...filters, courseType: e.target.value })
                }
              >
                <option value="전체">전체 과정분류</option>
                {filterOptions.courseTypes.map((courseType) => (
                  <option key={courseType} value={courseType}>
                    {courseType}
                  </option>
                ))}
              </select>
              <select
                className="bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                value={filters.institution}
                onChange={(e) =>
                  setFilters({ ...filters, institution: e.target.value })
                }
              >
                <option value="전체">전체 기관</option>
                {filterOptions.institutions.map((institution) => (
                  <option key={institution} value={institution}>
                    {institution}
                  </option>
                ))}
              </select>
              <select
                className="bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                value={filters.customerType}
                onChange={(e) =>
                  setFilters({ ...filters, customerType: e.target.value })
                }
              >
                <option value="전체">전체 분류</option>
                <option value="가망고객">가망고객</option>
              </select>
              <div className="flex-1 min-w-64">
                <input
                  type="text"
                  placeholder="고객명, 연락처, 기관, 담당자로 검색..."
                  className="w-full bg-white border-0 rounded-lg px-4 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <button
                onClick={handleExcelDownload}
                disabled={filteredCustomersData.length === 0}
                className={`px-6 py-2 rounded-lg transition-all font-semibold shadow-sm ${
                  filteredCustomersData.length === 0
                    ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                    : "bg-blue-500 text-white hover:bg-blue-600"
                }`}
              >
                엑셀 다운로드
              </button>
              <button
                onClick={handleBulkRefund}
                disabled={selectedItems.length === 0}
                className={`px-6 py-2 rounded-lg transition-all font-semibold shadow-sm ${
                  selectedItems.length === 0
                    ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                    : "bg-red-600 text-white hover:bg-red-700"
                }`}
              >
                환불처리 ({selectedItems.length})
              </button>
              <button
                onClick={() => {
                  if (selectedItems.length === 0) {
                    alert("수정요청할 고객을 선택해주세요.");
                    return;
                  }
                  
                  const selectedCustomers = customersData.filter((item) =>
                    selectedItems.includes(item.id)
                  );
                  const customerNames = selectedCustomers
                    .map((item) => item.customerName)
                    .join(", ");

                  // 선택된 고객들의 수정요청 상태 확인
                  const allRequested = selectedCustomers.every(
                    (item) => item.modification_request === "requested"
                  );

                  if (allRequested) {
                    // 모두 수정요청 상태면 취소
                    if (
                      confirm(
                        `선택된 ${selectedItems.length}명의 고객(${customerNames})의 수정요청을 취소하시겠습니까?`
                      )
                    ) {
                      Promise.all(
                        selectedItems.map(async (customerId) => {
                          const { error } = await supabase
                            .from("customers")
                            .update({ modification_request: "none" })
                            .eq("id", customerId);
                          
                          if (error) {
                            logger.error("수정요청 취소 오류:", error);
                            throw error;
                          }
                        })
                      )
                      .then(() => {
                        alert(`${selectedItems.length}명의 고객 수정요청이 취소되었습니다.`);
                        fetchCustomersData();
                        setSelectedItems([]);
                        setSelectAll(false);
                      })
                      .catch(() => {
                        alert("수정요청 취소 중 오류가 발생했습니다.");
                      });
                    }
                  } else {
                    // 수정요청 미완료 상태면 처리
                    if (
                      confirm(
                        `선택된 ${selectedItems.length}명의 고객(${customerNames})에 대한 수정요청을 진행하시겠습니까?`
                      )
                    ) {
                      Promise.all(
                        selectedItems.map(async (customerId) => {
                          const { error } = await supabase
                            .from("customers")
                            .update({ modification_request: "requested" })
                            .eq("id", customerId);
                          
                          if (error) {
                            logger.error("수정요청 오류:", error);
                            throw error;
                          }
                        })
                      )
                      .then(() => {
                        alert(`${selectedItems.length}명의 고객 수정요청이 등록되었습니다.`);
                        fetchCustomersData();
                        setSelectedItems([]);
                        setSelectAll(false);
                      })
                      .catch(() => {
                        alert("수정요청 중 오류가 발생했습니다.");
                      });
                    }
                  }
                }}
                disabled={selectedItems.length === 0}
                className={`px-6 py-2 rounded-lg transition-all font-semibold shadow-sm ${
                  selectedItems.length === 0
                    ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                    : "bg-yellow-500 text-white hover:bg-yellow-600"
                }`}
              >
                수정요청 ({selectedItems.length})
              </button>
            </div>
            <div className="mt-4 text-sm text-gray-600">
              총 {filteredCustomersData.length}건의 데이터가 있습니다.
            </div>
          </div>

          {/* 고객 목록 */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            {isLoadingData ? (
              <div className="flex items-center justify-center py-12">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                <span className="ml-2 text-gray-600">로딩 중...</span>
              </div>
            ) : filteredCustomersData.length === 0 ? (
              <div className="text-center py-12">
                <div className="text-gray-400 text-4xl mb-4">📋</div>
                <h3 className="text-lg font-medium text-gray-900 mb-2">
                  등록된 고객이 없습니다
                </h3>
                <p className="text-gray-500">필터 조건을 확인해보세요.</p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-6 py-4 text-left">
                          <input
                            type="checkbox"
                            checked={selectAll}
                            onChange={handleSelectAll}
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          />
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          지점/팀
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          담당자
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          고객분류
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          과정분류
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          과정
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          기관
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          고객명
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          연락처
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          결제금액
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          등록일
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          상태
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {paginatedData.map((item) => (
                        <tr
                          key={item.id}
                          className={`transition-colors ${
                            item.refund_status === "completed"
                              ? "bg-red-50 hover:bg-red-100"
                              : item.modification_request === "requested"
                              ? "bg-yellow-50 hover:bg-yellow-100"
                              : "hover:bg-gray-50"
                          }`}
                        >
                          <td className="px-6 py-4 whitespace-nowrap">
                            <input
                              type="checkbox"
                              checked={selectedItems.includes(item.id)}
                              onChange={() => handleSelectItem(item.id)}
                              className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                            />
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            <div className="font-medium">{item.branch}</div>
                            <div className="text-gray-500">{item.team}</div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {highlightSearchTerm(item.manager, searchTerm)}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                                item.customerType === "계약고객"
                                  ? "bg-green-100 text-green-800"
                                  : "bg-orange-100 text-orange-800"
                              }`}
                            >
                              {item.customerType}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {item.courseType}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {item.course}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            <div
                              className={`${
                                item.refund_status === "completed"
                                  ? "text-red-600 font-semibold"
                                  : ""
                              }`}
                            >
                              {highlightSearchTerm(
                                item.institution,
                                searchTerm
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            <div
                              className={`font-medium ${
                                item.refund_status === "completed"
                                  ? "text-red-600"
                                  : ""
                              }`}
                            >
                              {highlightSearchTerm(
                                item.customerName,
                                searchTerm
                              )}
                            </div>
                            <div className="text-gray-500">
                              {item.education}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {highlightSearchTerm(
                              formatPhoneNumber(item.contact),
                              searchTerm
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {item.paymentAmount > 0 ? (
                              <div>
                                <div className="font-medium">
                                  {item.paymentAmount.toLocaleString()}원
                                </div>
                                <div className="text-green-600 text-xs">
                                  수수료: {item.commission.toLocaleString()}원
                                </div>
                              </div>
                            ) : (
                              <span className="text-gray-400">-</span>
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {item.registrationDate}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex flex-col gap-1">
                              <span
                                className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                                  item.status === "등록완료"
                                    ? "bg-blue-100 text-blue-800"
                                    : item.status === "진행중"
                                    ? "bg-yellow-100 text-yellow-800"
                                    : "bg-gray-100 text-gray-800"
                                }`}
                              >
                                {item.status}
                              </span>
                              <button
                                onClick={() => 
                                  item.refund_status === "completed" 
                                    ? handleCancelRefund(item.id, item.customerName)
                                    : handleRefund(item.id, item.customerName)
                                }
                                className={`text-xs underline ${
                                  item.refund_status === "completed"
                                    ? "text-red-600 hover:text-red-800"
                                    : "text-gray-600 hover:text-gray-800"
                                }`}
                              >
                                {item.refund_status === "completed" ? "환불 취소" : "환불 처리"}
                              </button>
                              <button
                                onClick={() => 
                                  item.modification_request === "requested"
                                    ? handleCancelModificationRequest(item.id, item.customerName)
                                    : handleModificationRequest(item.id, item.customerName)
                                }
                                className={`text-xs underline ${
                                  item.modification_request === "requested"
                                    ? "text-yellow-600 hover:text-yellow-800"
                                    : "text-gray-600 hover:text-gray-800"
                                }`}
                              >
                                {item.modification_request === "requested" ? "수정요청 취소" : "수정요청"}
                              </button>
                            </div>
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
                    totalCount={filteredCustomersData.length}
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
