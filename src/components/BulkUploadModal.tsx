"use client";

import React, { useState, useRef } from "react";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { unformatPhoneNumber, formatPhoneNumber } from "@/lib/utils";
import {
  getInstitutionBaseAmounts,
  validatePaymentAmount,
  calculateCommission,
  getAllInstitutions,
} from "@/lib/commission";
import { logCustomerCreate } from "@/lib/customerActivityLog";
import { getActivePreviousMonth } from "@/lib/previousMonthSettings";
import styles from "./BulkUploadModal.module.css";

// 팀장 매핑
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

const getTeamLeader = (manager: string): string => {
  if (!manager) return "장은혜";
  return teamLeaderMap[manager.trim()] ?? "장은혜";
};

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
  manager?: string; // 담당자
  teamLeader?: string; // 소속팀장
  originalColumnCount?: number; // CSV에서 읽은 컬럼 개수 (진단용)
  columnCountMismatch?: boolean; // 컬럼 수 불일치 플래그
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
  isPreviousMonth?: boolean;
  status?: string; // CRM에서는 "학생관리", sales에서는 "등록완료"
}

// 전월처리 기간 임시 완화 플래그
// 엄격한 검증 적용
const RELAX_PREVIOUS_MONTH_VALIDATION = false;

// 유효한 옵션들 정의 (현재 폼에 맞게 업데이트)
const VALID_OPTIONS = {
  courseType: ["학점은행제"],
  course: [
    "사회복지사2급",
    "보육교사2급",
    "평생교육사2급",
    "한국어교원2급",
    "정사서2급",
    "아동학사",
    "아동가족",
    "경영학사",
    "사회복지학사",
    "미용학",
    "청지사",
    "장애보육",
    "컴퓨터공학",
    "전기공학",
  ],
  institution: [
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
    "에이스",
    "뉴엠경찰",
    "뉴엠소방",
    "뉴엠전기",
    "뉴엠한국어",
    "서사에",
    "아이티뱅크",
    "영산대",
    "이젠문헌정보",
  ],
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
  isPreviousMonth = false,
  status = "등록완료", // 기본값은 "등록완료" (sales용)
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
  const [guideDownloaded, setGuideDownloaded] = useState<boolean>(() => {
    // 로컬 스토리지에서 가이드라인 다운로드 여부 확인
    if (typeof window !== "undefined") {
      return localStorage.getItem("bulkUploadGuideDownloaded") === "true";
    }
    return false;
  });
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

  // 기관 목록은 고정된 허용 목록 사용
  React.useEffect(() => {
    if (isOpen) {
      setInstitutionList(VALID_OPTIONS.institution);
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
    const expectedColumns = 16; // 헤더 포함 16컬럼 (담당자 제외, 자동으로 업로더 설정)

    for (let i = 1; i < lines.length; i++) {
      try {
        const values = parseCSVLine(lines[i]);
        const columnCountMismatch = values.length !== expectedColumns;

        // 빈 행 건너뛰기
        if (values.every((v) => !v.trim())) continue;

        // 입력 컬럼 순서: 과정분류, 세부과정, 기관, 개강반, 학생아이디, 고객명, 연락처, 최종학력, 지역, 세부지역, 실습예정일, 결제일자, 결제금액, 과목수, 특이사항, 기재사항
        const courseType = values[0]?.trim() || "학점은행제"; // 과정분류
        const course = values[1]?.trim() || "사회복지사2급"; // 세부과정
        const institution = values[2]?.trim() || "서사평"; // 기관
        const classStartDate = values[3]?.trim() || ""; // 개강반
        const studentId = values[4]?.trim() || ""; // 학생아이디
        const customerName = values[5]?.trim() || ""; // 고객명
        const contact = values[6]?.trim() || ""; // 연락처
        const education = values[7]?.trim() || "고등학교 졸업"; // 최종학력
        const region = values[8]?.trim() || "서울"; // 지역
        const subRegion = values[9]?.trim() || "도봉구"; // 세부지역
        const practiceScheduledDate = values[10]?.trim() || ""; // 실습예정일
        const paymentDate = values[11]?.trim() || ""; // 결제일자
        const inputPaymentAmount = parseInt(values[12]?.replace(/,/g, "")) || 0; // 결제금액
        const subjectCount = parseInt(values[13]) || 0; // 과목수
        const specialNote = values[14]?.trim() || "-"; // 특이사항
        const notes = values[15]?.trim() || ""; // 기재사항

        // 담당자: 항상 업로더로 설정 (CSV에 담당자 컬럼 없음)
        // 소속팀장: 항상 담당자 기반 매핑
        const manager = user?.name || "";
        const teamLeader = getTeamLeader(manager);

        // TODO: 나중에 다시 활성화할 예정 - 단체건 등록 임시 비활성화
        // 단체건 행도 미리보기에 표시하되, 등록 시에만 차단

        // 특이사항이 "단체건"이고 결제금액이 입력되지 않았으면 자동 계산 (1과목당 6만원) - 주석 처리
        // let paymentAmount = inputPaymentAmount;
        // if (specialNote === "단체건" && inputPaymentAmount === 0 && subjectCount > 0) {
        //   paymentAmount = subjectCount * 60000;
        // }
        const paymentAmount = inputPaymentAmount;

        data.push({
          customerType: "계약고객",
          courseType: courseType,
          course: course,
          institution: institution,
          classStartDate: classStartDate,
          studentId: studentId,
          customerName: customerName,
          contact: status === "학생관리" ? contact : formatPhoneNumber(contact), // CRM에서는 원본, Sales에서는 포맷팅
          education: education,
          region: region,
          subRegion: subRegion,
          practiceScheduledDate: practiceScheduledDate,
          paymentDate: paymentDate,
          paymentAmount: paymentAmount,
          subjectTheoryCount: subjectCount,
          subjectFaceToFaceCount: 0,
          subjectPracticeCount: 0,
          inflowPath: "기타",
          specialNote: specialNote,
          notes: notes, // 기재사항
          manager: manager,
          teamLeader: teamLeader,
          originalColumnCount: values.length,
          columnCountMismatch,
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
    // 전월처리 기간에는 모든 검증을 건너뛰어 일괄 등록을 막지 않음
    if (RELAX_PREVIOUS_MONTH_VALIDATION && isPreviousMonth) {
      logger.warn("전월처리 임시 완화: 모든 검증을 건너뜁니다.");
      return { errors: [], commissionResults: {} };
    }

    const errors: ValidationError[] = [];
    const commissionResults: { [key: number]: number } = {};

    for (let index = 0; index < data.length; index++) {
      const row = data[index];
      const rowNum = index + 2; // 헤더 포함하여 +2

      // CSV 컬럼 수 불일치 시 즉시 오류 표시 (원본 데이터 밀림 방지)
      if (row.columnCountMismatch) {
        errors.push({
          row: rowNum,
          field: "컬럼수",
          message: `CSV 컬럼 수가 맞지 않습니다. 템플릿의 쉼표/빈 칸을 확인해주세요. (기대: 16개, 실제: ${
            row.originalColumnCount ?? 0
          }개)`,
        });
        continue;
      }

      // 진행률 업데이트
      if (onProgress) {
        onProgress(index + 1, data.length, `행 ${rowNum} 검증 중...`);
      }

      // 연락처 형식 검증 (입력된 경우에만)
      if (row.contact && row.contact.trim() && status !== "학생관리") {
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

      // Sales 페이지에서는 옵션 검증 (입력된 경우에만)
      if (status !== "학생관리") {
        // 과정분류 검증 (선택)
        if (row.courseType && row.courseType.trim()) {
          errors.push(...validateOption(row.courseType, "courseType", rowNum));
        }

        // 세부과정 검증 (선택)
        if (row.course && row.course.trim()) {
          errors.push(...validateOption(row.course, "course", rowNum));
        }
      }

      // 기관명 검증 (입력된 경우에만)
      if (row.institution && row.institution.trim() && status !== "학생관리") {
        errors.push(...validateOption(row.institution, "institution", rowNum));
      }

      // 개강반 검증 (입력된 경우에만)
      if (
        row.classStartDate &&
        row.classStartDate.trim() &&
        status !== "학생관리"
      ) {
        const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
        if (!dateRegex.test(row.classStartDate.trim())) {
          errors.push({
            row: rowNum,
            field: "개강반",
            message:
              "개강반 형식을 확인해주세요 (YYYY-MM-DD 형식으로 입력해주세요)",
          });
        } else {
          // 유효한 날짜인지 확인
          const date = new Date(row.classStartDate.trim());
          if (isNaN(date.getTime())) {
            errors.push({
              row: rowNum,
              field: "개강반",
              message: "개강반 날짜가 유효하지 않습니다",
            });
          }
        }
      }

      // 최종학력 검증 (입력된 경우에만)
      if (row.education && row.education.trim() && status !== "학생관리") {
        errors.push(...validateOption(row.education, "education", rowNum));
      }

      // 지역 검증 (입력된 경우에만)
      if (row.region && row.region.trim() && status !== "학생관리") {
        errors.push(...validateOption(row.region, "region", rowNum));
      }

      // 세부지역 검증 (입력된 경우에만)
      if (row.subRegion && row.subRegion.trim() && status !== "학생관리") {
        errors.push(...validateOption(row.subRegion, "subRegion", rowNum));
      }

      // 실습예정일 검증 (입력된 경우에만 형식 검증)
      if (
        status !== "학생관리" &&
        row.practiceScheduledDate &&
        row.practiceScheduledDate.trim()
      ) {
        // YY년도 1,2학기 XX월 형식 검증
        const practiceDateRegex = /^\d{2}년도\s*[12]학기\s*\d{1,2}월$/;
        if (!practiceDateRegex.test(row.practiceScheduledDate.trim())) {
          errors.push({
            row: rowNum,
            field: "실습예정일",
            message:
              "실습예정일 형식을 확인해주세요 (YY년도 1,2학기 XX월 형식으로 입력해주세요)",
          });
        }
      }

      // 결제금액 및 과목수 검증
      const rowPaymentAmount =
        typeof row.paymentAmount === "number"
          ? row.paymentAmount
          : parseInt(String(row.paymentAmount).replace(/,/g, "")) || 0;
      const actualTotalSubjects =
        (row.subjectTheoryCount || 0) +
        (row.subjectFaceToFaceCount || 0) +
        (row.subjectPracticeCount || 0);
      const totalSubjects = Math.min(actualTotalSubjects, 8);

      if (status !== "학생관리") {
        // Sales 페이지에서는 엄격한 검증
        // 과목수 검증 (8개 초과 불가)
        if (actualTotalSubjects > 8) {
          const errorMessage = `과목수는 8개를 초과할 수 없습니다. (현재: ${actualTotalSubjects}개)`;
          errors.push({
            row: rowNum,
            field: "과목수",
            message: errorMessage,
          });
        }

        // 특이사항이 "단체건"인 경우 결제금액과 과목수 검증 (1과목당 6만원) - 주석 처리
        // if (row.specialNote === "단체건" && rowPaymentAmount > 0 && totalSubjects > 0) {
        //   const expectedPaymentAmount = totalSubjects * 60000;
        //   if (rowPaymentAmount !== expectedPaymentAmount) {
        //     errors.push({
        //       row: rowNum,
        //       field: "결제금액",
        //       message: `단체건은 1과목당 6만원입니다. ${totalSubjects}과목이면 ${expectedPaymentAmount.toLocaleString()}원이어야 합니다. (현재: ${rowPaymentAmount.toLocaleString()}원)`,
        //     });
        //     errors.push({
        //       row: rowNum,
        //       field: "과목수",
        //       message: `단체건은 1과목당 6만원입니다. 결제금액 ${rowPaymentAmount.toLocaleString()}원이면 ${Math.round(rowPaymentAmount / 60000)}과목이어야 합니다. (현재: ${totalSubjects}과목)`,
        //     });
        //   }
        // }

        // 데이터베이스에서 기관별 금액 규칙 검증
        const validation = await validatePaymentAmount(
          row.institution,
          rowPaymentAmount,
          totalSubjects,
          row.specialNote
        );

        if (!validation.isValid) {
          const errorMessage =
            validation.message || "결제금액과 과목수를 확인해주세요";

          // 과목수 불일치 오류인 경우 과목수와 기관 필드 둘 다에 오류 추가
          if (validation.expectedSubjectCount) {
            errors.push({
              row: rowNum,
              field: "과목수",
              message: errorMessage,
            });
            errors.push({
              row: rowNum,
              field: "기관",
              message: errorMessage,
            });
          } else {
            // 금액 규칙 위반인 경우 결제금액과 기관 필드 둘 다에 오류 추가
            errors.push({
              row: rowNum,
              field: "결제금액",
              message: errorMessage,
            });
            errors.push({
              row: rowNum,
              field: "기관",
              message: errorMessage,
            });
          }
        }

        // validatePaymentAmount가 성공한 경우에만 수수료 계산 시도
        if (validation.isValid && rowPaymentAmount > 0 && totalSubjects > 0) {
          const commissionResult = await calculateCommission(
            row.institution,
            rowPaymentAmount,
            totalSubjects,
            row.specialNote
          );

          if (
            commissionResult.commission !== null &&
            commissionResult.commission > 0
          ) {
            // 수수료 계산 성공 시 결과 저장
            commissionResults[index] = commissionResult.commission;
          }
          // 수수료 계산 실패해도 오류로 표시하지 않음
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
      } else {
        // CRM(학생관리)에서는 검증 완화
        if (rowPaymentAmount > 0 && totalSubjects > 0) {
          try {
            const commissionResult = await calculateCommission(
              row.institution,
              rowPaymentAmount,
              totalSubjects,
              row.specialNote
            );

            if (
              commissionResult.commission !== null &&
              commissionResult.commission > 0
            ) {
              commissionResults[index] = commissionResult.commission;
            }
          } catch (error) {
            logger.warn(`행 ${rowNum} 수수료 계산 실패:`, error);
          }
        }
      }

      // 결제일자 검증 (입력된 경우에만 형식 검증)
      if (row.paymentDate && row.paymentDate.trim() && status !== "학생관리") {
        const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
        if (!dateRegex.test(row.paymentDate.trim())) {
          errors.push({
            row: rowNum,
            field: "결제일자",
            message:
              "결제일자 형식을 확인해주세요 (YYYY-MM-DD 형식으로 입력해주세요)",
          });
        } else {
          // 유효한 날짜인지 확인
          const date = new Date(row.paymentDate.trim());
          if (isNaN(date.getTime())) {
            errors.push({
              row: rowNum,
              field: "결제일자",
              message: "결제일자 날짜가 유효하지 않습니다",
            });
          }
        }
      }

      // 특이사항과 기재사항은 선택사항 (검증 없음)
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
      if (status !== "학생관리") {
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
          const paymentAmount =
            typeof data.paymentAmount === "number"
              ? data.paymentAmount
              : parseInt(String(data.paymentAmount).replace(/,/g, "")) || 0;

          // 수당 계산 (Sales 페이지에서는 엄격한 검증)
          let commission = 0;
          let commissionError: string | null = null;
          const totalSubjects = Math.min(
            (data.subjectTheoryCount || 0) +
              (data.subjectFaceToFaceCount || 0) +
              (data.subjectPracticeCount || 0),
            8
          );

          if (status !== "학생관리") {
            // Sales 페이지에서는 엄격한 검증
            // 데이터베이스에서 기관별 금액 규칙 검증
            const validation = await validatePaymentAmount(
              data.institution,
              paymentAmount,
              totalSubjects,
              data.specialNote
            );

            if (!validation.isValid) {
              commissionError =
                validation.message || "금액 검증에 실패했습니다";
            }

            // 수수료 계산 시도 (실패해도 등록은 진행)
            if (!commissionError && paymentAmount > 0 && totalSubjects > 0) {
              const commissionResult = await calculateCommission(
                data.institution,
                paymentAmount,
                totalSubjects,
                data.specialNote
              );

              if (
                commissionResult.commission !== null &&
                commissionResult.commission > 0
              ) {
                commission = commissionResult.commission;
              }
              // 수수료 계산 실패해도 commission은 0으로 유지하고 등록은 진행
            } else if (paymentAmount <= 0) {
              commissionError = `결제금액을 확인해주세요: ${paymentAmount}원`;
            } else if (totalSubjects <= 0) {
              commissionError = `과목수를 확인해주세요: ${totalSubjects}개`;
            }

            // 결제금액이나 과목수 오류가 있는 경우에만 등록 차단
            if (commissionError) {
              failedCount++;
              errors.push(`${data.customerName}: ${commissionError}`);
              continue;
            }
          } else {
            // CRM(학생관리)에서는 검증 완화
            if (paymentAmount > 0 && totalSubjects > 0) {
              try {
                const commissionResult = await calculateCommission(
                  data.institution,
                  paymentAmount,
                  totalSubjects,
                  data.specialNote
                );

                if (
                  commissionResult.commission !== null &&
                  commissionResult.commission > 0
                ) {
                  commission = commissionResult.commission;
                }
              } catch (error) {
                logger.warn(`수수료 계산 실패 (${data.customerName}):`, error);
              }
            }
          }

          // 전월처리 로직: payment_date는 입력한 날짜 그대로 유지, created_at만 설정된 달로 조정
          const adjustedPaymentDate = data.paymentDate || null;
          let adjustedCreatedAt: string | undefined = undefined;
          if (i === 0) {
            logger.log("일괄등록 - 전월처리 확인:", {
              isPreviousMonth,
              rowIndex: i,
            });
          }
          if (isPreviousMonth) {
            const targetMonth = await getActivePreviousMonth();
            if (i === 0) {
              logger.log("일괄등록 - 전월처리 설정:", {
                targetMonth,
                rowIndex: i,
              });
            }
            if (targetMonth !== null) {
              // payment_date는 입력한 날짜 그대로 유지 (변경하지 않음)
              // created_at만 전월처리 설정된 달의 마지막 날짜로 설정
              // 현재 연도 사용 (payment_date의 연도가 아닌)
              const now = new Date();
              const currentYear = now.getFullYear();
              const currentMonth = now.getMonth() + 1;
              // 전월처리 설정된 달이 현재 달보다 크면 전년도 처리
              const targetYear =
                targetMonth > currentMonth ? currentYear - 1 : currentYear;
              const lastDayOfMonth = new Date(
                targetYear,
                targetMonth,
                0
              ).getDate();
              const createdDate = `${targetYear}-${String(targetMonth).padStart(
                2,
                "0"
              )}-${String(lastDayOfMonth).padStart(2, "0")}`;
              adjustedCreatedAt = `${createdDate}T23:59:59.000Z`;
              if (i === 0) {
                logger.log("일괄등록 - created_at 설정:", {
                  targetYear,
                  targetMonth,
                  adjustedCreatedAt,
                  paymentDate: adjustedPaymentDate,
                  rowIndex: i,
                });
              }
            } else {
              if (i === 0) {
                logger.warn("일괄등록 - 전월처리 설정이 활성화되어 있지 않음");
              }
            }
          }

          // status가 명시적으로 전달되지 않았을 경우를 대비해 기본값 처리
          const finalStatus = status || "등록완료"; // prop이 없으면 기본값 사용

          const insertData: any = {
            branch: user.branch || "",
            team: user.team || "",
            manager: data.manager?.trim() || user.name,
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
            ...(finalStatus !== "학생관리" && { status: finalStatus }), // student_management 테이블에는 status 필드 없음
            payment_date: adjustedPaymentDate,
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
          };

          // 전월처리 시 created_at 명시적으로 설정
          if (adjustedCreatedAt) {
            insertData.created_at = adjustedCreatedAt;
            if (i === 0) {
              logger.log("일괄등록 - created_at 설정됨:", {
                adjustedCreatedAt,
                insertDataCreatedAt: insertData.created_at,
                isPreviousMonth,
                rowIndex: i,
              });
            }
          } else {
            if (i === 0) {
              logger.log("일괄등록 - created_at 설정 안됨:", {
                adjustedCreatedAt,
                isPreviousMonth,
                rowIndex: i,
              });
            }
          }

          // CRM에서는 student_management 테이블만, sales에서는 customers와 student_management 둘 다 저장
          let insertedData: any[] = [];

          if (finalStatus === "학생관리") {
            // CRM: student_management만 저장
            if (i === 0) {
              logger.log("일괄등록 - student_management 저장:", {
                insertData,
                rowIndex: i,
              });
            }
            const { data: insertedStudentData, error } = await supabase
              .from("student_management")
              .insert(insertData)
              .select("*");

            if (error) {
              failedCount++;
              errors.push(`${data.customerName}: ${error.message}`);
            } else {
              successCount++;
              insertedData = insertedStudentData || [];
              if (i === 0) {
                logger.log("일괄등록 - 저장된 데이터:", {
                  created_at: insertedData[0]?.created_at,
                  customer_name: insertedData[0]?.customer_name,
                  rowIndex: i,
                });
              }
              // student_management 테이블에 저장된 데이터는 customers_activity_logs 외래키 제약조건 때문에 활동 로그 기록하지 않음
            }
          } else {
            // Sales: customers와 student_management 둘 다 저장
            // customers에 저장
            if (i === 0) {
              logger.log("일괄등록 - customers 저장:", {
                insertData,
                created_at: insertData.created_at,
                rowIndex: i,
              });
            }
            const { data: customersData, error: customersError } =
              await supabase.from("customers").insert(insertData).select("*");

            if (customersError) {
              failedCount++;
              errors.push(`${data.customerName}: ${customersError.message}`);
            } else {
              successCount++;
              insertedData = customersData || [];

              if (i === 0) {
                logger.log("일괄등록 - 저장된 데이터 확인:", {
                  created_at: insertedData[0]?.created_at,
                  customer_name: insertedData[0]?.customer_name,
                  student_id: insertedData[0]?.student_id,
                  payment_date: insertedData[0]?.payment_date,
                  expectedCreatedAt: adjustedCreatedAt,
                  rowIndex: i,
                });
              }

              // 전월처리 시 created_at이 올바르게 저장되지 않았으면 수정
              if (adjustedCreatedAt && insertedData[0]?.created_at) {
                // 시간대 문제를 피하기 위해 문자열에서 직접 년/월 추출
                const savedDateStr = insertedData[0].created_at;
                const expectedDateStr = adjustedCreatedAt;

                // YYYY-MM-DD 형식에서 년/월 추출
                const savedMatch = savedDateStr.match(/^(\d{4})-(\d{2})/);
                const expectedMatch = expectedDateStr.match(/^(\d{4})-(\d{2})/);

                if (savedMatch && expectedMatch) {
                  const savedYear = parseInt(savedMatch[1]);
                  const savedMonth = parseInt(savedMatch[2]);
                  const expectedYear = parseInt(expectedMatch[1]);
                  const expectedMonth = parseInt(expectedMatch[2]);

                  if (
                    savedYear !== expectedYear ||
                    savedMonth !== expectedMonth
                  ) {
                    console.log("🔧 [일괄등록] created_at 수정 필요:", {
                      savedDateStr,
                      expectedDateStr,
                      savedYear,
                      savedMonth,
                      expectedYear,
                      expectedMonth,
                      rowIndex: i,
                    });
                    logger.log("일괄등록 - created_at 수정 필요:", {
                      savedCreatedAt: insertedData[0].created_at,
                      expectedCreatedAt: adjustedCreatedAt,
                      savedYear,
                      savedMonth,
                      expectedYear,
                      expectedMonth,
                      rowIndex: i,
                    });

                    // created_at 수정
                    const { error: updateError } = await supabase
                      .from("customers")
                      .update({ created_at: adjustedCreatedAt })
                      .eq("id", insertedData[0].id);

                    if (updateError) {
                      console.error(
                        "❌ [일괄등록] created_at 수정 오류:",
                        updateError
                      );
                      logger.error("created_at 수정 오류:", updateError);
                    } else {
                      console.log("✅ [일괄등록] created_at 수정 완료:", {
                        id: insertedData[0].id,
                        newCreatedAt: adjustedCreatedAt,
                        rowIndex: i,
                      });
                      logger.log("created_at 수정 완료:", {
                        id: insertedData[0].id,
                        newCreatedAt: adjustedCreatedAt,
                        rowIndex: i,
                      });
                      // 수정된 데이터로 업데이트
                      insertedData[0].created_at = adjustedCreatedAt;
                    }
                  } else {
                    if (i === 0) {
                      console.log("✅ [일괄등록] created_at 올바르게 저장됨:", {
                        savedYear,
                        savedMonth,
                        expectedYear,
                        expectedMonth,
                      });
                    }
                  }
                } else {
                  if (i === 0) {
                    console.warn("⚠️ [일괄등록] 날짜 형식 파싱 실패:", {
                      savedDateStr,
                      expectedDateStr,
                    });
                  }
                }
              }

              // student_management에도 저장 (status 필드 제거)
              if (insertedData && insertedData.length > 0) {
                const studentManagementData = { ...insertedData[0] };
                delete studentManagementData.status;

                const { error: studentManagementError } = await supabase
                  .from("student_management")
                  .insert(studentManagementData);

                if (studentManagementError) {
                  logger.error(
                    "student_management 저장 오류:",
                    studentManagementError
                  );
                  // student_management 저장 실패해도 customers는 저장되었으므로 경고만 표시
                  console.warn(
                    `CRM 동기화 실패 (${data.customerName}):`,
                    studentManagementError.message
                  );
                }
              }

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
                }
              }
            }
          }
        } catch {
          failedCount++;
          errors.push(`${data.customerName}: 처리 중 오류 발생`);
        }
      }

      // 전월처리로 등록된 경우 해당 달의 랭킹 스냅샷 업데이트
      if (isPreviousMonth && successCount > 0) {
        try {
          const targetMonth = await getActivePreviousMonth();
          if (targetMonth !== null) {
            const now = new Date();
            const currentYear = now.getFullYear();
            const currentMonth = now.getMonth() + 1;
            const targetYear =
              targetMonth > currentMonth ? currentYear - 1 : currentYear;

            logger.log("전월처리 일괄등록 완료 - 랭킹 스냅샷 업데이트:", {
              targetYear,
              targetMonth,
              successCount,
            });

            // 랭킹 스냅샷 업데이트 API 호출
            const response = await fetch("/api/ranking/update-snapshot", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                year: targetYear,
                month: targetMonth,
              }),
            });

            if (response.ok) {
              logger.log("랭킹 스냅샷 업데이트 완료");
            } else {
              logger.error("랭킹 스냅샷 업데이트 실패:", await response.text());
            }
          }
        } catch (snapshotError) {
          logger.error("랭킹 스냅샷 업데이트 오류:", snapshotError);
          // 스냅샷 업데이트 실패해도 등록은 성공으로 처리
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
      "과정분류",
      "세부과정",
      "기관",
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
      "학점은행제",
      "사회복지사2급",
      "서사평",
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
      "학점은행제",
      "사회복지사2급",
      "뉴엠경찰",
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

    // 샘플 데이터 3 (올티칭)
    const sampleData3 = [
      "학점은행제",
      "보육교사2급",
      "올티칭",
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

  // 가이드라인 PDF 다운로드
  const downloadGuide = () => {
    try {
      const link = document.createElement("a");
      link.href = "/guides/일괄등록_가이드.pdf";
      link.download = "일괄등록_가이드.pdf";
      link.style.display = "none";

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      // 가이드라인 다운로드 완료 플래그 설정
      setGuideDownloaded(true);
      if (typeof window !== "undefined") {
        localStorage.setItem("bulkUploadGuideDownloaded", "true");
      }

      logger.log("가이드라인 다운로드 완료");
    } catch (error) {
      logger.error("가이드라인 다운로드 오류:", error);
      alert("가이드라인 다운로드 중 오류가 발생했습니다. 다시 시도해주세요.");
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
                    className={`${styles.templateButton} ${
                      !guideDownloaded ? styles.disabledButton : ""
                    }`}
                    onClick={() => downloadTemplate()}
                    disabled={!guideDownloaded}
                    title={
                      !guideDownloaded
                        ? "먼저 가이드라인을 다운로드해주세요"
                        : ""
                    }
                  >
                    CSV 템플릿 다운로드
                  </button>
                  <button
                    className={styles.templateButton}
                    onClick={() => downloadGuide()}
                  >
                    가이드라인
                  </button>
                </div>
                {!guideDownloaded && (
                  <p className={styles.guideRequiredMessage}>
                    💡 CSV 템플릿을 다운로드하려면 먼저 가이드라인을
                    다운로드해주세요.
                  </p>
                )}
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
                      <th>번호</th>
                      <th>고객명</th>
                      <th>연락처</th>
                      <th>과정분류</th>
                      <th>과정</th>
                      <th>기관</th>
                      <th>학력</th>
                      <th>지역</th>
                      <th>세부지역</th>
                      {isPreviousMonth && <th>담당자</th>}
                      {isPreviousMonth && <th>소속팀장</th>}
                      <th>결제일</th>
                      <th>금액</th>
                      <th>과목수</th>
                      <th>학생ID</th>
                      <th>특이사항</th>
                      <th>기재사항</th>
                    </tr>
                  </thead>
                  <tbody>
                    {uploadedData.map((row, index) => {
                      // 행 번호는 헤더 포함하여 index + 2
                      const rowNum = index + 2;

                      // 각 필드에 해당하는 오류 확인 함수
                      const hasFieldError = (fieldName: string) => {
                        return validationErrors.some(
                          (error) =>
                            error.row === rowNum && error.field === fieldName
                        );
                      };

                      return (
                        <tr key={index}>
                          <td className={styles.rowNumber}>{rowNum}</td>
                          <td
                            className={
                              hasFieldError("고객명") ? styles.errorCell : ""
                            }
                          >
                            {row.customerName}
                          </td>
                          <td
                            className={
                              hasFieldError("연락처") ? styles.errorCell : ""
                            }
                          >
                            {row.contact}
                          </td>
                          <td
                            className={
                              hasFieldError("과정분류") ? styles.errorCell : ""
                            }
                          >
                            {row.courseType}
                          </td>
                          <td
                            className={
                              hasFieldError("세부과정") ? styles.errorCell : ""
                            }
                          >
                            {row.course}
                          </td>
                          <td
                            className={
                              hasFieldError("기관") ? styles.errorCell : ""
                            }
                          >
                            {row.institution}
                          </td>
                          <td
                            className={
                              hasFieldError("최종학력") ? styles.errorCell : ""
                            }
                          >
                            {row.education}
                          </td>
                          <td
                            className={
                              hasFieldError("지역") ? styles.errorCell : ""
                            }
                          >
                            {row.region}
                          </td>
                          <td
                            className={
                              hasFieldError("세부지역") ? styles.errorCell : ""
                            }
                          >
                            {row.subRegion}
                          </td>
                          {isPreviousMonth && (
                            <td>{row.manager || user.name}</td>
                          )}
                          {isPreviousMonth && (
                            <td>
                              {row.teamLeader ||
                                getTeamLeader(row.manager || user.name)}
                            </td>
                          )}
                          <td
                            className={
                              hasFieldError("결제일자") ? styles.errorCell : ""
                            }
                          >
                            {row.paymentDate || "-"}
                          </td>
                          <td
                            className={
                              hasFieldError("결제금액") ? styles.errorCell : ""
                            }
                          >
                            {row.paymentAmount ? (
                              <span className={styles.paymentInfo}>
                                {(typeof row.paymentAmount === "number"
                                  ? row.paymentAmount
                                  : parseInt(
                                      String(row.paymentAmount).replace(
                                        /,/g,
                                        ""
                                      )
                                    ) || 0
                                ).toLocaleString()}
                                원
                              </span>
                            ) : (
                              "-"
                            )}
                          </td>
                          <td
                            className={
                              hasFieldError("과목수") ? styles.errorCell : ""
                            }
                          >
                            <span className={styles.subjectCount}>
                              {(row.subjectTheoryCount || 0) +
                                (row.subjectFaceToFaceCount || 0) +
                                (row.subjectPracticeCount || 0)}
                              개
                            </span>
                          </td>
                          <td
                            className={
                              hasFieldError("학생아이디") ||
                              hasFieldError("개강반")
                                ? styles.errorCell
                                : ""
                            }
                          >
                            <span className={styles.studentId}>
                              {row.studentId || "-"}
                            </span>
                          </td>
                          <td>
                            <span className={styles.notes}>
                              {row.specialNote || "-"}
                            </span>
                          </td>
                          <td>
                            <span className={styles.notes}>
                              {row.notes || "-"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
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
