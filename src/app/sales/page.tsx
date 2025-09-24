"use client";

import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useMemo } from "react";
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
  studentId: string;
  paymentAmount: number;
  commission: number;
  // 학점은행제 계약고객용 필드들
  subjectTheoryCount: number;
  subjectFaceToFaceCount: number;
  subjectPracticeCount: number;
  inflowPath: string;
  // 환불 상태
  refund_status?: string;
}

export default function CRMPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [filters, setFilters] = useState({
    year: new Date().getFullYear().toString(),
    month: (new Date().getMonth() + 1).toString() + "월",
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
    studentId: "", // 학생아이디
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
  const [commissionMessage, setCommissionMessage] = useState<string>("");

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
    });
    setCalculatedCommission(null);
    setInstitutionSearchTerm("");
    setCourseTypeSearchTerm("");
    setCourseSearchTerm("");
    setRegionSearchTerm("");
    setSubRegionSearchTerm("");
  };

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
          notes: "",
          paymentDate: item.payment_date || "",
          classStartDate: item.class_start_date || "",
          studentId: item.student_id || "",
          paymentAmount: item.payment_amount || 0,
          commission: item.commission || 0,
          // 학점은행제 계약고객용 필드들
          subjectTheoryCount: item.subject_theory_count || 0,
          subjectFaceToFaceCount: item.subject_face_to_face_count || 0,
          subjectPracticeCount: item.subject_practice_count || 0,
          inflowPath: item.inflow_path || "기타",
          // 환불 상태
          refund_status: item.refund_status || "none",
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

      // 과목 수 계산
      const totalSubjects = Math.min(
        formData.subjectTheoryCount +
          formData.subjectFaceToFaceCount +
          formData.subjectPracticeCount,
        8
      );

      // 기관별 모든 수당 규칙 금액의 1~8배만 허용
      const institutionBaseAmounts: { [key: string]: number[] } = {
        "뉴엠 경찰": [126000, 147000, 168000, 210000],
        "뉴엠 소방": [126000, 147000, 168000, 210000],
        "뉴엠 전기": [126000, 147000, 168000, 210000],
        "뉴엠 한국어": [75000, 90000, 105000, 120000, 150000],
        "드림 미용": [75000, 90000, 105000, 120000, 150000],
        "드림 원격": [75000, 90000, 105000, 120000, 150000],
        "드림 한국어": [75000, 90000, 105000, 120000, 150000],
        드림원격: [75000, 90000, 105000, 120000, 150000],
        "라인 원격": [75000, 90000, 105000, 120000, 150000],
        서사에: [75000, 90000, 105000, 120000, 150000],
        서사평: [75000, 90000, 105000, 120000, 150000],
        "서사평 대면": [120000, 150000, 180000],
        아이티뱅크: [120000, 150000],
        영산대: [75000, 90000, 105000, 120000, 150000],
        올티칭: [75000, 90000, 105000, 150000],
        올패스: [75000, 90000, 105000, 120000, 150000],
        "이젠 대면": [120000, 150000],
        "이젠 문헌정보": [160000],
        "이젠 에듀": [75000, 90000, 105000, 120000, 150000],
        케이스터디: [75000, 90000, 105000, 120000, 150000],
        해밀: [75000, 90000, 105000, 120000, 150000],
      };

      const baseAmounts = institutionBaseAmounts[formData.institution];
      if (baseAmounts) {
        // 모든 기준 금액의 1~8배만 허용
        const allowedAmounts: number[] = [];
        baseAmounts.forEach((baseAmount) => {
          for (let i = 1; i <= 8; i++) {
            allowedAmounts.push(baseAmount * i);
          }
        });

        if (!allowedAmounts.includes(paymentAmountNum)) {
          const baseAmountStr = baseAmounts
            .map((a) => a.toLocaleString())
            .join(", ");
          alert(
            `${formData.institution} 기관은 ${baseAmountStr}원의 1~8배 금액만 허용됩니다`
          );
          return;
        } else {
          // 금액과 과목수가 일치하는지 검증
          let isValidSubjectCount = false;
          let expectedSubjectCount = 0;

          baseAmounts.forEach((baseAmount) => {
            for (let i = 1; i <= 8; i++) {
              if (paymentAmountNum === baseAmount * i) {
                if (totalSubjects === i) {
                  isValidSubjectCount = true;
                }
                expectedSubjectCount = i;
              }
            }
          });

          if (!isValidSubjectCount && expectedSubjectCount > 0) {
            alert(
              `${paymentAmountNum.toLocaleString()}원은 과목수 ${expectedSubjectCount}개와 일치해야 합니다 (현재: ${totalSubjects}개)`
            );
            return;
          }
        }
      }

      const { data, error } = await supabase.from("customers").insert([
        {
          branch: user.branch,
          team: user.team,
          manager: user.name,
          customer_type: "계약고객",
          course_type: formData.courseType || "학점은행제",
          detail_course: formData.course,
          institution: formData.institution,
          customer_name: formData.customerName,
          contact: formData.contact,
          education: formData.education,
          region: formData.region,
          sub_region: formData.subRegion,
          payment_date: formData.paymentDate,
          class_start_date: formData.classStartDate,
          student_id: formData.studentId,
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
        console.error("오류 상세:", JSON.stringify(error, null, 2));
        alert(`등록 중 오류가 발생했습니다: ${error.message}`);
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
        studentId: "",
        paymentAmount: "",
        subjectTheoryCount: 0,
        subjectFaceToFaceCount: 0,
        subjectPracticeCount: 0,
        inflowPath: "기타",
      });

      // 자동완성 검색어 초기화
      setInstitutionSearchTerm("");
      setCourseTypeSearchTerm("");
      setCourseSearchTerm("");
      setRegionSearchTerm("서울");
      setSubRegionSearchTerm("도봉구");
      setShowInstitutionDropdown(false);
      setShowCourseTypeDropdown(false);
      setShowCourseDropdown(false);
      setShowRegionDropdown(false);
      setShowSubRegionDropdown(false);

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
          course_type: formData.courseType || "학점은행제",
          detail_course: formData.course,
          institution: formData.institution,
          customer_name: formData.customerName,
          contact: formData.contact,
          education: formData.education,
          region: formData.region,
          sub_region: formData.subRegion,
          payment_date: formData.paymentDate,
          class_start_date: formData.classStartDate,
          student_id: formData.studentId,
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
        studentId: "",
        paymentAmount: "",
        subjectTheoryCount: 0,
        subjectFaceToFaceCount: 0,
        subjectPracticeCount: 0,
        inflowPath: "기타",
      });

      // 자동완성 검색어 초기화
      setInstitutionSearchTerm("");
      setCourseTypeSearchTerm("");
      setCourseSearchTerm("");
      setRegionSearchTerm("서울");
      setSubRegionSearchTerm("도봉구");
      setShowInstitutionDropdown(false);
      setShowCourseTypeDropdown(false);
      setShowCourseDropdown(false);
      setShowRegionDropdown(false);
      setShowSubRegionDropdown(false);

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
      studentId: item.studentId || "",
      paymentAmount: item.paymentAmount.toString(),
      subjectTheoryCount: item.subjectTheoryCount,
      subjectFaceToFaceCount: item.subjectFaceToFaceCount,
      subjectPracticeCount: item.subjectPracticeCount,
      inflowPath: item.inflowPath,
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

        // 기관별 모든 수당 규칙 금액의 1~8배만 허용
        const institutionBaseAmounts: { [key: string]: number[] } = {
          "뉴엠 경찰": [126000, 147000, 168000, 210000],
          "뉴엠 소방": [126000, 147000, 168000, 210000],
          "뉴엠 전기": [126000, 147000, 168000, 210000],
          "뉴엠 한국어": [75000, 90000, 105000, 120000, 150000],
          "드림 미용": [75000, 90000, 105000, 120000, 150000],
          "드림 원격": [75000, 90000, 105000, 120000, 150000],
          "드림 한국어": [75000, 90000, 105000, 120000, 150000],
          드림원격: [75000, 90000, 105000, 120000, 150000],
          "라인 원격": [75000, 90000, 105000, 120000, 150000],
          서사에: [75000, 90000, 105000, 120000, 150000],
          서사평: [75000, 90000, 105000, 120000, 150000],
          "서사평 대면": [120000, 150000, 180000],
          아이티뱅크: [120000, 150000],
          영산대: [75000, 90000, 105000, 120000, 150000],
          올티칭: [75000, 90000, 105000, 150000],
          올패스: [75000, 90000, 105000, 120000, 150000],
          "이젠 대면": [120000, 150000],
          "이젠 문헌정보": [160000],
          "이젠 에듀": [75000, 90000, 105000, 120000, 150000],
          케이스터디: [75000, 90000, 105000, 120000, 150000],
          해밀: [75000, 90000, 105000, 120000, 150000],
        };

        const baseAmounts = institutionBaseAmounts[formData.institution];
        if (baseAmounts) {
          // 모든 기준 금액의 1~8배만 허용
          const allowedAmounts: number[] = [];
          baseAmounts.forEach((baseAmount) => {
            for (let i = 1; i <= 8; i++) {
              allowedAmounts.push(baseAmount * i);
            }
          });

          if (!allowedAmounts.includes(paymentAmountNum)) {
            // 허용되지 않는 금액 시 수당 계산하지 않음
            setCalculatedCommission(null);
          } else {
            // 금액과 과목수가 일치하는지 검증
            let isValidSubjectCount = false;
            let expectedSubjectCount = 0;

            baseAmounts.forEach((baseAmount) => {
              for (let i = 1; i <= 8; i++) {
                if (paymentAmountNum === baseAmount * i) {
                  if (totalSubjects === i) {
                    isValidSubjectCount = true;
                  }
                  expectedSubjectCount = i;
                }
              }
            });

            if (!isValidSubjectCount && expectedSubjectCount > 0) {
              // 과목수가 맞지 않으면 수당 계산하지 않음
              setCalculatedCommission(null);
              setCommissionMessage(
                `⚠️ 금액과 과목수를 확인해주세요. ${paymentAmountNum.toLocaleString()}원은 과목수 ${expectedSubjectCount}개와 일치해야 합니다.`
              );
            } else if (paymentAmountNum > 0 && totalSubjects > 0) {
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
                setCommissionMessage("");
              } else {
                setCalculatedCommission(0);
                setCommissionMessage("수수료 계산에 실패했습니다.");
              }
            } else if (paymentAmountNum > 0 && totalSubjects < 1) {
              // 과목 수가 1 미만일 때는 수당 계산하지 않음
              setCalculatedCommission(null);
              setCommissionMessage("과목수를 입력해주세요.");
            } else {
              // 결제금액이 없으면 null로 설정하여 "금액을 입력하세요" 메시지 표시
              setCalculatedCommission(null);
              setCommissionMessage("결제금액을 입력해주세요.");
            }
          }
        } else if (paymentAmountNum > 0 && totalSubjects > 0) {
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
            setCommissionMessage("");
          } else {
            setCalculatedCommission(0);
            setCommissionMessage("수수료 계산에 실패했습니다.");
          }
        } else if (paymentAmountNum > 0 && totalSubjects < 1) {
          // 과목 수가 1 미만일 때는 수당 계산하지 않음
          setCalculatedCommission(null);
          setCommissionMessage("과목수를 입력해주세요.");
        } else {
          // 결제금액이 없으면 null로 설정하여 "금액을 입력하세요" 메시지 표시
          setCalculatedCommission(null);
          setCommissionMessage("결제금액을 입력해주세요.");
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
      "이젠 에듀",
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
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-gray-900">매출 등록</h3>
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-1.5 text-sm font-medium text-[#64748b]  border border-[0.1] rounded-lg hover:bg-gray-300 hover:text-gray-700 transition-colors focus:outline-none focus:ring-2 focus:ring-gray-300 cursor-pointer"
              >
                초기화
              </button>
            </div>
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

              {/* 학생아이디 */}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  학생아이디
                </label>
                <input
                  type="text"
                  className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.studentId}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      studentId: e.target.value,
                    })
                  }
                  placeholder="학생아이디를 입력하세요"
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
                <div className="relative">
                  <label className="block text-xs font-medium text-gray-600 mb-1">
                    지역
                  </label>
                  <input
                    type="text"
                    className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                    placeholder="지역을 입력하세요"
                    value={regionSearchTerm}
                    onChange={(e) => {
                      setRegionSearchTerm(e.target.value);
                      setShowRegionDropdown(true);
                      setRegionSelectedIndex(-1);
                    }}
                    onFocus={() => setShowRegionDropdown(true)}
                    onKeyDown={handleRegionKeyDown}
                  />
                  {showRegionDropdown && getFilteredRegions().length > 0 && (
                    <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                      {getFilteredRegions().map((region, index) => (
                        <div
                          key={region}
                          className={`px-3 py-2 text-sm cursor-pointer hover:bg-blue-50 ${
                            index === regionSelectedIndex ? "bg-blue-100" : ""
                          }`}
                          onClick={() => {
                            setFormData({
                              ...formData,
                              region: region,
                              subRegion: "", // 지역이 바뀌면 세부지역 초기화
                            });
                            setRegionSearchTerm(region);
                            setSubRegionSearchTerm("");
                            setShowRegionDropdown(false);
                            setRegionSelectedIndex(-1);
                          }}
                        >
                          {region}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="relative">
                  <label className="block text-xs font-medium text-gray-600 mb-1">
                    세부지역
                  </label>
                  <input
                    type="text"
                    className="w-full bg-white border-0 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
                    placeholder="세부지역을 입력하세요"
                    value={subRegionSearchTerm}
                    onChange={(e) => {
                      setSubRegionSearchTerm(e.target.value);
                      setShowSubRegionDropdown(true);
                      setSubRegionSelectedIndex(-1);
                    }}
                    onFocus={() => setShowSubRegionDropdown(true)}
                    onKeyDown={handleSubRegionKeyDown}
                  />
                  {showSubRegionDropdown &&
                    getFilteredSubRegions().length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {getFilteredSubRegions().map((subRegion, index) => (
                          <div
                            key={subRegion}
                            className={`px-3 py-2 text-sm cursor-pointer hover:bg-blue-50 ${
                              index === subRegionSelectedIndex
                                ? "bg-blue-100"
                                : ""
                            }`}
                            onClick={() => {
                              setFormData({
                                ...formData,
                                subRegion: subRegion,
                              });
                              setSubRegionSearchTerm(subRegion);
                              setShowSubRegionDropdown(false);
                              setSubRegionSelectedIndex(-1);
                            }}
                          >
                            {subRegion}
                          </div>
                        ))}
                      </div>
                    )}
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
                {/* 예상 수수료 표시 */}
                {formData.institution && (
                  <div
                    className={`mt-2 p-2 border rounded-lg ${
                      calculatedCommission !== null && calculatedCommission > 0
                        ? "bg-blue-50 border-blue-200"
                        : "bg-red-50 border-red-200"
                    }`}
                  >
                    {formData.paymentAmount ? (
                      calculatedCommission !== null &&
                      calculatedCommission > 0 ? (
                        <>
                          <div className="text-xs text-blue-600 font-medium">
                            예상 수수료:{" "}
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
                        <div className="text-xs text-red-600 font-medium">
                          {commissionMessage ||
                            "⚠️ 과목 수를 입력해야 수수료가 계산됩니다"}
                        </div>
                      )
                    ) : (
                      <div className="text-xs text-blue-600 font-medium">
                        💡 {formData.institution} 선택됨 - 결제금액을 입력하면
                        수수료가 계산됩니다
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
                        formData.subjectPracticeCount || ""
                    }
                    onChange={(e) => {
                      const value = e.target.value;
                      if (value === "") {
                        // 빈 값일 때는 0으로 설정
                        setFormData({
                          ...formData,
                          subjectTheoryCount: 0,
                          subjectFaceToFaceCount: 0,
                          subjectPracticeCount: 0,
                        });
                      } else {
                        const totalCount = parseInt(value) || 0;
                        // 이론과목을 우선으로 설정 (실제로는 사용자가 선택할 수 있도록 수정 필요)
                        setFormData({
                          ...formData,
                          subjectTheoryCount: Math.min(
                            Math.max(totalCount, 0),
                            8
                          ),
                          subjectFaceToFaceCount: 0,
                          subjectPracticeCount: 0,
                        });
                      }
                    }}
                    placeholder="과목수 입력"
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

            <div className="flex items-center mb-6">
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

              <div className="flex items-center space-x-6 px-6">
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
                        학생아이디: item.studentId || "-",
                        고객명: item.customerName,
                        연락처: item.contact,
                        최종학력: item.education,
                        지역: item.region,
                        세부지역: item.subRegion,
                        결제일: item.paymentDate || "-",
                        결제금액: item.paymentAmount,
                        수수료: item.commission,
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

            <div className="flex justify-between items-center mb-4 mr-2">
              <div className="text-sm text-gray-600">
                총 {filteredData.length}건의 데이터
                {selectedItems.length > 0 && (
                  <span className="ml-2 text-[#2b7fff] font-medium">
                    ({selectedItems.length}개 선택됨)
                  </span>
                )}
              </div>
              <div className="flex space-x-6 text-sm">
                <div className="text-gray-600">
                  총매출:{" "}
                  <span className="font-semibold text-gray-600">
                    {summaryData.totalSales.toLocaleString()}
                  </span>
                </div>
                <div className="text-gray-600">
                  총수수료:{" "}
                  <span className="font-semibold text-blue-600">
                    {summaryData.totalCommission.toLocaleString()}
                  </span>
                </div>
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
                      기관명
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      개강반
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      학생아이디
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      고객명
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                      연락처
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
                      수수료
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-100">
                  {paginatedData.map((item, index) => (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        item.refund_status === "completed"
                          ? "bg-red-50 hover:bg-red-100"
                          : "hover:bg-gray-50"
                      }`}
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
                        <div>
                          {highlightSearchTerm(
                            getInstitutionAbbreviation(item.institution),
                            searchTerm
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.classStartDate || "-"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {item.studentId || "-"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        <div>
                          {highlightSearchTerm(item.customerName, searchTerm)}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 text-center">
                        {highlightSearchTerm(item.contact, searchTerm)}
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
                        {(() => {
                          const totalSubjects =
                            item.subjectTheoryCount +
                            item.subjectFaceToFaceCount +
                            item.subjectPracticeCount;
                          return totalSubjects > 0 ? totalSubjects : "-";
                        })()}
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
                  ◀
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
                  ▶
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
