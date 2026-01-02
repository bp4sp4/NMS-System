"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import Header from "@/components/Navigation";
import BulkUploadModal from "@/components/BulkUploadModal";
import IndividualRegisterForm from "@/components/IndividualRegisterForm";
import { getPreviousMonthSetting } from "@/lib/previousMonthSettings";
import { supabase } from "@/lib/supabase";
import {
  getInstitutionAbbreviation,
  formatPhoneNumber,
  unformatPhoneNumber,
} from "@/lib/utils";
import {
  getInstitutionBaseAmounts,
  validatePaymentAmount,
  calculateCommission,
  getAllInstitutions,
} from "@/lib/commission";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import Pagination from "@/components/Pagination";
import * as XLSX from "xlsx";
import ExcelTable from "@/components/ExcelTable";
import { logCustomerCreate } from "@/lib/customerActivityLog";
import { useMaintenanceCheck } from "@/utils/maintenanceCheck";
import styles from "./page.module.css";
import DateRangePickerModal from "@/components/DateRangePickerModal";

const SPECIAL_MASTER_BRANCH = "경영지원본부";

const teamLeaderMap: Record<string, string> = {
  장은혜: "장은혜",
  서인식: "장은혜",
  신푸른: "장은혜",
  강도연: "장은혜",
  강보람: "장은혜",
  권성범: "장은혜",
  김정원: "장은혜",
  김하준: "장은혜",
  오상훈: "장은혜",
  윤수경: "장은혜",
  이재준: "장은혜",
  임주영: "장은혜",
  조상현: "장은혜",
  조성혁: "장은혜",
  홍성찬: "장은혜",
  이하은: "장은혜",
  이영조: "이하은",
  이준구: "이하은",
  배상욱: "이하은",
  박서연: "배상욱",
  장윤희: "배상욱",
  김채완: "장은혜",
  조민서: "김채완",
  김정현: "김채완",
};

const getTeamLeader = (manager: string) => {
  if (!manager) return "장은혜";
  return teamLeaderMap[manager.trim()] ?? "장은혜";
};

interface CRMDBData {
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
  subRegion: string;
  status: string;
  registrationDate: string;
  lastContactDate: string;
  paymentDate: string;
  classStartDate: string;
  studentId: string;
  practiceScheduledDate: string;
  paymentAmount: number;
  commission: number;
  // 학점은행제 계약고객용 필드들
  subjectTheoryCount: number;
  subjectFaceToFaceCount: number;
  subjectPracticeCount: number;
  inflowPath: string;
  // 환불 상태
  refund_status?: string;
  // 특이사항 (셀렉트박스)
  specialNote?: string;
  // 기재사항 (기존 특이사항)
  notes?: string;
}

export default function CRMDBPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const { MaintenanceGuard } = useMaintenanceCheck();
  const [filters, setFilters] = useState({
    managers: [] as string[], // 다중 담당자 선택
  });
  const [itemsPerPage, setItemsPerPage] = useState(10); // 페이지당 항목 수
  const [currentPage, setCurrentPage] = useState(1); // 현재 페이지
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [selectAll, setSelectAll] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [isBulkUploadOpen, setIsBulkUploadOpen] = useState(false);
  const [isIndividualRegisterOpen, setIsIndividualRegisterOpen] =
    useState(false);
  const [isPreviousMonthEnabled, setIsPreviousMonthEnabled] = useState(false);
  const [selectedNotesItem, setSelectedNotesItem] = useState<CRMDBData | null>(
    null
  );
  const [isNotesModalOpen, setIsNotesModalOpen] = useState(false);
  const [selectedSpecialNoteItem, setSelectedSpecialNoteItem] =
    useState<CRMDBData | null>(null);
  const [isSpecialNoteModalOpen, setIsSpecialNoteModalOpen] = useState(false);
  const [isBulkSpecialNoteModalOpen, setIsBulkSpecialNoteModalOpen] =
    useState(false);
  const [bulkSpecialNoteValue, setBulkSpecialNoteValue] = useState<string>("-");
  const [userPermission, setUserPermission] = useState<string | null>(null);
  const [
    isRegistrationDateRangeModalOpen,
    setIsRegistrationDateRangeModalOpen,
  ] = useState(false);
  const [registrationDateRange, setRegistrationDateRange] = useState<{
    start: string;
    end: string;
  } | null>(null);
  const [isPaymentDateRangeModalOpen, setIsPaymentDateRangeModalOpen] =
    useState(false);
  const [paymentDateRange, setPaymentDateRange] = useState<{
    start: string;
    end: string;
  } | null>(null);
  const [isManagerDropdownOpen, setIsManagerDropdownOpen] = useState(false);

  // 등록 모달 상태
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [registerRows, setRegisterRows] = useState<Array<Partial<CRMDBData>>>(
    () => {
      // 초기에 빈 행 10개 생성
      return Array(10)
        .fill(null)
        .map(() => ({
          team: user?.team || "",
          manager: user?.name || "",
          courseType: "",
          course: "",
          institution: "",
          classStartDate: "",
          studentId: "",
          customerName: "",
          contact: "",
          education: "",
          region: "",
          subRegion: "",
          practiceScheduledDate: "",
          paymentDate: "",
          paymentAmount: 0,
          subjectTheoryCount: 0,
          subjectFaceToFaceCount: 0,
          subjectPracticeCount: 0,
          specialNote: "-",
          notes: "",
        }));
    }
  );

  const [formData, setFormData] = useState({
    customerType: "계약고객", // CRM에서는 계약고객만 등록
    courseType: "",
    course: "",
    institution: "",
    customerName: "",
    contact: "",
    education: "고등학교 졸업",
    region: "서울",
    subRegion: "도봉구",
    paymentDate: "",
    classStartDate: "", // 개강반 날짜
    studentId: "", // 학생아이디
    paymentAmount: "",
    // 학점은행제 계약고객용 필드들
    subjectTheoryCount: 0,
    subjectFaceToFaceCount: 0,
    subjectPracticeCount: 0,
    inflowPath: "기타",
    specialNote: "-", // 특이사항
    notes: "", // 기타사항/특이사항
  });

  const [crmData, setCrmData] = useState<CRMDBData[]>([]);
  const [allCrmData, setAllCrmData] = useState<CRMDBData[]>([]);
  const [calculatedCommission, setCalculatedCommission] = useState<
    number | null
  >(null);
  const [commissionMessage, setCommissionMessage] = useState<string>("");

  // 자동완성을 위한 상태 변수들
  const [institutionSearchTerm, setInstitutionSearchTerm] = useState("");
  const [courseTypeSearchTerm, setCourseTypeSearchTerm] = useState("");
  const [courseSearchTerm, setCourseSearchTerm] = useState("");
  const [regionSearchTerm, setRegionSearchTerm] = useState("");
  const [subRegionSearchTerm, setSubRegionSearchTerm] = useState("");
  const [showInstitutionDropdown, setShowInstitutionDropdown] = useState(false);
  const [showCourseTypeDropdown, setShowCourseTypeDropdown] = useState(false);
  const [showCourseDropdown, setShowCourseDropdown] = useState(false);
  const [showRegionDropdown, setShowRegionDropdown] = useState(false);
  const [showSubRegionDropdown, setShowSubRegionDropdown] = useState(false);
  const [institutionSelectedIndex, setInstitutionSelectedIndex] = useState(-1);
  const [courseTypeSelectedIndex, setCourseTypeSelectedIndex] = useState(-1);
  const [courseSelectedIndex, setCourseSelectedIndex] = useState(-1);
  const [regionSelectedIndex, setRegionSelectedIndex] = useState(-1);
  const [subRegionSelectedIndex, setSubRegionSelectedIndex] = useState(-1);

  // 매출등록 폼 스크롤 인디케이터 상태
  const [showFormScrollIndicator, setShowFormScrollIndicator] = useState(false);

  // 매출등록 폼 스크롤 체크 함수
  const checkFormScroll = () => {
    const formContainer = document.querySelector(".form-container");
    if (formContainer) {
      const hasScroll = formContainer.scrollHeight > formContainer.clientHeight;
      setShowFormScrollIndicator(
        hasScroll &&
          formContainer.scrollTop <
            formContainer.scrollHeight - formContainer.clientHeight - 50
      );
    }
  };

  // 매출등록 폼 스크롤 체크
  useEffect(() => {
    checkFormScroll();
    const interval = setInterval(checkFormScroll, 500);

    const formContainer = document.querySelector(".form-container");
    if (formContainer) {
      formContainer.addEventListener("scroll", checkFormScroll);
    }

    return () => {
      clearInterval(interval);
      if (formContainer) {
        formContainer.removeEventListener("scroll", checkFormScroll);
      }
    };
  }, []);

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

  // 폼 초기화 함수
  const resetForm = () => {
    setFormData({
      customerType: "계약고객",
      courseType: "",
      course: "",
      institution: "",
      customerName: "",
      contact: "",
      education: "고등학교 졸업",
      region: "서울",
      subRegion: "도봉구",
      paymentDate: "",
      classStartDate: "",
      studentId: "",
      paymentAmount: "",
      subjectTheoryCount: 0,
      subjectFaceToFaceCount: 0,
      subjectPracticeCount: 0,
      inflowPath: "기타",
      specialNote: "-",
      notes: "",
    });
    setCalculatedCommission(null);
    setInstitutionSearchTerm("");
    setCourseTypeSearchTerm("");
    setCourseSearchTerm("");
    setRegionSearchTerm("");
    setSubRegionSearchTerm("");
  };

  // 필터링된 데이터 계산
  const filteredData = crmData
    .filter((item) => {
      // 검색 필터링
      const normalizeContact = (contact: string) =>
        (contact || "").replace(/[-\s]/g, "");
      const normalizeSearchTerm = searchTerm.replace(/[-\s]/g, "");

      const searchMatch =
        searchTerm === "" ||
        (item.customerName || "")
          .toLowerCase()
          .includes(searchTerm.toLowerCase()) ||
        normalizeContact(item.contact || "").includes(normalizeSearchTerm) ||
        (item.institution || "")
          .replace(/\s+/g, "")
          .toLowerCase()
          .includes(searchTerm.toLowerCase()) ||
        (item.manager || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        getTeamLeader(item.manager || "")
          .toLowerCase()
          .includes(searchTerm.toLowerCase());

      // 날짜 필터링 - 등록일자 기준으로 변경
      let registrationDate;
      try {
        registrationDate = new Date(item.registrationDate);
        // 유효한 날짜인지 확인
        if (isNaN(registrationDate.getTime())) {
          // 유효하지 않은 날짜인 경우 현재 날짜로 설정
          registrationDate = new Date();
        }
      } catch (error) {
        // 날짜 파싱 오류 시 현재 날짜로 설정
        registrationDate = new Date();
      }

      const itemYear = registrationDate.getFullYear().toString();
      const itemMonth = registrationDate.getMonth() + 1;

      // 등록기간선택 필터링 (데이터 등록일 기준)
      let registrationDateRangeMatch = true;
      if (registrationDateRange) {
        const itemRegistrationDate = new Date(
          item.registrationDate || new Date()
        );
        const startDate = new Date(registrationDateRange.start);
        const endDate = new Date(registrationDateRange.end);
        // 시간을 00:00:00으로 설정하여 날짜만 비교
        startDate.setHours(0, 0, 0, 0);
        endDate.setHours(23, 59, 59, 999);
        itemRegistrationDate.setHours(0, 0, 0, 0);
        // 유효한 날짜인지 확인
        if (!isNaN(itemRegistrationDate.getTime())) {
          registrationDateRangeMatch =
            itemRegistrationDate >= startDate &&
            itemRegistrationDate <= endDate;
        } else {
          registrationDateRangeMatch = false;
        }
      }

      // 결제일자기준 등록기간선택 필터링
      let paymentDateRangeMatch = true;
      if (paymentDateRange) {
        const itemPaymentDate = new Date(item.paymentDate || new Date());
        const startDate = new Date(paymentDateRange.start);
        const endDate = new Date(paymentDateRange.end);
        // 시간을 00:00:00으로 설정하여 날짜만 비교
        startDate.setHours(0, 0, 0, 0);
        endDate.setHours(23, 59, 59, 999);
        itemPaymentDate.setHours(0, 0, 0, 0);
        // 유효한 날짜인지 확인
        if (!isNaN(itemPaymentDate.getTime())) {
          paymentDateRangeMatch =
            itemPaymentDate >= startDate && itemPaymentDate <= endDate;
        } else {
          paymentDateRangeMatch = false;
        }
      }

      // 담당자 필터링
      let managerMatch = true;
      if (filters.managers.length > 0) {
        managerMatch = filters.managers.includes(item.manager);
      }

      return (
        searchMatch &&
        registrationDateRangeMatch &&
        paymentDateRangeMatch &&
        managerMatch
      );
    })
    .sort((a, b) => {
      // 등록일자 기준 최신순 정렬 (내림차순)
      const regDateA = a.registrationDate
        ? new Date(a.registrationDate).getTime()
        : 0;
      const regDateB = b.registrationDate
        ? new Date(b.registrationDate).getTime()
        : 0;

      if (regDateA === 0 && regDateB === 0) {
        // 등록일자가 모두 없으면 id로 정렬
        return (b.id || "").localeCompare(a.id || "");
      }
      if (regDateA === 0) return 1; // 등록일자가 없는 항목은 뒤로
      if (regDateB === 0) return -1; // 등록일자가 없는 항목은 뒤로

      if (regDateB !== regDateA) {
        return regDateB - regDateA; // 최신순 (내림차순)
      }
      // 등록일자가 같으면 id로 정렬
      return (b.id || "").localeCompare(a.id || "");
    });

  // 총 수당과 매출 계산 (useMemo 사용)
  const summaryData = useMemo(() => {
    const totalCommission = filteredData.reduce(
      (sum, item) => sum + (item.commission || 0),
      0
    );
    const totalSales = filteredData.reduce(
      (sum, item) => sum + (item.paymentAmount || 0),
      0
    );
    const totalCount = filteredData.length;

    return {
      totalCommission,
      totalSales,
      totalCount,
    };
  }, [filteredData]);

  // 페이지네이션된 데이터 계산
  const totalPages = Math.ceil(filteredData.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const displayData = filteredData.slice(startIndex, endIndex);

  // 페이지 크기 변경 시 첫 페이지로 이동
  useEffect(() => {
    setCurrentPage(1);
  }, [itemsPerPage]);

  // 페이지 변경 시 첫 페이지로 이동
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, filters.managers, registrationDateRange, paymentDateRange]);

  // 개별 선택 기능
  const handleItemSelect = (itemId: string, checked: boolean) => {
    if (checked) {
      setSelectedItems([...selectedItems, itemId]);
    } else {
      setSelectedItems(selectedItems.filter((id) => id !== itemId));
      setSelectAll(false);
    }
  };

  // 필터 변경 시 선택 초기화
  useEffect(() => {
    setSelectedItems([]);
    setSelectAll(false);
  }, [searchTerm, filters.managers, registrationDateRange, paymentDateRange]);

  // 데이터베이스에서 CRM 데이터 가져오기
  const fetchCRMData = useCallback(async () => {
    if (!user?.name) return;

    try {
      // 모든 데이터 조회 (필터링은 프론트엔드에서 처리)
      // Supabase는 기본적으로 1000개로 제한되므로 반복 쿼리로 모든 데이터 가져오기
      // PostgREST의 max-rows 설정에 따라 한 번에 가져올 수 있는 최대 개수가 결정됩니다
      // 기본값은 1000개이지만, Supabase 프로젝트 설정에서 변경 가능합니다
      let allData: any[] = [];
      let from = 0;
      const batchSize = 1000; // Supabase 기본 제한값
      let hasMore = true;
      let batchCount = 0;

      logger.log("데이터 로딩 시작...");

      while (hasMore) {
        batchCount++;
        const { data, error } = await supabase
          .from("student_management") // 학생관리 전용 테이블 사용
          .select("*")
          .eq("customer_type", "계약고객") // 계약고객만 표시
          .order("created_at", { ascending: false })
          .range(from, from + batchSize - 1);

        if (error) {
          logger.error("CRM 데이터 가져오기 오류:", error);
          break;
        }

        if (data && data.length > 0) {
          allData = [...allData, ...data];
          from += batchSize;
          hasMore = data.length === batchSize; // 정확히 batchSize만큼 가져왔다면 더 있을 수 있음

          // 진행 상황 로그 (매 5배치마다)
          if (batchCount % 5 === 0 || !hasMore) {
            logger.log(
              `데이터 로딩 중... ${allData.length}건 로드됨 (${batchCount}번째 배치)`
            );
          }
        } else {
          hasMore = false;
        }
      }

      logger.log(
        `데이터베이스에서 가져온 총 데이터 개수: ${allData.length}건 (${batchCount}번의 배치 쿼리)`
      );

      // 모든 배치 데이터를 합친 후 결제일자 기준 최신순으로 정렬
      // 동시 입력이 많을 경우를 대비해 id도 추가 정렬 기준으로 사용
      allData.sort((a, b) => {
        // 결제일자가 있으면 결제일자 기준으로 정렬
        const dateA = a.payment_date ? new Date(a.payment_date).getTime() : 0;
        const dateB = b.payment_date ? new Date(b.payment_date).getTime() : 0;
        // 결제일자가 모두 있으면 결제일자 기준 정렬
        if (dateA > 0 && dateB > 0) {
          if (dateB !== dateA) {
            return dateB - dateA; // 최신순 (내림차순)
          }
          // 결제일자가 같으면 id로 정렬
          return (b.id || "").localeCompare(a.id || "");
        }
        // 결제일자가 없는 경우는 created_at 기준으로 정렬
        const createdA = a.created_at ? new Date(a.created_at).getTime() : 0;
        const createdB = b.created_at ? new Date(b.created_at).getTime() : 0;
        if (createdB !== createdA) {
          return createdB - createdA;
        }
        return (b.id || "").localeCompare(a.id || "");
      });

      // 데이터베이스 형식을 프론트엔드 형식으로 변환
      const convertedData: CRMDBData[] =
        allData.map((item) => ({
          id: item.id,
          branch: item.branch,
          team: item.team,
          manager: item.manager,
          customerType: item.customer_type || "계약고객",
          courseType: item.course_type,
          course: item.detail_course || "",
          institution: item.institution,
          customerName: item.customer_name,
          contact: item.contact,
          education: item.education,
          region: item.region,
          subRegion: item.sub_region || "",
          status: item.status,
          registrationDate: item.created_at?.split("T")[0] || "",
          lastContactDate: item.updated_at?.split("T")[0] || "",
          paymentDate: item.payment_date || "",
          classStartDate: item.class_start_date || "",
          studentId: item.student_id || "",
          practiceScheduledDate: item.practice_scheduled_date || "",
          paymentAmount: item.payment_amount || 0,
          commission: item.commission || 0,
          // 학점은행제 계약고객용 필드들
          subjectTheoryCount: item.subject_theory_count || 0,
          subjectFaceToFaceCount: item.subject_face_to_face_count || 0,
          subjectPracticeCount: item.subject_practice_count || 0,
          inflowPath: item.inflow_path || "기타",
          // 환불 상태
          refund_status: item.refund_status || "none",
          // 특이사항 (셀렉트박스)
          specialNote: item.special_note || "-",
          // 기재사항 (기존 특이사항)
          notes: item.notes || "",
        })) || [];

      setAllCrmData(convertedData);

      // 권한 확인 후 데이터 필터링
      // 한평생교육지점 사용자는 모든 학생 데이터 표시 (읽기 전용)
      if (user.branch === "한평생교육지점") {
        setCrmData(convertedData);
        logger.log("한평생교육지점 권한 - 전체 데이터 표시 (읽기 전용)");
      } else if (user.is_super_admin || user.name === "유현모") {
        // master_admin과 유현모는 전체 데이터 표시
        setCrmData(convertedData);
        logger.log("관리자 권한 - 전체 데이터 표시");
      } else {
        // 모든 사용자(팀장 포함): 담당자(manager)가 본인인 데이터만 표시
        const userName = user.name?.trim();
        if (!userName) {
          logger.error("사용자 이름이 없습니다.");
          setCrmData([]);
          return;
        }

        const myData = convertedData.filter((item) => {
          const itemManager = item.manager?.trim();
          const isMatch = itemManager === userName;
          return isMatch;
        });

        setCrmData(myData);
        logger.log("학생관리 필터링 결과:", {
          userName: userName,
          totalData: convertedData.length,
          filteredData: myData.length,
          allManagers: [
            ...new Set(
              convertedData.map((item) => item.manager?.trim()).filter(Boolean)
            ),
          ],
          myDataManagers: [
            ...new Set(
              myData.map((item) => item.manager?.trim()).filter(Boolean)
            ),
          ],
        });
      }
    } catch (error) {
      logger.error("CRM 데이터 가져오기 오류:", error);
    }
  }, [user]);

  // 사용자 권한 확인
  useEffect(() => {
    const checkUserPermission = async () => {
      if (!user?.id) return;

      try {
        const { data, error } = await supabase
          .from("user_permissions")
          .select("permission_type")
          .eq("user_id", user.id)
          .single();

        // 406 (Not Acceptable) 또는 PGRST116 (not found) 오류는 무시
        if (error) {
          const status = (error as any)?.status;
          if (error.code !== "PGRST116" && status !== 406) {
            logger.error("권한 확인 오류:", error);
            return;
          }
        }

        setUserPermission(data?.permission_type || null);
      } catch (error) {
        logger.error("권한 확인 오류:", error);
      }
    };

    checkUserPermission();
  }, [user?.id]);

  // 현재 년월이 지나간 데이터인지 확인 (등록일 기준)
  const isPastMonth = (item: CRMDBData) => {
    const currentDate = new Date();
    const currentYear = currentDate.getFullYear();
    const currentMonth = currentDate.getMonth() + 1;

    const itemDate = new Date(item.registrationDate);
    const itemYear = itemDate.getFullYear();
    const itemMonth = itemDate.getMonth() + 1;

    if (itemYear < currentYear) return true;
    if (itemYear > currentYear) return false;

    return itemMonth < currentMonth;
  };

  // 권한별 수정/삭제 가능 여부 체크 함수
  const canEditOrDelete = (item: CRMDBData) => {
    if (!user) return false;

    // 한평생교육지점 사용자는 읽기 전용 (수정/삭제 불가)
    if (user.branch === "한평생교육지점") {
      return false;
    }

    // 마스터 어드민 - 모든 데이터 수정/삭제 가능 (과거 데이터 포함)
    if (userPermission === "master_admin") {
      return true;
    }

    // 본부장 - 현재 년월 데이터만 수정/삭제 가능
    if (userPermission === "branch_manager") {
      if (isPastMonth(item)) {
        return false;
      }
      return true;
    }

    // 팀장, 사원 - 현재 년월 데이터만 개인 데이터 수정/삭제 가능
    if (
      userPermission === "team_leader" ||
      userPermission === "employee" ||
      userPermission === "freelancer"
    ) {
      // 현재 년월이 지나간 데이터는 수정/삭제 불가
      if (isPastMonth(item)) {
        return false;
      }
      return item.manager === user.name;
    }

    // 기본적으로 현재 년월 데이터만 자신의 것 수정/삭제 가능
    if (isPastMonth(item)) {
      return false;
    }
    return item.manager === user.name;
  };

  // 선택된 항목들 중 수정/삭제 가능한 항목들 필터링
  const getEditableItems = () => {
    return selectedItems.filter((itemId) => {
      const item = crmData.find((data) => data.id === itemId);
      return item ? canEditOrDelete(item) : false;
    });
  };

  // 커스텀 다중 선택 컴포넌트
  const MultiSelectDropdown = ({
    label,
    options,
    selectedValues,
    onSelectionChange,
    isOpen,
    onToggle,
    placeholder = "선택하세요",
  }: {
    label: string;
    options: { value: string; label: string }[];
    selectedValues: string[];
    onSelectionChange: (values: string[]) => void;
    isOpen: boolean;
    onToggle: () => void;
    placeholder?: string;
  }) => {
    const buttonRef = useRef<HTMLDivElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const dropdownScrollRef = useRef<HTMLDivElement>(null);
    const dropdownScrollPositionRef = useRef<number>(0);

    const handleOptionClick = (value: string, e?: React.MouseEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }

      // 옵션 선택 처리
      if (selectedValues.includes(value)) {
        onSelectionChange(selectedValues.filter((v) => v !== value));
      } else {
        onSelectionChange([...selectedValues, value]);
      }
    };

    const handleSelectAll = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (selectedValues.length === options.length) {
        // 모두 선택되어 있으면 모두 해제
        onSelectionChange([]);
      } else {
        // 모두 선택
        onSelectionChange(options.map((opt) => opt.value));
      }
    };

    const handleToggle = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();
      onToggle();
    };

    return (
      <div className="flex items-center space-x-2">
        {label && (
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap">
            {label}:
          </label>
        )}
        <div className="relative" ref={containerRef}>
          <div
            ref={buttonRef}
            role="button"
            onClick={handleToggle}
            tabIndex={-1}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleToggle(e as any);
              }
            }}
            className="px-3 py-2 text-left bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-600 text-sm min-w-[120px] select-none"
            style={{
              userSelect: "none",
              WebkitUserSelect: "none",
              outline: "none",
            }}
          >
            <span className="block truncate">
              {selectedValues.length === 0
                ? placeholder
                : selectedValues.length === 1
                ? options.find((opt) => opt.value === selectedValues[0])?.label
                : `${selectedValues.length}개 선택됨`}
            </span>
            <span className="absolute inset-y-0 right-0 flex items-center pr-2 pointer-events-none">
              <svg
                className={`w-4 h-4 text-gray-400 transition-transform ${
                  isOpen ? "rotate-180" : ""
                }`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </span>
          </div>

          {isOpen && (
            <div
              ref={dropdownScrollRef}
              className="absolute z-50 w-full mt-1 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-60 overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.preventDefault()}
              tabIndex={-1}
            >
              {/* 모두 선택 버튼 */}
              <div className="sticky top-0 bg-white dark:bg-gray-700 dark:border-gray-600 z-50">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="w-full px-3 py-2 text-sm text-left dark:text-gray-700 hover:bg-gray-100 dark:hover:bg-gray-600 font-medium"
                >
                  모두 선택
                </button>
              </div>

              {options.map((option) => (
                <div
                  key={option.value}
                  className={`px-3 py-2 text-sm cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600 flex items-center ${
                    selectedValues.includes(option.value)
                      ? "bg-blue-50 dark:bg-blue-900 text-blue-700 dark:text-blue-300"
                      : "text-gray-900 dark:text-gray-200"
                  }`}
                  onClick={(e) => handleOptionClick(option.value, e)}
                >
                  <div className="flex items-center">
                    <div
                      className={`w-4 h-4 border rounded mr-2 flex items-center justify-center ${
                        selectedValues.includes(option.value)
                          ? "bg-blue-600 border-blue-600"
                          : "border-gray-300 dark:border-gray-500"
                      }`}
                    >
                      {selectedValues.includes(option.value) && (
                        <svg
                          className="w-3 h-3 text-white"
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path
                            fillRule="evenodd"
                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                            clipRule="evenodd"
                          />
                        </svg>
                      )}
                    </div>
                    <span>{option.label}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  // 등록/수정 처리
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.name) return;

    // 수정 모드인 경우
    if (editingItem) {
      await handleUpdate(editingItem);
      return;
    }

    // 등록 모드인 경우
    try {
      const paymentAmountNum =
        parseInt(formData.paymentAmount.replace(/,/g, "")) || 0;

      // 과목 수 계산
      const totalSubjects = Math.min(
        formData.subjectTheoryCount +
          formData.subjectFaceToFaceCount +
          formData.subjectPracticeCount,
        8
      );

      // 데이터베이스에서 기관별 금액 규칙 검증
      const validation = await validatePaymentAmount(
        formData.institution,
        paymentAmountNum,
        totalSubjects,
        formData.specialNote
      );

      if (!validation.isValid) {
        alert(validation.message);
        return;
      }

      const { data, error } = await supabase
        .from("student_management")
        .insert([
          {
            branch: user.branch || "",
            team: user.team || "",
            manager: user.name,
            customer_type: "계약고객",
            course_type: formData.courseType?.trim() || "학점은행제",
            detail_course: formData.course?.trim() || "미지정",
            institution: formData.institution?.trim() || "미지정",
            customer_name: formData.customerName?.trim() || "미지정",
            contact: formData.contact?.trim() || "",
            education: formData.education?.trim() || "미지정",
            region: formData.region?.trim() || "미지정",
            sub_region: formData.subRegion?.trim() || null,
            payment_date: formData.paymentDate || null,
            class_start_date: formData.classStartDate || null,
            student_id: formData.studentId?.trim() || null,
            payment_amount: paymentAmountNum,
            commission: calculatedCommission || 0,
            subject_theory_count: formData.subjectTheoryCount,
            subject_face_to_face_count: formData.subjectFaceToFaceCount,
            subject_practice_count: formData.subjectPracticeCount,
            inflow_path: formData.inflowPath?.trim() || "기타",
            notes: formData.notes?.trim() || null,
          },
        ])
        .select();

      if (error) {
        logger.error("등록 오류:", error);
        logger.error("오류 상세:", JSON.stringify(error, null, 2));
        alert(`등록 중 오류가 발생했습니다: ${error.message}`);
        return;
      }

      // 활동 로그 기록
      if (data && data.length > 0 && user) {
        const customerId = data[0].id;
        try {
          await logCustomerCreate(
            customerId,
            data[0],
            user.id,
            user.name,
            user.branch || undefined,
            user.team || undefined
          );
        } catch (logError) {
          logger.error("활동 로그 기록 오류:", logError);
          // 로그 기록 실패해도 등록은 성공으로 처리
        }
      }

      alert("고객이 성공적으로 등록되었습니다.");

      // 폼 초기화
      resetForm();

      // 데이터 새로고침
      fetchCRMData();
    } catch (error) {
      logger.error("등록 오류:", error);
      alert("등록 중 오류가 발생했습니다.");
    }
  };

  // 수정 처리
  const handleUpdate = async (itemId: string) => {
    if (!user?.name) return;

    try {
      const paymentAmountNum =
        parseInt(formData.paymentAmount.replace(/,/g, "")) || 0;

      const totalSubjects = Math.min(
        formData.subjectTheoryCount +
          formData.subjectFaceToFaceCount +
          formData.subjectPracticeCount,
        8
      );

      const validation = await validatePaymentAmount(
        formData.institution,
        paymentAmountNum,
        totalSubjects
      );

      if (!validation.isValid) {
        alert(validation.message);
        return;
      }

      // student_management 테이블 업데이트
      const { error } = await supabase
        .from("student_management")
        .update({
          course_type: formData.courseType?.trim() || "학점은행제",
          detail_course: formData.course?.trim() || "미지정",
          institution: formData.institution?.trim() || "미지정",
          customer_name: formData.customerName?.trim() || "미지정",
          contact: formData.contact?.trim() || "",
          education: formData.education?.trim() || "미지정",
          region: formData.region?.trim() || "미지정",
          sub_region: formData.subRegion?.trim() || null,
          payment_date: formData.paymentDate || null,
          class_start_date: formData.classStartDate || null,
          student_id: formData.studentId?.trim() || null,
          payment_amount: paymentAmountNum,
          commission: calculatedCommission || 0,
          subject_theory_count: formData.subjectTheoryCount,
          subject_face_to_face_count: formData.subjectFaceToFaceCount,
          subject_practice_count: formData.subjectPracticeCount,
          inflow_path: formData.inflowPath?.trim() || "기타",
          notes: formData.notes?.trim() || null,
        })
        .eq("id", itemId);

      if (error) {
        logger.error("수정 오류:", error);
        alert("수정 중 오류가 발생했습니다.");
        return;
      }

      alert("고객 정보가 성공적으로 수정되었습니다.");

      // 폼 초기화
      resetForm();

      fetchCRMData();
      setEditingItem(null);
    } catch (error) {
      logger.error("수정 오류:", error);
      alert("수정 중 오류가 발생했습니다.");
    }
  };

  // 개별 삭제 처리
  const handleDelete = async (itemId: string) => {
    if (!user?.name) return;

    const item = crmData.find((data) => data.id === itemId);
    if (!item) return;

    if (!canEditOrDelete(item)) {
      alert("삭제 권한이 없습니다. 현재 년월의 본인 데이터만 삭제 가능합니다.");
      return;
    }

    if (
      !confirm(
        `${item.customerName}님의 데이터를 삭제하시겠습니까?\n\n이 작업은 되돌릴 수 없습니다.`
      )
    ) {
      return;
    }

    try {
      const { error } = await supabase
        .from("student_management")
        .delete()
        .eq("id", itemId);

      if (error) {
        logger.error("삭제 오류:", error);
        alert("삭제 중 오류가 발생했습니다.");
        return;
      }

      alert("데이터가 성공적으로 삭제되었습니다.");
      fetchCRMData();
      setSelectedItems([]);
      setSelectAll(false);
    } catch (error) {
      logger.error("삭제 오류:", error);
      alert("삭제 중 오류가 발생했습니다.");
    }
  };

  // 삭제 처리 (배치 처리로 대량 삭제 지원)
  const handleDeleteSelected = async () => {
    if (!user?.name || selectedItems.length === 0) return;

    // 권한 체크 - 수정 가능한 항목만 삭제
    const editableItems = getEditableItems();
    if (editableItems.length === 0) {
      alert(
        "삭제 권한이 없는 항목이 포함되어 있습니다. 현재 년월의 본인 데이터만 삭제 가능합니다."
      );
      return;
    }

    // 실제 삭제할 항목이 선택된 항목과 다를 경우 경고
    if (editableItems.length !== selectedItems.length) {
      if (
        !confirm(
          `선택된 ${selectedItems.length}건 중 ${editableItems.length}건만 삭제 가능합니다.\n권한이 없는 항목은 제외됩니다. 계속하시겠습니까?`
        )
      ) {
        return;
      }
    }

    // 삭제할 개수가 많을 경우 경고
    if (editableItems.length > 50) {
      const confirmDelete = confirm(
        `${editableItems.length}건의 데이터를 삭제하시겠습니까?\n\n⚠️ 대량 삭제는 시간이 걸릴 수 있습니다.\n이 작업은 되돌릴 수 없습니다.`
      );
      if (!confirmDelete) return;
    }

    try {
      // 배치 크기 (한 번에 100개씩 삭제)
      const batchSize = 100;
      const batches: string[][] = [];

      // itemIds를 배치로 나누기 (권한이 있는 항목만)
      for (let i = 0; i < editableItems.length; i += batchSize) {
        batches.push(editableItems.slice(i, i + batchSize));
      }

      // 각 배치를 순차적으로 삭제
      let totalDeleted = 0;
      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];

        // 진행 상황 표시 (대량 삭제 시)
        if (editableItems.length > 100 && i > 0) {
          logger.log(`삭제 진행 중: ${totalDeleted}/${editableItems.length}`);
        }

        const { error } = await supabase
          .from("student_management")
          .delete()
          .in("id", batch);

        if (error) {
          logger.error("삭제 오류:", error);
          alert(
            `${totalDeleted}건 삭제 후 오류가 발생했습니다.\n\n오류: ${error.message}\n\n삭제된 데이터는 복구되지 않습니다.`
          );
          setSelectedItems([]);
          setSelectAll(false);
          fetchCRMData();
          return;
        }

        totalDeleted += batch.length;
      }

      alert(`✅ ${totalDeleted}건의 고객 정보가 성공적으로 삭제되었습니다.`);
      setSelectedItems([]);
      setSelectAll(false);
      fetchCRMData();
    } catch (error) {
      logger.error("삭제 오류:", error);
      alert("삭제 중 오류가 발생했습니다.\n\n" + (error as Error).message);
    }
  };

  // 수정 모드 처리
  const handleEdit = (itemId: string) => {
    const item = crmData.find((data) => data.id === itemId);
    if (!item) return;

    setFormData({
      customerType: item.customerType,
      courseType: item.courseType,
      course: item.course,
      institution: item.institution,
      customerName: item.customerName,
      contact: item.contact,
      education: item.education,
      region: item.region,
      subRegion: item.subRegion,
      paymentDate: item.paymentDate,
      classStartDate: item.classStartDate || "",
      studentId: item.studentId || "",
      paymentAmount: item.paymentAmount.toString(),
      subjectTheoryCount: item.subjectTheoryCount,
      subjectFaceToFaceCount: item.subjectFaceToFaceCount,
      subjectPracticeCount: item.subjectPracticeCount,
      inflowPath: item.inflowPath,
      specialNote: item.specialNote || "-",
      notes: item.notes || "",
    });

    // 자동완성 검색어 설정
    setInstitutionSearchTerm(item.institution);
    setCourseTypeSearchTerm(item.courseType);
    setCourseSearchTerm(item.course);
    setRegionSearchTerm(item.region);
    setSubRegionSearchTerm(item.subRegion);

    setEditingItem(itemId);
  };

  // 수당 계산
  useEffect(() => {
    const calculateCommissionAmount = async () => {
      if (!formData.institution || !user?.id) {
        setCalculatedCommission(null);
        return;
      }

      try {
        const paymentAmountNum = formData.paymentAmount
          ? parseInt(formData.paymentAmount.replace(/,/g, "")) || 0
          : 0;

        // 과목 수 계산 (최대 8개)
        const totalSubjects = Math.min(
          formData.subjectTheoryCount +
            formData.subjectFaceToFaceCount +
            formData.subjectPracticeCount,
          8
        );

        // 데이터베이스에서 수수료 계산 및 검증
        const commissionResult = await calculateCommission(
          formData.institution,
          paymentAmountNum,
          totalSubjects,
          formData.specialNote
        );

        if (commissionResult.commission !== null) {
          setCalculatedCommission(commissionResult.commission);
          setCommissionMessage("");
        } else {
          setCalculatedCommission(null);
          setCommissionMessage(
            commissionResult.message || "수수료 계산에 실패했습니다."
          );
        }
      } catch (error) {
        logger.error("수당 계산 오류:", error);
        setCalculatedCommission(0);
      }
    };

    calculateCommissionAmount();
  }, [
    formData.institution,
    formData.paymentAmount,
    formData.subjectTheoryCount,
    formData.subjectFaceToFaceCount,
    formData.subjectPracticeCount,
    user?.id,
  ]);

  // 컴포넌트 마운트 시 데이터 가져오기
  useEffect(() => {
    if (user?.name) {
      fetchCRMData();
    }
  }, [fetchCRMData]);

  // 전월처리 설정 확인
  const [activeMonth, setActiveMonth] = useState<number | null>(null);
  const [activeYear, setActiveYear] = useState<number | null>(null);
  useEffect(() => {
    const checkPreviousMonthSetting = async () => {
      try {
        const result = await getPreviousMonthSetting();
        if (result.success && result.data && result.data.is_active) {
          setIsPreviousMonthEnabled(true);
          setActiveMonth(result.data.target_month);
          setActiveYear(result.data.target_year);
        } else {
          setIsPreviousMonthEnabled(false);
          setActiveMonth(null);
          setActiveYear(null);
        }
      } catch (error) {
        logger.error("전월처리 설정 확인 오류:", error);
        setIsPreviousMonthEnabled(false);
        setActiveMonth(null);
        setActiveYear(null);
      }
    };

    checkPreviousMonthSetting();
    // 주기적으로 설정 확인 (30초마다)
    const interval = setInterval(checkPreviousMonthSetting, 30000);
    return () => clearInterval(interval);
  }, []);

  // 기관 목록 로드
  useEffect(() => {
    loadInstitutions();
  }, []);

  // 인증 상태 확인 및 리다이렉트
  useEffect(() => {
    // isLoading이 false가 될 때까지 기다림
    if (isLoading) {
      return;
    }

    if (!user) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  // 모든 기관 목록 (어드민에서 동적으로 가져옴)
  const [institutionList, setInstitutionList] = useState<string[]>([]);

  const loadInstitutions = async () => {
    try {
      const institutions = await getAllInstitutions();
      setInstitutionList(institutions);
    } catch (error) {
      logger.error("기관 목록 로드 오류:", error);
      // 오류 시 기본 목록 사용
      setInstitutionList([
        "서사평",
        "서사평대면",
        "올티칭",
        "해밀",
        "이젠에듀",
        "이젠대면",
        "올패스",
        "라인원격",
        "케이스터디",
        "케이스원격",
        "드림원격",
        "드림한국어",
        "드림미용",
        "에이스",
        "뉴엠경찰",
        "뉴엠소방",
        "뉴엠전기",
        "뉴엠한국어",
        "서사에",
        "아이티뱅크",
        "영산대",
        "이젠문헌정보",
      ]);
    }
  };

  // 모든 과정분류 목록
  const getAllCourseTypes = () => {
    return ["학점은행제", "민간자격증", "인터넷강의", "실습서비스"];
  };

  // 모든 지역 목록
  const getAllRegions = () => {
    return [
      "서울",
      "부산",
      "대구",
      "인천",
      "광주",
      "대전",
      "울산",
      "세종",
      "경기",
      "강원",
      "충북",
      "충남",
      "전북",
      "전남",
      "경북",
      "경남",
      "제주",
    ];
  };

  // 지역별 세부지역 목록
  const getSubRegionsByRegion = (region: string) => {
    switch (region) {
      case "서울":
        return [
          "강남구",
          "강동구",
          "강북구",
          "강서구",
          "관악구",
          "광진구",
          "구로구",
          "금천구",
          "노원구",
          "도봉구",
          "동대문구",
          "동작구",
          "마포구",
          "서대문구",
          "서초구",
          "성동구",
          "성북구",
          "송파구",
          "양천구",
          "영등포구",
          "용산구",
          "은평구",
          "종로구",
          "중구",
          "중랑구",
        ];
      case "부산":
        return [
          "중구",
          "서구",
          "동구",
          "영도구",
          "부산진구",
          "동래구",
          "남구",
          "북구",
          "해운대구",
          "사하구",
          "금정구",
          "강서구",
          "연제구",
          "수영구",
          "사상구",
          "기장군",
        ];
      case "대구":
        return [
          "중구",
          "동구",
          "서구",
          "남구",
          "북구",
          "수성구",
          "달서구",
          "달성군",
        ];
      case "인천":
        return [
          "중구",
          "동구",
          "미추홀구",
          "연수구",
          "남동구",
          "부평구",
          "계양구",
          "서구",
          "강화군",
          "옹진군",
        ];
      case "광주":
        return ["동구", "서구", "남구", "북구", "광산구"];
      case "대전":
        return ["동구", "중구", "서구", "유성구", "대덕구"];
      case "울산":
        return ["중구", "남구", "동구", "북구", "울주군"];
      case "세종":
        return ["조치원읍", "연서면", "장군면", "전의면", "세종시"];
      case "경기":
        return [
          "수원시",
          "고양시",
          "용인시",
          "성남시",
          "부천시",
          "화성시",
          "안산시",
          "남양주시",
          "안양시",
          "평택시",
          "시흥시",
          "파주시",
          "의정부시",
          "김포시",
          "광주시",
          "광명시",
          "군포시",
          "하남시",
          "오산시",
          "양주시",
          "이천시",
          "구리시",
          "안성시",
          "포천시",
          "의왕시",
          "양평군",
          "여주시",
          "동두천시",
          "가평군",
          "과천시",
          "연천군",
        ];
      case "강원":
        return [
          "춘천시",
          "원주시",
          "강릉시",
          "동해시",
          "태백시",
          "속초시",
          "삼척시",
          "홍천군",
          "횡성군",
          "영월군",
          "평창군",
          "정선군",
          "철원군",
          "화천군",
          "양구군",
          "인제군",
          "고성군",
          "양양군",
        ];
      case "충북":
        return [
          "청주시",
          "충주시",
          "제천시",
          "보은군",
          "옥천군",
          "영동군",
          "증평군",
          "진천군",
          "괴산군",
          "음성군",
          "단양군",
        ];
      case "충남":
        return [
          "천안시",
          "공주시",
          "보령시",
          "아산시",
          "서산시",
          "논산시",
          "계룡시",
          "당진시",
          "금산군",
          "부여군",
          "서천군",
          "청양군",
          "홍성군",
          "예산군",
          "태안군",
        ];
      case "전북":
        return [
          "전주시",
          "군산시",
          "익산시",
          "정읍시",
          "남원시",
          "김제시",
          "완주군",
          "진안군",
          "무주군",
          "장수군",
          "임실군",
          "순창군",
          "고창군",
          "부안군",
        ];
      case "전남":
        return [
          "목포시",
          "여수시",
          "순천시",
          "나주시",
          "광양시",
          "담양군",
          "곡성군",
          "구례군",
          "고흥군",
          "보성군",
          "화순군",
          "장흥군",
          "강진군",
          "해남군",
          "영암군",
          "무안군",
          "함평군",
          "영광군",
          "장성군",
          "완도군",
          "진도군",
          "신안군",
        ];
      case "경북":
        return [
          "포항시",
          "경주시",
          "김천시",
          "안동시",
          "구미시",
          "영주시",
          "영천시",
          "상주시",
          "문경시",
          "경산시",
          "군위군",
          "의성군",
          "청송군",
          "영양군",
          "영덕군",
          "청도군",
          "고령군",
          "성주군",
          "칠곡군",
          "예천군",
          "봉화군",
          "울진군",
          "울릉군",
        ];
      case "경남":
        return [
          "창원시",
          "진주시",
          "통영시",
          "사천시",
          "김해시",
          "밀양시",
          "거제시",
          "양산시",
          "의령군",
          "함안군",
          "창녕군",
          "고성군",
          "남해군",
          "하동군",
          "산청군",
          "함양군",
          "거창군",
          "합천군",
        ];
      case "제주":
        return ["제주시", "서귀포시"];
      default:
        return [];
    }
  };

  // 필터링된 지역 목록
  const getFilteredRegions = () => {
    const allRegions = getAllRegions();
    if (regionSearchTerm === "") return allRegions;
    return allRegions.filter((region) =>
      region.toLowerCase().includes(regionSearchTerm.toLowerCase())
    );
  };

  // 필터링된 세부지역 목록
  const getFilteredSubRegions = () => {
    const subRegions = getSubRegionsByRegion(formData.region);
    if (subRegionSearchTerm === "") return subRegions;
    return subRegions.filter((subRegion) =>
      subRegion.toLowerCase().includes(subRegionSearchTerm.toLowerCase())
    );
  };

  // 기관별 과목유형 목록 (기관을 먼저 선택하고 과목유형을 보여주는 방식)
  const getCourseTypesByInstitution = (institution: string) => {
    switch (institution) {
      case "서사평":
        return ["학점은행제"];
      case "서사평대면":
        return ["학점은행제"];
      case "올티칭":
        return ["학점은행제"];
      case "해밀":
        return ["학점은행제"];
      case "이젠에듀":
        return ["학점은행제"];
      case "이젠대면":
        return ["학점은행제"];
      case "올패스":
        return ["민간자격증"];
      case "라인원격":
        return ["인터넷강의"];
      case "케이스터디":
        return ["학점은행제"];
      case "드림원격":
        return ["인터넷강의"];
      case "드림한국어":
        return ["학점은행제"];
      case "드림미용":
        return ["실습서비스"];
      case "에이스":
        return ["민간자격증"];
      case "뉴엠경찰":
        return ["민간자격증"];
      case "뉴엠소방":
        return ["민간자격증"];
      case "뉴엠전기":
        return ["민간자격증"];
      case "뉴엠한국어":
        return ["학점은행제"];
      case "서사에":
        return ["학점은행제"];
      case "아이티뱅크":
        return ["인터넷강의"];
      case "영산대":
        return ["학점은행제"];
      case "이젠":
        return ["학점은행제"];
      case "이젠문헌정보":
        return ["학점은행제"];
      default:
        return getAllCourseTypes();
    }
  };

  // 과정분류별 기관 목록
  const getInstitutionsByCourseType = (courseType: string) => {
    // 학점은행제는 모든 기관 표시
    if (courseType === "학점은행제") {
      return institutionList;
    }
    // 나중에 다른 과정분류 추가 시 분류
    // 일단 다른 과정분류는 전체 기관 표시
    return institutionList;
  };

  // 과정분류별 과정 목록
  const getCoursesByCourseType = (
    courseType: string,
    institution?: string
  ): string[] => {
    // 특정 기관 선택 시 기관 이름을 세부과정으로 반환
    const specialInstitutions = [
      "뉴엠경찰",
      "뉴엠소방",
      "뉴엠 전기",
      "뉴엠전기",
      "뉴엠 한국어",
      "뉴엠한국어",
      "드림미용",
      "드림한국어",
    ];

    if (institution && specialInstitutions.includes(institution)) {
      return [institution];
    }

    switch (courseType) {
      case "학점은행제":
        return [
          "사회복지사2급",
          "보육교사2급",
          "평생교육사2급",
          "한국어교원2급",
          "정사서2급",
          "아동학",
          "아동가족",
        ];
      case "민간자격증":
        return [
          "경찰공무원",
          "소방설비기사",
          "전기기사",
          "사회복지사2급",
          "보육교사2급",
          "평생교육사2급",
          "한국어교원2급",
          "정사서2급",
        ];
      case "인터넷강의":
        return [
          "사회복지사2급",
          "보육교사2급",
          "평생교육사2급",
          "한국어교원2급",
          "정사서2급",
          "컴퓨터공학과",
          "정보통신공학과",
        ];
      case "실습서비스":
        return [
          "미용사자격증",
          "피부관리사",
          "네일아티스트",
          "헤어디자이너",
          "메이크업아티스트",
        ];
      default:
        return ["사회복지사2급"];
    }
  };

  // 자동완성 필터링 함수들
  const getFilteredInstitutions = () => {
    // 과정분류가 선택된 경우 해당 과정분류에 맞는 기관만 표시
    let availableInstitutions = institutionList;
    if (formData.courseType) {
      availableInstitutions = getInstitutionsByCourseType(formData.courseType);
    }

    // 제외할 기관 목록
    const excludedInstitutions = ["드림미용", "드림원격", "드림한국어"];
    availableInstitutions = availableInstitutions.filter(
      (institution) => !excludedInstitutions.includes(institution)
    );

    // 최상단에 표시할 기관 목록
    const priorityInstitutions = [
      "서사평",
      "올티칭",
      "이젠에듀",
      "해밀",
      "이젠문헌정보",
      "이젠대면",
    ];

    // 검색어가 있는 경우 필터링
    if (institutionSearchTerm) {
      availableInstitutions = availableInstitutions.filter((institution) =>
        institution.toLowerCase().includes(institutionSearchTerm.toLowerCase())
      );
    }

    // 최상단 기관과 나머지 기관 분리
    const priorityList = availableInstitutions.filter((inst) =>
      priorityInstitutions.includes(inst)
    );
    const otherList = availableInstitutions.filter(
      (inst) => !priorityInstitutions.includes(inst)
    );

    // 최상단 기관을 우선순위 순서로 정렬
    const sortedPriorityList = priorityInstitutions.filter((inst) =>
      priorityList.includes(inst)
    );

    // 최상단 기관 + 나머지 기관 순서로 반환
    return [...sortedPriorityList, ...otherList];
  };

  const getFilteredCourseTypes = () => {
    const allCourseTypes = getAllCourseTypes();
    if (!courseTypeSearchTerm) return allCourseTypes;
    return allCourseTypes.filter((courseType) =>
      courseType.toLowerCase().includes(courseTypeSearchTerm.toLowerCase())
    );
  };

  const getFilteredCourses = () => {
    const allCourses = getCoursesByCourseType(
      formData.courseType,
      formData.institution
    );
    if (!courseSearchTerm) return allCourses;
    return allCourses.filter((course) =>
      course.toLowerCase().includes(courseSearchTerm.toLowerCase())
    );
  };

  // 키보드 이벤트 핸들러들
  const handleInstitutionKeyDown = (e: React.KeyboardEvent) => {
    if (!showInstitutionDropdown) return;

    const filteredInstitutions = getFilteredInstitutions();

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setInstitutionSelectedIndex((prev) =>
          prev < filteredInstitutions.length - 1 ? prev + 1 : 0
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setInstitutionSelectedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredInstitutions.length - 1
        );
        break;
      case "Enter":
        e.preventDefault();
        if (
          institutionSelectedIndex >= 0 &&
          institutionSelectedIndex < filteredInstitutions.length
        ) {
          const selectedInstitution =
            filteredInstitutions[institutionSelectedIndex];

          // 특정 기관인 경우 세부과정도 자동으로 설정
          const specialInstitutions = [
            "뉴엠경찰",
            "뉴엠소방",
            "뉴엠 전기",
            "뉴엠전기",
            "뉴엠 한국어",
            "뉴엠한국어",
            "드림미용",
            "드림한국어",
          ];

          const shouldSetCourse =
            specialInstitutions.includes(selectedInstitution);

          setFormData({
            ...formData,
            institution: selectedInstitution,
            courseType: "",
            course: shouldSetCourse ? selectedInstitution : "",
          });
          setCourseTypeSearchTerm("");
          setCourseSearchTerm(shouldSetCourse ? selectedInstitution : "");
          setInstitutionSearchTerm(selectedInstitution);
          setShowInstitutionDropdown(false);
          setInstitutionSelectedIndex(-1);
        }
        break;
      case "Escape":
        setShowInstitutionDropdown(false);
        setInstitutionSelectedIndex(-1);
        break;
    }
  };

  const handleCourseTypeKeyDown = (e: React.KeyboardEvent) => {
    if (!showCourseTypeDropdown) return;

    const filteredCourseTypes = getFilteredCourseTypes();

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setCourseTypeSelectedIndex((prev) =>
          prev < filteredCourseTypes.length - 1 ? prev + 1 : 0
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setCourseTypeSelectedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredCourseTypes.length - 1
        );
        break;
      case "Enter":
        e.preventDefault();
        if (
          courseTypeSelectedIndex >= 0 &&
          courseTypeSelectedIndex < filteredCourseTypes.length
        ) {
          const selectedCourseType =
            filteredCourseTypes[courseTypeSelectedIndex];

          setFormData({
            ...formData,
            courseType: selectedCourseType,
            course: "",
          });
          setCourseSearchTerm("");
          setCourseTypeSearchTerm(selectedCourseType);
          setShowCourseTypeDropdown(false);
          setCourseTypeSelectedIndex(-1);
        }
        break;
      case "Escape":
        setShowCourseTypeDropdown(false);
        setCourseTypeSelectedIndex(-1);
        break;
    }
  };

  const handleCourseKeyDown = (e: React.KeyboardEvent) => {
    if (!showCourseDropdown) return;

    const filteredCourses = getFilteredCourses();

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setCourseSelectedIndex((prev) =>
          prev < filteredCourses.length - 1 ? prev + 1 : 0
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setCourseSelectedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredCourses.length - 1
        );
        break;
      case "Enter":
        e.preventDefault();
        if (
          courseSelectedIndex >= 0 &&
          courseSelectedIndex < filteredCourses.length
        ) {
          const selectedCourse = filteredCourses[courseSelectedIndex];

          setFormData({
            ...formData,
            course: selectedCourse,
          });
          setCourseSearchTerm(selectedCourse);
          setShowCourseDropdown(false);
          setCourseSelectedIndex(-1);
        }
        break;
      case "Escape":
        setShowCourseDropdown(false);
        setCourseSelectedIndex(-1);
        break;
    }
  };

  // 지역 자동완성 키보드 이벤트 핸들러
  const handleRegionKeyDown = (e: React.KeyboardEvent) => {
    const filteredRegions = getFilteredRegions();
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setRegionSelectedIndex((prev) =>
          prev < filteredRegions.length - 1 ? prev + 1 : 0
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setRegionSelectedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredRegions.length - 1
        );
        break;
      case "Enter":
        e.preventDefault();
        if (
          regionSelectedIndex >= 0 &&
          regionSelectedIndex < filteredRegions.length
        ) {
          const selectedRegion = filteredRegions[regionSelectedIndex];
          setFormData({
            ...formData,
            region: selectedRegion,
            subRegion: "", // 지역이 바뀌면 세부지역 초기화
          });
          setRegionSearchTerm(selectedRegion);
          setSubRegionSearchTerm("");
          setShowRegionDropdown(false);
          setRegionSelectedIndex(-1);
        }
        break;
      case "Escape":
        setShowRegionDropdown(false);
        setRegionSelectedIndex(-1);
        break;
    }
  };

  // 세부지역 자동완성 키보드 이벤트 핸들러
  const handleSubRegionKeyDown = (e: React.KeyboardEvent) => {
    const filteredSubRegions = getFilteredSubRegions();
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setSubRegionSelectedIndex((prev) =>
          prev < filteredSubRegions.length - 1 ? prev + 1 : 0
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setSubRegionSelectedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredSubRegions.length - 1
        );
        break;
      case "Enter":
        e.preventDefault();
        if (
          subRegionSelectedIndex >= 0 &&
          subRegionSelectedIndex < filteredSubRegions.length
        ) {
          const selectedSubRegion = filteredSubRegions[subRegionSelectedIndex];
          setFormData({
            ...formData,
            subRegion: selectedSubRegion,
          });
          setSubRegionSearchTerm(selectedSubRegion);
          setShowSubRegionDropdown(false);
          setSubRegionSelectedIndex(-1);
        }
        break;
      case "Escape":
        setShowSubRegionDropdown(false);
        setSubRegionSelectedIndex(-1);
        break;
    }
  };

  // 엑셀 다운로드 처리 - 필터링된 전체 데이터 다운로드
  const handleExcelDownload = () => {
    try {
      // 필터링된 전체 데이터를 엑셀 형식으로 변환 (화면 표시 순서와 동일)
      const excelData = filteredData.map((item) => ({
        등록일자: item.registrationDate
          ? item.registrationDate.split("T")[0]
          : "-",
        소속팀장: getTeamLeader(item.manager),
        담당자: item.manager,
        과정분류: item.courseType || "-",
        세부과정: item.course || "-",
        기관명: getInstitutionAbbreviation(item.institution),
        개강반: item.classStartDate || "-",
        학생아이디: item.studentId || "-",
        고객명: item.customerName,
        연락처: item.contact,
        최종학력: item.education || "-",
        지역: item.region || "-",
        세부지역: item.subRegion || "-",
        실습예정일: item.practiceScheduledDate || "-",
        결제일자: item.paymentDate || "-",
        결제금액: item.paymentAmount || 0,
        과목수: (() => {
          const totalSubjects =
            item.subjectTheoryCount +
            item.subjectFaceToFaceCount +
            item.subjectPracticeCount;
          return totalSubjects > 0 ? totalSubjects : 0;
        })(),
        특이사항: item.specialNote || "-",
        기재사항: item.notes || "-",
      }));

      // 워크시트 생성
      const ws = XLSX.utils.json_to_sheet(excelData);

      // 열 너비 자동 조정
      const colWidths = [
        { wch: 15 }, // 등록일자
        { wch: 12 }, // 소속팀장
        { wch: 10 }, // 담당자
        { wch: 12 }, // 과정분류
        { wch: 15 }, // 세부과정
        { wch: 15 }, // 기관명
        { wch: 12 }, // 개강반
        { wch: 20 }, // 학생아이디
        { wch: 12 }, // 고객명
        { wch: 15 }, // 연락처
        { wch: 12 }, // 최종학력
        { wch: 10 }, // 지역
        { wch: 12 }, // 세부지역
        { wch: 15 }, // 실습예정일
        { wch: 12 }, // 결제일자
        { wch: 12 }, // 결제금액
        { wch: 10 }, // 과목수
        { wch: 12 }, // 특이사항
        { wch: 20 }, // 기재사항
      ];
      ws["!cols"] = colWidths;

      // 워크북 생성
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "고객관리");

      // 파일명 생성 (현재 날짜 포함)
      const now = new Date();
      const dateString = now.toISOString().split("T")[0];
      const fileName = `고객관리_${dateString}.xlsx`;

      // 엑셀 파일 다운로드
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

  if (!user) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-600">로그인이 필요합니다.</p>
        </div>
      </div>
    );
  }

  return (
    <MaintenanceGuard>
      <ThemeWrapper>
        <div className="min-h-screen bg-white dark:bg-gray-900">
          <Header />

          <div className="w-full p-8">
            {/* 학생 등록 폼 제거됨 - 엑셀 스타일 편집으로 대체 */}
            {/* 헤더 */}
            <div className="mb-6">
              <div className="flex justify-between items-center mb-6">
                <div className="flex items-center gap-4">
                  <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                    학생관리
                  </h2>
                  {isPreviousMonthEnabled && activeMonth && (
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-blue-100 border border-blue-300 text-blue-800 rounded-lg">
                      <span className="text-sm font-medium">
                        전월처리 활성화 중{" "}
                        {activeYear ? `${activeYear}년 ` : ""}
                        {activeMonth}월
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex space-x-3"></div>
              </div>

              {/* 첫 번째 줄: 검색(왼쪽) + 액션 버튼들(오른쪽) */}
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center space-x-2">
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap">
                    검색:
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="고객명, 연락처, 기관명, 담당자로 검색..."
                      className="pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm focus:ring-0 focus:border-gray-300 dark:focus:ring-2 dark:focus:ring-blue-500 focus:border-transparent w-80 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-200"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />

                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <svg
                        className="h-4 w-4 text-gray-400"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                        />
                      </svg>
                    </div>
                  </div>
                </div>

                <div className="flex items-center space-x-3">
                  <button
                    onClick={() => {
                      setFilters({ managers: [] });
                      setSearchTerm("");
                      setRegistrationDateRange(null);
                      setPaymentDateRange(null);
                    }}
                    className="px-4 py-2 bg-gray-500 hover:bg-gray-600 text-white rounded-lg text-sm font-medium transition-colors"
                  >
                    초기화
                  </button>
                  <button
                    onClick={handleExcelDownload}
                    className="!bg-blue-600 dark:!bg-blue-700 text-white px-4 py-2 rounded-lg hover:!bg-blue-700 dark:hover:!bg-blue-800 transition-all font-semibold shadow-sm"
                  >
                    엑셀 다운로드
                  </button>
                </div>
              </div>

              {/* 두 번째 줄: 필터들 - 왼쪽 정렬 */}
              <div className="flex items-center mb-6">
                <div className="flex items-center space-x-4">
                  <button
                    onClick={() => setIsRegistrationDateRangeModalOpen(true)}
                    className="px-4 py-2 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors flex items-center gap-2"
                  >
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                      />
                    </svg>
                    {registrationDateRange
                      ? `${registrationDateRange.start.replace(
                          /-/g,
                          "."
                        )} ~ ${registrationDateRange.end.replace(/-/g, ".")}`
                      : "등록기간선택"}
                  </button>
                  <button
                    onClick={() => setIsPaymentDateRangeModalOpen(true)}
                    className="px-4 py-2 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors flex items-center gap-2"
                  >
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                      />
                    </svg>
                    {paymentDateRange
                      ? `${paymentDateRange.start.replace(
                          /-/g,
                          "."
                        )} ~ ${paymentDateRange.end.replace(/-/g, ".")}`
                      : "결제일자선택"}
                  </button>
                  <MultiSelectDropdown
                    label=""
                    options={(() => {
                      const managers = new Set<string>();
                      allCrmData.forEach((item) => {
                        if (item.manager && item.manager.trim()) {
                          managers.add(item.manager.trim());
                        }
                      });
                      return Array.from(managers)
                        .sort()
                        .map((name) => ({ value: name, label: name }));
                    })()}
                    selectedValues={filters.managers}
                    onSelectionChange={(managers) => {
                      setFilters((prev) => ({ ...prev, managers }));
                    }}
                    isOpen={isManagerDropdownOpen}
                    onToggle={() =>
                      setIsManagerDropdownOpen(!isManagerDropdownOpen)
                    }
                    placeholder="담당자 선택"
                  />
                </div>

                <div className="flex items-center space-x-6 px-6">
                  {selectedItems.length > 0 && (
                    <>
                      <button
                        onClick={() => {
                          const editableItems = getEditableItems();
                          if (editableItems.length === 0) {
                            alert(
                              "삭제 권한이 없는 항목이 포함되어 있습니다. 현재 년월의 본인 데이터만 삭제 가능합니다."
                            );
                            return;
                          }
                          handleDeleteSelected();
                        }}
                        className={`px-4 py-2 rounded-lg transition-all font-semibold shadow-sm ${
                          getEditableItems().length > 0
                            ? "bg-red-600 text-white hover:bg-red-700"
                            : "bg-gray-300 text-gray-500 cursor-not-allowed"
                        }`}
                        disabled={getEditableItems().length === 0}
                      >
                        삭제 ({getEditableItems().length})
                      </button>
                      <button
                        onClick={() => {
                          const editableItems = getEditableItems();
                          if (editableItems.length === 0) {
                            alert(
                              "수정 권한이 없는 항목이 포함되어 있습니다. 현재 년월의 본인 데이터만 수정 가능합니다."
                            );
                            return;
                          }
                          setIsBulkSpecialNoteModalOpen(true);
                          setBulkSpecialNoteValue("-");
                        }}
                        className={`px-4 py-2 rounded-lg transition-all font-semibold shadow-sm ${
                          getEditableItems().length > 0
                            ? "!bg-blue-600 dark:!bg-blue-700 text-white hover:!bg-blue-700 dark:hover:!bg-blue-800"
                            : "bg-gray-300 text-gray-500 cursor-not-allowed"
                        }`}
                        disabled={getEditableItems().length === 0}
                      >
                        특이사항 수정 ({getEditableItems().length})
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="flex justify-between items-center mb-4 mr-2">
                <div className="text-sm text-gray-600 dark:text-gray-400">
                  총 {displayData.length}건의 데이터{" "}
                  <span className="text-sm text-gray-500">
                    (※ 데이터 색상이 노란색이면 수정요청, 빨간색이면 환불
                    표시입니다.)
                  </span>
                  {selectedItems.length > 0 && (
                    <span className="ml-2 text-[#2b7fff] font-medium">
                      ({selectedItems.length}개 선택됨)
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* 데이터 테이블 */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
              <div className="overflow-x-auto min-w-full">
                <table className="divide-y divide-gray-200 dark:divide-gray-200">
                  <thead className="bg-gray-50 dark:bg-gray-800 sticky top-0 z-10">
                    <tr>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 uppercase tracking-wider"
                        style={{ width: "50px" }}
                      >
                        <input
                          type="checkbox"
                          checked={
                            selectAll &&
                            displayData.length > 0 &&
                            selectedItems.length ===
                              displayData.filter((item) =>
                                canEditOrDelete(item)
                              ).length &&
                            displayData.filter((item) => canEditOrDelete(item))
                              .length > 0
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              // 수정 가능한 항목만 선택
                              const editableItemIds = displayData
                                .filter((item) => canEditOrDelete(item))
                                .map((item) => item.id);
                              setSelectedItems(editableItemIds);
                              setSelectAll(true);
                            } else {
                              setSelectedItems([]);
                              setSelectAll(false);
                            }
                          }}
                          className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "120px" }}
                      >
                        등록일자
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "100px" }}
                      >
                        소속팀장
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "100px" }}
                      >
                        담당자
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "120px" }}
                      >
                        과정분류
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "150px" }}
                      >
                        세부과정
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "120px" }}
                      >
                        기관명
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "120px" }}
                      >
                        개강반
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "130px" }}
                      >
                        학생아이디
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "120px" }}
                      >
                        고객명
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "140px" }}
                      >
                        연락처
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "120px" }}
                      >
                        최종학력
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "100px" }}
                      >
                        지역
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "120px" }}
                      >
                        세부지역
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "150px" }}
                      >
                        실습예정일
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "120px" }}
                      >
                        결제일자
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "120px" }}
                      >
                        결제금액
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "80px" }}
                      >
                        과목수
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "120px" }}
                      >
                        특이사항
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "150px" }}
                      >
                        기재사항
                      </th>
                      <th
                        className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                        style={{ width: "80px" }}
                      >
                        작업
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-200">
                    {displayData.map((item, index) => (
                      <tr
                        key={item.id}
                        className={`transition-colors ${
                          item.refund_status === "completed"
                            ? "bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/30"
                            : "hover:bg-gray-50 dark:hover:bg-gray-800"
                        }`}
                      >
                        <td
                          className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={selectedItems.includes(item.id)}
                            disabled={!canEditOrDelete(item)}
                            onChange={(e) => {
                              e.stopPropagation(); // 행 클릭 이벤트 방지
                              if (canEditOrDelete(item)) {
                                handleItemSelect(item.id, e.target.checked);
                              }
                            }}
                            onClick={(e) => e.stopPropagation()} // 추가 보안
                            className={`rounded border-gray-300 text-blue-600 focus:ring-blue-500 ${
                              !canEditOrDelete(item)
                                ? "opacity-50 cursor-not-allowed"
                                : ""
                            }`}
                          />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          {item.registrationDate
                            ? item.registrationDate.split("T")[0]
                            : "-"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          <div>
                            {highlightSearchTerm(
                              getTeamLeader(item.manager),
                              searchTerm
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          <div>
                            {highlightSearchTerm(item.manager, searchTerm)}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          {item.courseType || "-"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          {item.course || "-"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          <div>
                            {highlightSearchTerm(
                              getInstitutionAbbreviation(item.institution),
                              searchTerm
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          {item.classStartDate || "-"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          {item.studentId
                            ? item.studentId.length > 10
                              ? `${item.studentId.substring(0, 10)}...`
                              : item.studentId
                            : "-"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          <div>
                            {highlightSearchTerm(item.customerName, searchTerm)}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          {highlightSearchTerm(item.contact, searchTerm)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          {item.education || "-"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          {item.region || "-"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          {item.subRegion || "-"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          {item.practiceScheduledDate || "-"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          {item.paymentDate || "-"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          {item.paymentAmount
                            ? `${item.paymentAmount.toLocaleString()}원`
                            : "-"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          {(() => {
                            const totalSubjects =
                              item.subjectTheoryCount +
                              item.subjectFaceToFaceCount +
                              item.subjectPracticeCount;
                            return totalSubjects > 0 ? totalSubjects : "-";
                          })()}
                        </td>
                        <td
                          className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
                          onClick={() => {
                            setSelectedSpecialNoteItem(item);
                            setIsSpecialNoteModalOpen(true);
                          }}
                        >
                          {item.specialNote || "-"}
                        </td>
                        <td
                          className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
                          onClick={() => {
                            setSelectedNotesItem(item);
                            setIsNotesModalOpen(true);
                          }}
                        >
                          {item.notes ? "📝" : "➕"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center">
                          {canEditOrDelete(item) && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                if (
                                  confirm(
                                    `${item.customerName}님의 데이터를 삭제하시겠습니까?\n\n이 작업은 되돌릴 수 없습니다.`
                                  )
                                ) {
                                  handleDelete(item.id);
                                }
                              }}
                              className="px-3 py-1 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-xs font-semibold"
                            >
                              삭제
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* 페이지네이션 */}
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                totalCount={filteredData.length}
                pageSize={itemsPerPage}
                onPageChange={setCurrentPage}
                onPageSizeChange={setItemsPerPage}
                pageSizeOptions={[50, 100, 500, 1000]}
                showPageSizeSelector={true}
                className="mt-4"
              />
            </div>
          </div>

          {/* 특이사항 일괄 수정 모달 */}
          {isBulkSpecialNoteModalOpen && (
            <div className="fixed inset-0 bg-[#00000070] bg-opacity-50 flex items-center justify-center z-50">
              <div className="bg-white rounded-2xl p-6 w-full max-w-2xl mx-4">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                    특이사항 일괄 수정
                  </h3>
                  <button
                    onClick={() => {
                      setIsBulkSpecialNoteModalOpen(false);
                      setBulkSpecialNoteValue("-");
                    }}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <svg
                      className="w-6 h-6"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>

                <div className="mb-4">
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    선택된 항목 중 수정 권한이 있는{" "}
                    <span className="font-semibold text-blue-600">
                      {getEditableItems().length}건
                    </span>
                    의 데이터에 대해 특이사항을 일괄 수정합니다.
                  </p>
                </div>

                <div className="mb-6">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    특이사항
                  </label>
                  <select
                    value={bulkSpecialNoteValue}
                    onChange={(e) => {
                      setBulkSpecialNoteValue(e.target.value);
                    }}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="-">-</option>
                    <option value="단체건">단체건</option>
                    <option value="누락">누락</option>
                    <option value="국가유공자">국가유공자</option>
                    <option value="인수인계">인수인계</option>
                  </select>
                  <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                    단체건 선택 시 기관 상관없이 1과목당 6만원으로 계산됩니다.
                  </p>
                </div>

                <div className="flex justify-end space-x-3">
                  <button
                    onClick={() => {
                      setIsBulkSpecialNoteModalOpen(false);
                      setBulkSpecialNoteValue("-");
                    }}
                    className="px-4 py-2 text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    취소
                  </button>
                  <button
                    onClick={async () => {
                      const editableItems = getEditableItems();
                      if (editableItems.length === 0) {
                        alert("수정 권한이 있는 항목이 없습니다.");
                        return;
                      }

                      try {
                        let successCount = 0;
                        let failCount = 0;

                        for (const itemId of editableItems) {
                          const { error } = await supabase
                            .from("student_management")
                            .update({ special_note: bulkSpecialNoteValue })
                            .eq("id", itemId);

                          if (error) {
                            logger.error(
                              `특이사항 업데이트 오류 (${itemId}):`,
                              error
                            );
                            failCount++;
                          } else {
                            successCount++;
                          }
                        }

                        if (failCount > 0) {
                          alert(
                            `${successCount}건 성공, ${failCount}건 실패했습니다.`
                          );
                        } else {
                          alert(
                            `${successCount}건의 특이사항이 성공적으로 수정되었습니다.`
                          );
                        }

                        setIsBulkSpecialNoteModalOpen(false);
                        setBulkSpecialNoteValue("-");
                        setSelectedItems([]);
                        fetchCRMData();
                      } catch (error) {
                        logger.error("특이사항 일괄 수정 오류:", error);
                        alert("특이사항 일괄 수정 중 오류가 발생했습니다.");
                      }
                    }}
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    일괄 수정
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 특이사항 모달 */}
          {isSpecialNoteModalOpen && selectedSpecialNoteItem && (
            <div className="fixed inset-0 bg-[#00000070] bg-opacity-50 flex items-center justify-center z-50">
              <div className="bg-white rounded-2xl p-6 w-full max-w-2xl mx-4">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                    특이사항
                  </h3>
                  <button
                    onClick={() => {
                      setIsSpecialNoteModalOpen(false);
                      setSelectedSpecialNoteItem(null);
                    }}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <svg
                      className="w-6 h-6"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>

                <div className="mb-4">
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <span className="font-medium text-gray-600">고객명:</span>
                      <span className="ml-2 text-gray-900 dark:text-gray-100">
                        {selectedSpecialNoteItem.customerName}
                      </span>
                    </div>
                    <div>
                      <span className="font-medium text-gray-600">연락처:</span>
                      <span className="ml-2 text-gray-900 dark:text-gray-100">
                        {selectedSpecialNoteItem.contact}
                      </span>
                    </div>
                    <div>
                      <span className="font-medium text-gray-600">기관:</span>
                      <span className="ml-2 text-gray-900 dark:text-gray-100">
                        {selectedSpecialNoteItem.institution}
                      </span>
                    </div>
                    <div>
                      <span className="font-medium text-gray-600">과정:</span>
                      <span className="ml-2 text-gray-900 dark:text-gray-100">
                        {selectedSpecialNoteItem.course}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mb-6">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    특이사항
                  </label>
                  <select
                    value={selectedSpecialNoteItem.specialNote || "-"}
                    onChange={(e) => {
                      setSelectedSpecialNoteItem({
                        ...selectedSpecialNoteItem,
                        specialNote: e.target.value,
                      });
                    }}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="-">-</option>
                    <option value="단체건">단체건</option>
                    <option value="누락">누락</option>
                    <option value="국가유공자">국가유공자</option>
                    <option value="인수인계">인수인계</option>
                  </select>
                  <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                    단체건 선택 시 기관 상관없이 1과목당 6만원으로 계산됩니다.
                  </p>
                </div>

                <div className="flex justify-end space-x-3">
                  <button
                    onClick={() => {
                      setIsSpecialNoteModalOpen(false);
                      setSelectedSpecialNoteItem(null);
                    }}
                    className="px-4 py-2 text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    취소
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        const { error } = await supabase
                          .from("student_management")
                          .update({
                            special_note:
                              selectedSpecialNoteItem.specialNote || "-",
                          })
                          .eq("id", selectedSpecialNoteItem.id);

                        if (error) {
                          logger.error("특이사항 업데이트 오류:", error);
                          alert("특이사항 저장 중 오류가 발생했습니다.");
                          return;
                        }

                        alert("특이사항이 성공적으로 저장되었습니다.");
                        setIsSpecialNoteModalOpen(false);
                        setSelectedSpecialNoteItem(null);
                        fetchCRMData();
                      } catch (error) {
                        logger.error("특이사항 저장 오류:", error);
                        alert("특이사항 저장 중 오류가 발생했습니다.");
                      }
                    }}
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    저장
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 기재사항 모달 */}
          {isNotesModalOpen && selectedNotesItem && (
            <div className="fixed inset-0 bg-[#00000070] bg-opacity-50 flex items-center justify-center z-50">
              <div className="bg-white rounded-2xl p-6 w-full max-w-2xl mx-4">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                    기재사항
                  </h3>
                  <button
                    onClick={() => {
                      setIsNotesModalOpen(false);
                      setSelectedNotesItem(null);
                    }}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <svg
                      className="w-6 h-6"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>

                <div className="mb-4">
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <span className="font-medium text-gray-600">고객명:</span>
                      <span className="ml-2 text-gray-900 dark:text-gray-100">
                        {selectedNotesItem.customerName}
                      </span>
                    </div>
                    <div>
                      <span className="font-medium text-gray-600">연락처:</span>
                      <span className="ml-2 text-gray-900 dark:text-gray-100">
                        {selectedNotesItem.contact}
                      </span>
                    </div>
                    <div>
                      <span className="font-medium text-gray-600">기관:</span>
                      <span className="ml-2 text-gray-900 dark:text-gray-100">
                        {selectedNotesItem.institution}
                      </span>
                    </div>
                    <div>
                      <span className="font-medium text-gray-600">과정:</span>
                      <span className="ml-2 text-gray-900 dark:text-gray-100">
                        {selectedNotesItem.course}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mb-6">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    기재사항
                  </label>
                  <textarea
                    value={selectedNotesItem.notes || ""}
                    onChange={(e) => {
                      setSelectedNotesItem({
                        ...selectedNotesItem,
                        notes: e.target.value,
                      });
                    }}
                    className="w-full h-32 p-3 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                    placeholder="기재사항을 입력하세요..."
                  />
                </div>

                <div className="flex justify-end space-x-3">
                  <button
                    onClick={() => {
                      setIsNotesModalOpen(false);
                      setSelectedNotesItem(null);
                    }}
                    className="px-4 py-2 text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    취소
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        const { error } = await supabase
                          .from("student_management")
                          .update({ notes: selectedNotesItem.notes })
                          .eq("id", selectedNotesItem.id);

                        if (error) {
                          logger.error("기재사항 업데이트 오류:", error);
                          alert("기재사항 저장 중 오류가 발생했습니다.");
                          return;
                        }

                        alert("기재사항이 성공적으로 저장되었습니다.");
                        setIsNotesModalOpen(false);
                        setSelectedNotesItem(null);
                        fetchCRMData();
                      } catch (error) {
                        logger.error("기재사항 저장 오류:", error);
                        alert("기재사항 저장 중 오류가 발생했습니다.");
                      }
                    }}
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    저장
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 등록 모달 - 엑셀 스타일 - 한평생교육지점 사용자는 숨김 */}
          {isRegisterModalOpen && user?.branch !== "한평생교육지점" && (
            <div className="fixed inset-0 bg-[#00000070] bg-opacity-50 flex items-center justify-center z-50">
              <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-full overflow-hidden flex flex-col h-[65vh]">
                <div className="flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex-shrink-0">
                  <div>
                    <h3 className="text-xl font-bold text-gray-900 dark:text-white">
                      학생 등록
                    </h3>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                      <strong>자동완성:</strong> 과정분류, 세부과정, 기관명,
                      최종학력, 지역, 세부지역 입력 시 자동완성 목록 표시 (예:
                      &quot;서울&quot; 입력 → &quot;서울&quot; 선택)
                      <br />
                      <strong>단축키:</strong> Delete/Backspace로 셀 삭제 | 행
                      번호 클릭 후 Delete로 행 삭제 | Ctrl+C/V로 복사/붙여넣기 |
                      드래그로 범위 복사
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => {
                        const newRow: Partial<CRMDBData> = {
                          team: user?.team || "",
                          manager: user?.name || "",
                          courseType: "",
                          course: "",
                          institution: "",
                          classStartDate: "",
                          studentId: "",
                          customerName: "",
                          contact: "",
                          education: "",
                          region: "",
                          subRegion: "",
                          practiceScheduledDate: "",
                          paymentDate: "",
                          paymentAmount: 0,
                          subjectTheoryCount: 0,
                          subjectFaceToFaceCount: 0,
                          subjectPracticeCount: 0,
                          specialNote: "-",
                          notes: "",
                        };
                        const newRows = [...registerRows, newRow];
                        setRegisterRows(newRows);

                        // 스크롤을 새로 추가된 행으로 이동
                        setTimeout(() => {
                          if (scrollContainerRef.current) {
                            scrollContainerRef.current.scrollTop =
                              scrollContainerRef.current.scrollHeight;
                          }
                        }, 0);
                      }}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-semibold"
                    >
                      행 추가
                    </button>
                    <button
                      onClick={async () => {
                        // 빈 값 체크 헬퍼 함수
                        const isEmpty = (value: any): boolean => {
                          return value == null || String(value).trim() === "";
                        };

                        // 필수 필드가 비어있는 행이 있는지 먼저 확인 (특이사항은 제외)
                        const incompleteRows: Array<{
                          row: number;
                          missingFields: string[];
                        }> = [];
                        registerRows.forEach((row, index) => {
                          const hasCourseType = !isEmpty(row.courseType);
                          const hasCourse = !isEmpty(row.course);
                          const hasInstitution = !isEmpty(row.institution);
                          const hasClassStartDate = !isEmpty(
                            row.classStartDate
                          );
                          const hasStudentId = !isEmpty(row.studentId);
                          const hasCustomerName = !isEmpty(row.customerName);
                          const hasContact = !isEmpty(row.contact);
                          const hasEducation = !isEmpty(row.education);
                          const hasRegion = !isEmpty(row.region);
                          const hasSubRegion = !isEmpty(row.subRegion);
                          const hasPracticeScheduledDate = !isEmpty(
                            row.practiceScheduledDate
                          );
                          const hasPaymentDate = !isEmpty(row.paymentDate);
                          const hasPaymentAmount =
                            row.paymentAmount != null &&
                            Number(row.paymentAmount) > 0;
                          const totalSubjects =
                            (row.subjectTheoryCount || 0) +
                            (row.subjectFaceToFaceCount || 0) +
                            (row.subjectPracticeCount || 0);
                          const hasSubjectCount = totalSubjects > 0;

                          const isComplete =
                            hasCourseType &&
                            hasCourse &&
                            hasInstitution &&
                            hasClassStartDate &&
                            hasStudentId &&
                            hasCustomerName &&
                            hasContact &&
                            hasEducation &&
                            hasRegion &&
                            hasSubRegion &&
                            hasPaymentDate &&
                            hasPaymentAmount &&
                            hasSubjectCount;
                          // 실습예정일은 필수 필드에서 제외

                          // 하나라도 입력되어 있지만 완전하지 않은 행 체크 (특이사항은 제외)
                          const hasAnyData =
                            hasCourseType ||
                            hasCourse ||
                            hasInstitution ||
                            hasClassStartDate ||
                            hasStudentId ||
                            hasCustomerName ||
                            hasContact ||
                            hasEducation ||
                            hasRegion ||
                            hasSubRegion ||
                            hasPaymentDate ||
                            hasPaymentAmount ||
                            hasSubjectCount;
                          // 실습예정일은 필수 필드에서 제외

                          if (hasAnyData && !isComplete) {
                            const missingFields: string[] = [];
                            if (!hasCourseType) missingFields.push("과정분류");
                            if (!hasCourse) missingFields.push("세부과정");
                            if (!hasInstitution) missingFields.push("기관명");
                            if (!hasClassStartDate)
                              missingFields.push("개강반");
                            if (!hasStudentId) missingFields.push("학생ID");
                            if (!hasCustomerName) missingFields.push("고객명");
                            if (!hasContact) missingFields.push("연락처");
                            if (!hasEducation) missingFields.push("최종학력");
                            if (!hasRegion) missingFields.push("지역");
                            if (!hasSubRegion) missingFields.push("세부지역");
                            // 실습예정일은 필수 필드에서 제외
                            if (!hasPaymentDate) missingFields.push("결제일자");
                            if (!hasPaymentAmount)
                              missingFields.push("결제금액");
                            if (!hasSubjectCount) missingFields.push("과목수");

                            incompleteRows.push({
                              row: index + 1,
                              missingFields,
                            });
                          }
                        });

                        // 구체적인 누락 필드가 있으면 먼저 표시
                        if (incompleteRows.length > 0) {
                          const errorMessage = incompleteRows
                            .map(
                              (item) =>
                                `${item.row}번째 행: ${item.missingFields
                                  .map((field) => `${field}을(를) 입력해주세요`)
                                  .join(", ")}`
                            )
                            .join("\n");
                          alert(
                            `다음 행에 필수 필드가 비어있습니다:\n\n${errorMessage}`
                          );
                          return;
                        }

                        // 모든 행 저장 - 필수 필드가 모두 채워진 행만 저장
                        const rowsToSave = registerRows.filter((row) => {
                          // 필수 필드 체크 (특이사항은 제외)
                          const hasCourseType = !isEmpty(row.courseType);
                          const hasCourse = !isEmpty(row.course);
                          const hasInstitution = !isEmpty(row.institution);
                          const hasClassStartDate = !isEmpty(
                            row.classStartDate
                          );
                          const hasStudentId = !isEmpty(row.studentId);
                          const hasCustomerName = !isEmpty(row.customerName);
                          const hasContact = !isEmpty(row.contact);
                          const hasEducation = !isEmpty(row.education);
                          const hasRegion = !isEmpty(row.region);
                          const hasSubRegion = !isEmpty(row.subRegion);
                          const hasPracticeScheduledDate = !isEmpty(
                            row.practiceScheduledDate
                          );
                          const hasPaymentDate = !isEmpty(row.paymentDate);
                          const hasPaymentAmount =
                            row.paymentAmount != null &&
                            Number(row.paymentAmount) > 0;
                          const totalSubjects =
                            (row.subjectTheoryCount || 0) +
                            (row.subjectFaceToFaceCount || 0) +
                            (row.subjectPracticeCount || 0);
                          const hasSubjectCount = totalSubjects > 0;

                          return (
                            hasCourseType &&
                            hasCourse &&
                            hasInstitution &&
                            hasClassStartDate &&
                            hasStudentId &&
                            hasCustomerName &&
                            hasContact &&
                            hasEducation &&
                            hasRegion &&
                            hasSubRegion &&
                            hasPaymentDate &&
                            hasPaymentAmount &&
                            hasSubjectCount
                          );
                          // 실습예정일은 필수 필드에서 제외
                        });

                        if (rowsToSave.length === 0) {
                          alert(
                            "저장할 데이터가 없습니다. 모든 필수 필드를 입력해주세요.\n(과정분류, 세부과정, 기관명, 개강반, 학생ID, 고객명, 연락처, 최종학력, 지역, 세부지역, 결제일자, 결제금액, 과목수)"
                          );
                          return;
                        }

                        // 허용된 기관명 목록
                        const allowedInstitutions = [
                          "서사평",
                          "서사평대면",
                          "올티칭",
                          "해밀",
                          "이젠에듀",
                          "이젠대면",
                          "올패스",
                          "라인원격",
                          "케이스터디",
                          "에이스",
                          "뉴엠경찰",
                          "뉴엠소방",
                          "뉴엠전기",
                          "뉴엠한국어",
                          "서사에",
                          "아이티뱅크",
                          "영산대",
                          "이젠문헌정보",
                        ];

                        // 날짜 유효성 검사 함수
                        const isValidDate = (dateString: string): boolean => {
                          if (!dateString || dateString.trim() === "")
                            return true; // 빈 값은 허용
                          // YYYY-MM-DD 형식 검증
                          const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
                          if (!dateRegex.test(dateString)) return false;

                          const date = new Date(dateString);
                          // 날짜가 유효한지 확인 (Invalid Date 체크)
                          if (isNaN(date.getTime())) return false;

                          // 입력된 날짜와 실제 날짜가 일치하는지 확인 (예: 2025-15-15는 2025-03-15로 변환되므로 검출)
                          const [year, month, day] = dateString
                            .split("-")
                            .map(Number);
                          return (
                            date.getFullYear() === year &&
                            date.getMonth() + 1 === month &&
                            date.getDate() === day
                          );
                        };

                        // 각 행 검증
                        const validationErrors: string[] = [];
                        for (let i = 0; i < rowsToSave.length; i++) {
                          const row = rowsToSave[i];

                          // 기관명 검증
                          if (
                            row.institution &&
                            row.institution.trim() !== ""
                          ) {
                            const institutionName = row.institution.trim();
                            if (
                              !allowedInstitutions.includes(institutionName)
                            ) {
                              validationErrors.push(
                                `${
                                  i + 1
                                }번째 행: 기관명 "${institutionName}"이 올바르지 않습니다.`
                              );
                            }
                          }

                          // 날짜 검증
                          if (
                            row.classStartDate &&
                            row.classStartDate.trim() !== ""
                          ) {
                            if (!isValidDate(row.classStartDate.trim())) {
                              validationErrors.push(
                                `${i + 1}번째 행: 개강반 날짜 "${
                                  row.classStartDate
                                }"가 올바르지 않습니다. (예: 2025-01-15)`
                              );
                            }
                          }
                          if (
                            row.paymentDate &&
                            row.paymentDate.trim() !== ""
                          ) {
                            if (!isValidDate(row.paymentDate.trim())) {
                              validationErrors.push(
                                `${i + 1}번째 행: 결제일자 "${
                                  row.paymentDate
                                }"가 올바르지 않습니다. (예: 2025-01-15)`
                              );
                            }
                          }
                          if (
                            row.practiceScheduledDate &&
                            row.practiceScheduledDate.trim() !== ""
                          ) {
                            // 실습예정일은 "25년도 1학기 03월" 형식 검증
                            const practiceDateRegex =
                              /(\d{2})년도\s*(\d)학기\s*(\d{1,2})월/;
                            const match = row.practiceScheduledDate
                              .trim()
                              .match(practiceDateRegex);
                            if (match) {
                              const month = parseInt(match[3]);
                              if (month < 1 || month > 12) {
                                validationErrors.push(
                                  `${i + 1}번째 행: 실습예정일 "${
                                    row.practiceScheduledDate
                                  }"의 월이 올바르지 않습니다. (1-12월)`
                                );
                              }
                            } else {
                              // 형식이 맞지 않는 경우도 검증 (예: "25년도 1학기"만 있는 경우는 허용하지만, 월이 있으면 1-12여야 함)
                              // 월이 포함된 경우에만 검증
                              if (row.practiceScheduledDate.includes("월")) {
                                const monthMatch =
                                  row.practiceScheduledDate.match(
                                    /(\d{1,2})월/
                                  );
                                if (monthMatch) {
                                  const month = parseInt(monthMatch[1]);
                                  if (month < 1 || month > 12) {
                                    validationErrors.push(
                                      `${i + 1}번째 행: 실습예정일 "${
                                        row.practiceScheduledDate
                                      }"의 월이 올바르지 않습니다. (1-12월)`
                                    );
                                  }
                                }
                              }
                            }
                          }

                          // 과목수 검증
                          const totalSubjects =
                            (row.subjectTheoryCount || 0) +
                            (row.subjectFaceToFaceCount || 0) +
                            (row.subjectPracticeCount || 0);
                          if (totalSubjects > 8) {
                            const errorMessage =
                              row.specialNote === "단체건"
                                ? `${
                                    i + 1
                                  }번째 행: 단체건은 최대 8과목입니다. (현재: ${totalSubjects}개)`
                                : `${
                                    i + 1
                                  }번째 행: 과목수는 8개를 초과할 수 없습니다. (현재: ${totalSubjects}개)`;
                            validationErrors.push(errorMessage);
                          }
                        }

                        if (validationErrors.length > 0) {
                          alert(`입력 오류:\n${validationErrors.join("\n")}`);
                          return;
                        }

                        setIsSubmitting(true);
                        try {
                          const insertData = rowsToSave.map((row) => ({
                            branch: user?.branch || "",
                            team: row.team?.trim() || user?.team || "",
                            manager: row.manager?.trim() || user?.name || "",
                            customer_type: "계약고객",
                            course_type: row.courseType?.trim() || "학점은행제",
                            detail_course: row.course?.trim() || "미지정",
                            institution: row.institution?.trim() || "미지정",
                            customer_name: row.customerName?.trim() || "미지정",
                            contact: row.contact?.trim() || "",
                            education: row.education?.trim() || "고등학교 졸업",
                            region: row.region?.trim() || "서울",
                            sub_region: row.subRegion?.trim() || null,
                            practice_scheduled_date:
                              row.practiceScheduledDate || null,
                            payment_date: row.paymentDate || null,
                            class_start_date: row.classStartDate || null,
                            student_id: row.studentId?.trim() || null,
                            payment_amount: row.paymentAmount || 0,
                            commission: 0,
                            subject_theory_count: row.subjectTheoryCount || 0,
                            subject_face_to_face_count:
                              row.subjectFaceToFaceCount || 0,
                            subject_practice_count:
                              row.subjectPracticeCount || 0,
                            inflow_path: "기타",
                            special_note: row.specialNote || "-",
                            notes: row.notes?.trim() || null,
                          }));

                          const { data: insertedData, error } = await supabase
                            .from("student_management")
                            .insert(insertData)
                            .select("*");

                          if (error) {
                            logger.error("등록 오류:", error);
                            alert(
                              `등록 중 오류가 발생했습니다: ${error.message}`
                            );
                            return;
                          }

                          // 활동 로그 기록
                          if (insertedData && insertedData.length > 0 && user) {
                            for (const customer of insertedData) {
                              try {
                                await logCustomerCreate(
                                  customer.id,
                                  customer,
                                  user.id,
                                  user.name,
                                  user.branch || undefined,
                                  user.team || undefined
                                );
                              } catch (logError) {
                                logger.error("활동 로그 기록 오류:", logError);
                                // 로그 기록 실패해도 등록은 성공으로 처리
                              }
                            }
                          }

                          alert(
                            `${rowsToSave.length}개의 학생이 성공적으로 등록되었습니다.`
                          );

                          // 등록된 행들 초기화
                          const updatedRows = [...registerRows];
                          rowsToSave.forEach((row, index) => {
                            const rowIndex = registerRows.findIndex(
                              (r) => r === row
                            );
                            if (rowIndex !== -1) {
                              updatedRows[rowIndex] = {
                                team: user?.team || "",
                                manager: user?.name || "",
                                institution: "",
                                classStartDate: "",
                                studentId: "",
                                customerName: "",
                                contact: "",
                                practiceScheduledDate: "",
                                paymentDate: "",
                                paymentAmount: 0,
                                subjectTheoryCount: 0,
                                subjectFaceToFaceCount: 0,
                                subjectPracticeCount: 0,
                                specialNote: "-",
                                notes: "",
                              };
                            }
                          });
                          setRegisterRows(updatedRows);

                          // 데이터 새로고침
                          fetchCRMData();

                          // 모달 닫기
                          setIsRegisterModalOpen(false);
                        } catch (error) {
                          logger.error("등록 오류:", error);
                          alert("등록 중 오류가 발생했습니다.");
                        } finally {
                          setIsSubmitting(false);
                        }
                      }}
                      disabled={isSubmitting}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed font-semibold"
                    >
                      {isSubmitting ? "저장 중..." : "전체 저장"}
                    </button>
                    <button
                      onClick={() => {
                        setIsRegisterModalOpen(false);
                        // 모달 닫을 때 registerRows 초기화
                        if (user) {
                          setRegisterRows(
                            Array(10)
                              .fill(null)
                              .map(() => ({
                                team: user.team || "",
                                manager: user.name || "",
                                courseType: "",
                                course: "",
                                institution: "",
                                classStartDate: "",
                                studentId: "",
                                customerName: "",
                                contact: "",
                                education: "",
                                region: "",
                                subRegion: "",
                                practiceScheduledDate: "",
                                paymentDate: "",
                                paymentAmount: 0,
                                subjectTheoryCount: 0,
                                subjectFaceToFaceCount: 0,
                                subjectPracticeCount: 0,
                                specialNote: "-",
                                notes: "",
                              }))
                          );
                        }
                      }}
                      className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                    >
                      <svg
                        className="w-6 h-6"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M6 18L18 6M6 6l12 12"
                        />
                      </svg>
                    </button>
                  </div>
                </div>

                <div
                  ref={scrollContainerRef}
                  className="flex-1 overflow-y-auto p-4 flex-shrink"
                  style={{ minHeight: 0 }}
                >
                  <ExcelTable
                    rows={registerRows}
                    setRows={setRegisterRows}
                    user={user}
                    showCheckboxes={true}
                    teamLeaderMap={teamLeaderMap}
                    onDeleteRows={(rowIndices) => {
                      // 선택된 행 삭제
                      const newRows = registerRows.filter(
                        (_, index) => !rowIndices.includes(index)
                      );
                      // 최소 10개 행 유지
                      while (newRows.length < 10) {
                        newRows.push({
                          team: user?.team || "",
                          manager: user?.name || "",
                          courseType: "",
                          course: "",
                          institution: "",
                          classStartDate: "",
                          studentId: "",
                          customerName: "",
                          contact: "",
                          education: "",
                          region: "",
                          subRegion: "",
                          practiceScheduledDate: "",
                          paymentDate: "",
                          paymentAmount: 0,
                          subjectTheoryCount: 0,
                          subjectFaceToFaceCount: 0,
                          subjectPracticeCount: 0,
                          specialNote: "-",
                          notes: "",
                        });
                      }
                      setRegisterRows(newRows);
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </ThemeWrapper>
      <DateRangePickerModal
        isOpen={isRegistrationDateRangeModalOpen}
        onClose={() => setIsRegistrationDateRangeModalOpen(false)}
        onConfirm={(start, end) => {
          setRegistrationDateRange({ start, end });
        }}
        initialStartDate={registrationDateRange?.start}
        initialEndDate={registrationDateRange?.end}
      />
      <DateRangePickerModal
        isOpen={isPaymentDateRangeModalOpen}
        onClose={() => setIsPaymentDateRangeModalOpen(false)}
        onConfirm={(start, end) => {
          setPaymentDateRange({ start, end });
        }}
        initialStartDate={paymentDateRange?.start}
        initialEndDate={paymentDateRange?.end}
      />
    </MaintenanceGuard>
  );
}
