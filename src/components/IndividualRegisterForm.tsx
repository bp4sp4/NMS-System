"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useForm, Controller } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { formatPhoneNumber, unformatPhoneNumber } from "@/lib/utils";
import {
  getInstitutionBaseAmounts,
  validatePaymentAmount,
  calculateCommission,
} from "@/lib/commission";
import { logCustomerCreate } from "@/lib/customerActivityLog";
import { X } from "lucide-react";
import { getActivePreviousMonth } from "@/lib/previousMonthSettings";

interface IndividualRegisterFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  user: {
    id: string;
    name: string;
    branch?: string;
    team?: string;
  };
  isPreviousMonth?: boolean;
  status?: string; // CRM에서는 "학생관리", sales에서는 "등록완료"
}

interface RegisterFormData {
  courseType: string;
  course: string;
  institution: string;
  classStartDate: string;
  studentId: string;
  customerName: string;
  contact: string;
  education: string;
  region: string;
  subRegion: string;
  practiceScheduledDate: string | null;
  paymentDate: string;
  paymentAmount: string;
  subjectCount: string;
  specialNote: string;
  notes: string | null;
}

// 자동완성 리스트
const COURSE_TYPES = ["학점은행제"];
const COURSES = [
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
];
const INSTITUTIONS = [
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
];
const EDUCATION_OPTIONS = [
  "고등학교 졸업",
  "2년제 졸업",
  "3년제 졸업",
  "4년제 졸업",
  "중퇴자",
];
const REGIONS = [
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
const SPECIAL_NOTES = ["-", "단체건", "누락", "국가유공자", "인수인계"];

// Yup 스키마
const schema = yup.object().shape({
  courseType: yup.string().nullable(),
  course: yup.string().nullable(),
  institution: yup
    .string()
    .nullable()
    .test("institution-valid", "허용된 기관명이 아닙니다", (value) => {
      if (!value || value === "") return true; // 빈 값은 허용
      return INSTITUTIONS.includes(value);
    }),
  classStartDate: yup
    .string()
    .nullable()
    .test("date-format", "YYYY-MM-DD 형식으로 입력해주세요", (value) => {
      if (!value || value === "") return true; // 빈 값은 허용
      return /^\d{4}-\d{2}-\d{2}$/.test(value);
    }),
  studentId: yup.string().nullable(),
  customerName: yup.string().nullable(),
  contact: yup
    .string()
    .nullable()
    .test("contact-format", "010-XXXX-XXXX 형식으로 입력해주세요", (value) => {
      if (!value || value === "") return true; // 빈 값은 허용
      return /^010-\d{4}-\d{4}$/.test(value);
    }),
  education: yup.string().nullable(),
  region: yup.string().nullable(),
  subRegion: yup.string().nullable(),
  practiceScheduledDate: yup
    .string()
    .nullable()
    .test(
      "practice-date-format",
      "YY년도 N학기 MM월 형식으로 입력해주세요 (예: 25년도 1학기 03월, 월은 1-12월만 가능)",
      (value) => {
        if (!value || value === "") return true; // 빈 값은 허용
        const match = value.match(/^(\d{2})년도\s([12])학기\s(\d{1,2})월$/);
        if (!match) return false;
        const month = parseInt(match[3]);
        return month >= 1 && month <= 12; // 월은 1-12만 허용
      }
    ),
  paymentDate: yup
    .string()
    .nullable()
    .test("date-format", "YYYY-MM-DD 형식으로 입력해주세요", (value) => {
      if (!value || value === "") return true; // 빈 값은 허용
      return /^\d{4}-\d{2}-\d{2}$/.test(value);
    }),
  paymentAmount: yup
    .string()
    .nullable()
    .test("is-number", "숫자만 입력 가능합니다", (value) => {
      if (!value || value === "") return true; // 빈 값은 허용
      const num = parseInt(value.replace(/,/g, ""));
      return !isNaN(num) && num > 0;
    }),
  subjectCount: yup
    .string()
    .nullable()
    .test("is-number", "1~8 사이의 숫자를 입력해주세요", (value) => {
      if (!value || value === "") return true; // 빈 값은 허용
      const num = parseInt(value);
      return !isNaN(num) && num >= 1 && num <= 8;
    }),
  specialNote: yup.string().nullable().default("-"),
  notes: yup
    .string()
    .nullable()
    .transform((value) => (value === "" ? null : value)),
});

export default function IndividualRegisterForm({
  isOpen,
  onClose,
  onSuccess,
  user,
  isPreviousMonth = false,
  status = "등록완료", // 기본값은 "등록완료" (sales용)
}: IndividualRegisterFormProps) {
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
    reset,
    watch,
    setValue,
    setError,
    clearErrors,
  } = useForm<RegisterFormData>({
    resolver: yupResolver(schema) as any,
    defaultValues: {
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
      paymentAmount: "",
      subjectCount: "",
      specialNote: "-",
      notes: "",
    },
  });

  const [institutionBaseMap, setInstitutionBaseMap] = useState<
    Record<string, number[]>
  >({});
  const [autocompleteStates, setAutocompleteStates] = useState<
    Record<string, { show: boolean; filtered: string[]; selectedIndex: number }>
  >({});

  const formRef = useRef<HTMLFormElement>(null);
  const practiceDatePrevValueRef = useRef<string>("");

  // 기관별 기본 금액 로드 (검증에 사용)
  useEffect(() => {
    const loadInstitutionBaseAmounts = async () => {
      try {
        const amounts = await getInstitutionBaseAmounts();
        setInstitutionBaseMap(amounts);
      } catch (error) {
        logger.error("기관별 기본 금액 로드 오류:", error);
      }
    };
    loadInstitutionBaseAmounts();
  }, []);

  // 폼 리셋
  useEffect(() => {
    if (!isOpen) {
      reset();
      setAutocompleteStates({});
      practiceDatePrevValueRef.current = "";
    }
  }, [isOpen, reset]);

  // 자동완성 필터링 함수
  const getFilteredOptions = (
    fieldName: string,
    value: string,
    options: string[]
  ): string[] => {
    if (!value) return options;
    return options.filter((option) =>
      option.toLowerCase().includes(value.toLowerCase())
    );
  };

  // 자동완성 상태 관리
  const handleAutocompleteChange = (
    fieldName: string,
    value: string,
    options: string[]
  ) => {
    const filtered = getFilteredOptions(fieldName, value, options);
    setAutocompleteStates((prev) => ({
      ...prev,
      [fieldName]: {
        show: true,
        filtered,
        selectedIndex: -1,
      },
    }));
  };

  const handleAutocompleteSelect = (fieldName: string, value: string) => {
    setValue(fieldName as keyof RegisterFormData, value);
    setAutocompleteStates((prev) => ({
      ...prev,
      [fieldName]: { show: false, filtered: [], selectedIndex: -1 },
    }));
  };

  const handleAutocompleteKeyDown = (
    e: React.KeyboardEvent,
    fieldName: string,
    options: string[]
  ) => {
    const state = autocompleteStates[fieldName];
    if (!state) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAutocompleteStates((prev) => ({
        ...prev,
        [fieldName]: {
          ...state,
          selectedIndex:
            state.selectedIndex < state.filtered.length - 1
              ? state.selectedIndex + 1
              : 0,
        },
      }));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAutocompleteStates((prev) => ({
        ...prev,
        [fieldName]: {
          ...state,
          selectedIndex:
            state.selectedIndex > 0
              ? state.selectedIndex - 1
              : state.filtered.length - 1,
        },
      }));
    } else if (e.key === "Enter" && state.selectedIndex >= 0) {
      e.preventDefault();
      handleAutocompleteSelect(fieldName, state.filtered[state.selectedIndex]);
    } else if (e.key === "Escape") {
      setAutocompleteStates((prev) => ({
        ...prev,
        [fieldName]: { show: false, filtered: [], selectedIndex: -1 },
      }));
    }
  };

  // 연락처 자동 하이픈 처리
  const handleContactChange = (value: string) => {
    const formatted = formatPhoneNumber(value);
    setValue("contact", formatted);
  };

  // 결제금액 쉼표 제거 및 검증
  const handlePaymentAmountChange = (value: string) => {
    const numbers = value.replace(/,/g, "");
    if (numbers === "" || /^\d+$/.test(numbers)) {
      setValue("paymentAmount", numbers);
      clearErrors("paymentAmount");
    }
  };

  // 실습예정일 자동 포맷팅
  const handlePracticeDateChange = (value: string) => {
    // 빈 값이면 지우기 허용
    if (value === "" || value.trim() === "") {
      practiceDatePrevValueRef.current = "";
      setValue("practiceScheduledDate", "");
      return;
    }

    const prevValue = practiceDatePrevValueRef.current;
    const prevHasMonth = prevValue.includes("월");
    const prevHasSemester = prevValue.includes("학기");
    const currentHasMonth = value.includes("월");
    const currentHasSemester = value.includes("학기");

    // "월"이 삭제되었으면 월 부분(숫자 포함) 제거
    if (prevHasMonth && !currentHasMonth) {
      // 숫자만 추출하여 월 부분 제거
      const numbers = value.replace(/\D/g, "");
      if (numbers.length >= 3) {
        const year = numbers.slice(0, 2);
        const semester = numbers.slice(2, 3);
        if (semester === "1" || semester === "2") {
          const formatted = `${year}년도 ${semester}학기`;
          practiceDatePrevValueRef.current = formatted;
          setValue("practiceScheduledDate", formatted);
          return;
        }
      }
    }

    // "기"가 삭제되었으면 학기 부분(숫자 포함) 제거
    if (prevHasSemester && !currentHasSemester) {
      // 숫자만 추출하여 학기 부분 제거
      const numbers = value.replace(/\D/g, "");
      if (numbers.length >= 2) {
        const year = numbers.slice(0, 2);
        practiceDatePrevValueRef.current = year;
        setValue("practiceScheduledDate", year);
        return;
      }
    }

    // 기존 포맷된 값에서 숫자만 추출한 것과 비교하여 삭제 여부 판단
    const prevNumbers = prevValue.replace(/\D/g, "");
    const currentNumbers = value.replace(/\D/g, "");

    // 숫자가 줄어들면 삭제 중으로 판단
    if (currentNumbers.length < prevNumbers.length) {
      // 삭제 중일 때는 포맷팅을 다시 적용
      if (currentNumbers.length === 0) {
        practiceDatePrevValueRef.current = "";
        setValue("practiceScheduledDate", "");
        return;
      } else if (currentNumbers.length <= 2) {
        practiceDatePrevValueRef.current = currentNumbers;
        setValue("practiceScheduledDate", currentNumbers);
        return;
      } else if (currentNumbers.length === 3) {
        const year = currentNumbers.slice(0, 2);
        const semester = currentNumbers.slice(2);
        if (semester === "1" || semester === "2") {
          const formatted = `${year}년도 ${semester}학기`;
          practiceDatePrevValueRef.current = formatted;
          setValue("practiceScheduledDate", formatted);
        } else {
          practiceDatePrevValueRef.current = currentNumbers;
          setValue("practiceScheduledDate", currentNumbers);
        }
        return;
      } else if (currentNumbers.length <= 5) {
        const year = currentNumbers.slice(0, 2);
        const semester = currentNumbers.slice(2, 3);
        const month = currentNumbers.slice(3);
        if (semester === "1" || semester === "2") {
          if (month.length === 0) {
            const formatted = `${year}년도 ${semester}학기`;
            practiceDatePrevValueRef.current = formatted;
            setValue("practiceScheduledDate", formatted);
          } else if (month.length === 1) {
            // 한 자리 월 입력 중 - 1만 입력하면 01월로 포맷팅하지 않고 대기
            const monthNum = parseInt(month);
            if (monthNum >= 1 && monthNum <= 9) {
              // 한 자리 입력은 포맷팅하지 않고 숫자만 유지 (10, 11, 12 입력을 위해)
              const formatted = `${year}년도 ${semester}학기 ${month}`;
              practiceDatePrevValueRef.current = formatted;
              setValue("practiceScheduledDate", formatted);
            } else if (monthNum === 0) {
              // 0 입력 시 10, 11, 12를 위한 시작으로 간주
              const formatted = `${year}년도 ${semester}학기 ${month}`;
              practiceDatePrevValueRef.current = formatted;
              setValue("practiceScheduledDate", formatted);
            } else {
              const formatted = `${year}년도 ${semester}학기`;
              practiceDatePrevValueRef.current = formatted;
              setValue("practiceScheduledDate", formatted);
            }
          } else {
            const monthNum = parseInt(month);
            if (monthNum >= 1 && monthNum <= 12) {
              const formattedMonth = month.padStart(2, "0");
              const formatted = `${year}년도 ${semester}학기 ${formattedMonth}월`;
              practiceDatePrevValueRef.current = formatted;
              setValue("practiceScheduledDate", formatted);
            } else {
              // 12월 초과는 월 부분만 제거
              const formatted = `${year}년도 ${semester}학기`;
              practiceDatePrevValueRef.current = formatted;
              setValue("practiceScheduledDate", formatted);
            }
          }
        } else {
          practiceDatePrevValueRef.current = currentNumbers;
          setValue("practiceScheduledDate", currentNumbers);
        }
        return;
      }
    }

    // 숫자만 추출
    const numbers = value.replace(/\D/g, "");

    // 5자리 초과는 무시하고 최대 5자리만 사용
    if (numbers.length > 5) {
      const year = numbers.slice(0, 2);
      const semester = numbers.slice(2, 3);
      const month = numbers.slice(3, 5);
      if (semester === "1" || semester === "2") {
        const monthNum = parseInt(month);
        if (monthNum >= 1 && monthNum <= 12) {
          const formattedMonth = month.padStart(2, "0");
          const formatted = `${year}년도 ${semester}학기 ${formattedMonth}월`;
          practiceDatePrevValueRef.current = formatted;
          setValue("practiceScheduledDate", formatted);
        } else {
          // 이전 값 유지
          return;
        }
      } else {
        return;
      }
      return;
    }

    if (numbers.length === 0) {
      practiceDatePrevValueRef.current = "";
      setValue("practiceScheduledDate", "");
      return;
    }

    if (numbers.length <= 2) {
      // 연도만 입력 (YY)
      practiceDatePrevValueRef.current = numbers;
      setValue("practiceScheduledDate", numbers);
    } else if (numbers.length === 3) {
      // 연도 + 학기 (YY + N)
      const year = numbers.slice(0, 2);
      const semester = numbers.slice(2);
      if (semester === "1" || semester === "2") {
        const formatted = `${year}년도 ${semester}학기`;
        practiceDatePrevValueRef.current = formatted;
        setValue("practiceScheduledDate", formatted);
      } else {
        // 학기가 1,2가 아니면 연도만 유지
        practiceDatePrevValueRef.current = year;
        setValue("practiceScheduledDate", year);
      }
    } else if (numbers.length <= 5) {
      // 연도 + 학기 + 월 (YY + N + MM)
      const year = numbers.slice(0, 2);
      const semester = numbers.slice(2, 3);
      const month = numbers.slice(3);

      if (semester === "1" || semester === "2") {
        if (month.length === 0) {
          const formatted = `${year}년도 ${semester}학기`;
          practiceDatePrevValueRef.current = formatted;
          setValue("practiceScheduledDate", formatted);
        } else if (month.length === 1) {
          // 한 자리 월 입력 중 - 1만 입력하면 01월로 포맷팅하지 않고 대기
          const monthNum = parseInt(month);
          if (monthNum >= 1 && monthNum <= 9) {
            // 한 자리 입력은 포맷팅하지 않고 숫자만 유지 (10, 11, 12 입력을 위해)
            const formatted = `${year}년도 ${semester}학기 ${month}`;
            practiceDatePrevValueRef.current = formatted;
            setValue("practiceScheduledDate", formatted);
          } else if (monthNum === 0) {
            // 0 입력 시 10, 11, 12를 위한 시작으로 간주
            const formatted = `${year}년도 ${semester}학기 ${month}`;
            practiceDatePrevValueRef.current = formatted;
            setValue("practiceScheduledDate", formatted);
          } else {
            // 잘못된 값이면 학기까지만
            const formatted = `${year}년도 ${semester}학기`;
            practiceDatePrevValueRef.current = formatted;
            setValue("practiceScheduledDate", formatted);
          }
        } else if (month.length === 2) {
          // 두 자리 월
          const monthNum = parseInt(month);
          if (monthNum >= 1 && monthNum <= 12) {
            const formattedMonth = month.padStart(2, "0");
            const formatted = `${year}년도 ${semester}학기 ${formattedMonth}월`;
            practiceDatePrevValueRef.current = formatted;
            setValue("practiceScheduledDate", formatted);
          } else {
            // 12월 초과는 학기까지만
            const formatted = `${year}년도 ${semester}학기`;
            practiceDatePrevValueRef.current = formatted;
            setValue("practiceScheduledDate", formatted);
          }
        }
      } else {
        // 학기가 1,2가 아니면 연도만 유지
        practiceDatePrevValueRef.current = year;
        setValue("practiceScheduledDate", year);
      }
    }
  };

  // 제출 처리
  const onSubmit = async (data: RegisterFormData) => {
    try {
      // 결제금액과 과목수 검증
      const paymentAmountNum = parseInt(data.paymentAmount.replace(/,/g, ""));
      const subjectCountNum = parseInt(data.subjectCount);

      // 일반 검증
      const validation = await validatePaymentAmount(
        data.institution,
        paymentAmountNum,
        subjectCountNum,
        data.specialNote
      );

      if (!validation.isValid) {
        setError("paymentAmount", {
          type: "manual",
          message: validation.message || "결제금액 검증 실패",
        });
        if (validation.expectedSubjectCount) {
          setError("subjectCount", {
            type: "manual",
            message: `과목수는 ${validation.expectedSubjectCount}이어야 합니다.`,
          });
        }
        return;
      }

      // 수수료 계산
      const commissionResult = await calculateCommission(
        data.institution,
        paymentAmountNum,
        subjectCountNum,
        data.specialNote
      );

      // 전월처리 로직: payment_date는 입력한 날짜 그대로 유지, created_at만 설정된 달로 조정
      const adjustedPaymentDate = data.paymentDate || null;
      let adjustedCreatedAt: string | undefined = undefined;
      console.log("🔍 [개별등록] 전월처리 확인:", {
        isPreviousMonth,
        prop: isPreviousMonth,
      });
      logger.log("개별등록 - 전월처리 확인:", { isPreviousMonth });
      if (isPreviousMonth) {
        console.log("✅ [개별등록] 전월처리 활성화됨");
        const targetMonth = await getActivePreviousMonth();
        console.log("📅 [개별등록] 전월처리 설정:", { targetMonth });
        logger.log("개별등록 - 전월처리 설정:", { targetMonth });
        if (targetMonth !== null) {
          console.log("✅ [개별등록] targetMonth 존재:", targetMonth);
          // payment_date는 입력한 날짜 그대로 유지 (변경하지 않음)
          // created_at만 전월처리 설정된 달의 마지막 날짜로 설정
          // 현재 연도 사용 (payment_date의 연도가 아닌)
          const now = new Date();
          const currentYear = now.getFullYear();
          const currentMonth = now.getMonth() + 1;
          // 전월처리 설정된 달이 현재 달보다 크면 전년도 처리
          const targetYear =
            targetMonth > currentMonth ? currentYear - 1 : currentYear;
          const lastDayOfMonth = new Date(targetYear, targetMonth, 0).getDate();
          const createdDate = `${targetYear}-${String(targetMonth).padStart(
            2,
            "0"
          )}-${String(lastDayOfMonth).padStart(2, "0")}`;
          adjustedCreatedAt = `${createdDate}T23:59:59.000Z`;
          console.log("📝 [개별등록] created_at 계산 완료:", {
            targetYear,
            targetMonth,
            adjustedCreatedAt,
            paymentDate: adjustedPaymentDate,
          });
          logger.log("개별등록 - created_at 설정:", {
            targetYear,
            targetMonth,
            adjustedCreatedAt,
            paymentDate: adjustedPaymentDate,
          });
        } else {
          logger.warn("개별등록 - 전월처리 설정이 활성화되어 있지 않음");
        }
      }

      // 데이터베이스에 저장 (일괄등록과 동일한 로직)
      const insertData: any = {
        branch: user.branch || "",
        team: user.team || "",
        manager: user.name,
        customer_type: "계약고객",
        course_type: data.courseType?.trim() || "학점은행제",
        detail_course: data.course?.trim() || "미지정",
        institution: data.institution?.trim() || "미지정",
        customer_name: data.customerName?.trim() || "미지정",
        contact: data.contact || "",
        education: data.education?.trim() || "미지정",
        region: data.region?.trim() || "미지정",
        sub_region: data.subRegion?.trim() || null,
        practice_scheduled_date: data.practiceScheduledDate?.trim() || null,
        ...(status !== "학생관리" && { status: status }), // student_management 테이블에는 status 필드 없음
        payment_date: adjustedPaymentDate,
        class_start_date: data.classStartDate || null,
        payment_amount: paymentAmountNum,
        commission: commissionResult.commission || 0,
        subject_theory_count: subjectCountNum,
        subject_face_to_face_count: 0,
        subject_practice_count: 0,
        inflow_path: "기타",
        student_id: data.studentId?.trim() || null,
        special_note: data.specialNote || "-",
        notes: data.notes?.trim() || null,
      };

      // 전월처리 시 created_at 명시적으로 설정
      console.log("🔧 [개별등록] created_at 설정 시도:", {
        adjustedCreatedAt,
        isPreviousMonth,
        hasAdjustedCreatedAt: !!adjustedCreatedAt,
      });
      if (adjustedCreatedAt) {
        insertData.created_at = adjustedCreatedAt;
        console.log("✅ [개별등록] created_at insertData에 설정됨:", {
          adjustedCreatedAt,
          insertDataCreatedAt: insertData.created_at,
          isPreviousMonth,
        });
        logger.log("개별등록 - created_at 설정됨:", {
          adjustedCreatedAt,
          insertDataCreatedAt: insertData.created_at,
          isPreviousMonth,
        });
      } else {
        console.warn("⚠️ [개별등록] created_at 설정 안됨:", {
          adjustedCreatedAt,
          isPreviousMonth,
        });
        logger.log("개별등록 - created_at 설정 안됨:", {
          adjustedCreatedAt,
          isPreviousMonth,
        });
      }

      // CRM에서는 student_management 테이블만, sales에서는 customers와 student_management 둘 다 저장
      let insertedData: any[] = [];

      if (status === "학생관리") {
        // CRM: student_management만 저장
        logger.log("개별등록 - student_management 저장:", { insertData });
        const { data, error: insertError } = await supabase
          .from("student_management")
          .insert(insertData)
          .select("*");

        if (insertError) {
          logger.error("데이터 저장 오류:", insertError);
          alert(`등록 실패: ${insertError.message}`);
          return;
        }
        insertedData = data || [];
        logger.log("개별등록 - 저장된 데이터:", {
          created_at: insertedData[0]?.created_at,
          customer_name: insertedData[0]?.customer_name,
        });
      } else {
        // Sales: customers와 student_management 둘 다 저장
        // customers에 저장
        logger.log("개별등록 - customers 저장:", {
          insertData,
          created_at: insertData.created_at,
        });
        const { data: customersData, error: customersError } = await supabase
          .from("customers")
          .insert(insertData)
          .select("*");

        if (customersError) {
          logger.error("customers 저장 오류:", customersError);
          alert(`등록 실패: ${customersError.message}`);
          return;
        }
        insertedData = customersData || [];
        console.log("💾 [개별등록] 저장된 데이터 확인:", {
          created_at: insertedData[0]?.created_at,
          customer_name: insertedData[0]?.customer_name,
          student_id: insertedData[0]?.student_id,
          payment_date: insertedData[0]?.payment_date,
          expectedCreatedAt: adjustedCreatedAt,
        });
        logger.log("개별등록 - 저장된 데이터 확인:", {
          created_at: insertedData[0]?.created_at,
          customer_name: insertedData[0]?.customer_name,
          student_id: insertedData[0]?.student_id,
          payment_date: insertedData[0]?.payment_date,
          expectedCreatedAt: adjustedCreatedAt,
        });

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

            console.log("🔍 [개별등록] 월 비교 (문자열 기반):", {
              savedDateStr,
              expectedDateStr,
              savedYear,
              savedMonth,
              expectedYear,
              expectedMonth,
            });

            if (savedYear !== expectedYear || savedMonth !== expectedMonth) {
              console.log("🔧 [개별등록] created_at 수정 필요:", {
                savedDateStr: insertedData[0].created_at,
                expectedDateStr: adjustedCreatedAt,
                savedYear,
                savedMonth,
                expectedYear,
                expectedMonth,
              });
              logger.log("개별등록 - created_at 수정 필요:", {
                savedCreatedAt: insertedData[0].created_at,
                expectedCreatedAt: adjustedCreatedAt,
                savedYear,
                savedMonth,
                expectedYear,
                expectedMonth,
              });

              // created_at 수정
              const { error: updateError } = await supabase
                .from("customers")
                .update({ created_at: adjustedCreatedAt })
                .eq("id", insertedData[0].id);

              if (updateError) {
                console.error(
                  "❌ [개별등록] created_at 수정 오류:",
                  updateError
                );
                logger.error("created_at 수정 오류:", updateError);
              } else {
                console.log("✅ [개별등록] created_at 수정 완료:", {
                  id: insertedData[0].id,
                  newCreatedAt: adjustedCreatedAt,
                });
                logger.log("created_at 수정 완료:", {
                  id: insertedData[0].id,
                  newCreatedAt: adjustedCreatedAt,
                });
                // 수정된 데이터로 업데이트
                insertedData[0].created_at = adjustedCreatedAt;
              }
            } else {
              console.log("✅ [개별등록] created_at 올바르게 저장됨:", {
                savedYear,
                savedMonth,
                expectedYear,
                expectedMonth,
              });
            }
          } else {
            console.warn("⚠️ [개별등록] 날짜 형식 파싱 실패:", {
              savedDateStr,
              expectedDateStr,
            });
          }
        }

        // student_management에도 저장 (status 필드 제거)
        const studentManagementData = { ...insertData };
        delete studentManagementData.status;

        const { error: studentManagementError } = await supabase
          .from("student_management")
          .insert(studentManagementData);

        if (studentManagementError) {
          logger.error("student_management 저장 오류:", studentManagementError);
          // student_management 저장 실패해도 customers는 저장되었으므로 경고만 표시
          console.warn("CRM 동기화 실패:", studentManagementError.message);
        }
      }

      // 활동 로그 기록 (customers 테이블에 저장된 경우에만 기록)
      // student_management 테이블에 저장된 데이터는 customers_activity_logs 외래키 제약조건 때문에 활동 로그 기록하지 않음
      if (
        status !== "학생관리" &&
        insertedData &&
        insertedData.length > 0 &&
        user
      ) {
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

      // 전월처리로 등록된 경우 해당 달의 랭킹 스냅샷 업데이트
      if (isPreviousMonth && adjustedCreatedAt) {
        try {
          const targetMonth = await getActivePreviousMonth();
          if (targetMonth !== null) {
            const now = new Date();
            const currentYear = now.getFullYear();
            const currentMonth = now.getMonth() + 1;
            const targetYear =
              targetMonth > currentMonth ? currentYear - 1 : currentYear;

            console.log("🔄 [개별등록] 랭킹 스냅샷 업데이트 호출:", {
              targetYear,
              targetMonth,
            });
            logger.log("전월처리 등록 완료 - 랭킹 스냅샷 업데이트:", {
              targetYear,
              targetMonth,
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
              const result = await response.json();
              console.log("✅ [개별등록] 랭킹 스냅샷 업데이트 완료:", result);
              logger.log("랭킹 스냅샷 업데이트 완료", result);
            } else {
              const errorText = await response.text();
              console.error(
                "❌ [개별등록] 랭킹 스냅샷 업데이트 실패:",
                errorText
              );
              logger.error("랭킹 스냅샷 업데이트 실패:", errorText);
            }
          }
        } catch (snapshotError) {
          console.error(
            "❌ [개별등록] 랭킹 스냅샷 업데이트 오류:",
            snapshotError
          );
          logger.error("랭킹 스냅샷 업데이트 오류:", snapshotError);
          // 스냅샷 업데이트 실패해도 등록은 성공으로 처리
        }
      }

      alert("등록이 완료되었습니다.");
      reset();
      onSuccess();
      onClose();
    } catch (error) {
      logger.error("등록 오류:", error);
      alert(
        `등록 중 오류가 발생했습니다: ${
          error instanceof Error ? error.message : "알 수 없는 오류"
        }`
      );
    }
  };

  if (!isOpen) return null;

  return (
    <>
      {/* 오버레이 */}
      <div
        className="fixed inset-0 bg-[#00000070] bg-opacity-50 transition-opacity"
        style={{ zIndex: 10000 }}
        onClick={onClose}
      />
      {/* 사이드 패널 */}
      <div
        className="fixed right-0 top-0 h-full w-full max-w-xl bg-white dark:bg-gray-800 shadow-xl transform transition-transform overflow-y-auto"
        style={{ zIndex: 10001 }}
      >
        <div className="p-6">
          {/* 헤더 */}
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
              개별등록
            </h2>
            <button
              onClick={onClose}
              className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
            >
              <X className="w-6 h-6 text-gray-600 dark:text-gray-300" />
            </button>
          </div>

          {/* 폼 */}
          <form ref={formRef} onSubmit={handleSubmit(onSubmit)}>
            <div className="space-y-4">
              {/* 과정분류 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  과정분류 <span className="text-red-500">*</span>
                </label>
                <Controller
                  name="courseType"
                  control={control}
                  render={({ field }) => (
                    <div className="relative">
                      <input
                        {...field}
                        type="text"
                        style={{ backgroundColor: "#fafafa", color: "#000000" }}
                        className={`w-full px-3 py-2 border rounded-lg placeholder:text-gray-400 ${
                          errors.courseType
                            ? "border-red-500"
                            : "border-gray-300 dark:border-gray-600"
                        }`}
                        placeholder="학점은행제"
                        onFocus={() => {
                          handleAutocompleteChange(
                            "courseType",
                            field.value || "",
                            COURSE_TYPES
                          );
                        }}
                        onChange={(e) => {
                          field.onChange(e);
                          handleAutocompleteChange(
                            "courseType",
                            e.target.value,
                            COURSE_TYPES
                          );
                        }}
                        onKeyDown={(e) =>
                          handleAutocompleteKeyDown(
                            e,
                            "courseType",
                            COURSE_TYPES
                          )
                        }
                        onBlur={() => {
                          setTimeout(() => {
                            setAutocompleteStates((prev) => ({
                              ...prev,
                              courseType: {
                                show: false,
                                filtered: [],
                                selectedIndex: -1,
                              },
                            }));
                          }, 200);
                        }}
                      />
                      {autocompleteStates.courseType?.show &&
                        autocompleteStates.courseType.filtered.length > 0 && (
                          <div className="absolute z-10 w-full mt-1 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-60 overflow-auto">
                            {autocompleteStates.courseType.filtered.map(
                              (option, idx) => (
                                <div
                                  key={idx}
                                  className={`px-3 py-2 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600 ${
                                    idx ===
                                    autocompleteStates.courseType.selectedIndex
                                      ? "bg-gray-100 dark:bg-gray-600"
                                      : ""
                                  }`}
                                  onClick={() =>
                                    handleAutocompleteSelect(
                                      "courseType",
                                      option
                                    )
                                  }
                                >
                                  {option}
                                </div>
                              )
                            )}
                          </div>
                        )}
                    </div>
                  )}
                />
                {errors.courseType && (
                  <p className="mt-1 text-sm text-red-500">
                    {errors.courseType.message}
                  </p>
                )}
              </div>

              {/* 세부과정 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  세부과정 <span className="text-red-500">*</span>
                </label>
                <Controller
                  name="course"
                  control={control}
                  render={({ field }) => (
                    <div className="relative">
                      <input
                        {...field}
                        type="text"
                        value={field.value || ""}
                        style={{ backgroundColor: "#fafafa", color: "#000000" }}
                        className={`w-full px-3 py-2 border rounded-lg placeholder:text-gray-400 ${
                          errors.course
                            ? "border-red-500"
                            : "border-gray-300 dark:border-gray-600"
                        }`}
                        placeholder="사회복지사2급"
                        onFocus={() => {
                          handleAutocompleteChange(
                            "course",
                            field.value || "",
                            COURSES
                          );
                        }}
                        onChange={(e) => {
                          field.onChange(e);
                          handleAutocompleteChange(
                            "course",
                            e.target.value,
                            COURSES
                          );
                        }}
                        onKeyDown={(e) =>
                          handleAutocompleteKeyDown(e, "course", COURSES)
                        }
                        onBlur={() => {
                          setTimeout(() => {
                            setAutocompleteStates((prev) => ({
                              ...prev,
                              course: {
                                show: false,
                                filtered: [],
                                selectedIndex: -1,
                              },
                            }));
                          }, 200);
                        }}
                      />
                      {autocompleteStates.course?.show &&
                        autocompleteStates.course.filtered.length > 0 && (
                          <div className="absolute z-10 w-full mt-1 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-60 overflow-auto">
                            {autocompleteStates.course.filtered.map(
                              (option, idx) => (
                                <div
                                  key={idx}
                                  className={`px-3 py-2 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600 ${
                                    idx ===
                                    autocompleteStates.course.selectedIndex
                                      ? "bg-gray-100 dark:bg-gray-600"
                                      : ""
                                  }`}
                                  onClick={() =>
                                    handleAutocompleteSelect("course", option)
                                  }
                                >
                                  {option}
                                </div>
                              )
                            )}
                          </div>
                        )}
                    </div>
                  )}
                />
                {errors.course && (
                  <p className="mt-1 text-sm text-red-500">
                    {errors.course.message}
                  </p>
                )}
              </div>

              {/* 기관명 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  기관명 <span className="text-red-500">*</span>
                </label>
                <Controller
                  name="institution"
                  control={control}
                  render={({ field }) => (
                    <div className="relative">
                      <input
                        {...field}
                        type="text"
                        value={field.value || ""}
                        style={{ backgroundColor: "#fafafa", color: "#000000" }}
                        className={`w-full px-3 py-2 border rounded-lg placeholder:text-gray-400 ${
                          errors.institution
                            ? "border-red-500"
                            : "border-gray-300 dark:border-gray-600"
                        }`}
                        placeholder="서사평"
                        onFocus={() => {
                          handleAutocompleteChange(
                            "institution",
                            field.value || "",
                            INSTITUTIONS
                          );
                        }}
                        onChange={(e) => {
                          field.onChange(e);
                          handleAutocompleteChange(
                            "institution",
                            e.target.value,
                            INSTITUTIONS
                          );
                        }}
                        onKeyDown={(e) =>
                          handleAutocompleteKeyDown(
                            e,
                            "institution",
                            INSTITUTIONS
                          )
                        }
                        onBlur={() => {
                          setTimeout(() => {
                            setAutocompleteStates((prev) => ({
                              ...prev,
                              institution: {
                                show: false,
                                filtered: [],
                                selectedIndex: -1,
                              },
                            }));
                          }, 200);
                        }}
                      />
                      {autocompleteStates.institution?.show &&
                        autocompleteStates.institution.filtered.length > 0 && (
                          <div className="absolute z-10 w-full mt-1 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-60 overflow-auto">
                            {autocompleteStates.institution.filtered.map(
                              (option, idx) => (
                                <div
                                  key={idx}
                                  className={`px-3 py-2 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600 ${
                                    idx ===
                                    autocompleteStates.institution.selectedIndex
                                      ? "bg-gray-100 dark:bg-gray-600"
                                      : ""
                                  }`}
                                  onClick={() =>
                                    handleAutocompleteSelect(
                                      "institution",
                                      option
                                    )
                                  }
                                >
                                  {option}
                                </div>
                              )
                            )}
                          </div>
                        )}
                    </div>
                  )}
                />
                {errors.institution && (
                  <p className="mt-1 text-sm text-red-500">
                    {errors.institution.message}
                  </p>
                )}
              </div>

              {/* 개강반 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  개강반 <span className="text-red-500">*</span>
                </label>
                <input
                  {...register("classStartDate")}
                  type="date"
                  style={{ backgroundColor: "#fafafa", color: "#000000" }}
                  className={`w-full px-3 py-2 border rounded-lg placeholder:text-gray-400 ${
                    errors.classStartDate
                      ? "border-red-500"
                      : "border-gray-300 dark:border-gray-600"
                  }`}
                />
                {errors.classStartDate && (
                  <p className="mt-1 text-sm text-red-500">
                    {errors.classStartDate.message}
                  </p>
                )}
              </div>

              {/* 학생아이디 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  학생아이디 <span className="text-red-500">*</span>
                </label>
                <input
                  {...register("studentId")}
                  type="text"
                  style={{ backgroundColor: "#fafafa", color: "#000000" }}
                  className={`w-full px-3 py-2 border rounded-lg placeholder:text-gray-400 ${
                    errors.studentId
                      ? "border-red-500"
                      : "border-gray-300 dark:border-gray-600"
                  }`}
                />
                {errors.studentId && (
                  <p className="mt-1 text-sm text-red-500">
                    {errors.studentId.message}
                  </p>
                )}
              </div>

              {/* 고객명과 연락처 */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    고객명 <span className="text-red-500">*</span>
                  </label>
                  <input
                    {...register("customerName")}
                    type="text"
                    style={{ backgroundColor: "#fafafa", color: "#000000" }}
                    className={`w-full px-3 py-2 border rounded-lg placeholder:text-gray-400 ${
                      errors.customerName
                        ? "border-red-500"
                        : "border-gray-300 dark:border-gray-600"
                    }`}
                  />
                  {errors.customerName && (
                    <p className="mt-1 text-sm text-red-500">
                      {errors.customerName.message}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    연락처 <span className="text-red-500">*</span>
                  </label>
                  <Controller
                    name="contact"
                    control={control}
                    render={({ field }) => (
                      <input
                        {...field}
                        type="text"
                        value={field.value || ""}
                        style={{ backgroundColor: "#fafafa", color: "#000000" }}
                        className={`w-full px-3 py-2 border rounded-lg placeholder:text-gray-400 ${
                          errors.contact
                            ? "border-red-500"
                            : "border-gray-300 dark:border-gray-600"
                        }`}
                        placeholder="010-1234-5678"
                        onChange={(e) => handleContactChange(e.target.value)}
                      />
                    )}
                  />
                  {errors.contact && (
                    <p className="mt-1 text-sm text-red-500">
                      {errors.contact.message}
                    </p>
                  )}
                </div>
              </div>

              {/* 최종학력 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  최종학력 <span className="text-red-500">*</span>
                </label>
                <Controller
                  name="education"
                  control={control}
                  render={({ field }) => (
                    <div className="relative">
                      <input
                        {...field}
                        type="text"
                        value={field.value || ""}
                        style={{ backgroundColor: "#fafafa", color: "#000000" }}
                        className={`w-full px-3 py-2 border rounded-lg placeholder:text-gray-400 ${
                          errors.education
                            ? "border-red-500"
                            : "border-gray-300 dark:border-gray-600"
                        }`}
                        placeholder="고등학교 졸업"
                        onFocus={() => {
                          handleAutocompleteChange(
                            "education",
                            field.value || "",
                            EDUCATION_OPTIONS
                          );
                        }}
                        onChange={(e) => {
                          field.onChange(e);
                          handleAutocompleteChange(
                            "education",
                            e.target.value,
                            EDUCATION_OPTIONS
                          );
                        }}
                        onKeyDown={(e) =>
                          handleAutocompleteKeyDown(
                            e,
                            "education",
                            EDUCATION_OPTIONS
                          )
                        }
                        onBlur={() => {
                          setTimeout(() => {
                            setAutocompleteStates((prev) => ({
                              ...prev,
                              education: {
                                show: false,
                                filtered: [],
                                selectedIndex: -1,
                              },
                            }));
                          }, 200);
                        }}
                      />
                      {autocompleteStates.education?.show &&
                        autocompleteStates.education.filtered.length > 0 && (
                          <div className="absolute z-10 w-full mt-1 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-60 overflow-auto">
                            {autocompleteStates.education.filtered.map(
                              (option, idx) => (
                                <div
                                  key={idx}
                                  className={`px-3 py-2 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600 ${
                                    idx ===
                                    autocompleteStates.education.selectedIndex
                                      ? "bg-gray-100 dark:bg-gray-600"
                                      : ""
                                  }`}
                                  onClick={() =>
                                    handleAutocompleteSelect(
                                      "education",
                                      option
                                    )
                                  }
                                >
                                  {option}
                                </div>
                              )
                            )}
                          </div>
                        )}
                    </div>
                  )}
                />
                {errors.education && (
                  <p className="mt-1 text-sm text-red-500">
                    {errors.education.message}
                  </p>
                )}
              </div>

              {/* 지역과 세부지역 */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    지역 <span className="text-red-500">*</span>
                  </label>
                  <Controller
                    name="region"
                    control={control}
                    render={({ field }) => (
                      <div className="relative">
                        <input
                          {...field}
                          type="text"
                          value={field.value || ""}
                          style={{
                            backgroundColor: "#fafafa",
                            color: "#000000",
                          }}
                          className={`w-full px-3 py-2 border rounded-lg placeholder:text-gray-400 ${
                            errors.region
                              ? "border-red-500"
                              : "border-gray-300 dark:border-gray-600"
                          }`}
                          placeholder="서울"
                          onFocus={() => {
                            handleAutocompleteChange(
                              "region",
                              field.value || "",
                              REGIONS
                            );
                          }}
                          onChange={(e) => {
                            field.onChange(e);
                            handleAutocompleteChange(
                              "region",
                              e.target.value,
                              REGIONS
                            );
                          }}
                          onKeyDown={(e) =>
                            handleAutocompleteKeyDown(e, "region", REGIONS)
                          }
                          onBlur={() => {
                            setTimeout(() => {
                              setAutocompleteStates((prev) => ({
                                ...prev,
                                region: {
                                  show: false,
                                  filtered: [],
                                  selectedIndex: -1,
                                },
                              }));
                            }, 200);
                          }}
                        />
                        {autocompleteStates.region?.show &&
                          autocompleteStates.region.filtered.length > 0 && (
                            <div className="absolute z-10 w-full mt-1 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-60 overflow-auto">
                              {autocompleteStates.region.filtered.map(
                                (option, idx) => (
                                  <div
                                    key={idx}
                                    className={`px-3 py-2 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600 ${
                                      idx ===
                                      autocompleteStates.region.selectedIndex
                                        ? "bg-gray-100 dark:bg-gray-600"
                                        : ""
                                    }`}
                                    onClick={() =>
                                      handleAutocompleteSelect("region", option)
                                    }
                                  >
                                    {option}
                                  </div>
                                )
                              )}
                            </div>
                          )}
                      </div>
                    )}
                  />
                  {errors.region && (
                    <p className="mt-1 text-sm text-red-500">
                      {errors.region.message}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    세부지역 <span className="text-red-500">*</span>
                  </label>
                  <input
                    {...register("subRegion")}
                    type="text"
                    style={{ backgroundColor: "#fafafa", color: "#000000" }}
                    className={`w-full px-3 py-2 border rounded-lg placeholder:text-gray-400 ${
                      errors.subRegion
                        ? "border-red-500"
                        : "border-gray-300 dark:border-gray-600"
                    }`}
                    placeholder="강남구"
                  />
                  {errors.subRegion && (
                    <p className="mt-1 text-sm text-red-500">
                      {errors.subRegion.message}
                    </p>
                  )}
                </div>
              </div>

              {/* 실습예정일 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  실습예정일
                </label>
                <Controller
                  name="practiceScheduledDate"
                  control={control}
                  render={({ field }) => (
                    <input
                      {...field}
                      type="text"
                      value={field.value || ""}
                      style={{ backgroundColor: "#fafafa", color: "#000000" }}
                      className={`w-full px-3 py-2 border rounded-lg placeholder:text-gray-400 ${
                        errors.practiceScheduledDate
                          ? "border-red-500"
                          : "border-gray-300 dark:border-gray-600"
                      }`}
                      placeholder="YY년도 N학기 MM월 (예: 25년도 1학기 03월)"
                      onChange={(e) => {
                        handlePracticeDateChange(e.target.value);
                      }}
                    />
                  )}
                />
                <p className="mt-1 text-xs text-gray-500">
                  숫자만 입력하세요: YY(연도) + N(1 또는 2) + MM(월, 1-12만
                  가능) 예: 25103 → 25년도 1학기 03월
                </p>
                {errors.practiceScheduledDate && (
                  <p className="mt-1 text-sm text-red-500">
                    {errors.practiceScheduledDate.message}
                  </p>
                )}
              </div>

              {/* 결제일자 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  결제일자 <span className="text-red-500">*</span>
                </label>
                <input
                  {...register("paymentDate")}
                  type="date"
                  style={{ backgroundColor: "#fafafa", color: "#000000" }}
                  className={`w-full px-3 py-2 border rounded-lg placeholder:text-gray-400 ${
                    errors.paymentDate
                      ? "border-red-500"
                      : "border-gray-300 dark:border-gray-600"
                  }`}
                />
                {errors.paymentDate && (
                  <p className="mt-1 text-sm text-red-500">
                    {errors.paymentDate.message}
                  </p>
                )}
              </div>

              {/* 결제금액과 과목수 */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    결제금액 <span className="text-red-500">*</span>
                  </label>
                  <Controller
                    name="paymentAmount"
                    control={control}
                    render={({ field }) => (
                      <input
                        {...field}
                        type="text"
                        value={field.value || ""}
                        style={{ backgroundColor: "#fafafa", color: "#000000" }}
                        className={`w-full px-3 py-2 border rounded-lg placeholder:text-gray-400 ${
                          errors.paymentAmount
                            ? "border-red-500"
                            : "border-gray-300 dark:border-gray-600"
                        }`}
                        placeholder="210000"
                        onChange={(e) => {
                          handlePaymentAmountChange(e.target.value);
                        }}
                      />
                    )}
                  />
                  {errors.paymentAmount && (
                    <p className="mt-1 text-sm text-red-500">
                      {errors.paymentAmount.message}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    과목수 <span className="text-red-500">*</span>
                  </label>
                  <input
                    {...register("subjectCount")}
                    type="number"
                    min="1"
                    max="8"
                    style={{ backgroundColor: "#fafafa", color: "#000000" }}
                    className={`w-full px-3 py-2 border rounded-lg placeholder:text-gray-400 ${
                      errors.subjectCount
                        ? "border-red-500"
                        : "border-gray-300 dark:border-gray-600"
                    }`}
                  />
                  {errors.subjectCount && (
                    <p className="mt-1 text-sm text-red-500">
                      {errors.subjectCount.message}
                    </p>
                  )}
                </div>
              </div>

              {/* 특이사항 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  특이사항
                </label>
                <Controller
                  name="specialNote"
                  control={control}
                  render={({ field }) => (
                    <select
                      {...field}
                      value={field.value || "-"}
                      style={{ backgroundColor: "#fafafa", color: "#000000" }}
                      className={`w-full px-3 py-2 border rounded-lg ${
                        errors.specialNote
                          ? "border-red-500"
                          : "border-gray-300 dark:border-gray-600"
                      }`}
                    >
                      <option value="-">-</option>
                      <option value="단체건">단체건</option>
                      <option value="누락">누락</option>
                      <option value="국가유공자">국가유공자</option>
                      <option value="인수인계">인수인계</option>
                    </select>
                  )}
                />
                <p className="mt-1 text-xs text-gray-500">
                  단체건 선택 시 기관 상관없이 1과목당 60000원으로 계산됩니다.
                </p>
                {errors.specialNote && (
                  <p className="mt-1 text-sm text-red-500">
                    {errors.specialNote.message}
                  </p>
                )}
              </div>

              {/* 기재사항 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  기재사항
                </label>
                <textarea
                  {...register("notes")}
                  rows={3}
                  style={{ backgroundColor: "#fafafa", color: "#000000" }}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg placeholder:text-gray-400"
                />
              </div>
            </div>

            {/* 버튼 */}
            <div className="flex justify-end space-x-3 mt-6">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isSubmitting ? "등록 중..." : "등록"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
