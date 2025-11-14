"use client";

import React, { useState, useRef } from "react";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { unformatPhoneNumber } from "@/lib/utils";
import {
  getInstitutionBaseAmounts,
  validatePaymentAmount,
  calculateCommission,
  getAllInstitutions,
} from "@/lib/commission";
import { logCustomerCreate } from "@/lib/customerActivityLog";
import styles from "./BulkUploadModal.module.css";

interface BulkUploadData {
  customerType: string;
  institution: string;
  courseType: string;
  course: string;
  classStartDate: string; // 개강반 날짜
  studentId: string; // 학생아이디 추가
  customerName: string;
  contact: string;
  education: string;
  region: string;
  subRegion: string;
  practiceScheduledDate: string; // 실습예정일
  paymentDate: string;
  paymentAmount: number;
  subjectTheoryCount: number;
  subjectFaceToFaceCount: number;
  subjectPracticeCount: number;
  inflowPath: string; // 유입경로 추가
  specialNote: string; // 특이사항 (셀렉트박스)
  notes: string; // 기재사항
}

interface ValidationError {
  row: number;
  field: string;
  message: string;
}

interface BulkUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  user: {
    id: string;
    name: string;
    branch: string;
    team: string;
  };
}

// 유효한 옵션들 정의 (현재 폼에 맞게 업데이트)
const VALID_OPTIONS = {
  courseType: ["학점은행제", "민간자격증", "인터넷강의", "실습서비스"],
  course: [
    "사회복지사2급",
    "보육교사2급",
    "평생교육사2급",
    "한국어교원2급",
    "아동학사",
    "아동가족",
    "경영학사",
    "사회복지학사",
    "미용학",
    "청지사",
    "장애보육",
  ],
  institution: [] as string[], // 동적으로 로드됨
  education: [
    "고등학교 졸업",
    "2년제 졸업",
    "3년제 졸업",
    "4년제 졸업",
    "중퇴자",
  ],
  region: [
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
  ],
  subRegion: [
    // 서울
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
    // 부산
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
    // 대구
    "중구",
    "동구",
    "서구",
    "남구",
    "북구",
    "수성구",
    "달서구",
    "달성군",
    // 인천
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
    // 광주
    "동구",
    "서구",
    "남구",
    "북구",
    "광산구",
    // 대전
    "동구",
    "중구",
    "서구",
    "유성구",
    "대덕구",
    // 울산
    "중구",
    "남구",
    "동구",
    "북구",
    "울주군",
    // 세종
    "조치원읍",
    "연서면",
    "장군면",
    "전의면",
    "세종시",
    // 경기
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
    // 강원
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
    // 충북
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
    // 충남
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
    // 전북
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
    // 전남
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
    // 경북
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
    // 경남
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
    // 제주
    "제주시",
    "서귀포시",
  ],
};

// 옵션 검증 함수
const validateOption = (
  value: string,
  field: keyof typeof VALID_OPTIONS,
  rowNum: number
): ValidationError[] => {
  const errors: ValidationError[] = [];
  // 값이 있고, 유효한 옵션 목록이 있으며, 해당 값이 목록에 없는 경우만 오류
  if (
    value &&
    value.trim() &&
    VALID_OPTIONS[field].length > 0 &&
    !VALID_OPTIONS[field].includes(value.trim())
  ) {
    // 필드명을 한국어로 변환
    const fieldNames: { [key: string]: string } = {
      courseType: "과정분류",
      course: "세부과정",
      institution: "기관",
      education: "최종학력",
      region: "지역",
      subRegion: "세부지역",
    };

    const fieldName = fieldNames[field] || field;

    errors.push({
      row: rowNum,
      field: fieldName, // 영어 필드명 대신 한국어 필드명 사용
      message: `${fieldName}을(를) 확인해주세요. 입력된 값: "${value.trim()}"`,
    });
  }
  return errors;
};

export default function BulkUploadModal({
  isOpen,
  onClose,
  onSuccess,
  user,
}: BulkUploadModalProps) {
  const [step, setStep] = useState<
    "upload" | "validating" | "preview" | "processing" | "result"
  >("upload");
  const [institutionList, setInstitutionList] = useState<string[]>([]);
  const [uploadedData, setUploadedData] = useState<BulkUploadData[]>([]);
  const [validationErrors, setValidationErrors] = useState<ValidationError[]>(
    []
  );
  const [commissionResults, setCommissionResults] = useState<{
    [key: number]: number;
  }>({});
  const [processingResults, setProcessingResults] = useState<{
    success: number;
    failed: number;
    errors: string[];
  }>({ success: 0, failed: 0, errors: [] });
  const [isDragOver, setIsDragOver] = useState(false);
  const [processingProgress, setProcessingProgress] = useState<{
    current: number;
    total: number;
    currentItem: string;
  }>({ current: 0, total: 0, currentItem: "" });

  const [validationProgress, setValidationProgress] = useState<{
    current: number;
    total: number;
    currentItem: string;
  }>({ current: 0, total: 0, currentItem: "" });
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 기관 목록 로드
  const loadInstitutions = async () => {
    try {
      const institutions = await getAllInstitutions();
      logger.log("로드된 기관 목록:", institutions);
      setInstitutionList(institutions);
      // VALID_OPTIONS도 업데이트
      VALID_OPTIONS.institution = institutions;
    } catch (error) {
      logger.error("기관 목록 로드 오류:", error);
      // 오류 시 기본 목록 사용 (데이터베이스와 일치하도록 수정)
      const fallbackInstitutions = [
        "뉴엠경찰",
        "뉴엠소방",
        "뉴엠전기",
        "뉴엠한국어",
        "드림미용",
        "드림원격",
        "드림한국어",
        "라인원격",
        "서사에",
        "서사평",
        "서사평대면",
        "아이티뱅크",
        "영산대",
        "올티칭",
        "올패스",
        "이젠대면",
        "이젠문헌정보",
        "이젠에듀",
        "케이스터디",
        "해밀",
      ];
      logger.log("Fallback 기관 목록 사용:", fallbackInstitutions);
      setInstitutionList(fallbackInstitutions);
      VALID_OPTIONS.institution = fallbackInstitutions;
    }
  };

  // 컴포넌트 마운트 시 기관 목록 로드
  React.useEffect(() => {
    if (isOpen) {
      loadInstitutions();
    }
  }, [isOpen]);

  // CSV 파일 파싱 (개선된 버전)
  const parseCSV = (csvText: string): BulkUploadData[] => {
    const lines = csvText.split("\n").filter((line) => line.trim());

    if (lines.length < 2) {
      throw new Error("CSV 파일에 헤더와 데이터가 필요합니다.");
    }

    // 더 견고한 CSV 파싱
    const parseCSVLine = (line: string): string[] => {
      const result: string[] = [];
      let current = "";
      let inQuotes = false;

      for (let i = 0; i < line.length; i++) {
        const char = line[i];

        if (char === '"') {
          inQuotes = !inQuotes;
        } else if (char === "," && !inQuotes) {
          result.push(current.trim());
          current = "";
        } else {
          current += char;
        }
      }

      result.push(current.trim());
      return result;
    };

    const data: BulkUploadData[] = [];

    for (let i = 1; i < lines.length; i++) {
      try {
        const values = parseCSVLine(lines[i]);

        // 빈 행 건너뛰기
        if (values.every((v) => !v.trim())) continue;

        // CRM에서는 계약고객만 등록
        const subjectCount = parseInt(values[12]) || 0;
        data.push({
          customerType: "계약고객",
          institution: values[0] || "서사평",
          courseType: values[1] || "학점은행제",
          course: values[2] || "사회복지사2급",
          classStartDate: values[3] || "",
          studentId: values[4] || "",
          customerName: values[5] || "",
          contact: values[6] || "",
          education: values[7] || "고등학교 졸업",
          region: values[8] || "서울",
          subRegion: values[9] || "도봉구",
          practiceScheduledDate: values[10] || "", // 실습예정일
          paymentDate: values[11] || "",
          paymentAmount: parseInt(values[12]?.replace(/,/g, "")) || 0,
          subjectTheoryCount: subjectCount,
          subjectFaceToFaceCount: 0,
          subjectPracticeCount: 0,
          inflowPath: "기타",
          specialNote: values[13] || "-", // 특이사항
          notes: values[14] || "", // 기재사항
        });
      } catch (error) {
        logger.warn(`행 ${i + 1} 파싱 오류:`, error);
        // 오류가 있는 행은 건너뛰고 계속 진행
      }
    }

    return data;
  };

  // 데이터 검증
  const validateData = async (
    data: BulkUploadData[],
    userId: string,
    onProgress?: (current: number, total: number, currentItem: string) => void
  ): Promise<{
    errors: ValidationError[];
    commissionResults: { [key: number]: number };
  }> => {
    const errors: ValidationError[] = [];
    const commissionResults: { [key: number]: number } = {};

    for (let index = 0; index < data.length; index++) {
      const row = data[index];
      const rowNum = index + 2; // 헤더 포함하여 +2

      // 진행률 업데이트
      if (onProgress) {
        onProgress(index + 1, data.length, `행 ${rowNum} 검증 중...`);
      }

      if (!row.customerName.trim()) {
        errors.push({
          row: rowNum,
          field: "고객명",
          message: "고객명을 입력해주세요",
        });
      }

      if (!row.contact.trim()) {
        errors.push({
          row: rowNum,
          field: "연락처",
          message: "연락처를 입력해주세요",
        });
      } else {
        // 전화번호 형식 검증 (010으로 시작하는 11자리 숫자)
        const unformattedContact = unformatPhoneNumber(row.contact);
        if (!/^010\d{8}$/.test(unformattedContact)) {
          errors.push({
            row: rowNum,
            field: "연락처",
            message:
              "연락처 형식을 확인해주세요 (010-1234-5678 형식으로 입력해주세요)",
          });
        }
      }

      // 옵션 검증 추가
      logger.log(`행 ${rowNum} 검증 중:`, {
        institution: row.institution,
        validInstitutions: VALID_OPTIONS.institution,
        isValid: VALID_OPTIONS.institution.includes(row.institution),
      });

      // 필수 필드 검증 (누락된 경우 경고 메시지 추가)
      if (!row.courseType || !row.courseType.trim()) {
        logger.warn(
          `행 ${rowNum}: 과정분류가 누락되어 기본값 '학점은행제'로 설정됩니다.`
        );
      } else {
        errors.push(...validateOption(row.courseType, "courseType", rowNum));
      }

      if (!row.course || !row.course.trim()) {
        logger.warn(
          `행 ${rowNum}: 세부과정이 누락되어 기본값 '미지정'으로 설정됩니다.`
        );
      } else {
        errors.push(...validateOption(row.course, "course", rowNum));
      }

      if (!row.institution || !row.institution.trim()) {
        logger.warn(
          `행 ${rowNum}: 기관이 누락되어 기본값 '미지정'으로 설정됩니다.`
        );
      } else {
        errors.push(...validateOption(row.institution, "institution", rowNum));
      }

      if (!row.education || !row.education.trim()) {
        logger.warn(
          `행 ${rowNum}: 학력이 누락되어 기본값 '미지정'으로 설정됩니다.`
        );
      } else {
        errors.push(...validateOption(row.education, "education", rowNum));
      }

      if (!row.region || !row.region.trim()) {
        logger.warn(
          `행 ${rowNum}: 지역이 누락되어 기본값 '미지정'으로 설정됩니다.`
        );
      } else {
        errors.push(...validateOption(row.region, "region", rowNum));
      }

      // 수당 계산 검증 추가
      const rowPaymentAmount = typeof row.paymentAmount === 'number' ? row.paymentAmount : parseInt(String(row.paymentAmount).replace(/,/g, "")) || 0;
      const totalSubjects = Math.min((row.subjectTheoryCount || 0) + (row.subjectFaceToFaceCount || 0) + (row.subjectPracticeCount || 0), 8);

      // 데이터베이스에서 기관별 금액 규칙 검증
      const validation = await validatePaymentAmount(
        row.institution,
        rowPaymentAmount,
        totalSubjects
      );

      if (!validation.isValid) {
        errors.push({
          row: rowNum,
          field: validation.expectedSubjectCount ? "과목수" : "결제금액",
          message: validation.message || "결제금액과 과목수를 확인해주세요",
        });
      }

      if (rowPaymentAmount > 0 && totalSubjects > 0) {
        const commissionResult = await calculateCommission(
          row.institution,
          rowPaymentAmount,
          totalSubjects
        );

        if (
          commissionResult.commission !== null &&
          commissionResult.commission > 0
        ) {
          // 수수료 계산 성공 시 결과 저장
          commissionResults[index] = commissionResult.commission;
        } else {
          errors.push({
            row: rowNum,
            field: "기관",
            message:
              commissionResult.message ||
              `${row.institution} 기관의 수수료 계산 규칙을 찾을 수 없습니다`,
          });
        }
      } else if (rowPaymentAmount <= 0) {
        errors.push({
          row: rowNum,
          field: "결제금액",
          message: "결제금액을 확인해주세요 (0원보다 커야 합니다)",
        });
      } else if (totalSubjects <= 0) {
        errors.push({
          row: rowNum,
          field: "과목수",
          message: "과목수를 확인해주세요 (1개 이상이어야 합니다)",
        });
      }

      // 과목수 검증 (8개 초과 불가)
      if (totalSubjects > 8) {
        errors.push({
          row: rowNum,
          field: "과목수",
          message: `과목수는 8개를 초과할 수 없습니다. (현재: ${totalSubjects}개)`,
        });
      }

      // CRM에서는 계약고객만 등록하므로 결제일자 검증
      if (!row.paymentDate) {
        errors.push({
          row: rowNum,
          field: "결제일자",
          message: "결제일자를 입력해주세요",
        });
      } else if (!/^\d{4}-\d{2}-\d{2}$/.test(row.paymentDate)) {
        errors.push({
          row: rowNum,
          field: "결제일자",
          message:
            "결제일자 형식을 확인해주세요 (YYYY-MM-DD 형식, 예: 2025-12-12)",
        });
      }

      if (!rowPaymentAmount || rowPaymentAmount <= 0) {
        errors.push({
          row: rowNum,
          field: "결제금액",
          message: "계약고객의 결제금액을 입력해주세요",
        });
      }
    }

    return { errors, commissionResults };
  };

  // 파일 처리 공통 함수
  const processFile = async (file: File) => {
    // 파일 확장자 검증
    if (!file.name.toLowerCase().endsWith(".csv")) {
      alert("CSV 파일만 업로드 가능합니다.");
      return;
    }

    const reader = new FileReader();

    reader.onload = async (e) => {
      try {
        let csvText = e.target?.result as string;

        if (!csvText) {
          throw new Error("파일을 읽을 수 없습니다.");
        }

        // 인코딩 문제 해결을 위한 전처리
        csvText = preprocessCSV(csvText);

        const parsedData = parseCSV(csvText);

        if (parsedData.length === 0) {
          throw new Error("유효한 데이터가 없습니다. CSV 형식을 확인해주세요.");
        }

        // 수당 계산 검증을 위해 user 정보 필요
        if (!user?.id) {
          throw new Error(
            "사용자 정보를 찾을 수 없습니다. 다시 로그인해주세요."
          );
        }

        // 검증 단계로 이동
        setStep("validating");
        setValidationProgress({
          current: 0,
          total: parsedData.length,
          currentItem: "",
        });

        // 실제 검증 진행률 콜백
        const updateValidationProgress = (
          current: number,
          total: number,
          currentItem: string
        ) => {
          setValidationProgress({ current, total, currentItem });
        };

        // 실제 검증 실행
        const { errors, commissionResults } = await validateData(
          parsedData,
          user.id,
          updateValidationProgress
        );

        setUploadedData(parsedData);
        setValidationErrors(errors);
        setCommissionResults(commissionResults);
        setStep("preview");
      } catch (error) {
        logger.error("CSV 파싱 오류:", error);

        // 모든 오류를 "일괄등록이 취소되었습니다"로 통일
        alert("일괄등록이 취소되었습니다.");
      }
    };

    reader.onerror = () => {
      alert("파일 읽기 중 오류가 발생했습니다.");
    };

    // UTF-8로 읽기 시도 (명시적 인코딩 설정)
    reader.readAsText(file, "utf-8");
  };

  // 파일 업로드 처리
  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    await processFile(file);
  };

  // 드래그 앤 드롭 이벤트 핸들러들
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);

    const files = Array.from(e.dataTransfer.files);
    const csvFile = files.find((file) =>
      file.name.toLowerCase().endsWith(".csv")
    );

    if (!csvFile) {
      alert("CSV 파일만 업로드 가능합니다.");
      return;
    }

    await processFile(csvFile);
  };

  // CSV 전처리 함수
  const preprocessCSV = (csvText: string): string => {
    // BOM 제거 (UTF-8 BOM)
    csvText = csvText.replace(/^\uFEFF/, "");

    // UTF-8 인코딩 확인 및 정규화
    try {
      // UTF-8로 디코딩 시도
      const encoder = new TextEncoder();
      const decoder = new TextDecoder("utf-8");
      const bytes = encoder.encode(csvText);
      csvText = decoder.decode(bytes);
    } catch (error) {
      logger.warn("UTF-8 인코딩 처리 중 오류:", error);
    }

    // 줄바꿈 정규화
    csvText = csvText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

    // 빈 줄 제거
    csvText = csvText.replace(/\n\s*\n/g, "\n");

    // 따옴표 처리 개선
    csvText = csvText.replace(/"([^"]*)"([^",\n])/g, '"$1"$2');

    return csvText.trim();
  };

  // 일괄 등록 처리
  const handleBulkSubmit = async () => {
    if (validationErrors.length > 0) {
      const phoneErrors = validationErrors.filter(
        (error) => error.field === "contact"
      );
      if (phoneErrors.length > 0) {
        alert(
          `전화번호 형식 오류가 ${phoneErrors.length}개 있습니다.\n모든 연락처는 010-XXXX-XXXX 형식이어야 합니다.\n오류를 수정한 후 다시 시도해주세요.`
        );
      } else {
        alert("검증 오류를 먼저 수정해주세요.");
      }
      return;
    }

    try {
      setStep("processing");
      setProcessingProgress({
        current: 0,
        total: uploadedData.length,
        currentItem: "",
      });

      let successCount = 0;
      let failedCount = 0;
      const errors: string[] = [];

      for (let i = 0; i < uploadedData.length; i++) {
        const data = uploadedData[i];

        // 진행률 업데이트
        setProcessingProgress({
          current: i + 1,
          total: uploadedData.length,
          currentItem: data.customerName,
        });
        try {
          const paymentAmount = typeof data.paymentAmount === 'number' ? data.paymentAmount : parseInt(String(data.paymentAmount).replace(/,/g, "")) || 0;

          // 수당 계산 (sales 페이지와 동일한 로직)
          let commission = 0;
          let commissionError: string | null = null;
          const totalSubjects = Math.min((data.subjectTheoryCount || 0) + (data.subjectFaceToFaceCount || 0) + (data.subjectPracticeCount || 0), 8);

          // 데이터베이스에서 기관별 금액 규칙 검증
          const validation = await validatePaymentAmount(
            data.institution,
            paymentAmount,
            totalSubjects
          );

          if (!validation.isValid) {
            commissionError = validation.message || "금액 검증에 실패했습니다";
          }

          if (!commissionError && paymentAmount > 0 && totalSubjects > 0) {
            // 새로운 수수료 계산 함수 사용
            const commissionResult = await calculateCommission(
              data.institution,
              paymentAmount,
              totalSubjects
            );

            if (commissionResult.commission !== null) {
              commission = commissionResult.commission;

              // 수당이 0원이면 계산 실패로 간주
              if (commission <= 0) {
                commissionError = `${data.institution} 기관의 수수료가 0원으로 계산되었습니다.`;
              }
            } else {
              commissionError =
                commissionResult.message ||
                `${data.institution} 기관의 수수료 계산 규칙을 찾을 수 없습니다.`;
            }
          } else if (paymentAmount <= 0) {
            commissionError = `결제금액을 확인해주세요: ${paymentAmount}원`;
          } else if (totalSubjects <= 0) {
            commissionError = `과목수를 확인해주세요: ${totalSubjects}개`;
          }

          // 수당 계산 실패 시 등록 차단
          if (commissionError) {
            failedCount++;
            errors.push(`${data.customerName}: ${commissionError}`);
            continue;
          }

          const { data: insertedData, error } = await supabase.from("customers").insert({
            branch: user.branch || "",
            team: user.team || "",
            manager: user.name,
            customer_type: "계약고객", // CRM에서는 계약고객만 등록
            course_type: data.courseType?.trim() || "학점은행제",
            detail_course: data.course?.trim() || "미지정",
            institution: data.institution?.trim() || "미지정",
            customer_name: data.customerName?.trim() || "미지정",
            contact: data.contact?.trim() || "",
            education: data.education?.trim() || "미지정",
            region: data.region?.trim() || "미지정",
            sub_region: data.subRegion?.trim() || null,
            practice_scheduled_date: data.practiceScheduledDate?.trim() || null,
            status: "등록완료",
            payment_date: data.paymentDate || null,
            class_start_date: data.classStartDate || null,
            payment_amount: paymentAmount,
            commission: commission,
            subject_theory_count: data.subjectTheoryCount || 0,
            subject_face_to_face_count: data.subjectFaceToFaceCount || 0,
            subject_practice_count: data.subjectPracticeCount || 0,
            inflow_path: data.inflowPath?.trim() || "기타",
            student_id: data.studentId?.trim() || null,
            special_note: data.specialNote || "-",
            notes: data.notes?.trim() || null,
          }).select("*");

          if (error) {
            failedCount++;
            errors.push(`${data.customerName}: ${error.message}`);
          } else {
            successCount++;
            // 활동 로그 기록
            if (insertedData && insertedData.length > 0 && user) {
              try {
                await logCustomerCreate(
                  insertedData[0].id,
                  insertedData[0],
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
        } catch {
          failedCount++;
          errors.push(`${data.customerName}: 처리 중 오류 발생`);
        }
      }

      setProcessingResults({
        success: successCount,
        failed: failedCount,
        errors,
      });
      setStep("result");

      // 성공적으로 처리된 경우 부모 컴포넌트에 알림
      if (successCount > 0) {
        onSuccess();
      }
    } catch (error) {
      logger.error("일괄등록 처리 오류:", error);
      alert("일괄등록이 취소되었습니다.");
      setStep("preview");
    }
  };

  // 모달 초기화
  const resetModal = () => {
    setStep("upload");
    setUploadedData([]);
    setValidationErrors([]);
    setProcessingResults({ success: 0, failed: 0, errors: [] });
    setProcessingProgress({ current: 0, total: 0, currentItem: "" });
    setValidationProgress({ current: 0, total: 0, currentItem: "" });
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  // 모달 닫기
  const handleClose = () => {
    resetModal();
    // 등록 완료 후에는 데이터 새로고침을 위해 onSuccess 호출
    if (step === "result") {
      onSuccess();
    }
    onClose();
  };

  // CSV 템플릿 다운로드 (계약고객만)
  const downloadTemplate = () => {
    const headers = [
      "기관",
      "과정분류",
      "세부과정",
      "개강반",
      "학생아이디",
      "고객명",
      "연락처",
      "최종학력",
      "지역",
      "세부지역",
      "실습예정일",
      "결제일자",
      "결제금액",
      "과목수",
      "특이사항",
      "기재사항",
    ];

    // 샘플 데이터 1 (서사평)
    const sampleData1 = [
      "서사평",
      "학점은행제",
      "사회복지사2급",
      "2025-03-01",
      "student001",
      "김영희",
      "010-9876-5432",
      "고등학교 졸업",
      "서울",
      "강남구",
      "25년도 1학기 03월",
      "2025-01-15",
      "150000",
      "2",
      "-",
      "특별 할인 적용",
    ];

    // 샘플 데이터 2 (뉴엠경찰)
    const sampleData2 = [
      "뉴엠경찰",
      "민간자격증",
      "경찰공무원",
      "2025-04-01",
      "student002",
      "박민수",
      "010-1234-5678",
      "고등학교 졸업",
      "부산",
      "해운대구",
      "",
      "2025-01-20",
      "210000",
      "1",
      "-",
      "",
    ];

    // 샘플 데이터 3 (드림원격)
    const sampleData3 = [
      "드림원격",
      "인터넷강의",
      "컴퓨터공학과",
      "2025-05-01",
      "student003",
      "이지은",
      "010-5555-7777",
      "2년제 졸업",
      "경기",
      "수원시",
      "25년도 2학기 06월",
      "2025-01-25",
      "300000",
      "2",
      "단체건",
      "재수강생",
    ];

    // 안전한 CSV 생성 (모든 필드를 따옴표로 감싸서 안정성 확보)
    const escapeCSVField = (field: string): string => {
      // 모든 필드를 따옴표로 감싸고 내부 따옴표는 두 개로 이스케이프
      return `"${String(field).replace(/"/g, '""')}"`;
    };

    // 헤더와 여러 샘플 데이터를 CSV 형식으로 변환
    const csvRows = [
      headers.map(escapeCSVField).join(","),
      sampleData1.map(escapeCSVField).join(","),
      sampleData2.map(escapeCSVField).join(","),
      sampleData3.map(escapeCSVField).join(","),
    ];

    const csvContent = csvRows.join("\n");

    // BOM 추가하여 Excel에서 한글 깨짐 방지
    const BOM = "\uFEFF";
    const blob = new Blob([BOM + csvContent], {
      type: "text/csv;charset=utf-8",
    });

    // 다운로드 실행
    try {
      const link = document.createElement("a");
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = `고객_일괄등록_템플릿.csv`;
      link.style.display = "none";

      // DOM에 추가하고 클릭 실행
      document.body.appendChild(link);
      link.click();

      // 정리
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      logger.log("CSV 템플릿 다운로드 완료:", csvContent);
    } catch (error) {
      logger.error("CSV 다운로드 오류:", error);
      alert("CSV 파일 다운로드 중 오류가 발생했습니다. 다시 시도해주세요.");
    }
  };

  if (!isOpen) return null;

  return (
    <div className={styles.overlay}>
      <div className={styles.modal}>
        <div className={styles.header}>
          <h2 className={styles.title}>CRM 일괄등록</h2>
          <button className={styles.closeButton} onClick={handleClose}>
            ×
          </button>
        </div>

        <div className={styles.content}>
          {step === "upload" && (
            <div className={styles.uploadStep}>
              <div
                className={`${styles.uploadArea} ${
                  isDragOver ? styles.dragOver : ""
                }`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                <div className={styles.uploadIcon}>📁</div>
                <h3>CSV 파일을 업로드하세요</h3>
                <p>
                  고객 정보가 포함된 CSV 파일을 선택하거나 드래그하여
                  업로드하세요.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  onChange={handleFileUpload}
                  className={styles.fileInput}
                />
                <button
                  className={styles.uploadButton}
                  onClick={() => fileInputRef.current?.click()}
                >
                  파일 선택
                </button>
              </div>

              <div className={styles.templateSection}>
                <h4>CSV 템플릿 다운로드</h4>
                <p>고객 등록을 위한 CSV 템플릿을 다운로드하세요.</p>
                <div className={styles.templateButtons}>
                  <button
                    className={styles.templateButton}
                    onClick={() => downloadTemplate()}
                  >
                    CSV 템플릿 다운로드
                  </button>
                </div>
                <div className={styles.templateInfo}>
                  <div className={styles.templateInfoItem}>
                    <strong>필수 필드:</strong> 고객명, 연락처, 기관, 세부과정,
                    결제일자, 결제금액, 과목수
                  </div>
                  <div className={styles.templateInfoItem}>
                    <strong>선택 필드:</strong> 과정분류, 개강반, 학생아이디, 기타사항
                    (비워두면 기본값)
                  </div>
                  <div className={styles.templateInfoItem}>
                    <strong>기관:</strong> 서사평, 서사평대면, 뉴엠경찰,
                    뉴엠소방, 뉴엠전기, 드림원격, 라인원격, 올티칭, 해밀 등
                  </div>
                  <div className={styles.templateInfoItem}>
                    <strong>과목수:</strong> 1-8개 (예: 8)
                  </div>
                </div>

                <div className={styles.csvTips}>
                  <h5>📋 CSV 파일 사용 팁</h5>
                  <ul>
                    <li>
                      <strong>인코딩:</strong> CSV 파일은 UTF-8 인코딩으로
                      저장해주세요
                    </li>
                    <li>
                      한글이 깨지는 경우 템플릿을 다시 다운로드하여 사용하세요
                    </li>
                    <li>
                      Excel에서 저장 시 &quot;CSV UTF-8(쉼표로
                      구분)(*.csv)&quot; 형식으로 저장하세요
                    </li>
                    <li>
                      쉼표(,)가 포함된 데이터는 자동으로 따옴표로 처리됩니다
                    </li>
                    <li>빈 행은 자동으로 무시됩니다</li>
                    <li>
                      <strong>과정분류:</strong> 학점은행제, 민간자격증,
                      인터넷강의, 실습서비스 (선택사항)
                    </li>
                    <li>
                      <strong>세부과정:</strong> 사회복지사2급, 보육교사2급,
                      평생교육사2급, 한국어교원2급, 경찰공무원, 소방설비기사,
                      전기기사 등
                    </li>
                    <li>
                      <strong>기관:</strong> 서사평, 서사평대면, 뉴엠경찰,
                      뉴엠소방, 뉴엠전기, 드림원격, 라인원격, 올티칭, 해밀 등
                    </li>
                    <li>
                      <strong>최종학력:</strong> 고등학교 졸업, 2년제 졸업, 3년제 졸업, 4년제 졸업, 중퇴자
                    </li>
                    <li>
                      <strong>실습예정일:</strong> 선택사항, 형식: 25년도 1학기 03월 (예: 25년도 1학기 03월)
                    </li>
                    <li>
                      <strong>특이사항:</strong> 선택사항, 옵션: -, 단체건, 누락, 국가유공자, 인수인계
                    </li>
                    <li>
                      <strong>지역:</strong> 서울, 부산, 대구, 인천, 광주, 대전,
                      울산, 세종, 경기, 강원, 충북, 충남, 전북, 전남, 경북,
                      경남, 제주
                    </li>
                    <li>
                      <strong>날짜 형식:</strong> YYYY-MM-DD (예: 2025-01-15)
                    </li>
                    <li>
                      <strong>결제금액:</strong> 숫자만 입력 (예: 1680000)
                    </li>
                    <li>
                      <strong>과목수:</strong> 1-8개 (예: 8)
                    </li>
                    <li>
                      <strong>연락처:</strong> 010-1234-5678 형식으로 입력
                    </li>
                    <li>
                      <strong>기타사항:</strong> 특이사항이나 기타 메모를 입력 (선택사항)
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {step === "preview" && (
            <div className={styles.previewStep}>
              <div className={styles.previewHeader}>
                <h3>데이터 미리보기</h3>
                <div className={styles.previewStats}>
                  <span>총 {uploadedData.length}건</span>
                  {validationErrors.length > 0 && (
                    <span className={styles.errorCount}>
                      오류 {validationErrors.length}건
                    </span>
                  )}
                </div>
              </div>

              {validationErrors.length > 0 && (
                <div className={styles.errorSection}>
                  <h4>검증 오류</h4>
                  <div className={styles.errorList}>
                    {validationErrors.map((error, index) => (
                      <div key={index} className={styles.errorItem}>
                        <span className={styles.errorRow}>행 {error.row}</span>
                        <span className={styles.errorField}>{error.field}</span>
                        <span className={styles.errorMessage}>
                          {error.message}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className={styles.previewTable}>
                <table>
                  <thead>
                    <tr>
                      <th>고객명</th>
                      <th>연락처</th>
                      <th>과정분류</th>
                      <th>과정</th>
                      <th>기관</th>
                      <th>학력</th>
                      <th>지역</th>
                      <th>세부지역</th>
                      <th>결제일</th>
                      <th>금액</th>
                      <th>과목수</th>
                      <th>수수료</th>
                      <th>학생ID</th>
                      <th>기타사항</th>
                    </tr>
                  </thead>
                  <tbody>
                    {uploadedData.slice(0, 10).map((row, index) => (
                      <tr key={index}>
                        <td>{row.customerName}</td>
                        <td>{row.contact}</td>
                        <td>{row.courseType}</td>
                        <td>{row.course}</td>
                        <td>{row.institution}</td>
                        <td>{row.education}</td>
                        <td>{row.region}</td>
                        <td>{row.subRegion}</td>
                        <td>{row.paymentDate || "-"}</td>
                        <td>
                          {row.paymentAmount ? (
                            <span className={styles.paymentInfo}>
                              {(typeof row.paymentAmount === 'number' ? row.paymentAmount : parseInt(String(row.paymentAmount).replace(/,/g, "")) || 0).toLocaleString()}원
                            </span>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td>
                          <span className={styles.subjectCount}>
                            {((row.subjectTheoryCount || 0) + (row.subjectFaceToFaceCount || 0) + (row.subjectPracticeCount || 0))}개
                          </span>
                        </td>
                        <td>
                          {commissionResults[index] ? (
                            <span className={styles.commissionAmount}>
                              {commissionResults[index].toLocaleString()}원
                            </span>
                          ) : (
                            <span className={styles.commissionError}>
                              계산 불가
                            </span>
                          )}
                        </td>
                        <td>
                          <span className={styles.studentId}>
                            {row.studentId || "-"}
                          </span>
                        </td>
                        <td>
                          <span className={styles.notes}>
                            {row.notes || "-"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {uploadedData.length > 10 && (
                  <p className={styles.moreData}>
                    ... 외 {uploadedData.length - 10}건 더
                  </p>
                )}
              </div>

              <div className={styles.previewActions}>
                <button
                  className={styles.backButton}
                  onClick={() => setStep("upload")}
                >
                  다시 선택
                </button>
                <button
                  className={styles.submitButton}
                  onClick={handleBulkSubmit}
                  disabled={validationErrors.length > 0}
                >
                  일괄 등록
                </button>
              </div>
            </div>
          )}

          {step === "validating" && (
            <div className={styles.processingStep}>
              <div className={styles.validatingIcon}>🔍</div>
              <h3>데이터 검증 중...</h3>
              <p>CSV 파일의 데이터를 검증하고 있습니다. 잠시만 기다려주세요.</p>

              {/* 검증 진행률 표시 */}
              <div className={styles.progressContainer}>
                <div className={styles.progressBar}>
                  <div
                    className={styles.progressFill}
                    style={{
                      width: `${
                        (validationProgress.current /
                          validationProgress.total) *
                        100
                      }%`,
                    }}
                  />
                </div>
                <div className={styles.progressText}>
                  {validationProgress.current} / {validationProgress.total} 처리
                  중 (
                  {Math.round(
                    (validationProgress.current / validationProgress.total) *
                      100
                  )}
                  %)
                </div>
                {validationProgress.currentItem && (
                  <div className={styles.currentItem}>
                    현재 처리 중:{" "}
                    <strong>{validationProgress.currentItem}</strong>
                  </div>
                )}
              </div>

              <p className={styles.processingNote}>
                검증 과정에서 오류가 발견되면 수정 후 다시 업로드해주세요.
              </p>
            </div>
          )}

          {step === "processing" && (
            <div className={styles.processingStep}>
              <div className={styles.processingIcon}>⏳</div>
              <h3>데이터 업로드 중...</h3>
              <p>고객 정보를 등록하고 있습니다. 잠시만 기다려주세요.</p>

              {/* 진행률 표시 */}
              <div className={styles.progressContainer}>
                <div className={styles.progressBar}>
                  <div
                    className={styles.progressFill}
                    style={{
                      width: `${
                        (processingProgress.current /
                          processingProgress.total) *
                        100
                      }%`,
                    }}
                  />
                </div>
                <div className={styles.progressText}>
                  {processingProgress.current} / {processingProgress.total} 처리
                  중 (
                  {Math.round(
                    (processingProgress.current / processingProgress.total) *
                      100
                  )}
                  %)
                </div>
                {processingProgress.currentItem && (
                  <div className={styles.currentItem}>
                    현재 처리 중:{" "}
                    <strong>{processingProgress.currentItem}</strong>
                  </div>
                )}
              </div>

              <p className={styles.processingNote}>
                최대 1~5분 소요됩니다. (데이터가 많을수록 오래 걸립니다.)
              </p>
            </div>
          )}

          {step === "result" && (
            <div className={styles.resultStep}>
              <div className={styles.resultHeader}>
                <h3>등록 완료</h3>
                <div className={styles.resultStats}>
                  <div className={styles.successStat}>
                    <span className={styles.statNumber}>
                      {processingResults.success}
                    </span>
                    <span className={styles.statLabel}>성공</span>
                  </div>
                  <div className={styles.failedStat}>
                    <span className={styles.statNumber}>
                      {processingResults.failed}
                    </span>
                    <span className={styles.statLabel}>실패</span>
                  </div>
                </div>
              </div>

              {processingResults.errors.length > 0 && (
                <div className={styles.errorSection}>
                  <h4>실패한 항목</h4>
                  <div className={styles.errorList}>
                    {processingResults.errors.map((error, index) => (
                      <div key={index} className={styles.errorItem}>
                        {error}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className={styles.resultActions}>
                <button
                  className={styles.closeResultButton}
                  onClick={handleClose}
                >
                  닫기
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
