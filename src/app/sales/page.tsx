"use client";

import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import Header from "@/components/Navigation";
import BulkUploadModal from "@/components/BulkUploadModal";
import { supabase } from "@/lib/supabase";
import {
  getInstitutionAbbreviation,
  formatPhoneNumber,
  unformatPhoneNumber,
} from "@/lib/utils";
import {
  getCommissionRulesByInstitution,
  calculateCommission,
} from "@/lib/commission";
import * as XLSX from "xlsx";

interface CRMData {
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
  notes: string;
  paymentDate: string;
  classStartDate: string;
  paymentAmount: number;
  commission: number;
  // 학점은행제 계약고객용 필드들
  subjectTheoryCount: number;
  subjectFaceToFaceCount: number;
  subjectPracticeCount: number;
  inflowPath: string;
}

export default function CRMPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [filters, setFilters] = useState({
    year: "2025",
    month: "전체",
  });
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [selectAll, setSelectAll] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [isBulkUploadOpen, setIsBulkUploadOpen] = useState(false);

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
    paymentAmount: "",
    // 학점은행제 계약고객용 필드들
    subjectTheoryCount: 0,
    subjectFaceToFaceCount: 0,
    subjectPracticeCount: 0,
    inflowPath: "기타",
  });

  const [crmData, setCrmData] = useState<CRMData[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [calculatedCommission, setCalculatedCommission] = useState<
    number | null
  >(null);

  // 필터링된 데이터 계산
  const filteredData = crmData.filter((item) => {
    // 검색 필터링
    const normalizeContact = (contact: string) => contact.replace(/[-\s]/g, "");
    const normalizeSearchTerm = searchTerm.replace(/[-\s]/g, "");

    const searchMatch =
      searchTerm === "" ||
      item.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      normalizeContact(item.contact).includes(normalizeSearchTerm) ||
      item.institution.toLowerCase().includes(searchTerm.toLowerCase());

    // 날짜 필터링
    const paymentDate = new Date(item.paymentDate);
    const itemYear = paymentDate.getFullYear().toString();
    const itemMonth = paymentDate.getMonth() + 1;

    const yearMatch = filters.year === "" || itemYear === filters.year;
    const monthMatch =
      filters.month === "전체" ||
      (filters.month !== "전체" && itemMonth === parseInt(filters.month));

    return searchMatch && yearMatch && monthMatch;
  });

  // 페이징된 데이터
  const paginatedData = filteredData.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  // 전체선택 기능
  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedItems(paginatedData.map((item) => item.id));
      setSelectAll(true);
    } else {
      setSelectedItems([]);
      setSelectAll(false);
    }
  };

  // 개별 선택 기능
  const handleItemSelect = (itemId: string, checked: boolean) => {
    if (checked) {
      setSelectedItems([...selectedItems, itemId]);
    } else {
      setSelectedItems(selectedItems.filter((id) => id !== itemId));
      setSelectAll(false);
    }
  };

  // 필터 변경 시 페이지 리셋
  useEffect(() => {
    setCurrentPage(1);
    setSelectedItems([]);
    setSelectAll(false);
  }, [searchTerm, filters.year, filters.month]);

  // 자동완성을 위한 상태
  const [showInstitutionDropdown, setShowInstitutionDropdown] = useState(false);
  const [showCourseTypeDropdown, setShowCourseTypeDropdown] = useState(false);
  const [showCourseDropdown, setShowCourseDropdown] = useState(false);
  const [institutionSearchTerm, setInstitutionSearchTerm] = useState("");
  const [courseTypeSearchTerm, setCourseTypeSearchTerm] = useState("");
  const [courseSearchTerm, setCourseSearchTerm] = useState("");

  // 키보드 네비게이션을 위한 상태
  const [institutionSelectedIndex, setInstitutionSelectedIndex] = useState(-1);
  const [courseTypeSelectedIndex, setCourseTypeSelectedIndex] = useState(-1);
  const [courseSelectedIndex, setCourseSelectedIndex] = useState(-1);

  // 자동완성 필터링 함수들
  const getFilteredInstitutions = () => {
    const allInstitutions = getAllInstitutions();
    if (!institutionSearchTerm) return allInstitutions;
    return allInstitutions.filter((institution) =>
      institution.toLowerCase().includes(institutionSearchTerm.toLowerCase())
    );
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

          setFormData({
            ...formData,
            institution: selectedInstitution,
            courseType: "",
            course: "",
          });
          setCourseTypeSearchTerm("");
          setCourseSearchTerm("");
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

  // 데이터베이스에서 CRM 데이터 가져오기
  const fetchCRMData = useCallback(async () => {
    if (!user?.name) return;

    try {
      // 브랜드마케팅본부는 모든 데이터 조회 가능, 다른 부서는 본인 담당 고객만
      let query = supabase
        .from("customers")
        .select("*")
        .eq("customer_type", "계약고객") // CRM에서는 계약고객만 표시
        .order("created_at", { ascending: false });

      // 브랜드마케팅본부가 아닌 경우 담당자 필터 추가
      if (user.branch !== "브랜드마케팅본부") {
        query = query.eq("manager", user.name);
      }

      const { data, error } = await query;

      if (error) {
        console.error("CRM 데이터 가져오기 오류:", error);
        return;
      }

      // 데이터베이스 형식을 프론트엔드 형식으로 변환
      const convertedData: CRMData[] =
        data?.map((item) => ({
          id: item.id,
          branch: item.branch,
          team: item.team,
          manager: item.manager,
          customerType: item.customer_type || "계약고객",
          courseType: item.course_type,
          course: item.course || "",
          institution: item.institution,
          customerName: item.customer_name,
          contact: item.contact,
          education: item.education,
          region: item.region,
          subRegion: item.sub_region || "",
          status: item.status,
          registrationDate: item.created_at?.split("T")[0] || "",
          lastContactDate: item.updated_at?.split("T")[0] || "",
          notes: "",
          paymentDate: item.payment_date || "",
          classStartDate: item.class_start_date || "",
          paymentAmount: item.payment_amount || 0,
          commission: item.commission || 0,
          // 학점은행제 계약고객용 필드들
          subjectTheoryCount: item.subject_theory_count || 0,
          subjectFaceToFaceCount: item.subject_face_to_face_count || 0,
          subjectPracticeCount: item.subject_practice_count || 0,
          inflowPath: item.inflow_path || "기타",
        })) || [];

      setCrmData(convertedData);
    } catch (error) {
      console.error("CRM 데이터 가져오기 오류:", error);
    }
  }, [user?.name]);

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

      const { data, error } = await supabase.from("customers").insert([
        {
          branch: user.branch,
          team: user.team,
          manager: user.name,
          customer_type: "계약고객",
          course_type: formData.courseType,
          course: formData.course,
          institution: formData.institution,
          customer_name: formData.customerName,
          contact: formData.contact,
          education: formData.education,
          region: formData.region,
          sub_region: formData.subRegion,
          payment_date: formData.paymentDate,
          class_start_date: formData.classStartDate,
          payment_amount: paymentAmountNum,
          commission: calculatedCommission || 0,
          subject_theory_count: formData.subjectTheoryCount,
          subject_face_to_face_count: formData.subjectFaceToFaceCount,
          subject_practice_count: formData.subjectPracticeCount,
          inflow_path: formData.inflowPath,
        },
      ]);

      if (error) {
        console.error("등록 오류:", error);
        alert("등록 중 오류가 발생했습니다.");
        return;
      }

      alert("고객이 성공적으로 등록되었습니다.");

      // 폼 초기화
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
        paymentAmount: "",
        subjectTheoryCount: 0,
        subjectFaceToFaceCount: 0,
        subjectPracticeCount: 0,
        inflowPath: "기타",
      });

      // 데이터 새로고침
      fetchCRMData();
    } catch (error) {
      console.error("등록 오류:", error);
      alert("등록 중 오류가 발생했습니다.");
    }
  };

  // 수정 처리
  const handleUpdate = async (itemId: string) => {
    if (!user?.name) return;

    try {
      const paymentAmountNum =
        parseInt(formData.paymentAmount.replace(/,/g, "")) || 0;

      const { error } = await supabase
        .from("customers")
        .update({
          course_type: formData.courseType,
          course: formData.course,
          institution: formData.institution,
          customer_name: formData.customerName,
          contact: formData.contact,
          education: formData.education,
          region: formData.region,
          sub_region: formData.subRegion,
          payment_date: formData.paymentDate,
          class_start_date: formData.classStartDate,
          payment_amount: paymentAmountNum,
          commission: calculatedCommission || 0,
          subject_theory_count: formData.subjectTheoryCount,
          subject_face_to_face_count: formData.subjectFaceToFaceCount,
          subject_practice_count: formData.subjectPracticeCount,
          inflow_path: formData.inflowPath,
        })
        .eq("id", itemId);

      if (error) {
        console.error("수정 오류:", error);
        alert("수정 중 오류가 발생했습니다.");
        return;
      }

      alert("고객 정보가 성공적으로 수정되었습니다.");

      // 폼 초기화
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
        paymentAmount: "",
        subjectTheoryCount: 0,
        subjectFaceToFaceCount: 0,
        subjectPracticeCount: 0,
        inflowPath: "기타",
      });

      fetchCRMData();
      setEditingItem(null);
    } catch (error) {
      console.error("수정 오류:", error);
      alert("수정 중 오류가 발생했습니다.");
    }
  };

  // 삭제 처리
  const handleDelete = async (itemIds: string[]) => {
    if (!user?.name) return;

    try {
      const { error } = await supabase
        .from("customers")
        .delete()
        .in("id", itemIds);

      if (error) {
        console.error("삭제 오류:", error);
        alert("삭제 중 오류가 발생했습니다.");
        return;
      }

      alert(`${itemIds.length}건의 고객 정보가 성공적으로 삭제되었습니다.`);
      setSelectedItems([]);
      setSelectAll(false);
      fetchCRMData();
    } catch (error) {
      console.error("삭제 오류:", error);
      alert("삭제 중 오류가 발생했습니다.");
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
      paymentAmount: item.paymentAmount.toString(),
      subjectTheoryCount: item.subjectTheoryCount,
      subjectFaceToFaceCount: item.subjectFaceToFaceCount,
      subjectPracticeCount: item.subjectPracticeCount,
      inflowPath: item.inflowPath,
    });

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

        if (paymentAmountNum > 0 && totalSubjects > 0) {
          // 과목 수가 있을 때만 수당 계산
          const amountPerSubject = paymentAmountNum / totalSubjects;
          const result = await calculateCommission(user.id, {
            institution_name: formData.institution,
            sales_amount: amountPerSubject,
          });

          if (result.success && result.data) {
            // 과목당 수당 × 과목 수 = 총 수당
            const commissionPerSubject = result.data.calculated_commission;
            const totalCommission = commissionPerSubject * totalSubjects;
            setCalculatedCommission(totalCommission);
          } else {
            setCalculatedCommission(0);
          }
        } else if (paymentAmountNum > 0 && totalSubjects === 0) {
          // 과목 수가 0일 때는 수당 계산하지 않음
          setCalculatedCommission(null);
        } else {
          // 결제금액이 없으면 null로 설정하여 "금액을 입력하세요" 메시지 표시
          setCalculatedCommission(null);
        }
      } catch (error) {
        console.error("수당 계산 오류:", error);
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

  // 모든 기관 목록
  const getAllInstitutions = () => {
    return [
      "서사평",
      "서사평 대면",
      "올티칭",
      "해밀",
      "이젠에듀",
      "이젠 대면",
      "올패스",
      "라인원격",
      "케이스터디",
      "드림원격",
      "드림 한국어",
      "드림 미용",
      "에이스",
      "뉴엠 경찰",
      "뉴엠 소방",
      "뉴엠 전기",
      "뉴엠 한국어",
      "서사에",
      "아이티뱅크",
      "영산대",
      "이젠 문헌정보",
    ];
  };

  // 모든 과정분류 목록
  const getAllCourseTypes = () => {
    return ["학점은행제", "민간자격증", "인터넷강의", "실습서비스"];
  };

  // 기관별 과목유형 목록 (기관을 먼저 선택하고 과목유형을 보여주는 방식)
  const getCourseTypesByInstitution = (institution: string) => {
    switch (institution) {
      case "서사평":
        return ["학점은행제"];
      case "서사평 대면":
        return ["학점은행제"];
      case "올티칭":
        return ["학점은행제"];
      case "해밀":
        return ["학점은행제"];
      case "이젠에듀":
        return ["학점은행제"];
      case "이젠 대면":
        return ["학점은행제"];
      case "올패스":
        return ["민간자격증"];
      case "라인원격":
        return ["인터넷강의"];
      case "케이스터디":
        return ["학점은행제"];
      case "드림원격":
        return ["인터넷강의"];
      case "드림 한국어":
        return ["학점은행제"];
      case "드림 미용":
        return ["실습서비스"];
      case "에이스":
        return ["민간자격증"];
      case "뉴엠 경찰":
        return ["민간자격증"];
      case "뉴엠 소방":
        return ["민간자격증"];
      case "뉴엠 전기":
        return ["민간자격증"];
      case "뉴엠 한국어":
        return ["학점은행제"];
      case "서사에":
        return ["학점은행제"];
      case "아이티뱅크":
        return ["인터넷강의"];
      case "영산대":
        return ["학점은행제"];
      case "이젠":
        return ["학점은행제"];
      case "문헌정보":
        return ["학점은행제"];
      default:
        return getAllCourseTypes();
    }
  };

  // 과정분류별 과정 목록
  const getCoursesByCourseType = (
    courseType: string,
    institution?: string
  ): string[] => {
    switch (courseType) {
      case "학점은행제":
        return [
          "사회복지사2급",
          "보육교사2급",
          "평생교육사2급",
          "한국어교원2급",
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
        ];
      case "인터넷강의":
        return [
          "사회복지사2급",
          "보육교사2급",
          "평생교육사2급",
          "한국어교원2급",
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

  if (!user) {
    return null;
  }

  return (
    <div className="min-h-screen bg-white">
      <Header />

      <div className="flex h-screen">
        {/* 왼쪽 패널 */}
        <div className="w-1/4 bg-gray-50 p-6 overflow-y-auto">
          {/* 고객 정보 입력 폼 */}
          <div className="mb-6">
            <h3 className="text-lg font-bold text-gray-900 mb-4">고객 등록</h3>
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* 기관 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  기관
                </label>
                <div className="relative">
                  <input
                    type="text"
                    className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                    value={formData.institution}
                    onChange={(e) => {
                      const value = e.target.value;
                      setFormData({
                        ...formData,
                        institution: value,
                        courseType: "",
                        course: "",
                      });
                      setCourseTypeSearchTerm("");
                      setCourseSearchTerm("");
                      setInstitutionSearchTerm(value);
                      setShowInstitutionDropdown(true);
                      setInstitutionSelectedIndex(-1);
                    }}
                    onFocus={() => {
                      setShowInstitutionDropdown(true);
                      setInstitutionSelectedIndex(-1);
                    }}
                    onBlur={() =>
                      setTimeout(() => {
                        setShowInstitutionDropdown(false);
                        setInstitutionSelectedIndex(-1);
                      }, 200)
                    }
                    onKeyDown={handleInstitutionKeyDown}
                    placeholder="기관명을 입력하세요"
                    required
                  />
                  {showInstitutionDropdown &&
                    getFilteredInstitutions().length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {getFilteredInstitutions().map((institution, index) => (
                          <div
                            key={institution}
                            className={`px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 cursor-pointer ${
                              index === institutionSelectedIndex
                                ? "bg-blue-100 text-blue-800"
                                : ""
                            }`}
                            onClick={() => {
                              setFormData({
                                ...formData,
                                institution: institution,
                                courseType: "",
                                course: "",
                              });
                              setCourseTypeSearchTerm("");
                              setCourseSearchTerm("");
                              setInstitutionSearchTerm(institution);
                              setShowInstitutionDropdown(false);
                              setInstitutionSelectedIndex(-1);
                            }}
                          >
                            {institution}
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              </div>

              {/* 과정분류 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  과정분류
                </label>
                <div className="relative">
                  <input
                    type="text"
                    className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                    value={formData.courseType}
                    onChange={(e) => {
                      const value = e.target.value;
                      setFormData({
                        ...formData,
                        courseType: value,
                        course: "",
                      });
                      setCourseSearchTerm("");
                      setCourseTypeSearchTerm(value);
                      setShowCourseTypeDropdown(true);
                      setCourseTypeSelectedIndex(-1);
                    }}
                    onFocus={() => {
                      setShowCourseTypeDropdown(true);
                      setCourseTypeSelectedIndex(-1);
                    }}
                    onBlur={() =>
                      setTimeout(() => {
                        setShowCourseTypeDropdown(false);
                        setCourseTypeSelectedIndex(-1);
                      }, 200)
                    }
                    onKeyDown={handleCourseTypeKeyDown}
                    placeholder="과정분류를 입력하세요"
                    required
                    disabled={!formData.institution}
                  />
                  {showCourseTypeDropdown &&
                    getFilteredCourseTypes().length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {getFilteredCourseTypes().map((courseType, index) => (
                          <div
                            key={courseType}
                            className={`px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 cursor-pointer ${
                              index === courseTypeSelectedIndex
                                ? "bg-blue-100 text-blue-800"
                                : ""
                            }`}
                            onClick={() => {
                              setFormData({
                                ...formData,
                                courseType: courseType,
                                course: "",
                              });
                              setCourseSearchTerm("");
                              setCourseTypeSearchTerm(courseType);
                              setShowCourseTypeDropdown(false);
                              setCourseTypeSelectedIndex(-1);
                            }}
                          >
                            {courseType}
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              </div>

              {/* 세부과정 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  세부과정
                </label>
                <div className="relative">
                  <input
                    type="text"
                    className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                    value={formData.course}
                    onChange={(e) => {
                      const value = e.target.value;
                      setFormData({
                        ...formData,
                        course: value,
                      });
                      setCourseSearchTerm(value);
                      setShowCourseDropdown(true);
                      setCourseSelectedIndex(-1);
                    }}
                    onFocus={() => {
                      setShowCourseDropdown(true);
                      setCourseSelectedIndex(-1);
                    }}
                    onBlur={() =>
                      setTimeout(() => {
                        setShowCourseDropdown(false);
                        setCourseSelectedIndex(-1);
                      }, 200)
                    }
                    onKeyDown={handleCourseKeyDown}
                    placeholder="세부과정명을 입력하세요"
                    required
                    disabled={!formData.courseType}
                  />
                  {showCourseDropdown &&
                    formData.courseType &&
                    getFilteredCourses().length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {getFilteredCourses().map((course, index) => (
                          <div
                            key={course}
                            className={`px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 cursor-pointer ${
                              index === courseSelectedIndex
                                ? "bg-blue-100 text-blue-800"
                                : ""
                            }`}
                            onClick={() => {
                              setFormData({
                                ...formData,
                                course: course,
                              });
                              setCourseSearchTerm(course);
                              setShowCourseDropdown(false);
                              setCourseSelectedIndex(-1);
                            }}
                          >
                            {course}
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              </div>

              {/* 개강반 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  개강반
                </label>
                <input
                  type="date"
                  className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.classStartDate}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      classStartDate: e.target.value,
                    })
                  }
                />
              </div>

              {/* 고객명 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  고객명 *
                </label>
                <input
                  type="text"
                  className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.customerName}
                  onChange={(e) =>
                    setFormData({ ...formData, customerName: e.target.value })
                  }
                  required
                />
              </div>

              {/* 연락처 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  연락처 *
                </label>
                <input
                  type="text"
                  className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.contact}
                  onChange={(e) => {
                    const formatted = formatPhoneNumber(e.target.value);
                    setFormData({ ...formData, contact: formatted });
                  }}
                  placeholder="010-0000-0000"
                  maxLength={13}
                  required
                />
              </div>

              {/* 최종학력 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  최종학력 *
                </label>
                <select
                  className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.education}
                  onChange={(e) =>
                    setFormData({ ...formData, education: e.target.value })
                  }
                  required
                >
                  <option value="고등학교 졸업">고등학교 졸업</option>
                  <option value="2년제 졸업">2년제 졸업</option>
                  <option value="3년제 졸업">3년제 졸업</option>
                  <option value="4년제 졸업">4년제 졸업</option>
                  <option value="2년제 중퇴">2년제 중퇴</option>
                  <option value="3년제 중퇴">3년제 중퇴</option>
                  <option value="4년제 중퇴">4년제 중퇴</option>
                </select>
              </div>

              {/* 지역 */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">
                    지역
                  </label>
                  <select
                    className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                    value={formData.region}
                    onChange={(e) =>
                      setFormData({ ...formData, region: e.target.value })
                    }
                  >
                    <option value="서울">서울</option>
                    <option value="부산">부산</option>
                    <option value="대구">대구</option>
                    <option value="인천">인천</option>
                    <option value="광주">광주</option>
                    <option value="대전">대전</option>
                    <option value="울산">울산</option>
                    <option value="세종">세종</option>
                    <option value="경기">경기</option>
                    <option value="강원">강원</option>
                    <option value="충북">충북</option>
                    <option value="충남">충남</option>
                    <option value="전북">전북</option>
                    <option value="전남">전남</option>
                    <option value="경북">경북</option>
                    <option value="경남">경남</option>
                    <option value="제주">제주</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">
                    세부지역
                  </label>
                  <select
                    className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                    value={formData.subRegion}
                    onChange={(e) =>
                      setFormData({ ...formData, subRegion: e.target.value })
                    }
                  >
                    {formData.region === "서울" && (
                      <>
                        <option value="강남구">강남구</option>
                        <option value="강동구">강동구</option>
                        <option value="강북구">강북구</option>
                        <option value="강서구">강서구</option>
                        <option value="관악구">관악구</option>
                        <option value="광진구">광진구</option>
                        <option value="구로구">구로구</option>
                        <option value="금천구">금천구</option>
                        <option value="노원구">노원구</option>
                        <option value="도봉구">도봉구</option>
                        <option value="동대문구">동대문구</option>
                        <option value="동작구">동작구</option>
                        <option value="마포구">마포구</option>
                        <option value="서대문구">서대문구</option>
                        <option value="서초구">서초구</option>
                        <option value="성동구">성동구</option>
                        <option value="성북구">성북구</option>
                        <option value="송파구">송파구</option>
                        <option value="양천구">양천구</option>
                        <option value="영등포구">영등포구</option>
                        <option value="용산구">용산구</option>
                        <option value="은평구">은평구</option>
                        <option value="종로구">종로구</option>
                        <option value="중구">중구</option>
                        <option value="중랑구">중랑구</option>
                      </>
                    )}
                    {formData.region === "부산" && (
                      <>
                        <option value="중구">중구</option>
                        <option value="서구">서구</option>
                        <option value="동구">동구</option>
                        <option value="영도구">영도구</option>
                        <option value="부산진구">부산진구</option>
                        <option value="동래구">동래구</option>
                        <option value="남구">남구</option>
                        <option value="북구">북구</option>
                        <option value="해운대구">해운대구</option>
                        <option value="사하구">사하구</option>
                        <option value="금정구">금정구</option>
                        <option value="강서구">강서구</option>
                        <option value="연제구">연제구</option>
                        <option value="수영구">수영구</option>
                        <option value="사상구">사상구</option>
                        <option value="기장군">기장군</option>
                      </>
                    )}
                    {formData.region === "대구" && (
                      <>
                        <option value="중구">중구</option>
                        <option value="동구">동구</option>
                        <option value="서구">서구</option>
                        <option value="남구">남구</option>
                        <option value="북구">북구</option>
                        <option value="수성구">수성구</option>
                        <option value="달서구">달서구</option>
                        <option value="달성군">달성군</option>
                      </>
                    )}
                    {formData.region === "인천" && (
                      <>
                        <option value="중구">중구</option>
                        <option value="동구">동구</option>
                        <option value="미추홀구">미추홀구</option>
                        <option value="연수구">연수구</option>
                        <option value="남동구">남동구</option>
                        <option value="부평구">부평구</option>
                        <option value="계양구">계양구</option>
                        <option value="서구">서구</option>
                        <option value="강화군">강화군</option>
                        <option value="옹진군">옹진군</option>
                      </>
                    )}
                    {formData.region === "광주" && (
                      <>
                        <option value="동구">동구</option>
                        <option value="서구">서구</option>
                        <option value="남구">남구</option>
                        <option value="북구">북구</option>
                        <option value="광산구">광산구</option>
                      </>
                    )}
                    {formData.region === "대전" && (
                      <>
                        <option value="동구">동구</option>
                        <option value="중구">중구</option>
                        <option value="서구">서구</option>
                        <option value="유성구">유성구</option>
                        <option value="대덕구">대덕구</option>
                      </>
                    )}
                    {formData.region === "울산" && (
                      <>
                        <option value="중구">중구</option>
                        <option value="남구">남구</option>
                        <option value="동구">동구</option>
                        <option value="북구">북구</option>
                        <option value="울주군">울주군</option>
                      </>
                    )}
                    {formData.region === "세종" && (
                      <>
                        <option value="세종특별자치시">세종특별자치시</option>
                      </>
                    )}
                    {formData.region === "경기" && (
                      <>
                        <option value="수원시">수원시</option>
                        <option value="고양시">고양시</option>
                        <option value="용인시">용인시</option>
                        <option value="성남시">성남시</option>
                        <option value="부천시">부천시</option>
                        <option value="화성시">화성시</option>
                        <option value="안산시">안산시</option>
                        <option value="남양주시">남양주시</option>
                        <option value="안양시">안양시</option>
                        <option value="평택시">평택시</option>
                        <option value="시흥시">시흥시</option>
                        <option value="파주시">파주시</option>
                        <option value="의정부시">의정부시</option>
                        <option value="김포시">김포시</option>
                        <option value="광주시">광주시</option>
                        <option value="광명시">광명시</option>
                        <option value="군포시">군포시</option>
                        <option value="하남시">하남시</option>
                        <option value="오산시">오산시</option>
                        <option value="양주시">양주시</option>
                        <option value="이천시">이천시</option>
                        <option value="구리시">구리시</option>
                        <option value="안성시">안성시</option>
                        <option value="포천시">포천시</option>
                        <option value="의왕시">의왕시</option>
                        <option value="양평군">양평군</option>
                        <option value="여주시">여주시</option>
                        <option value="동두천시">동두천시</option>
                        <option value="가평군">가평군</option>
                        <option value="과천시">과천시</option>
                        <option value="연천군">연천군</option>
                      </>
                    )}
                    {formData.region === "강원" && (
                      <>
                        <option value="춘천시">춘천시</option>
                        <option value="원주시">원주시</option>
                        <option value="강릉시">강릉시</option>
                        <option value="동해시">동해시</option>
                        <option value="태백시">태백시</option>
                        <option value="속초시">속초시</option>
                        <option value="삼척시">삼척시</option>
                        <option value="홍천군">홍천군</option>
                        <option value="횡성군">횡성군</option>
                        <option value="영월군">영월군</option>
                        <option value="평창군">평창군</option>
                        <option value="정선군">정선군</option>
                        <option value="철원군">철원군</option>
                        <option value="화천군">화천군</option>
                        <option value="양구군">양구군</option>
                        <option value="인제군">인제군</option>
                        <option value="고성군">고성군</option>
                        <option value="양양군">양양군</option>
                      </>
                    )}
                    {formData.region === "충북" && (
                      <>
                        <option value="청주시">청주시</option>
                        <option value="충주시">충주시</option>
                        <option value="제천시">제천시</option>
                        <option value="보은군">보은군</option>
                        <option value="옥천군">옥천군</option>
                        <option value="영동군">영동군</option>
                        <option value="증평군">증평군</option>
                        <option value="진천군">진천군</option>
                        <option value="괴산군">괴산군</option>
                        <option value="음성군">음성군</option>
                        <option value="단양군">단양군</option>
                      </>
                    )}
                    {formData.region === "충남" && (
                      <>
                        <option value="천안시">천안시</option>
                        <option value="공주시">공주시</option>
                        <option value="보령시">보령시</option>
                        <option value="아산시">아산시</option>
                        <option value="서산시">서산시</option>
                        <option value="논산시">논산시</option>
                        <option value="계룡시">계룡시</option>
                        <option value="당진시">당진시</option>
                        <option value="금산군">금산군</option>
                        <option value="부여군">부여군</option>
                        <option value="서천군">서천군</option>
                        <option value="청양군">청양군</option>
                        <option value="홍성군">홍성군</option>
                        <option value="예산군">예산군</option>
                        <option value="태안군">태안군</option>
                      </>
                    )}
                    {formData.region === "전북" && (
                      <>
                        <option value="전주시">전주시</option>
                        <option value="군산시">군산시</option>
                        <option value="익산시">익산시</option>
                        <option value="정읍시">정읍시</option>
                        <option value="남원시">남원시</option>
                        <option value="김제시">김제시</option>
                        <option value="완주군">완주군</option>
                        <option value="진안군">진안군</option>
                        <option value="무주군">무주군</option>
                        <option value="장수군">장수군</option>
                        <option value="임실군">임실군</option>
                        <option value="순창군">순창군</option>
                        <option value="고창군">고창군</option>
                        <option value="부안군">부안군</option>
                      </>
                    )}
                    {formData.region === "전남" && (
                      <>
                        <option value="목포시">목포시</option>
                        <option value="여수시">여수시</option>
                        <option value="순천시">순천시</option>
                        <option value="나주시">나주시</option>
                        <option value="광양시">광양시</option>
                        <option value="담양군">담양군</option>
                        <option value="곡성군">곡성군</option>
                        <option value="구례군">구례군</option>
                        <option value="고흥군">고흥군</option>
                        <option value="보성군">보성군</option>
                        <option value="화순군">화순군</option>
                        <option value="장흥군">장흥군</option>
                        <option value="강진군">강진군</option>
                        <option value="해남군">해남군</option>
                        <option value="영암군">영암군</option>
                        <option value="무안군">무안군</option>
                        <option value="함평군">함평군</option>
                        <option value="영광군">영광군</option>
                        <option value="장성군">장성군</option>
                        <option value="완도군">완도군</option>
                        <option value="진도군">진도군</option>
                        <option value="신안군">신안군</option>
                      </>
                    )}
                    {formData.region === "경북" && (
                      <>
                        <option value="포항시">포항시</option>
                        <option value="경주시">경주시</option>
                        <option value="김천시">김천시</option>
                        <option value="안동시">안동시</option>
                        <option value="구미시">구미시</option>
                        <option value="영주시">영주시</option>
                        <option value="영천시">영천시</option>
                        <option value="상주시">상주시</option>
                        <option value="문경시">문경시</option>
                        <option value="경산시">경산시</option>
                        <option value="군위군">군위군</option>
                        <option value="의성군">의성군</option>
                        <option value="청송군">청송군</option>
                        <option value="영양군">영양군</option>
                        <option value="영덕군">영덕군</option>
                        <option value="청도군">청도군</option>
                        <option value="고령군">고령군</option>
                        <option value="성주군">성주군</option>
                        <option value="칠곡군">칠곡군</option>
                        <option value="예천군">예천군</option>
                        <option value="봉화군">봉화군</option>
                        <option value="울진군">울진군</option>
                        <option value="울릉군">울릉군</option>
                      </>
                    )}
                    {formData.region === "경남" && (
                      <>
                        <option value="창원시">창원시</option>
                        <option value="진주시">진주시</option>
                        <option value="통영시">통영시</option>
                        <option value="사천시">사천시</option>
                        <option value="김해시">김해시</option>
                        <option value="밀양시">밀양시</option>
                        <option value="거제시">거제시</option>
                        <option value="양산시">양산시</option>
                        <option value="의령군">의령군</option>
                        <option value="함안군">함안군</option>
                        <option value="창녕군">창녕군</option>
                        <option value="고성군">고성군</option>
                        <option value="남해군">남해군</option>
                        <option value="하동군">하동군</option>
                        <option value="산청군">산청군</option>
                        <option value="함양군">함양군</option>
                        <option value="거창군">거창군</option>
                        <option value="합천군">합천군</option>
                      </>
                    )}
                    {formData.region === "제주" && (
                      <>
                        <option value="제주시">제주시</option>
                        <option value="서귀포시">서귀포시</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              {/* 결제일자 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  결제일자
                </label>
                <input
                  type="date"
                  className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.paymentDate}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      paymentDate: e.target.value,
                    })
                  }
                />
              </div>

              {/* 결제금액 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  결제금액
                </label>
                <input
                  type="text"
                  className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.paymentAmount}
                  onChange={(e) => {
                    const value = e.target.value.replace(/[^0-9]/g, "");
                    const formattedValue = value.replace(
                      /\B(?=(\d{3})+(?!\d))/g,
                      ","
                    );
                    setFormData({
                      ...formData,
                      paymentAmount: formattedValue,
                    });
                  }}
                  placeholder="600,000"
                />
                {/* 예상 수당 표시 */}
                {formData.institution && (
                  <div className="mt-2 p-2 bg-blue-50 border border-blue-200 rounded-lg">
                    {formData.paymentAmount ? (
                      calculatedCommission !== null ? (
                        <>
                          <div className="text-xs text-blue-600 font-medium">
                            예상 수당:{" "}
                            <span className="text-blue-800 font-bold">
                              {calculatedCommission.toLocaleString()}원
                            </span>
                          </div>
                          <div className="text-xs text-blue-500 mt-1">
                            {formData.institution} 기준 {formData.paymentAmount}
                            원 → {calculatedCommission.toLocaleString()}원
                          </div>
                          {(() => {
                            const totalSubjects = Math.min(
                              formData.subjectTheoryCount +
                                formData.subjectFaceToFaceCount +
                                formData.subjectPracticeCount,
                              8
                            );
                            if (totalSubjects > 0) {
                              const amountPerSubject =
                                parseInt(
                                  formData.paymentAmount.replace(/,/g, "")
                                ) / totalSubjects;
                              const commissionPerSubject =
                                calculatedCommission / totalSubjects;
                              return (
                                <div className="text-xs text-blue-400 mt-1">
                                  📚 {totalSubjects}개 과목 ×{" "}
                                  {Math.round(
                                    amountPerSubject
                                  ).toLocaleString()}
                                  원/과목 →{" "}
                                  {Math.round(
                                    commissionPerSubject
                                  ).toLocaleString()}
                                  원/과목
                                </div>
                              );
                            }
                            return null;
                          })()}
                        </>
                      ) : (
                        <div className="text-xs text-orange-600 font-medium">
                          ⚠️ 과목 수를 입력해야 수당이 계산됩니다
                        </div>
                      )
                    ) : (
                      <div className="text-xs text-blue-600 font-medium">
                        💡 {formData.institution} 선택됨 - 결제금액을 입력하면
                        수당이 계산됩니다
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 과목수 */}
              {(formData.courseType === "학점은행제" ||
                formData.courseType === "민간자격증" ||
                formData.courseType === "인터넷강의" ||
                formData.courseType === "실습서비스" ||
                formData.courseType === "일반과목" ||
                formData.courseType === "일반" ||
                formData.courseType === "원격" ||
                formData.courseType === "한국어교원" ||
                formData.courseType === "대면과목" ||
                formData.courseType === "경찰" ||
                formData.courseType === "전기" ||
                formData.courseType === "소방" ||
                formData.courseType === "컴퓨터공학" ||
                formData.courseType === "문헌정보학") && (
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">
                    과목수
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="8"
                    className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                    value={
                      formData.subjectTheoryCount +
                      formData.subjectFaceToFaceCount +
                      formData.subjectPracticeCount
                    }
                    onChange={(e) => {
                      const totalCount = parseInt(e.target.value) || 0;
                      // 이론과목을 우선으로 설정 (실제로는 사용자가 선택할 수 있도록 수정 필요)
                      setFormData({
                        ...formData,
                        subjectTheoryCount: Math.min(totalCount, 8),
                        subjectFaceToFaceCount: 0,
                        subjectPracticeCount: 0,
                      });
                    }}
                    placeholder="0"
                  />
                </div>
              )}

              {/* 버튼 */}
              <div className="flex space-x-3 pt-6">
                <button
                  type="button"
                  onClick={() => setIsBulkUploadOpen(true)}
                  className="flex-1 bg-gray-100 text-gray-700 py-3 px-4 rounded-xl hover:bg-gray-200 transition-all font-semibold shadow-sm"
                >
                  일괄등록
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-[#2b7fff] text-white py-3 px-4 rounded-xl hover:bg-[#1e5bb8] transition-all font-semibold shadow-sm"
                >
                  {editingItem ? "수정" : "등록"}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* 오른쪽 메인 콘텐츠 */}
        <div className="flex-1 p-8  min-w-0">
          {/* 헤더 */}
          <div className="mb-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold text-gray-900">매출관리</h2>
            </div>

            <div className="flex justify-between items-center mb-6">
              <div className="flex items-center space-x-4">
                <div className="relative">
                  <input
                    type="text"
                    placeholder="고객명, 연락처, 기관명으로 검색..."
                    className="pl-10 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent w-80"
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
                <div className="flex items-center space-x-2">
                  <label className="text-sm font-medium text-gray-700">
                    연도:
                  </label>
                  <select
                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    value={filters.year}
                    onChange={(e) =>
                      setFilters({ ...filters, year: e.target.value })
                    }
                  >
                    <option value="2025">2025</option>
                    <option value="2026">2026</option>
                    <option value="2027">2027</option>
                  </select>
                </div>
                <div className="flex items-center space-x-2">
                  <label className="text-sm font-medium text-gray-700">
                    월:
                  </label>
                  <select
                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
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
                </div>
              </div>
              <div className="flex items-center space-x-3">
                <button
                  onClick={() => {
                    // 엑셀 다운로드 로직
                    const exportToExcel = () => {
                      const dataToExport = crmData.map((item, index) => ({
                        번호: index + 1,
                        기관: item.institution,
                        과정분류: item.courseType,
                        세부과정: item.course,
                        개강반: item.classStartDate || "-",
                        고객명: item.customerName,
                        연락처: item.contact,
                        최종학력: item.education,
                        지역: item.region,
                        세부지역: item.subRegion,
                        결제일: item.paymentDate || "-",
                        결제금액: item.paymentAmount,
                        수당: item.commission,
                        이론과목: item.subjectTheoryCount,
                        대면과목: item.subjectFaceToFaceCount,
                        실습과목: item.subjectPracticeCount,
                        유입경로: item.inflowPath,
                        등록일: item.registrationDate,
                        상태: item.status,
                      }));

                      const ws = XLSX.utils.json_to_sheet(dataToExport);
                      const wb = XLSX.utils.book_new();
                      XLSX.utils.book_append_sheet(wb, ws, "CRM 데이터");

                      const fileName = `CRM_데이터_${
                        new Date().toISOString().split("T")[0]
                      }.xlsx`;
                      XLSX.writeFile(wb, fileName);
                    };
                    exportToExcel();
                  }}
                  className="bg-[#2b7fff] text-white px-4 py-2 rounded-lg hover:bg-[#1e5bb8] transition-all font-semibold shadow-sm"
                >
                  엑셀 다운로드
                </button>
                {selectedItems.length > 0 && (
                  <>
                    <button
                      onClick={() => {
                        if (selectedItems.length === 1) {
                          handleEdit(selectedItems[0]);
                        } else {
                          alert(
                            "수정은 하나씩만 가능합니다. 하나의 항목만 선택해주세요."
                          );
                        }
                      }}
                      className={`px-4 py-2 rounded-lg transition-all font-semibold shadow-sm ${
                        selectedItems.length === 1
                          ? "bg-[#2b7fff] text-white hover:bg-[#1e5bb8]"
                          : "bg-gray-300 text-gray-500 cursor-not-allowed"
                      }`}
                      disabled={selectedItems.length !== 1}
                    >
                      수정
                    </button>
                    <button
                      onClick={() => {
                        if (
                          confirm(
                            `선택된 ${selectedItems.length}건의 데이터를 삭제하시겠습니까?`
                          )
                        ) {
                          handleDelete(selectedItems);
                        }
                      }}
                      className="bg-[#2b7fff] text-white px-4 py-2 rounded-lg hover:bg-[#1e5bb8] transition-all font-semibold shadow-sm"
                    >
                      선택 삭제 ({selectedItems.length})
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex justify-between items-center mb-4">
              <div className="text-sm text-gray-600">
                총 {filteredData.length}건의 데이터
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
              <table className="min-w-full divide-y divide-gray-100">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-4 text-center text-xs font-semibold text-gray-700 uppercase tracking-wider">
                      <input
                        type="checkbox"
                        checked={
                          selectAll &&
                          paginatedData.length > 0 &&
                          selectedItems.length === paginatedData.length
                        }
                        onChange={(e) => handleSelectAll(e.target.checked)}
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      />
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      지점
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      팀
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      담당자
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      기관
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      과정분류
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      세부과정
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      개강반
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      고객명
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      연락처
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      최종학력
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      지역
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      세부지역
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      결제일자
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      결제금액
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      과목수
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      수당
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-100">
                  {paginatedData.map((item, index) => (
                    <tr
                      key={item.id}
                      className="hover:bg-gray-50 transition-colors"
                    >
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        <input
                          type="checkbox"
                          checked={selectedItems.includes(item.id)}
                          onChange={(e) =>
                            handleItemSelect(item.id, e.target.checked)
                          }
                          className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.branch}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.team}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.manager}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {getInstitutionAbbreviation(item.institution)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.courseType}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.course || "미선택"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.classStartDate || "-"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.customerName}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.contact}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.education}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.region}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.subRegion || "-"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.paymentDate || "-"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.paymentAmount
                          ? `${item.paymentAmount.toLocaleString()}원`
                          : "-"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.subjectTheoryCount +
                          item.subjectFaceToFaceCount +
                          item.subjectPracticeCount || "-"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        <div className="text-blue-600 font-medium">
                          {item.commission
                            ? `${item.commission.toLocaleString()}원`
                            : "-"}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 페이지네이션 */}
          {filteredData.length > 0 && (
            <div className="mt-6 flex justify-center">
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => setCurrentPage(1)}
                  disabled={currentPage === 1}
                  className="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  |◀
                </button>
                <button
                  onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                  disabled={currentPage === 1}
                  className="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  &lt;
                </button>
                {Array.from(
                  { length: Math.ceil(filteredData.length / itemsPerPage) },
                  (_, i) => i + 1
                ).map((page) => (
                  <button
                    key={page}
                    onClick={() => setCurrentPage(page)}
                    className={`px-3 py-2 text-sm font-medium rounded-md ${
                      currentPage === page
                        ? "bg-[#2b7fff] text-white"
                        : "text-gray-500 bg-white border border-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    {page}
                  </button>
                ))}
                <button
                  onClick={() =>
                    setCurrentPage(
                      Math.min(
                        Math.ceil(filteredData.length / itemsPerPage),
                        currentPage + 1
                      )
                    )
                  }
                  disabled={
                    currentPage ===
                    Math.ceil(filteredData.length / itemsPerPage)
                  }
                  className="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  &gt;
                </button>
                <button
                  onClick={() =>
                    setCurrentPage(
                      Math.ceil(filteredData.length / itemsPerPage)
                    )
                  }
                  disabled={
                    currentPage ===
                    Math.ceil(filteredData.length / itemsPerPage)
                  }
                  className="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  ▶|
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 일괄 업로드 모달 */}
      <BulkUploadModal
        isOpen={isBulkUploadOpen}
        onClose={() => setIsBulkUploadOpen(false)}
        onSuccess={fetchCRMData}
        user={user!}
      />
    </div>
  );
}
