"use client";

import React, { useState, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { formatPhoneNumber, unformatPhoneNumber } from "@/lib/utils";
import { calculateCommission } from "@/lib/commission";
import styles from "./BulkUploadModal.module.css";

interface BulkUploadData {
  customerType: string;
  courseType: string;
  course: string;
  institution: string;
  customerName: string;
  contact: string;
  education: string;
  region: string;
  subRegion: string;
  paymentDate: string;
  paymentAmount: string;
  subjectTheoryCount: number;
  subjectFaceToFaceCount: number;
  subjectPracticeCount: number;
  inflowPath: string;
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

// 유효한 옵션들 정의
const VALID_OPTIONS = {
  courseType: [
    "학점은행제",
    "일반과목",
    "대면과목",
    "원격",
    "한국어교원",
    "경찰",
    "전기",
    "소방",
    "컴퓨터공학",
    "문헌정보학",
    "미용", // 드림교육원 미용 과정 추가
    "민간 자격증",
    "유학",
  ],
  course: [
    "사회복지사2급",
    "보육교사2급",
    "평생교육사2급",
    "한국어교원2급",
    "아동학사",
    "아동전문학사",
    "사회복지학사",
    "사회복지전문학사",
    "미용학사", // 드림교육원 미용 과정 추가
  ],
  institution: [
    "드림교육원",
    "라인교육원",
    "뉴엠교육원",
    "아이티뱅크",
    "이젠에듀",
    "서사평",
    "케이스터디",
    "영산대",
    "서울사이버에듀",
    "올티칭",
    "올패스",
    "해밀",
    "한평생직업훈련",
    "감자유학",
  ],
  education: ["고등학교 졸업", "대학교 졸업", "대학원 졸업", "기타"],
  region: [
    "서울",
    "경기",
    "인천",
    "부산",
    "대구",
    "광주",
    "대전",
    "울산",
    "세종",
    "강원",
    "충북",
    "충남",
    "전북",
    "전남",
    "경북",
    "경남",
    "제주",
  ],
  inflowPath: ["기타", "네이버", "구글", "페이스북", "인스타", "유튜브"],
};

// 옵션 검증 함수
const validateOption = (
  value: string,
  field: keyof typeof VALID_OPTIONS,
  rowNum: number
): ValidationError[] => {
  const errors: ValidationError[] = [];
  if (value && !VALID_OPTIONS[field].includes(value)) {
    errors.push({
      row: rowNum,
      field: field,
      message: `${field}은(는) 다음 중 하나여야 합니다: ${VALID_OPTIONS[
        field
      ].join(", ")}`,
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
    "upload" | "preview" | "processing" | "result"
  >("upload");
  const [uploadedData, setUploadedData] = useState<BulkUploadData[]>([]);
  const [validationErrors, setValidationErrors] = useState<ValidationError[]>(
    []
  );
  const [processingResults, setProcessingResults] = useState<{
    success: number;
    failed: number;
    errors: string[];
  }>({ success: 0, failed: 0, errors: [] });
  const fileInputRef = useRef<HTMLInputElement>(null);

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

    const headers = parseCSVLine(lines[0]);
    const data: BulkUploadData[] = [];

    for (let i = 1; i < lines.length; i++) {
      try {
        const values = parseCSVLine(lines[i]);

        // 빈 행 건너뛰기
        if (values.every((v) => !v.trim())) continue;

        // CRM에서는 계약고객만 등록
        data.push({
          customerType: "계약고객",
          courseType: values[1] || "학점은행제",
          course: values[2] || "사회복지사2급",
          institution: values[3] || "한평생학점은행",
          customerName: values[4] || "",
          contact: values[5] || "",
          education: values[6] || "고등학교 졸업",
          region: values[7] || "서울",
          subRegion: values[8] || "도봉구",
          paymentDate: values[9] || "",
          paymentAmount: values[10] || "",
          subjectTheoryCount: parseInt(values[11]) || 0,
          subjectFaceToFaceCount: parseInt(values[12]) || 0,
          subjectPracticeCount: parseInt(values[13]) || 0,
          inflowPath: values[14] || "기타",
        });
      } catch (error) {
        console.warn(`행 ${i + 1} 파싱 오류:`, error);
        // 오류가 있는 행은 건너뛰고 계속 진행
      }
    }

    return data;
  };

  // 데이터 검증
  const validateData = (data: BulkUploadData[]): ValidationError[] => {
    const errors: ValidationError[] = [];

    data.forEach((row, index) => {
      const rowNum = index + 2; // 헤더 포함하여 +2

      if (!row.customerName.trim()) {
        errors.push({
          row: rowNum,
          field: "customerName",
          message: "고객명은 필수입니다",
        });
      }

      if (!row.contact.trim()) {
        errors.push({
          row: rowNum,
          field: "contact",
          message: "연락처는 필수입니다",
        });
      } else {
        // 전화번호 형식 검증 (010으로 시작하는 11자리 숫자)
        const unformattedContact = unformatPhoneNumber(row.contact);
        if (!/^010\d{8}$/.test(unformattedContact)) {
          errors.push({
            row: rowNum,
            field: "contact",
            message:
              "연락처는 010으로 시작하는 11자리 숫자여야 합니다 (예: 010-1234-5678)",
          });
        }
      }

      // 옵션 검증 추가
      errors.push(...validateOption(row.courseType, "courseType", rowNum));
      errors.push(...validateOption(row.course, "course", rowNum));
      errors.push(...validateOption(row.institution, "institution", rowNum));
      errors.push(...validateOption(row.education, "education", rowNum));
      errors.push(...validateOption(row.region, "region", rowNum));
      errors.push(...validateOption(row.inflowPath, "inflowPath", rowNum));

      // CRM에서는 계약고객만 등록하므로 결제일자 검증
      if (!row.paymentDate) {
        errors.push({
          row: rowNum,
          field: "paymentDate",
          message: "결제일자가 필요합니다",
        });
      } else if (!/^\d{4}-\d{2}-\d{2}$/.test(row.paymentDate)) {
        errors.push({
          row: rowNum,
          field: "paymentDate",
          message: "결제일자는 YYYY-MM-DD 형식이어야 합니다 (예: 2025-12-12)",
        });
      }

      if (!row.paymentAmount || parseInt(row.paymentAmount) <= 0) {
        errors.push({
          row: rowNum,
          field: "paymentAmount",
          message: "계약고객은 결제금액이 필요합니다",
        });
      }

      // 드림교육원 특화 검증 로직
      if (row.institution === "드림교육원") {
        // 드림교육원 과정별 과목분류 검증
        if (row.courseType === "원격") {
          // 원격 과정: 이론, 대면, 실습 중 하나만 선택 가능
          const theoryCount = row.subjectTheoryCount || 0;
          const faceToFaceCount = row.subjectFaceToFaceCount || 0;
          const practiceCount = row.subjectPracticeCount || 0;

          const totalSelected =
            (theoryCount > 0 ? 1 : 0) +
            (faceToFaceCount > 0 ? 1 : 0) +
            (practiceCount > 0 ? 1 : 0);

          if (totalSelected === 0) {
            errors.push({
              row: rowNum,
              field: "subjectTheoryCount",
              message:
                "드림교육원 원격 과정은 이론, 대면, 실습 중 하나를 선택해야 합니다",
            });
          } else if (totalSelected > 1) {
            errors.push({
              row: rowNum,
              field: "subjectTheoryCount",
              message:
                "드림교육원 원격 과정은 이론, 대면, 실습 중 하나만 선택할 수 있습니다",
            });
          }

          // 각 과목 유형별 최대값 검증
          if (theoryCount > 8) {
            errors.push({
              row: rowNum,
              field: "subjectTheoryCount",
              message:
                "드림교육원 원격 과정 이론과목은 최대 8개까지 선택 가능합니다",
            });
          }

          if (faceToFaceCount > 8) {
            errors.push({
              row: rowNum,
              field: "subjectFaceToFaceCount",
              message:
                "드림교육원 원격 과정 대면과목은 최대 8개까지 선택 가능합니다",
            });
          }

          if (practiceCount > 1) {
            errors.push({
              row: rowNum,
              field: "subjectPracticeCount",
              message:
                "드림교육원 원격 과정 실습과목은 최대 1개까지 선택 가능합니다",
            });
          }
        } else if (row.courseType === "미용") {
          // 미용 과정: 이론과목만 가능
          const theoryCount = row.subjectTheoryCount || 0;
          const faceToFaceCount = row.subjectFaceToFaceCount || 0;
          const practiceCount = row.subjectPracticeCount || 0;

          if (faceToFaceCount > 0 || practiceCount > 0) {
            errors.push({
              row: rowNum,
              field: "subjectTheoryCount",
              message: "드림교육원 미용 과정은 이론과목만 선택 가능합니다",
            });
          }

          if (theoryCount === 0 || theoryCount > 8) {
            errors.push({
              row: rowNum,
              field: "subjectTheoryCount",
              message:
                "드림교육원 미용 과정은 이론과목 1-8개를 선택해야 합니다",
            });
          }
        } else if (row.courseType === "한국어교원") {
          // 한국어교원 과정: 대면과목만 가능
          const theoryCount = row.subjectTheoryCount || 0;
          const faceToFaceCount = row.subjectFaceToFaceCount || 0;
          const practiceCount = row.subjectPracticeCount || 0;

          if (theoryCount > 0 || practiceCount > 0) {
            errors.push({
              row: rowNum,
              field: "subjectTheoryCount",
              message:
                "드림교육원 한국어교원 과정은 대면과목만 선택 가능합니다",
            });
          }

          if (faceToFaceCount === 0 || faceToFaceCount > 8) {
            errors.push({
              row: rowNum,
              field: "subjectFaceToFaceCount",
              message:
                "드림교육원 한국어교원 과정은 대면과목 1-8개를 선택해야 합니다",
            });
          }
        }
      } else {
        // 다른 기관의 일반적인 과목분류 검증
        const needsSubjectClassification = [
          "학점은행제",
          "일반과목",
          "대면과목",
          "원격",
          "한국어교원",
          "경찰",
          "전기",
          "소방",
          "컴퓨터공학",
          "문헌정보학",
        ];

        if (needsSubjectClassification.includes(row.courseType)) {
          const theoryCount = row.subjectTheoryCount || 0;
          const faceToFaceCount = row.subjectFaceToFaceCount || 0;
          const practiceCount = row.subjectPracticeCount || 0;

          // 서사평 대면과 이젠 대면을 제외하고는 모두 이론과목
          if (row.courseType === "대면과목") {
            // 대면과목은 이론, 대면, 실습 중 하나만 선택 가능
            const totalSelected =
              (theoryCount > 0 ? 1 : 0) +
              (faceToFaceCount > 0 ? 1 : 0) +
              (practiceCount > 0 ? 1 : 0);

            if (totalSelected === 0) {
              errors.push({
                row: rowNum,
                field: "subjectTheoryCount",
                message:
                  "대면과목은 이론, 대면, 실습 중 하나를 선택해야 합니다",
              });
            } else if (totalSelected > 1) {
              errors.push({
                row: rowNum,
                field: "subjectTheoryCount",
                message: "이론, 대면, 실습 중 하나만 선택할 수 있습니다",
              });
            }

            // 각 과목 유형별 최대값 검증
            if (theoryCount > 8) {
              errors.push({
                row: rowNum,
                field: "subjectTheoryCount",
                message: "이론과목은 최대 8개까지 선택 가능합니다",
              });
            }

            if (faceToFaceCount > 8) {
              errors.push({
                row: rowNum,
                field: "subjectFaceToFaceCount",
                message: "대면과목은 최대 8개까지 선택 가능합니다",
              });
            }

            if (practiceCount > 1) {
              errors.push({
                row: rowNum,
                field: "subjectPracticeCount",
                message: "실습과목은 최대 1개까지 선택 가능합니다",
              });
            }
          } else {
            // 서사평 대면과 이젠 대면을 제외하고는 모두 이론과목만 가능
            if (faceToFaceCount > 0 || practiceCount > 0) {
              errors.push({
                row: rowNum,
                field: "subjectTheoryCount",
                message: `${row.courseType}은(는) 이론과목만 선택 가능합니다`,
              });
            }

            if (theoryCount === 0 || theoryCount > 8) {
              errors.push({
                row: rowNum,
                field: "subjectTheoryCount",
                message: `${row.courseType}은(는) 이론과목 1-8개를 선택해야 합니다`,
              });
            }
          }
        }
      }
    });

    return errors;
  };

  // 파일 업로드 처리
  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // 파일 확장자 검증
    if (!file.name.toLowerCase().endsWith(".csv")) {
      alert("CSV 파일만 업로드 가능합니다.");
      return;
    }

    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        let csvText = e.target?.result as string;

        if (!csvText) {
          throw new Error("파일을 읽을 수 없습니다.");
        }

        // 인코딩 문제 해결을 위한 전처리
        csvText = preprocessCSV(csvText);

        const parsedData = parseCSV(csvText);
        const errors = validateData(parsedData);

        if (parsedData.length === 0) {
          throw new Error("유효한 데이터가 없습니다. CSV 형식을 확인해주세요.");
        }

        setUploadedData(parsedData);
        setValidationErrors(errors);
        setStep("preview");
      } catch (error) {
        console.error("CSV 파싱 오류:", error);
        alert(
          `CSV 파일 처리 중 오류가 발생했습니다: ${
            error instanceof Error ? error.message : "알 수 없는 오류"
          }`
        );
      }
    };

    reader.onerror = () => {
      alert("파일 읽기 중 오류가 발생했습니다.");
    };

    // UTF-8로 읽기 시도 (명시적 인코딩 설정)
    reader.readAsText(file, "utf-8");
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
      console.warn("UTF-8 인코딩 처리 중 오류:", error);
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

    setStep("processing");

    let successCount = 0;
    let failedCount = 0;
    const errors: string[] = [];

    for (const data of uploadedData) {
      try {
        const paymentAmount =
          parseInt(data.paymentAmount.replace(/,/g, "")) || 0;

        // 과목별 수당 계산 (일괄등록용)
        let mappedCourseType = data.courseType;

        // 드림교육원 특화 매핑 (sales 페이지와 동일한 로직)
        if (data.institution === "드림교육원") {
          if (data.courseType === "원격") {
            mappedCourseType = "일반과목"; // 드림원격은 일반과목 기준 사용 (sales 페이지와 동일)
          } else if (data.courseType === "미용") {
            mappedCourseType = "미용";
          } else if (data.courseType === "한국어교원") {
            mappedCourseType = "한국어";
          }
        }

        // 과목별 수당 계산
        let totalCommission = 0;

        // 이론과목 수당 계산
        if (data.subjectTheoryCount > 0) {
          const perSubjectAmount = paymentAmount / data.subjectTheoryCount;
          const theoryResult = await calculateCommission(user.id, {
            institution_name: data.institution,
            course_type: mappedCourseType as any,
            sales_amount: perSubjectAmount,
          });

          if (theoryResult.success && theoryResult.data) {
            totalCommission +=
              theoryResult.data.calculated_commission * data.subjectTheoryCount;
          }
        }

        // 대면과목 수당 계산
        if (data.subjectFaceToFaceCount > 0) {
          const perSubjectAmount = paymentAmount / data.subjectFaceToFaceCount;
          const faceToFaceResult = await calculateCommission(user.id, {
            institution_name: data.institution,
            course_type: mappedCourseType as any,
            sales_amount: perSubjectAmount,
          });

          if (faceToFaceResult.success && faceToFaceResult.data) {
            totalCommission +=
              faceToFaceResult.data.calculated_commission *
              data.subjectFaceToFaceCount;
          }
        }

        // 실습과목 수당 계산
        if (data.subjectPracticeCount > 0) {
          const perSubjectAmount = paymentAmount / data.subjectPracticeCount;
          const practiceResult = await calculateCommission(user.id, {
            institution_name: data.institution,
            course_type: mappedCourseType as any,
            sales_amount: perSubjectAmount,
          });

          if (practiceResult.success && practiceResult.data) {
            totalCommission +=
              practiceResult.data.calculated_commission *
              data.subjectPracticeCount;
          }
        }

        const commission = totalCommission;

        const { error } = await supabase.from("customers").insert({
          branch: user.branch || "",
          team: user.team || "",
          manager: user.name,
          customer_type: "계약고객", // CRM에서는 계약고객만 등록
          course_type: data.courseType,
          course: data.course,
          institution: data.institution,
          customer_name: data.customerName,
          contact: data.contact,
          education: data.education,
          region: `${data.region} ${data.subRegion}`,
          status: "등록완료",
          payment_date: data.paymentDate || null,
          payment_amount: paymentAmount,
          commission: commission,
          subject_theory_count: [
            "학점은행제",
            "일반과목",
            "대면과목",
            "원격",
            "한국어교원",
            "경찰",
            "전기",
            "소방",
            "컴퓨터공학",
            "문헌정보학",
          ].includes(data.courseType)
            ? data.subjectTheoryCount
            : 0,
          subject_face_to_face_count: [
            "학점은행제",
            "일반과목",
            "대면과목",
            "원격",
            "한국어교원",
            "경찰",
            "전기",
            "소방",
            "컴퓨터공학",
            "문헌정보학",
          ].includes(data.courseType)
            ? data.subjectFaceToFaceCount
            : 0,
          subject_practice_count: [
            "학점은행제",
            "일반과목",
            "대면과목",
            "원격",
            "한국어교원",
            "경찰",
            "전기",
            "소방",
            "컴퓨터공학",
            "문헌정보학",
          ].includes(data.courseType)
            ? data.subjectPracticeCount
            : 0,
          inflow_path: data.inflowPath,
        });

        if (error) {
          failedCount++;
          errors.push(`${data.customerName}: ${error.message}`);
        } else {
          successCount++;
        }
      } catch (error) {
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
  };

  // 모달 초기화
  const resetModal = () => {
    setStep("upload");
    setUploadedData([]);
    setValidationErrors([]);
    setProcessingResults({ success: 0, failed: 0, errors: [] });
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
      "고객분류",
      "과정분류",
      "과정",
      "기관",
      "고객명",
      "연락처",
      "최종학력",
      "지역",
      "세부지역",
      "결제일자",
      "결제금액",
      "이론과목",
      "대면과목",
      "실습과목",
      "유입경로",
    ];

    // 샘플 데이터 (이론과목 8개 예시)
    const sampleData1 = [
      "계약고객",
      "학점은행제",
      "사회복지사2급",
      "한평생학점은행",
      "김영희",
      "010-9876-5432",
      "고등학교 졸업",
      "부산",
      "해운대구",
      "2025-12-12",
      "600000",
      "8",
      "0",
      "0",
      "기타",
    ];

    // 샘플 데이터 (대면과목 5개 예시)
    const sampleData2 = [
      "계약고객",
      "학점은행제",
      "보육교사2급",
      "올티칭학점은행",
      "박민수",
      "010-1234-5678",
      "대학교 졸업",
      "서울",
      "강남구",
      "2025-12-15",
      "600000",
      "0",
      "5",
      "0",
      "네이버",
    ];

    // 샘플 데이터 (드림교육원 미용 과정 예시)
    const sampleData3 = [
      "계약고객",
      "미용",
      "미용학사",
      "드림교육원",
      "이지은",
      "010-5555-7777",
      "고등학교 졸업",
      "경기",
      "수원시",
      "2025-12-20",
      "800000",
      "8",
      "0",
      "0",
      "유튜브",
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
      link.download = `CRM_계약고객_일괄등록_템플릿.csv`;
      link.style.display = "none";

      // DOM에 추가하고 클릭 실행
      document.body.appendChild(link);
      link.click();

      // 정리
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      console.log("CSV 템플릿 다운로드 완료:", csvContent);
    } catch (error) {
      console.error("CSV 다운로드 오류:", error);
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
              <div className={styles.uploadArea}>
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
                <p>계약고객 등록을 위한 CSV 템플릿을 다운로드하세요.</p>
                <div className={styles.templateButtons}>
                  <button
                    className={styles.templateButton}
                    onClick={() => downloadTemplate()}
                  >
                    계약고객 템플릿
                  </button>
                </div>
                <div className={styles.templateInfo}>
                  <div className={styles.templateInfoItem}>
                    <strong>계약고객:</strong> 결제일자(YYYY-MM-DD), 결제금액,
                    과목분류 필수
                  </div>
                  <div className={styles.templateInfoItem}>
                    <strong>과목분류:</strong> 서사평 대면, 이젠 대면을
                    제외하고는 모두 이론과목만 선택 가능. 대면과목 과정만
                    이론/대면/실습 중 하나 선택
                  </div>
                  <div className={styles.templateInfoItem}>
                    <strong>드림교육원 특화:</strong> 원격(이론/대면/실습 중
                    하나), 미용(이론만), 한국어교원(대면만) 과정별 과목분류 제한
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
                      <strong>과정분류:</strong> 학점은행제, 일반과목, 대면과목,
                      원격, 한국어교원, 경찰, 전기, 소방, 컴퓨터공학,
                      문헌정보학, 미용, 민간 자격증, 유학
                    </li>
                    <li>
                      <strong>과정:</strong> 사회복지사2급, 보육교사2급,
                      평생교육사2급, 한국어교원2급, 아동학사, 아동전문학사,
                      사회복지학사, 사회복지전문학사, 미용학사
                    </li>
                    <li>
                      <strong>기관:</strong> 드림교육원, 라인교육원, 뉴엠교육원,
                      아이티뱅크, 이젠에듀, 서사평, 케이스터디, 영산대,
                      서울사이버에듀, 올티칭, 올패스, 해밀, 한평생직업훈련,
                      감자유학
                    </li>
                    <li>
                      <strong>최종학력:</strong> 고등학교 졸업, 대학교 졸업,
                      대학원 졸업, 기타
                    </li>
                    <li>
                      <strong>지역:</strong> 서울, 경기, 인천, 부산, 대구, 광주,
                      대전, 울산, 세종, 강원, 충북, 충남, 전북, 전남, 경북,
                      경남, 제주
                    </li>
                    <li>
                      <strong>유입경로:</strong> 기타, 네이버, 구글, 페이스북,
                      인스타, 유튜브
                    </li>
                    <li>
                      <strong>과목분류:</strong> 서사평 대면, 이젠 대면을
                      제외하고는 모두 이론과목만 선택 가능. 대면과목 과정만
                      이론/대면/실습 중 하나 선택
                    </li>
                    <li>
                      <strong>일반 과정 예시:</strong> 학점은행제, 일반과목 등 →
                      &quot;8,0,0&quot; (이론만, 대면/실습은 0)
                    </li>
                    <li>
                      <strong>대면과목 과정 예시:</strong> 서사평 대면, 이젠
                      대면 → &quot;0,8,0&quot; 또는 &quot;8,0,0&quot; 또는
                      &quot;0,0,1&quot;
                    </li>
                    <li>
                      <strong>드림교육원 특화 예시:</strong> 미용 과정 →
                      &quot;8,0,0&quot; (이론만), 한국어교원 과정 →
                      &quot;0,8,0&quot; (대면만)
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
                      <th>분류</th>
                      <th>과정분류</th>
                      <th>과정</th>
                      <th>기관</th>
                      <th>학력</th>
                      <th>지역</th>
                      <th>세부지역</th>
                      <th>결제일</th>
                      <th>금액</th>
                      <th>과목</th>
                      <th>경로</th>
                    </tr>
                  </thead>
                  <tbody>
                    {uploadedData.slice(0, 10).map((row, index) => (
                      <tr key={index}>
                        <td>{row.customerName}</td>
                        <td>{row.contact}</td>
                        <td>
                          <span
                            className={`${styles.customerType} ${styles.contractCustomer}`}
                          >
                            계약고객
                          </span>
                        </td>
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
                              {parseInt(row.paymentAmount).toLocaleString()}원 /{" "}
                              {Math.round(
                                parseInt(row.paymentAmount) * 0.1
                              ).toLocaleString()}
                              원
                            </span>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td>
                          <span className={styles.subjectClassification}>
                            {row.subjectTheoryCount || 0}/
                            {row.subjectFaceToFaceCount || 0}/
                            {row.subjectPracticeCount || 0} (총{" "}
                            {(row.subjectTheoryCount || 0) +
                              (row.subjectFaceToFaceCount || 0) +
                              (row.subjectPracticeCount || 0)}
                            )
                          </span>
                        </td>
                        <td>
                          <span className={styles.inflowPath}>
                            {row.inflowPath}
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

          {step === "processing" && (
            <div className={styles.processingStep}>
              <div className={styles.processingIcon}>⏳</div>
              <h3>데이터 처리 중...</h3>
              <p>고객 정보를 등록하고 있습니다. 잠시만 기다려주세요.</p>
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
