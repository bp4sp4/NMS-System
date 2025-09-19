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
  const [subjectCommissions, setSubjectCommissions] = useState({
    theory: 0,
    faceToFace: 0,
    practice: 0,
  });

  // 자동완성을 위한 상태
  const [showInstitutionDropdown, setShowInstitutionDropdown] = useState(false);
  const [showCourseTypeDropdown, setShowCourseTypeDropdown] = useState(false);
  const [showCourseDropdown, setShowCourseDropdown] = useState(false);
  const [institutionSearchTerm, setInstitutionSearchTerm] = useState("");
  const [courseTypeSearchTerm, setCourseTypeSearchTerm] = useState("");
  const [courseSearchTerm, setCourseSearchTerm] = useState("");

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

        if (paymentAmountNum > 0) {
          // 과목당 금액 계산
          const amountPerSubject = paymentAmountNum / totalSubjects;

          // 과목당 금액으로 수당 계산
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
      "이젠",
      "문헌정보",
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
                    }}
                    onFocus={() => setShowInstitutionDropdown(true)}
                    onBlur={() =>
                      setTimeout(() => setShowInstitutionDropdown(false), 200)
                    }
                    placeholder="기관명을 입력하세요"
                    required
                  />
                  {showInstitutionDropdown &&
                    getFilteredInstitutions().length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {getFilteredInstitutions().map((institution) => (
                          <div
                            key={institution}
                            className="px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 cursor-pointer"
                            onClick={() => {
                              const availableCourseTypes =
                                getCourseTypesByInstitution(institution);
                              const firstCourseType =
                                availableCourseTypes[0] || "";
                              const firstCourse =
                                getCoursesByCourseType(
                                  firstCourseType,
                                  institution
                                )[0] || "사회복지사2급";
                              setFormData({
                                ...formData,
                                institution: institution,
                                courseType: firstCourseType,
                                course: firstCourse,
                              });
                              setCourseTypeSearchTerm(firstCourseType);
                              setCourseSearchTerm(firstCourse);
                              setInstitutionSearchTerm(institution);
                              setShowInstitutionDropdown(false);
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
                      const availableCourses = getCoursesByCourseType(
                        value,
                        formData.institution
                      );
                      setFormData({
                        ...formData,
                        courseType: value,
                        course: availableCourses[0] || "사회복지사2급",
                      });
                      setCourseSearchTerm(
                        availableCourses[0] || "사회복지사2급"
                      );
                      setCourseTypeSearchTerm(value);
                      setShowCourseTypeDropdown(true);
                    }}
                    onFocus={() => setShowCourseTypeDropdown(true)}
                    onBlur={() =>
                      setTimeout(() => setShowCourseTypeDropdown(false), 200)
                    }
                    placeholder="과정분류를 입력하세요"
                    required
                    disabled={!formData.institution}
                  />
                  {showCourseTypeDropdown &&
                    getFilteredCourseTypes().length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {getFilteredCourseTypes().map((courseType) => (
                          <div
                            key={courseType}
                            className="px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 cursor-pointer"
                            onClick={() => {
                              const availableCourses = getCoursesByCourseType(
                                courseType,
                                formData.institution
                              );
                              setFormData({
                                ...formData,
                                courseType: courseType,
                                course: availableCourses[0] || "사회복지사2급",
                              });
                              setCourseSearchTerm(
                                availableCourses[0] || "사회복지사2급"
                              );
                              setCourseTypeSearchTerm(courseType);
                              setShowCourseTypeDropdown(false);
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
                    }}
                    onFocus={() => setShowCourseDropdown(true)}
                    onBlur={() =>
                      setTimeout(() => setShowCourseDropdown(false), 200)
                    }
                    placeholder="세부과정명을 입력하세요"
                    required
                    disabled={!formData.courseType}
                  />
                  {showCourseDropdown &&
                    formData.courseType &&
                    getFilteredCourses().length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {getFilteredCourses().map((course) => (
                          <div
                            key={course}
                            className="px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 cursor-pointer"
                            onClick={() => {
                              setFormData({
                                ...formData,
                                course: course,
                              });
                              setCourseSearchTerm(course);
                              setShowCourseDropdown(false);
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
                  value={formData.paymentDate}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      paymentDate: e.target.value,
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
                    {/* 다른 지역들도 동일하게 추가 가능 */}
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
                    {formData.paymentAmount && calculatedCommission !== null ? (
                      <>
                        <div className="text-xs text-blue-600 font-medium">
                          예상 수당:{" "}
                          <span className="text-blue-800 font-bold">
                            {calculatedCommission.toLocaleString()}원
                          </span>
                        </div>
                        <div className="text-xs text-blue-500 mt-1">
                          {formData.institution} 기준 {formData.paymentAmount}원
                          → {calculatedCommission.toLocaleString()}원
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
                                {Math.round(amountPerSubject).toLocaleString()}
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
                  className="flex-1 bg-blue-500 text-white py-3 px-4 rounded-xl hover:bg-blue-600 transition-all font-semibold shadow-sm"
                >
                  {editingItem ? "수정" : "등록"}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* 오른쪽 메인 콘텐츠 */}
        <div className="flex-1 p-8 overflow-y-auto min-w-0">
          {/* 헤더 */}
          <div className="mb-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold text-gray-900">Sales</h2>
              <div className="flex items-center space-x-4">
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
                    <option value="2024">2024</option>
                    <option value="2025">2025</option>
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
              </div>
              <div className="flex items-center space-x-3">
                <button
                  onClick={() => setIsBulkUploadOpen(true)}
                  className="bg-blue-500 text-white px-4 py-2 rounded-lg hover:bg-blue-600 transition-all font-semibold shadow-sm"
                >
                  일괄등록
                </button>
                <button
                  onClick={() => {
                    // 엑셀 다운로드 로직
                  }}
                  className="bg-green-500 text-white px-4 py-2 rounded-lg hover:bg-green-600 transition-all font-semibold shadow-sm"
                >
                  엑셀 다운로드
                </button>
              </div>
            </div>

            <div className="flex justify-between items-center mb-4">
              <div className="text-sm text-gray-600">
                총 {crmData.length}건의 데이터
              </div>
              {selectedItems.length > 0 && (
                <div className="flex items-center space-x-3">
                  <span className="text-sm text-gray-600">
                    {selectedItems.length}개 선택됨
                  </span>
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
                    className="bg-red-500 text-white px-4 py-2 rounded-lg hover:bg-red-600 transition-all font-semibold shadow-sm"
                  >
                    선택 삭제 ({selectedItems.length})
                  </button>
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
                        ? "bg-green-500 text-white hover:bg-green-600"
                        : "bg-gray-300 text-gray-500 cursor-not-allowed"
                    }`}
                    disabled={selectedItems.length !== 1}
                  >
                    수정
                  </button>
                </div>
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
                        onChange={() => setSelectAll(!selectAll)}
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
                  {crmData.map((item, index) => (
                    <tr
                      key={item.id}
                      className="hover:bg-gray-50 transition-colors"
                    >
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        <input
                          type="checkbox"
                          checked={selectedItems.includes(item.id)}
                          onChange={() => {
                            if (selectedItems.includes(item.id)) {
                              setSelectedItems(
                                selectedItems.filter((id) => id !== item.id)
                              );
                            } else {
                              setSelectedItems([...selectedItems, item.id]);
                            }
                          }}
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
                        {item.paymentDate || "-"}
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
          {crmData.length > 0 && (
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
                  { length: Math.ceil(crmData.length / itemsPerPage) },
                  (_, i) => i + 1
                ).map((page) => (
                  <button
                    key={page}
                    onClick={() => setCurrentPage(page)}
                    className={`px-3 py-2 text-sm font-medium rounded-md ${
                      currentPage === page
                        ? "bg-blue-600 text-white"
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
                        Math.ceil(crmData.length / itemsPerPage),
                        currentPage + 1
                      )
                    )
                  }
                  disabled={
                    currentPage === Math.ceil(crmData.length / itemsPerPage)
                  }
                  className="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  &gt;
                </button>
                <button
                  onClick={() =>
                    setCurrentPage(Math.ceil(crmData.length / itemsPerPage))
                  }
                  disabled={
                    currentPage === Math.ceil(crmData.length / itemsPerPage)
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
    </div>
  );
}
