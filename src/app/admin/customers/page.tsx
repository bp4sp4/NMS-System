"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useMemo } from "react";
import { supabase } from "@/lib/supabase";
import { formatPhoneNumber } from "@/lib/utils";
import { getTeamLeader } from "@/constants/teamAffiliations";
import * as XLSX from "xlsx";
import Pagination from "@/components/Pagination";
import CustomerDetailModal from "@/components/CustomerDetailModal";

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
  studentId: string;
  classStartDate: string;
  // 환불 상태
  refund_status?: string;
  // 수정요청 상태
  modification_request?: string;
  // 특이사항 (셀렉트박스)
  specialNote?: string;
  // 기재사항 (기존 특이사항)
  notes?: string;
}

export default function SuperAdminCustomersPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [filters, setFilters] = useState({
    year: "2025",
    month: "전체",
    team: "전체",
    manager: "전체",
    institution: "전체",
    status: "전체",
  });
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [selectAll, setSelectAll] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [customersData, setCustomersData] = useState<CustomerData[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerData | null>(
    null
  );
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isRegistrationDateModalOpen, setIsRegistrationDateModalOpen] =
    useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(
    null
  );
  const [editingRegistrationDate, setEditingRegistrationDate] = useState("");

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
  const handleCancelRefund = async (
    customerId: string,
    customerName: string
  ) => {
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
  const handleModificationRequest = async (
    customerId: string,
    customerName: string
  ) => {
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

  // 수정요청 취소 함수 (비교 UI 먼저 표시)
  const handleCancelModificationRequest = async (
    customerId: string,
    customerName: string
  ) => {
    // 먼저 고객 데이터를 찾아서 모달 열기
    const customer = customersData.find((item) => item.id === customerId);
    if (customer) {
      setSelectedCustomer(customer);
      setIsDetailModalOpen(true);
    }
  };

  // 삭제 함수
  const handleDelete = async (customerIds: string[]) => {
    if (customerIds.length === 0) {
      alert("삭제할 고객을 선택해주세요.");
      return;
    }

    const selectedCustomers = customersData.filter((item) =>
      customerIds.includes(item.id)
    );
    const customerNames = selectedCustomers
      .map((item) => item.customerName)
      .join(", ");

    if (
      !confirm(
        `선택된 ${customerIds.length}명의 고객(${customerNames})을 삭제하시겠습니까?\n\n이 작업은 되돌릴 수 없습니다.`
      )
    ) {
      return;
    }

    try {
      // customers 테이블에서 삭제
      const { error: customersError } = await supabase
        .from("customers")
        .delete()
        .in("id", customerIds);

      if (customersError) {
        logger.error("고객 삭제 오류:", customersError);
        alert("고객 삭제 중 오류가 발생했습니다.");
        return;
      }

      // student_management 테이블에서도 삭제 (있는 경우)
      const { error: studentManagementError } = await supabase
        .from("student_management")
        .delete()
        .in("id", customerIds);

      if (studentManagementError) {
        // student_management 삭제 실패는 경고만 표시 (없을 수도 있음)
        logger.warn("student_management 삭제 오류:", studentManagementError);
      }

      alert(`${customerIds.length}명의 고객이 삭제되었습니다.`);
      fetchCustomersData();
      setSelectedItems([]);
      setSelectAll(false);
    } catch (error) {
      logger.error("고객 삭제 오류:", error);
      alert("고객 삭제 중 오류가 발생했습니다.");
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
          status: item.status || "미확인",
          registrationDate: item.created_at
            ? (() => {
                // UTC로 저장된 날짜를 한국 시간대로 변환하여 표시
                try {
                  const date = new Date(item.created_at);
                  if (!isNaN(date.getTime())) {
                    // 한국 시간대 오프셋(9시간)을 더해서 한국 시간으로 변환
                    const kstOffset = 9 * 60 * 60 * 1000; // 9시간을 밀리초로
                    const kstDate = new Date(date.getTime() + kstOffset);
                    const year = kstDate.getUTCFullYear();
                    const month = String(kstDate.getUTCMonth() + 1).padStart(
                      2,
                      "0"
                    );
                    const day = String(kstDate.getUTCDate()).padStart(2, "0");
                    return `${year}-${month}-${day}`;
                  }
                } catch (err) {
                  // 에러 발생 시 원본 문자열 사용
                }
                return item.created_at?.split("T")[0] || "";
              })()
            : "",
          paymentDate: item.payment_date || "",
          paymentAmount: item.payment_amount || 0,
          commission: item.commission || 0,
          subjectTheoryCount: item.subject_theory_count || 0,
          subjectFaceToFaceCount: item.subject_face_to_face_count || 0,
          subjectPracticeCount: item.subject_practice_count || 0,
          inflowPath: item.inflow_path || "",
          studentId: item.student_id || "",
          classStartDate: item.class_start_date || "",
          // 환불 상태
          refund_status: item.refund_status || "none",
          // 수정요청 상태
          modification_request: item.modification_request || "none",
          // 특이사항 (셀렉트박스)
          specialNote: item.special_note || "-",
          // 기재사항 (기존 특이사항)
          notes: item.notes || "",
        })) || [];

      setCustomersData(mappedData);

      // 필터 옵션들 추출
      const teams = [
        ...new Set(mappedData.map((item) => item.team).filter(Boolean)),
      ].sort();
      const managers = [
        ...new Set(mappedData.map((item) => item.manager).filter(Boolean)),
      ].sort();
      const institutions = [
        ...new Set(mappedData.map((item) => item.institution).filter(Boolean)),
      ].sort();

      setFilterOptions({
        teams,
        managers,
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

    const matchesTeam = filters.team === "전체" || item.team === filters.team;
    const matchesManager =
      filters.manager === "전체" || item.manager === filters.manager;
    const matchesInstitution =
      filters.institution === "전체" ||
      item.institution === filters.institution;

    let matchesStatus = true;
    switch (filters.status) {
      case "정상":
        matchesStatus = item.status === "정상";
        break;
      case "미확인":
        matchesStatus = item.status !== "정상";
        break;
      case "수정요청":
        matchesStatus = item.modification_request === "requested";
        break;
      case "환불":
        matchesStatus = item.refund_status === "completed";
        break;
      default:
        matchesStatus = true;
    }

    return (
      matchesSearch &&
      matchesYear &&
      matchesMonth &&
      matchesTeam &&
      matchesManager &&
      matchesInstitution &&
      matchesStatus
    );
  });

  const sortedCustomersData = useMemo(() => {
    return [...filteredCustomersData].sort((a, b) => {
      const aRequested = a.modification_request === "requested";
      const bRequested = b.modification_request === "requested";

      if (aRequested && !bRequested) {
        return -1;
      }
      if (!aRequested && bRequested) {
        return 1;
      }

      const dateA = new Date(a.registrationDate).getTime();
      const dateB = new Date(b.registrationDate).getTime();
      return dateB - dateA;
    });
  }, [filteredCustomersData]);

  const selectedCustomerEntities = useMemo(() => {
    if (selectedItems.length === 0) return [];
    const selectedSet = new Set(selectedItems);
    return customersData.filter((item) => selectedSet.has(item.id));
  }, [selectedItems, customersData]);

  const areAllSelectedNormal =
    selectedCustomerEntities.length > 0 &&
    selectedCustomerEntities.every((item) => item.status === "정상");

  // 통계 계산
  const totalCustomers = sortedCustomersData.length;
  const contractCustomers = sortedCustomersData.filter(
    (item) => item.customerType === "계약고객"
  ).length;
  const prospectCustomers = sortedCustomersData.filter(
    (item) => item.customerType === "가망고객"
  ).length;
  const totalPaymentAmount = sortedCustomersData.reduce(
    (sum, item) => sum + item.paymentAmount,
    0
  );
  const totalCommission = sortedCustomersData.reduce(
    (sum, item) => sum + item.commission,
    0
  );

  // 전체 선택/해제
  const handleSelectAll = () => {
    if (selectAll) {
      setSelectedItems([]);
    } else {
      setSelectedItems(paginatedData.map((item) => item.id));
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
  const totalPages = Math.ceil(sortedCustomersData.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedData = sortedCustomersData.slice(startIndex, endIndex);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    setSelectedItems([]);
    setSelectAll(false);
  };

  const handlePageSizeChange = (newPageSize: number) => {
    setItemsPerPage(newPageSize);
    setCurrentPage(1);
    setSelectedItems([]);
    setSelectAll(false);
  };

  const handleToggleNormalStatus = async () => {
    if (selectedItems.length === 0) {
      alert("정상 처리할 고객을 선택해주세요.");
      return;
    }

    const targetStatus = areAllSelectedNormal ? "미확인" : "정상";
    const confirmMessage = areAllSelectedNormal
      ? `선택된 ${selectedItems.length}명의 고객 정상처리를 취소하시겠습니까?`
      : `선택된 ${selectedItems.length}명의 고객을 정상처리하시겠습니까?`;
    const successMessage = areAllSelectedNormal
      ? `${selectedItems.length}명의 고객 정상처리가 취소되었습니다.`
      : `${selectedItems.length}명의 고객이 정상처리 되었습니다.`;

    if (!confirm(confirmMessage)) {
      return;
    }

    try {
      const { error } = await supabase
        .from("customers")
        .update({ status: targetStatus })
        .in("id", selectedItems);

      if (error) {
        logger.error("정상 처리 토글 오류:", error);
        alert("정상 처리 중 오류가 발생했습니다.");
        return;
      }

      alert(successMessage);
      fetchCustomersData();
      setSelectedItems([]);
      setSelectAll(false);
    } catch (error) {
      logger.error("정상 처리 토글 오류:", error);
      alert("정상 처리 중 오류가 발생했습니다.");
    }
  };

  // 엑셀 다운로드
  const handleExcelDownload = () => {
    try {
      const excelData = sortedCustomersData.map((item) => {
        const totalSubjects =
          item.subjectTheoryCount +
          item.subjectFaceToFaceCount +
          item.subjectPracticeCount;
        return {
          소속팀장: getTeamLeader(item.manager),
          등록기관: item.institution,
          개강일: item.classStartDate || "",
          고객명: item.customerName,
          아이디: item.studentId || "",
          연락처: item.contact,
          결제금액: item.paymentAmount,
          결제일: item.paymentDate || "",
          등록일자: item.registrationDate || "",
          과목수: totalSubjects > 0 ? totalSubjects : 0,
          담당자: item.manager,
          특이사항: item.specialNote || "-",
          기재사항: item.notes || "-",
        };
      });

      const ws = XLSX.utils.json_to_sheet(excelData);

      const colWidths = [
        { wch: 12 }, // 소속팀장
        { wch: 15 }, // 등록기관
        { wch: 12 }, // 개강일
        { wch: 12 }, // 고객명
        { wch: 20 }, // 아이디
        { wch: 15 }, // 연락처
        { wch: 12 }, // 결제금액
        { wch: 12 }, // 결제일
        { wch: 12 }, // 등록일자
        { wch: 10 }, // 과목수
        { wch: 12 }, // 담당자
        { wch: 12 }, // 특이사항
        { wch: 20 }, // 기재사항
      ];
      ws["!cols"] = colWidths;

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "전체고객관리");

      const now = new Date();
      const dateString = now.toISOString().split("T")[0];

      // 파일명에 필터 정보 포함
      let fileName = `전체고객관리_${dateString}`;
      if (filters.year && filters.year !== "전체") {
        fileName += `_${filters.year}년`;
      }
      if (filters.month && filters.month !== "전체") {
        fileName += `_${filters.month}`;
      }
      fileName += ".xlsx";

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
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
              <div className="text-2xl font-bold text-blue-600">
                {totalCustomers}
              </div>
              <div className="text-sm text-gray-600">전체 고객</div>
            </div>
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
              <div className="text-2xl font-bold text-blue-600">
                {totalPaymentAmount.toLocaleString()}
              </div>
              <div className="text-sm text-gray-600">총 결제금액</div>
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
                value={filters.status}
                onChange={(e) =>
                  setFilters({ ...filters, status: e.target.value })
                }
              >
                <option value="전체">전체 상태</option>
                <option value="정상">정상</option>
                <option value="수정요청">수정</option>
                <option value="환불">환불</option>
                <option value="미확인">미확인</option>
              </select>
              <div className="flex-1 min-w-60">
                <input
                  type="text"
                  placeholder="고객명, 연락처, 기관, 담당자로 검색..."
                  className="w-full bg-white border-0 rounded-lg px-4 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-3 items-center mt-4">
              <button
                onClick={handleExcelDownload}
                disabled={sortedCustomersData.length === 0}
                className={`px-4 py-2 rounded-lg transition-all font-semibold shadow-sm ${
                  sortedCustomersData.length === 0
                    ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                    : "bg-blue-600 text-white hover:bg-blue-700"
                }`}
              >
                전체 다운로드 ({sortedCustomersData.length}건)
              </button>
              <button
                onClick={handleBulkRefund}
                disabled={selectedItems.length === 0}
                className={`px-4 py-2 rounded-lg transition-all font-semibold shadow-sm ${
                  selectedItems.length === 0
                    ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                    : "bg-red-600 text-white hover:bg-red-700"
                }`}
              >
                환불 ({selectedItems.length})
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
                          alert(
                            `${selectedItems.length}명의 고객 수정요청이 취소되었습니다.`
                          );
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
                          alert(
                            `${selectedItems.length}명의 고객 수정요청이 등록되었습니다.`
                          );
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
                className={`px-4 py-2 rounded-lg transition-all font-semibold shadow-sm ${
                  selectedItems.length === 0
                    ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                    : "bg-yellow-500 text-white hover:bg-yellow-600"
                }`}
              >
                수정 ({selectedItems.length})
              </button>
              <button
                onClick={handleToggleNormalStatus}
                disabled={selectedItems.length === 0}
                className={`px-4 py-2 rounded-lg transition-all font-semibold shadow-sm border ${
                  selectedItems.length === 0
                    ? "bg-gray-200 text-gray-400 border-gray-200 cursor-not-allowed"
                    : areAllSelectedNormal
                    ? "bg-blue-100 text-blue-800 border-blue-200 hover:bg-blue-200"
                    : "bg-blue-500 text-white border-blue-500 hover:bg-blue-600"
                }`}
              >
                {areAllSelectedNormal ? "정상 취소" : "정상"} (
                {selectedItems.length})
              </button>
              <button
                onClick={() => handleDelete(selectedItems)}
                disabled={selectedItems.length === 0}
                className={`px-4 py-2 rounded-lg transition-all font-semibold shadow-sm ${
                  selectedItems.length === 0
                    ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                    : "bg-red-600 text-white hover:bg-red-700"
                }`}
              >
                삭제 ({selectedItems.length})
              </button>
            </div>
            <div className="mt-4 text-sm text-gray-600">
              페이지당 {itemsPerPage}건씩 표시됩니다.
            </div>
          </div>

          {/* 고객 목록 */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            {isLoadingData ? (
              <div className="flex items-center justify-center py-12">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                <span className="ml-2 text-gray-600">로딩 중...</span>
              </div>
            ) : sortedCustomersData.length === 0 ? (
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
                          등록일자
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          소속팀장
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          등록기관
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          개강일
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          고객명
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          아이디
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          연락처
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          결제금액
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          결제일
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          과목수
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          담당자
                        </th>
                        <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          특이사항
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {paginatedData.map((item) => {
                        const totalSubjects =
                          item.subjectTheoryCount +
                          item.subjectFaceToFaceCount +
                          item.subjectPracticeCount;
                        return (
                          <tr
                            key={item.id}
                            className={`transition-colors ${
                              item.refund_status === "completed"
                                ? "bg-red-50 hover:bg-red-100"
                                : item.modification_request === "requested"
                                ? "bg-yellow-50 hover:bg-yellow-100"
                                : item.status === "정상"
                                ? "bg-blue-50 hover:bg-blue-100"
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
                              <div className="flex items-center gap-2">
                                <span>{item.registrationDate || "-"}</span>
                                {user?.is_super_admin && (
                                  <button
                                    onClick={() => {
                                      setEditingCustomerId(item.id);
                                      setEditingRegistrationDate(
                                        item.registrationDate || ""
                                      );
                                      setIsRegistrationDateModalOpen(true);
                                    }}
                                    className="px-2 py-1 text-xs bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors"
                                    title="등록일자 수정"
                                  >
                                    수정
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {getTeamLeader(item.manager)}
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
                              {item.classStartDate || "-"}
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
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {item.studentId
                                ? item.studentId.length > 15
                                  ? `${item.studentId.substring(0, 15)}...`
                                  : item.studentId
                                : "-"}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {highlightSearchTerm(
                                formatPhoneNumber(item.contact),
                                searchTerm
                              )}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {item.paymentAmount > 0 ? (
                                <div className="font-medium">
                                  {item.paymentAmount.toLocaleString()}원
                                </div>
                              ) : (
                                <span className="text-gray-400">-</span>
                              )}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {item.paymentDate || "-"}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {totalSubjects > 0 ? totalSubjects : "-"}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {highlightSearchTerm(item.manager, searchTerm)}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {item.specialNote && item.specialNote !== "-"
                                ? item.specialNote
                                : "-"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* 페이지네이션 */}
                <div className="bg-white px-4 py-3 border-t border-gray-200">
                  <Pagination
                    currentPage={currentPage}
                    totalPages={totalPages}
                    totalCount={sortedCustomersData.length}
                    pageSize={itemsPerPage}
                    onPageChange={handlePageChange}
                    onPageSizeChange={handlePageSizeChange}
                    pageSizeOptions={[50, 100, 500, 1000]}
                    showPageSizeSelector={true}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 고객 상세 모달 */}
      {selectedCustomer && (
        <CustomerDetailModal
          isOpen={isDetailModalOpen}
          onClose={() => {
            setIsDetailModalOpen(false);
            setSelectedCustomer(null);
          }}
          customerId={selectedCustomer.id}
          customerData={selectedCustomer}
          onModificationRequestCancel={() => {
            fetchCustomersData();
          }}
        />
      )}

      {/* 등록일자 수정 모달 */}
      {isRegistrationDateModalOpen && editingCustomerId && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-md p-6">
            <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-4">
              등록일자 수정
            </h3>
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                등록일자 (YYYY-MM-DD)
              </label>
              <input
                type="date"
                value={editingRegistrationDate}
                onChange={(e) => setEditingRegistrationDate(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
              />
            </div>
            <div className="flex justify-end gap-3">
              <button
                onClick={async () => {
                  if (!editingCustomerId) return;

                  try {
                    // YYYY-MM-DD 형식을 ISO 형식으로 변환 (한국 시간대 기준)
                    const dateParts = editingRegistrationDate.split("-");
                    if (dateParts.length === 3) {
                      const year = parseInt(dateParts[0]);
                      const month = parseInt(dateParts[1]) - 1; // 월은 0부터 시작
                      const day = parseInt(dateParts[2]);

                      // 한국 시간대(KST, UTC+9) 기준으로 날짜 생성
                      // 사용자가 입력한 날짜를 그대로 UTC 00:00:00으로 저장
                      // 예: "2025-12-30" 입력 → UTC "2025-12-30 00:00:00 UTC"로 저장
                      // 이렇게 하면 한국 시간으로 표시할 때 "2025-12-30 09:00:00 KST"가 되어 같은 날짜가 됨
                      const date = new Date(
                        Date.UTC(year, month, day, 0, 0, 0, 0)
                      );
                      const isoDate = date.toISOString();

                      const { error } = await supabase
                        .from("customers")
                        .update({ created_at: isoDate })
                        .eq("id", editingCustomerId);

                      if (error) {
                        logger.error("등록일자 수정 오류:", error);
                        alert("등록일자 수정 중 오류가 발생했습니다.");
                        return;
                      }

                      alert("등록일자가 성공적으로 수정되었습니다.");
                      setIsRegistrationDateModalOpen(false);
                      setEditingCustomerId(null);
                      setEditingRegistrationDate("");
                      fetchCustomersData();
                    } else {
                      alert("올바른 날짜 형식이 아닙니다. (YYYY-MM-DD)");
                    }
                  } catch (error) {
                    logger.error("등록일자 수정 오류:", error);
                    alert("등록일자 수정 중 오류가 발생했습니다.");
                  }
                }}
                className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
              >
                저장
              </button>
              <button
                onClick={() => {
                  setIsRegistrationDateModalOpen(false);
                  setEditingCustomerId(null);
                  setEditingRegistrationDate("");
                }}
                className="px-6 py-2 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors font-medium"
              >
                취소
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
