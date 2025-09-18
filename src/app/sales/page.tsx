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
import { getCommissionRulesByInstitution } from "@/lib/commission";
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
  status: string;
  registrationDate: string;
  lastContactDate: string;
  notes: string;
  paymentDate: string;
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
    courseType: "학점은행제",
    course: "사회복지사2급",
    institution: "해밀",
    customerName: "",
    contact: "",
    education: "고등학교 졸업",
    region: "서울",
    subRegion: "도봉구",
    paymentDate: "",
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
  const [commissionRules, setCommissionRules] = useState<any[]>([]);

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
          customerType: item.customer_type || "가망고객",
          courseType: item.course_type,
          course: item.course || "",
          institution: item.institution,
          customerName: item.customer_name,
          contact: item.contact,
          education: item.education,
          region: item.region,
          status: item.status,
          registrationDate: item.created_at?.split("T")[0] || "",
          lastContactDate: item.updated_at?.split("T")[0] || "",
          notes: "",
          paymentDate: item.payment_date || "",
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

  // 기관별 수당 정보
  const commissionRates = [
    {
      courseType: "학점은행제",
      institution: "해밀",
      baseAmount: 600000,
      commission: 140000,
    },
    {
      courseType: "학점은행제",
      institution: "올티칭학점은행",
      baseAmount: 600000,
      commission: 120000,
    },
    {
      courseType: "학점은행제",
      institution: "서울사이버평생교육",
      baseAmount: 600000,
      commission: 140000,
    },
    {
      courseType: "학점은행제",
      institution: "드림원격평생교육원",
      baseAmount: 600000,
      commission: 115000,
    },
    {
      courseType: "민간 자격증",
      institution: "한평생직업훈련",
      baseAmount: 500000,
      commission: 120000,
    },
    {
      courseType: "유학",
      institution: "감자유학",
      baseAmount: 800000,
      commission: 200000,
    },
  ];

  // 수당 계산 함수 (새로운 시스템)
  const calculateCommission = async (institution: string, amount: number) => {
    if (!amount || !institution) {
      setCalculatedCommission(null);
      return;
    }

    try {
      const rules = await getCommissionRulesByInstitution(
        institution,
        "일반과목"
      );

      if (rules.length === 0) {
        setCalculatedCommission(null);
        return;
      }

      // 매출 금액에 맞는 기준 찾기 (정확히 일치하거나 가장 가까운 낮은 금액)
      const matchingRule =
        rules.find((rule) => amount >= rule.sales_amount) ||
        rules[rules.length - 1]; // 가장 낮은 기준

      // 수당 계산
      const calculatedCommission = Math.floor(
        (matchingRule.applied_sales * matchingRule.commission_rate) / 100
      );

      setCalculatedCommission(calculatedCommission);
    } catch (error) {
      console.error("수당 계산 오류:", error);
      setCalculatedCommission(null);
    }
  };

  // 기관이나 금액이 변경될 때 수당 재계산
  useEffect(() => {
    const amount = parseInt(formData.paymentAmount.replace(/,/g, "")) || 0;
    if (formData.institution && amount > 0) {
      calculateCommission(formData.institution, amount);
    } else {
      setCalculatedCommission(null);
    }
  }, [formData.institution, formData.paymentAmount]);

  // 과정분류별 기관 목록 (새로운 수당 시스템에 맞게 업데이트)
  const getInstitutionsByCourseType = (courseType: string) => {
    switch (courseType) {
      case "학점은행제":
        return [
          "해밀",
          "드림원격",
          "올티칭",
          "올패스",
          "서사평",
          "이젠에듀",
          "드림한국어",
        ];
      case "민간 자격증":
        return ["한평생직업훈련"];
      case "유학":
        return ["감자유학"];
      default:
        return [];
    }
  };

  // 과정분류별 과정 목록
  const getCoursesByCourseType = (courseType: string): string[] => {
    switch (courseType) {
      case "학점은행제":
        return [
          "사회복지사2급",
          "보육교사2급",
          "평생교육사2급",
          "한국어교원2급",
          "아동학사",
          "아동전문학사",
          "사회복지학사",
          "사회복지전문학사",
        ];
      case "민간 자격증":
        return [
          "사회복지사2급",
          "보육교사2급",
          "평생교육사2급",
          "한국어교원2급",
        ];
      case "유학":
        return [
          "영어연수",
          "일본어연수",
          "중국어연수",
          "호주유학",
          "캐나다유학",
          "미국유학",
        ];
      default:
        return ["사회복지사2급"];
    }
  };

  // 등록/수정 처리
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.customerName || !formData.contact) {
      alert("모든 필수 항목을 입력해주세요.");
      return;
    }

    // 전화번호 형식 검증 (010으로 시작하는 11자리 숫자)
    const unformattedContact = unformatPhoneNumber(formData.contact);
    if (!/^010\d{8}$/.test(unformattedContact)) {
      alert(
        "연락처는 010으로 시작하는 11자리 숫자여야 합니다.\n예: 010-1234-5678"
      );
      return;
    }

    if (!user?.name) {
      alert("로그인이 필요합니다.");
      return;
    }

    // 수정 모드인지 확인
    if (editingItem) {
      await handleUpdate(e);
    } else {
      // 등록 모드
      const paymentAmount =
        parseInt(formData.paymentAmount.replace(/,/g, "")) || 0;
      const commission = calculatedCommission || 0;

      try {
        const { data, error } = await supabase
          .from("customers")
          .insert({
            branch: user.branch || "",
            team: user.team || "",
            manager: user.name,
            customer_type: formData.customerType,
            course_type: formData.courseType,
            course: formData.course,
            institution: formData.institution,
            customer_name: formData.customerName,
            contact: formData.contact,
            education: formData.education,
            region: `${formData.region} ${formData.subRegion}`,
            status: "등록완료",
            // 가망고객일 때는 결제 정보를 저장하지 않음
            payment_date:
              formData.customerType === "계약고객"
                ? formData.paymentDate || null
                : null,
            payment_amount:
              formData.customerType === "계약고객" ? paymentAmount : 0,
            commission: formData.customerType === "계약고객" ? commission : 0,
            // 학점은행제 계약고객일 때만 과목분류 정보 저장
            subject_theory_count:
              formData.customerType === "계약고객" &&
              formData.courseType === "학점은행제"
                ? formData.subjectTheoryCount
                : 0,
            subject_face_to_face_count:
              formData.customerType === "계약고객" &&
              formData.courseType === "학점은행제"
                ? formData.subjectFaceToFaceCount
                : 0,
            subject_practice_count:
              formData.customerType === "계약고객" &&
              formData.courseType === "학점은행제"
                ? formData.subjectPracticeCount
                : 0,
            inflow_path: formData.inflowPath,
          })
          .select()
          .single();

        if (error) {
          console.error("CRM 데이터 저장 오류:", error);
          alert("데이터 저장에 실패했습니다.");
          return;
        }

        // 성공적으로 저장되면 데이터 다시 가져오기
        await fetchCRMData();

        // 폼 초기화
        setFormData({
          customerType: "계약고객",
          courseType: "학점은행제",
          course: "사회복지사2급",
          institution: "해밀",
          customerName: "",
          contact: "",
          education: "고등학교 졸업",
          region: "서울",
          subRegion: "도봉구",
          paymentDate: "",
          paymentAmount: "",
          subjectTheoryCount: 0,
          subjectFaceToFaceCount: 0,
          subjectPracticeCount: 0,
          inflowPath: "기타",
        });

        alert("계약고객이 성공적으로 등록되었습니다.");
      } catch (error) {
        console.error("CRM 데이터 저장 오류:", error);
        alert("데이터 저장에 실패했습니다.");
      }
    }
  };

  // 일괄등록 처리
  const handleBulkSubmit = () => {
    setIsBulkUploadOpen(true);
  };

  // 엑셀 다운로드 처리
  const handleExcelDownload = () => {
    try {
      // 필터링된 데이터를 엑셀 형식으로 변환
      const excelData = filteredCRMData.map((item) => ({
        지점: item.branch,
        팀: item.team,
        담당자: item.manager,
        과정분류: item.courseType,
        과정: item.course,
        기관: item.institution,
        고객명: item.customerName,
        연락처: item.contact,
        학력: item.education,
        지역: item.region,
        유입경로: item.inflowPath,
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
        결제일: item.paymentDate,
        결제금액: item.paymentAmount,
        수수료: item.commission,
        등록일: item.registrationDate,
      }));

      // 워크시트 생성
      const ws = XLSX.utils.json_to_sheet(excelData);

      // 열 너비 자동 조정
      const colWidths = [
        { wch: 10 }, // 지점
        { wch: 8 }, // 팀
        { wch: 10 }, // 담당자
        { wch: 12 }, // 과정분류
        { wch: 15 }, // 과정
        { wch: 15 }, // 기관
        { wch: 10 }, // 고객명
        { wch: 15 }, // 연락처
        { wch: 12 }, // 학력
        { wch: 12 }, // 지역
        { wch: 10 }, // 유입경로
        { wch: 15 }, // 과목분류
        { wch: 12 }, // 결제일
        { wch: 12 }, // 결제금액
        { wch: 10 }, // 수수료
        { wch: 12 }, // 등록일
      ];
      ws["!cols"] = colWidths;

      // 워크북 생성
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "계약고객관리");

      // 파일명 생성 (현재 날짜 포함)
      const now = new Date();
      const dateString = now.toISOString().split("T")[0];
      const fileName = `계약고객관리_${dateString}.xlsx`;

      // 엑셀 파일 다운로드
      XLSX.writeFile(wb, fileName);

      alert("엑셀 파일이 성공적으로 다운로드되었습니다.");
    } catch (error) {
      console.error("엑셀 다운로드 오류:", error);
      alert("엑셀 파일 다운로드 중 오류가 발생했습니다.");
    }
  };

  // 수정 기능
  const handleEdit = (id: string) => {
    const item = crmData.find((data) => data.id === id);
    if (item) {
      setFormData({
        customerType: item.customerType || "계약고객",
        courseType: item.courseType,
        course: item.course || "사회복지사2급",
        institution: item.institution,
        customerName: item.customerName,
        contact: item.contact,
        education: item.education,
        region: item.region.split(" ")[0] || "서울",
        subRegion: item.region.split(" ")[1] || "도봉구",
        paymentDate: item.paymentDate,
        paymentAmount: item.paymentAmount.toString(),
        subjectTheoryCount: item.subjectTheoryCount,
        subjectFaceToFaceCount: item.subjectFaceToFaceCount,
        subjectPracticeCount: item.subjectPracticeCount,
        inflowPath: item.inflowPath,
      });
      setEditingItem(id);
    }
  };

  // 수정 완료 처리
  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !user?.name) return;

    const paymentAmount =
      parseInt(formData.paymentAmount.replace(/,/g, "")) || 0;
    const commission = calculatedCommission || 0;

    try {
      const { error } = await supabase
        .from("customers")
        .update({
          customer_type: formData.customerType,
          course_type: formData.courseType,
          course: formData.course,
          institution: formData.institution,
          customer_name: formData.customerName,
          contact: formData.contact,
          education: formData.education,
          region: `${formData.region} ${formData.subRegion}`,
          // 가망고객일 때는 결제 정보를 저장하지 않음
          payment_date:
            formData.customerType === "계약고객"
              ? formData.paymentDate || null
              : null,
          payment_amount:
            formData.customerType === "계약고객" ? paymentAmount : 0,
          commission: formData.customerType === "계약고객" ? commission : 0,
          // 학점은행제 계약고객일 때만 과목분류 정보 저장
          subject_theory_count:
            formData.customerType === "계약고객" &&
            formData.courseType === "학점은행제"
              ? formData.subjectTheoryCount
              : 0,
          subject_face_to_face_count:
            formData.customerType === "계약고객" &&
            formData.courseType === "학점은행제"
              ? formData.subjectFaceToFaceCount
              : 0,
          subject_practice_count:
            formData.customerType === "계약고객" &&
            formData.courseType === "학점은행제"
              ? formData.subjectPracticeCount
              : 0,
          inflow_path: formData.inflowPath,
        })
        .eq("id", editingItem);

      if (error) {
        console.error("CRM 데이터 수정 오류:", error);
        alert("데이터 수정에 실패했습니다.");
        return;
      }

      await fetchCRMData();
      setEditingItem(null);

      // 폼 초기화
      setFormData({
        customerType: "계약고객",
        courseType: "학점은행제",
        course: "사회복지사2급",
        institution: "해밀",
        customerName: "",
        contact: "",
        education: "고등학교 졸업",
        region: "서울",
        subRegion: "도봉구",
        paymentDate: "",
        paymentAmount: "",
        subjectTheoryCount: 0,
        subjectFaceToFaceCount: 0,
        subjectPracticeCount: 0,
        inflowPath: "기타",
      });

      alert("고객 정보가 성공적으로 수정되었습니다.");
    } catch (error) {
      console.error("CRM 데이터 수정 오류:", error);
      alert("데이터 수정에 실패했습니다.");
    }
  };

  // 삭제 기능
  const handleDelete = async (id: string) => {
    if (!confirm("정말로 이 고객 정보를 삭제하시겠습니까?")) return;

    try {
      const { error } = await supabase.from("customers").delete().eq("id", id);

      if (error) {
        console.error("CRM 데이터 삭제 오류:", error);
        alert("데이터 삭제에 실패했습니다.");
        return;
      }

      await fetchCRMData();
      alert("고객 정보가 성공적으로 삭제되었습니다.");
    } catch (error) {
      console.error("CRM 데이터 삭제 오류:", error);
      alert("데이터 삭제에 실패했습니다.");
    }
  };

  // 일괄 삭제 기능
  const handleBulkDelete = async () => {
    if (selectedItems.length === 0) {
      alert("삭제할 항목을 선택해주세요.");
      return;
    }

    if (
      !confirm(
        `선택된 ${selectedItems.length}개의 고객 정보를 삭제하시겠습니까?`
      )
    )
      return;

    try {
      const { error } = await supabase
        .from("customers")
        .delete()
        .in("id", selectedItems);

      if (error) {
        console.error("CRM 데이터 일괄 삭제 오류:", error);
        alert("데이터 삭제에 실패했습니다.");
        return;
      }

      await fetchCRMData();
      setSelectedItems([]);
      setSelectAll(false);
      alert("선택된 고객 정보가 성공적으로 삭제되었습니다.");
    } catch (error) {
      console.error("CRM 데이터 일괄 삭제 오류:", error);
      alert("데이터 삭제에 실패했습니다.");
    }
  };

  // 검색 및 날짜 필터링 기능
  const filteredCRMData = crmData.filter((item) => {
    const searchLower = searchTerm.toLowerCase();
    const matchesSearch =
      item.customerName.toLowerCase().includes(searchLower) ||
      item.contact.includes(searchLower) ||
      item.institution.toLowerCase().includes(searchLower) ||
      item.courseType.toLowerCase().includes(searchLower);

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
      matchesMonth = itemMonth === targetMonth;
    }

    return matchesSearch && matchesYear && matchesMonth;
  });

  // CRM 데이터 페이지네이션 계산
  const totalPages = Math.ceil(filteredCRMData.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentCrmItems = filteredCRMData.slice(startIndex, endIndex);

  // 페이지 변경 함수
  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  // 고객 수 계산
  const totalCustomers = crmData.length;
  const activeCustomers = crmData.filter(
    (item) => item.status === "등록완료"
  ).length;

  // 총 금액 계산
  const totalPaymentAmount = crmData.reduce(
    (sum, item) => sum + (item.paymentAmount || 0),
    0
  );
  const totalCommission = crmData.reduce(
    (sum, item) => sum + (item.commission || 0),
    0
  );

  // 전체 선택 처리
  const handleSelectAll = () => {
    if (selectAll) {
      setSelectedItems([]);
      setSelectAll(false);
    } else {
      setSelectedItems(filteredCRMData.map((item) => item.id));
      setSelectAll(true);
    }
  };

  // 개별 선택 처리
  const handleSelectItem = (id: string) => {
    if (selectedItems.includes(id)) {
      setSelectedItems(selectedItems.filter((item) => item !== id));
      setSelectAll(false);
    } else {
      const newSelectedItems = [...selectedItems, id];
      setSelectedItems(newSelectedItems);
      if (newSelectedItems.length === filteredCRMData.length) {
        setSelectAll(true);
      }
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
              {/* 과정 정보 */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">
                    과정 분류
                  </label>
                  <select
                    className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                    value={formData.courseType}
                    onChange={(e) => {
                      const newCourseType = e.target.value;
                      const availableCourses =
                        getCoursesByCourseType(newCourseType);
                      const availableInstitutions =
                        getInstitutionsByCourseType(newCourseType);

                      setFormData({
                        ...formData,
                        courseType: newCourseType,
                        course: availableCourses[0] || "사회복지사2급",
                        institution: availableInstitutions[0] || "",
                      });
                    }}
                    required
                  >
                    <option value="학점은행제">학점은행제</option>
                    <option value="민간 자격증">민간 자격증</option>
                    <option value="유학">유학</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">
                    과정
                  </label>
                  <select
                    className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                    value={formData.course}
                    onChange={(e) =>
                      setFormData({ ...formData, course: e.target.value })
                    }
                    required
                  >
                    <option value="">선택</option>
                    {getCoursesByCourseType(formData.courseType).map(
                      (course) => (
                        <option key={course} value={course}>
                          {course}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">
                    기관
                  </label>
                  <select
                    className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                    value={formData.institution}
                    onChange={(e) =>
                      setFormData({ ...formData, institution: e.target.value })
                    }
                    required
                  >
                    {getInstitutionsByCourseType(formData.courseType).map(
                      (institution) => (
                        <option key={institution} value={institution}>
                          {institution}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              {/* 고객 정보 */}
              <div className="grid grid-cols-2 gap-3">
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
              </div>

              {/* 최종학력 */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  최종학력 *
                </label>
                <select
                  className="w-full bg-white border-0 rounded-xl px-4 py-3 text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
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
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    지역
                  </label>
                  <select
                    className="w-full bg-white border-0 rounded-xl px-4 py-3 text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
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
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    세부지역
                  </label>
                  <select
                    className="w-full bg-white border-0 rounded-xl px-4 py-3 text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                    value={formData.subRegion}
                    onChange={(e) =>
                      setFormData({ ...formData, subRegion: e.target.value })
                    }
                  >
                    <option value="도봉구">도봉구</option>
                    <option value="강남구">강남구</option>
                    <option value="서초구">서초구</option>
                    <option value="마포구">마포구</option>
                    <option value="종로구">종로구</option>
                  </select>
                </div>
              </div>

              {/* 유입경로 */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  유입경로
                </label>
                <select
                  className="w-full bg-white border-0 rounded-xl px-4 py-3 text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.inflowPath}
                  onChange={(e) =>
                    setFormData({ ...formData, inflowPath: e.target.value })
                  }
                >
                  <option value="기타">기타</option>
                  <option value="제휴카페">제휴카페</option>
                  <option value="블로그">블로그</option>
                  <option value="인스타">인스타</option>
                  <option value="유튜브">유튜브</option>
                </select>
              </div>

              {/* 결제 정보 (CRM에서는 계약고객만 등록하므로 항상 표시) */}
              {
                <>
                  {/* 결제일자 */}
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      결제일자
                    </label>
                    <input
                      type="date"
                      className="w-full bg-white border-0 rounded-xl px-4 py-3 text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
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
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      결제금액
                    </label>
                    <input
                      type="text"
                      className="w-full bg-white border-0 rounded-xl px-4 py-3 text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                      value={formData.paymentAmount}
                      onChange={(e) => {
                        const value = e.target.value.replace(/[^0-9]/g, "");
                        setFormData({ ...formData, paymentAmount: value });
                      }}
                      placeholder="600,000"
                    />
                    {formData.paymentAmount && (
                      <div className="mt-3 p-3 bg-blue-50 rounded-xl border border-blue-100">
                        <div className="text-sm text-blue-600 font-semibold">
                          예상 수당:{" "}
                          {calculatedCommission
                            ? calculatedCommission.toLocaleString() + "원"
                            : "수당 기준 없음"}
                        </div>
                        {calculatedCommission && (
                          <div className="text-xs text-blue-500 mt-1">
                            기관: {formData.institution} | 금액:{" "}
                            {formData.paymentAmount}원
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 과목분류 (학점은행제 계약고객일 때만 표시) */}
                  {formData.courseType === "학점은행제" && (
                    <div className=" ">
                      <h4 className="text-sm font-semibold  mb-3">
                        과목분류 (학점은행제)
                      </h4>
                      <div className="grid grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-medium  mb-1">
                            이론과목
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="8"
                            className={`w-full border-0 rounded-lg px-3 py-2 text-sm transition-all shadow-sm ${
                              formData.subjectFaceToFaceCount > 0 ||
                              formData.subjectPracticeCount > 0
                                ? "bg-gray-100 text-gray-400 cursor-not-allowed"
                                : "bg-white text-gray-700 focus:ring-2 focus:ring-green-500 focus:bg-white"
                            }`}
                            value={formData.subjectTheoryCount}
                            onChange={(e) => {
                              if (
                                formData.subjectFaceToFaceCount === 0 &&
                                formData.subjectPracticeCount === 0
                              ) {
                                const newTheoryCount =
                                  parseInt(e.target.value) || 0;
                                setFormData({
                                  ...formData,
                                  subjectTheoryCount: Math.min(
                                    newTheoryCount,
                                    8
                                  ),
                                });
                              }
                            }}
                            placeholder="0"
                            disabled={
                              formData.subjectFaceToFaceCount > 0 ||
                              formData.subjectPracticeCount > 0
                            }
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium  mb-1">
                            대면과목
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="8"
                            className={`w-full border-0 rounded-lg px-3 py-2 text-sm transition-all shadow-sm ${
                              formData.subjectTheoryCount > 0 ||
                              formData.subjectPracticeCount > 0
                                ? "bg-gray-100 text-gray-400 cursor-not-allowed"
                                : "bg-white text-gray-700 focus:ring-2 focus:ring-green-500 focus:bg-white"
                            }`}
                            value={formData.subjectFaceToFaceCount}
                            onChange={(e) => {
                              if (
                                formData.subjectTheoryCount === 0 &&
                                formData.subjectPracticeCount === 0
                              ) {
                                const value = parseInt(e.target.value) || 0;
                                setFormData({
                                  ...formData,
                                  subjectFaceToFaceCount: Math.min(value, 8),
                                });
                              }
                            }}
                            placeholder="0"
                            disabled={
                              formData.subjectTheoryCount > 0 ||
                              formData.subjectPracticeCount > 0
                            }
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium  mb-1">
                            실습과목
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="1"
                            className={`w-full border-0 rounded-lg px-3 py-2 text-sm transition-all shadow-sm ${
                              formData.subjectTheoryCount > 0 ||
                              formData.subjectFaceToFaceCount > 0
                                ? "bg-gray-100 text-gray-400 cursor-not-allowed"
                                : "bg-white text-gray-700 focus:ring-2 focus:ring-green-500 focus:bg-white"
                            }`}
                            value={formData.subjectPracticeCount}
                            onChange={(e) => {
                              if (
                                formData.subjectTheoryCount === 0 &&
                                formData.subjectFaceToFaceCount === 0
                              ) {
                                const value = parseInt(e.target.value) || 0;
                                setFormData({
                                  ...formData,
                                  subjectPracticeCount: Math.min(value, 1),
                                });
                              }
                            }}
                            placeholder="0"
                            disabled={
                              formData.subjectTheoryCount > 0 ||
                              formData.subjectFaceToFaceCount > 0
                            }
                          />
                        </div>
                      </div>

                      <div className="mt-1 text-xs text-orange-600">
                        ⚠️ 이론, 대면, 실습 중 하나만 선택 가능합니다
                      </div>
                    </div>
                  )}
                </>
              }

              {/* 버튼 */}
              <div className="flex space-x-3 pt-6">
                <button
                  type="button"
                  onClick={handleBulkSubmit}
                  className="flex-1 bg-gray-100 text-gray-700 py-3 px-4 rounded-xl hover:bg-gray-200 transition-all font-semibold shadow-sm"
                >
                  일괄등록
                </button>
                {editingItem ? (
                  <>
                    <button
                      type="submit"
                      className="flex-1 bg-green-500 text-white py-3 px-4 rounded-xl hover:bg-green-600 transition-all font-semibold shadow-sm"
                    >
                      수정
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(null);
                        setFormData({
                          customerType: "계약고객",
                          courseType: "학점은행제",
                          course: "사회복지사2급",
                          institution: "해밀",
                          customerName: "",
                          contact: "",
                          education: "고등학교 졸업",
                          region: "서울",
                          subRegion: "도봉구",
                          paymentDate: "",
                          paymentAmount: "",
                          subjectTheoryCount: 0,
                          subjectFaceToFaceCount: 0,
                          subjectPracticeCount: 0,
                          inflowPath: "기타",
                        });
                      }}
                      className="flex-1 bg-gray-100 text-gray-700 py-3 px-4 rounded-xl hover:bg-gray-200 transition-all font-semibold shadow-sm"
                    >
                      취소
                    </button>
                  </>
                ) : (
                  <button
                    type="submit"
                    className="flex-1 bg-blue-500 text-white py-3 px-4 rounded-xl hover:bg-blue-600 transition-all font-semibold shadow-sm"
                  >
                    등록
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* 기관별 적용 수당 */}
          <div className="mt-4">
            <details className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
              <summary className="px-4 py-3 cursor-pointer hover:bg-gray-50 transition-colors font-semibold text-gray-700">
                기관별 수당 정보
              </summary>
              <div className="border-t border-gray-100">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-gray-50">
                        <th className="px-3 py-2 text-left font-medium text-gray-600">
                          과정
                        </th>
                        <th className="px-3 py-2 text-left font-medium text-gray-600">
                          기관
                        </th>
                        <th className="px-3 py-2 text-center font-medium text-gray-600">
                          기본금액
                        </th>
                        <th className="px-3 py-2 text-center font-medium text-gray-600">
                          수당
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {commissionRates.map((rate, index) => (
                        <tr
                          key={index}
                          className="border-b border-gray-100 hover:bg-gray-50 transition-colors"
                        >
                          <td className="px-3 py-2 text-gray-900">
                            {rate.courseType}
                          </td>
                          <td className="px-3 py-2 text-gray-900">
                            {rate.institution}
                          </td>
                          <td className="px-3 py-2 text-center text-gray-900">
                            {rate.baseAmount.toLocaleString()}원
                          </td>
                          <td className="px-3 py-2 text-center font-semibold text-blue-600">
                            {rate.commission.toLocaleString()}원
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </details>
          </div>
        </div>

        {/* 오른쪽 메인 콘텐츠 */}
        <div className="flex-1 p-8 overflow-y-auto min-w-0">
          {/* 요약 정보 - 맨 위로 이동 */}

          {/* 필터 및 액션 */}
          <div className="mb-8 flex justify-between items-center">
            <div className="flex space-x-4">
              <select
                className="bg-white border-0 rounded-xl px-4 py-3 text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                value={filters.year}
                onChange={(e) =>
                  setFilters({ ...filters, year: e.target.value })
                }
              >
                <option value="2025">2025</option>
                <option value="2026">2026</option>
                <option value="2027">2027</option>
              </select>
              <select
                className="bg-white border-0 rounded-xl px-4 py-3 text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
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
              <input
                type="text"
                placeholder="고객명, 연락처, 기관명으로 검색..."
                className="bg-white border-0 rounded-xl px-4 py-3 text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm w-80 text-sm"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />

              {/* 수익 정보 - 검색 필드 옆에 작게 표시 */}
              <div className="flex gap-4 items-center">
                <div className="flex items-center gap-1 text-lg text-gray-600">
                  <span className="font-medium">총결제:</span>
                  <span className="font-semibold text-gray-900">
                    {totalPaymentAmount.toLocaleString()}원
                  </span>
                </div>
                <div className="flex items-center gap-1 text-lg text-gray-600">
                  <span className="font-medium">총수당:</span>
                  <span className="font-semibold text-gray-900">
                    {totalCommission.toLocaleString()}원
                  </span>
                </div>
              </div>
            </div>
            <div className="flex space-x-3">
              <button
                onClick={handleExcelDownload}
                disabled={filteredCRMData.length === 0}
                className={`px-6 py-3 rounded-xl transition-all font-semibold shadow-sm ${
                  filteredCRMData.length === 0
                    ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                    : "bg-blue-500 text-white hover:bg-blue-600"
                }`}
              >
                엑셀 다운로드
              </button>
              {selectedItems.length > 0 && (
                <>
                  <button
                    onClick={handleBulkDelete}
                    className="bg-red-500 text-white px-6 py-3 rounded-xl hover:bg-red-600 transition-all font-semibold shadow-sm"
                  >
                    선택 삭제 ({selectedItems.length})
                  </button>
                  <button
                    onClick={() => {
                      if (selectedItems.length === 1) {
                        // 단일 항목 수정
                        handleEdit(selectedItems[0]);
                      } else {
                        // 다중 항목 수정 불가
                        alert(
                          "수정은 하나씩만 가능합니다. 하나의 항목만 선택해주세요."
                        );
                      }
                    }}
                    className={`px-6 py-3 rounded-xl transition-all font-semibold shadow-sm ${
                      selectedItems.length === 1
                        ? "bg-green-500 text-white hover:bg-green-600"
                        : "bg-gray-300 text-gray-500 cursor-not-allowed"
                    }`}
                    disabled={selectedItems.length !== 1}
                  >
                    수정
                  </button>
                </>
              )}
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
                        checked={selectAll}
                        onChange={handleSelectAll}
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      />
                    </th>

                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700">
                      지점
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700">
                      팀
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700">
                      담당자
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700">
                      과정분류
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700">
                      과정
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700">
                      기관
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700">
                      고객명
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700">
                      연락처
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700">
                      학력
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700">
                      지역
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700">
                      유입경로
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700">
                      과목분류
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700">
                      결제일
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700">
                      금액/수당
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-100">
                  {currentCrmItems.map((item, index) => (
                    <tr
                      key={item.id}
                      className="hover:bg-gray-50 transition-colors"
                    >
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        <input
                          type="checkbox"
                          checked={selectedItems.includes(item.id)}
                          onChange={() => handleSelectItem(item.id)}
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
                        {item.courseType}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.course || "미선택"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {getInstitutionAbbreviation(item.institution)}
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
                        <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-800">
                          {item.inflowPath}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.courseType === "학점은행제" ? (
                          <div className="text-xs space-y-1">
                            {item.subjectTheoryCount > 0 && (
                              <div className="text-blue-600 font-medium">
                                이론: {item.subjectTheoryCount}
                              </div>
                            )}
                            {item.subjectFaceToFaceCount > 0 && (
                              <div className="text-blue-600 font-medium">
                                대면: {item.subjectFaceToFaceCount}
                              </div>
                            )}
                            {item.subjectPracticeCount > 0 && (
                              <div className="text-blue-600 font-medium">
                                실습: {item.subjectPracticeCount}
                              </div>
                            )}
                            {item.subjectTheoryCount === 0 &&
                              item.subjectFaceToFaceCount === 0 &&
                              item.subjectPracticeCount === 0 && (
                                <div className="text-gray-400">미입력</div>
                              )}
                          </div>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.paymentDate || "-"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        <div className="space-y-1">
                          <div className="text-gray-900">
                            {item.paymentAmount
                              ? `${item.paymentAmount.toLocaleString()}원`
                              : "-"}
                          </div>
                          <div className="text-blue-600 font-medium">
                            {item.commission
                              ? `${item.commission.toLocaleString()}원`
                              : "-"}
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* CRM 데이터 페이지네이션 */}
          {filteredCRMData.length > 0 && totalPages > 1 && (
            <div className="mt-6 flex justify-center">
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => handlePageChange(1)}
                  disabled={currentPage === 1}
                  className="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  |◀
                </button>
                <button
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1}
                  className="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  &lt;
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                  (page) => (
                    <button
                      key={page}
                      onClick={() => handlePageChange(page)}
                      className={`px-3 py-2 text-sm font-medium rounded-md ${
                        currentPage === page
                          ? "bg-blue-600 text-white"
                          : "text-gray-500 bg-white border border-gray-300 hover:bg-gray-50"
                      }`}
                    >
                      {page}
                    </button>
                  )
                )}
                <button
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  className="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  &gt;
                </button>
                <button
                  onClick={() => handlePageChange(totalPages)}
                  disabled={currentPage === totalPages}
                  className="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  ▶|
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 일괄등록 모달 */}
      <BulkUploadModal
        isOpen={isBulkUploadOpen}
        onClose={() => setIsBulkUploadOpen(false)}
        onSuccess={() => {
          fetchCRMData();
          setIsBulkUploadOpen(false);
        }}
        user={user}
      />
    </div>
  );
}
