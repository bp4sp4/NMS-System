"use client";

import React, { useState, useEffect, useMemo } from "react";
import { logger } from "@/lib/logger";
import {
  Calendar,
  Upload,
  User,
  FileText,
  Save,
  Send,
  Info,
  X,
  Download,
} from "lucide-react";
import type {
  FormTemplate,
  FormField,
  DynamicFormProps,
} from "@/types/approval";
import { getApproverTitle, getApproverInfo } from "@/lib/approval";
import { checkAnnualLeaveAvailability } from "@/lib/annualLeave";
import { useAuth } from "@/components/AuthContext";
import styles from "./ApprovalFormRenderer.module.css";
import { supabase } from "@/lib/supabase";

export default function ApprovalFormRenderer({
  template,
  initialData = {},
  onSubmit,
  onSave,
  readonly = false,
  loading = false,
  documentInfo,
}: DynamicFormProps & {
  documentInfo?: {
    id?: string;
    applicant_name?: string;
    applicant_branch?: string;
    approval_history?: Array<{
      approver_type?: string;
      status?: string;
      approved_at?: string;
      action?: string;
      approver_name?: string;
      created_at?: string;
    }>;
    attachments?: Array<{
      id: string;
      file_name: string;
      file_path: string;
      file_size: number;
      mime_type: string;
    }>;
  };
}) {
  // 결재선 정규화 유틸 - {name}만 있는 스텝을 {approver_type, approver_id}로 변환
  const normalizeFlowLocal = (flow: any): { steps: any[]; candidates?: any[] } | undefined => {
    if (!flow) return undefined;
    
    // approval_flow가 문자열이면 파싱
    let parsedFlow = flow;
    if (typeof flow === 'string') {
      try {
        parsedFlow = JSON.parse(flow);
      } catch (e) {
        logger.error("[normalizeFlowLocal] approval_flow 파싱 실패:", e);
        return undefined;
      }
    }
    
    const steps = Array.isArray((parsedFlow as any).steps) ? (parsedFlow as any).steps : parsedFlow;
    if (!Array.isArray(steps)) return undefined;
    
    const normalized = steps.map((s: any) => {
      if (s?.approver_id || s?.role || s?.approver_type) return s;
      if (s?.name) return { approver_type: "specific_user", approver_id: s.name };
      return s;
    });
    
    // candidates가 있으면 보존
    const result: { steps: any[]; candidates?: any[] } = { steps: normalized };
    if (parsedFlow?.candidates && Array.isArray(parsedFlow.candidates)) {
      result.candidates = parsedFlow.candidates;
      logger.log("[normalizeFlowLocal] candidates 보존:", parsedFlow.candidates);
    }
    
    return result;
  };
  const { user } = useAuth();
  const [formData, setFormData] = useState<Record<string, any>>(initialData);
  const [nowIso, setNowIso] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [attachedFiles, setAttachedFiles] = useState<File[]>([]);
  const [attachmentIds, setAttachmentIds] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [annualLeaveCheck, setAnnualLeaveCheck] = useState<{
    canUse: boolean;
    message: string;
    remainingDays: number;
  } | null>(null);

  // 기존 첨부파일 로드
  useEffect(() => {
    // 클라이언트에서만 현재시간을 설정하여 SSR/CSR 불일치 방지
    setNowIso(new Date().toISOString());

    if (documentInfo?.attachments && documentInfo.attachments.length > 0) {
      const existingFiles = documentInfo.attachments.map((attachment: any) => {
        // 가상의 File 객체 생성 (기존 첨부파일용)
        const virtualFile = new File([], attachment.file_name, {
          type: attachment.mime_type,
        });

        // 업로드된 정보 추가
        (virtualFile as any).uploadedInfo = {
          id: attachment.id,
          originalName: attachment.file_name,
          size: attachment.file_size,
          path: attachment.file_path,
          url: attachment.file_path, // Supabase Storage 경로
        };

        return virtualFile;
      });

      setAttachedFiles(existingFiles);
    }
  }, [documentInfo?.attachments]);

  const handleFieldChange = (fieldName: string, value: any) => {
    setFormData((prev) => ({ ...prev, [fieldName]: value }));

    // 에러 클리어
    if (errors[fieldName]) {
      setErrors((prev) => ({ ...prev, [fieldName]: "" }));
    }
  };

  // 연차 사용 가능 여부 확인
  const checkAnnualLeave = async () => {
    if (template.name !== "휴가신청서" || !user?.id) return;

    const leaveType = formData.leaveType;
    const leaveDays = parseFloat(formData.leavePeriod_days) || 0;

    // 연차, 오전반차, 오후반차인 경우만 확인
    if (
      leaveType === "연차" ||
      leaveType === "오전반차" ||
      leaveType === "오후반차"
    ) {
      if (leaveDays > 0) {
        const result = await checkAnnualLeaveAvailability(user.id, leaveDays);
        setAnnualLeaveCheck(result);
      } else {
        setAnnualLeaveCheck(null);
      }
    } else {
      setAnnualLeaveCheck(null);
    }
  };

  // 휴가 유형이나 일수가 변경될 때 연차 사용 가능 여부 확인
  useEffect(() => {
    checkAnnualLeave();
  }, [formData.leaveType, formData.leavePeriod_days, user?.id, template.name]);

  // 템플릿 필드 디버깅
  useEffect(() => {
    if (template && template.fields) {
      const expenseTableFields = Array.isArray(template.fields) 
        ? template.fields.filter((f: any) => f.type === "expense_table")
        : [];
      if (expenseTableFields.length > 0) {
        console.log("[ApprovalFormRenderer] expense_table 필드 발견:", expenseTableFields);
        expenseTableFields.forEach((field: any, idx: number) => {
          console.log(`[ApprovalFormRenderer] expense_table[${idx}]:`, {
            id: field.id,
            name: field.name,
            label: field.label,
            rows: field.rows,
            columns: field.columns,
            rowsType: Array.isArray(field.rows) ? 'array' : typeof field.rows,
            rowsLength: Array.isArray(field.rows) ? field.rows.length : 'N/A',
          });
        });
      } else {
        console.log("[ApprovalFormRenderer] expense_table 필드를 찾을 수 없습니다. 전체 필드:", template.fields);
      }
    }
  }, [template]);

  const validateForm = (): boolean => {
    // 법인카드 사용내역 제출서는 자유 입력 폼으로 필수값 검증을 건너뜀
    if (template.name === "법인카드 사용내역 제출서") {
      setErrors({});
      return true;
    }
    const newErrors: Record<string, string> = {};

    // fields가 배열인지 확인하고 안전하게 처리
    const fields = Array.isArray(template.fields) ? template.fields : [];

    fields.forEach((field) => {
      const fieldName = field.id || field.name;
      logger.log(
        `Validating field: ${fieldName}, type: ${field.type}, required: ${field.required}`
      );
      logger.log(`Field value:`, formData[fieldName]);

      // 특별한 타입들은 별도 유효성 검사에서 처리
      if (
        field.type === "participant_table" ||
        field.type === "expense_table"
      ) {
        logger.log(`Field ${fieldName} will be validated separately`);
      } else if (
        field.required &&
        (!formData[fieldName] || formData[fieldName] === "")
      ) {
        logger.log(`Field ${fieldName} failed validation - empty or missing`);
        newErrors[fieldName] = `${field.label}은(는) 필수 입력 항목입니다.`;
      } else {
        logger.log(`Field ${fieldName} passed basic validation`);
      }

      // 날짜 유효성 검사
      if (field.type === "date" && formData[fieldName]) {
        const raw = formData[fieldName];
        // 라디오 전환 항목(이행/미이행)은 completed/not_completed 값을 가지므로 건너뜀
        if (raw !== "completed" && raw !== "not_completed") {
          const date = new Date(raw);
          if (isNaN(date.getTime())) {
            newErrors[fieldName] = "올바른 날짜를 입력해주세요.";
          }
        }
      }

      // participant_table 유효성 검사
      if (field.type === "participant_table" && field.required) {
        logger.log("Participant table validation for field:", fieldName);
        const hasAnyParticipant =
          field.rows && field.rows > 0
            ? Array.from({ length: field.rows }, (_, index) => {
                const participantValue =
                  formData[`${fieldName}_${index}_name_position`];
                logger.log(
                  `Checking ${fieldName}_${index}_name_position:`,
                  participantValue
                );
                return participantValue && participantValue !== "";
              }).some(Boolean)
            : false;

        logger.log("Has any participant:", hasAnyParticipant);

        if (!hasAnyParticipant) {
          newErrors[fieldName] = `${field.label}은(는) 필수 입력 항목입니다.`;
        }
      }

      // expense_table 유효성 검사
      if (field.type === "expense_table" && field.required) {
        logger.log("Expense table validation for field:", fieldName);
        logger.log("Field rows:", field.rows);
        logger.log(
          "FormData keys:",
          Object.keys(formData).filter((key) => key.includes(fieldName))
        );

        const hasAnyAmount = field.rows?.some((row: any, index: number) => {
          const amountValue = formData[`${fieldName}_${index}_amount`];
          logger.log(`Checking ${fieldName}_${index}_amount:`, amountValue);
          return amountValue && amountValue !== "" && amountValue !== "0";
        });

        logger.log("Has any amount:", hasAnyAmount);

        if (!hasAnyAmount) {
          newErrors[fieldName] = `${field.label}은(는) 필수 입력 항목입니다.`;
        }
      }

      // 날짜 범위 유효성 검사
      if (field.type === "dateRange") {
        const startDate = formData[`${field.name}_start`];
        const endDate = formData[`${field.name}_end`];

        if (field.required && (!startDate || !endDate)) {
          newErrors[field.name] = `${field.label}을(를) 모두 입력해주세요.`;
        } else if (startDate && endDate) {
          const start = new Date(startDate);
          const end = new Date(endDate);

          if (isNaN(start.getTime()) || isNaN(end.getTime())) {
            newErrors[field.name] = "올바른 날짜를 입력해주세요.";
          } else if (start > end) {
            newErrors[field.name] = "시작일은 종료일보다 이전이어야 합니다.";
          }
        }
      }

      // 숫자 유효성 검사
      if (field.type === "number" && formData[field.name]) {
        const num = Number(formData[field.name]);
        if (isNaN(num) || num < 0) {
          newErrors[field.name] = "올바른 숫자를 입력해주세요.";
        }
      }
    });

    // 휴가신청서인 경우 연차 사용 가능 여부 확인
    if (
      template.name === "휴가신청서" &&
      annualLeaveCheck &&
      !annualLeaveCheck.canUse
    ) {
      newErrors.leaveType = annualLeaveCheck.message;
    }

    setErrors(newErrors);
    logger.log("Final validation errors:", newErrors);
    logger.log("Validation passed:", Object.keys(newErrors).length === 0);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (action: "submit" | "save") => {
    // 결재요청 시에만 유효성 검사
    if (action === "submit" && !validateForm()) {
      // 연차 부족 에러가 있으면 해당 메시지를 우선 표시
      if (annualLeaveCheck && !annualLeaveCheck.canUse) {
        alert(annualLeaveCheck.message);
        return;
      }
      alert("필수 항목을 모두 입력해주세요.");
      return;
    }

    setIsSubmitting(true);
    try {
      // 첨부파일 정보를 formData에 포함
      // 회계 문서: 결재선 강제(정채림 → 유현모 → 양병웅) - 백엔드에도 전달
      const normalizedNameForSubmit =
        typeof template.name === "string"
          ? template.name.replace(/[\[\]\s]/g, "")
          : "";
      const isAccountingForSubmit =
        normalizedNameForSubmit.includes("입금요청서") ||
        normalizedNameForSubmit.includes("환불요청서") ||
        normalizedNameForSubmit.includes("법인카드");

      // 회계 문서는 고정 라인, 그 외 문서는 템플릿 라인을 정규화해 함께 전송
      const enforcedApprovalFlow = normalizeFlowLocal(template.approval_flow);

      const formDataWithFiles = {
        ...formData,
        attachedFiles: attachedFiles.map((file) => ({
          name: file.name,
          size: file.size,
          type: file.type,
          lastModified: file.lastModified,
          uploadedInfo: (file as any).uploadedInfo, // 업로드된 파일 정보 포함
        })),
        attachmentIds: attachmentIds, // 첨부파일 ID 배열 추가
        ...(enforcedApprovalFlow ? { approval_flow: enforcedApprovalFlow } : {}),
      };

      logger.log("[handleSubmit] 제출할 데이터:", formDataWithFiles);
      logger.log("[handleSubmit] enforcedApprovalFlow:", enforcedApprovalFlow);
      logger.log("[handleSubmit] enforcedApprovalFlow.candidates:", enforcedApprovalFlow?.candidates);
      logger.log("[handleSubmit] 선택된 긴급도:", formData.priority);

      if (action === "submit") {
        // 결재요청 - 바로 결재 프로세스 시작
        await onSubmit(formDataWithFiles);
      } else if (action === "save" && onSave) {
        // 임시저장 - 나중에 수정 가능
        await onSave(formDataWithFiles);
      }
    } catch (error) {
      logger.error("양식 처리 오류:", error);
      alert("처리 중 오류가 발생했습니다. 다시 시도해주세요.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files || []);
    await processFiles(files);

    // 파일 입력 초기화
    event.target.value = "";
  };

  const removeFile = (index: number) => {
    setAttachedFiles((prev) => prev.filter((_, i) => i !== index));
    setAttachmentIds((prev) => prev.filter((_, i) => i !== index));
  };

  // 파일 크기 포맷팅 함수
  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  // 금액 포맷터: 123,123 형식으로 표시
  const formatCurrency = (val: string | number): string => {
    const digits = String(val ?? "").replace(/[^0-9]/g, "");
    if (!digits) return "";
    return new Intl.NumberFormat("ko-KR").format(Number(digits));
  };

  // 드래그 앤 드롭 핸들러
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    if (isUploading) return; // 업로드 중일 때는 드롭 무시

    const files = Array.from(e.dataTransfer.files);
    await processFiles(files);
  };

  // 파일 처리 공통 함수
  const processFiles = async (files: File[]) => {
    setIsUploading(true);

    try {
      for (const file of files) {
        // 파일 크기 제한 (10MB)
        if (file.size > 10 * 1024 * 1024) {
          alert(`${file.name}은(는) 10MB를 초과합니다.`);
          continue;
        }

        // 파일 타입 제한 (이미지, 문서, PDF 등)
        const allowedTypes = [
          "image/jpeg",
          "image/png",
          "image/gif",
          "application/pdf",
          "application/msword",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "application/vnd.ms-excel",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "text/plain",
        ];

        if (!allowedTypes.includes(file.type)) {
          alert(`${file.name}은(는) 지원되지 않는 파일 형식입니다.`);
          continue;
        }

        try {
          logger.log("파일 업로드 시작:", file.name);

          // 파일 업로드
          const formData = new FormData();
          formData.append("file", file);
          if (documentInfo?.id) {
            formData.append("documentId", documentInfo.id);
          }

          const response = await fetch("/api/upload", {
            method: "POST",
            body: formData,
          });

          logger.log("업로드 응답 받음:", response.status);

          if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
          }

          const result = await response.json();
          logger.log("업로드 결과:", result);

          if (result.success) {
            logger.log("업로드 성공:", file.name);
            // 업로드 성공 시 파일을 상태에 추가
            setAttachedFiles((prev) => [
              ...prev,
              {
                ...file,
                uploadedInfo: result.data,
              },
            ]);

            // 첨부파일 ID 저장
            if (result.data.id) {
              setAttachmentIds((prev) => [...prev, result.data.id]);
            }
          } else {
            logger.log("업로드 실패:", file.name, result.error);
            alert(`${file.name} 업로드 실패: ${result.error}`);
          }
        } catch (error) {
          logger.error("파일 업로드 오류:", error);
          alert(`${file.name} 업로드 중 오류가 발생했습니다.`);
        }
      }
    } finally {
      setIsUploading(false);
    }
  };

  const renderField = (field: FormField) => {
    const fieldName = field.id || field.name || "";
    const value = formData[fieldName] || field.defaultValue || "";
    const error = errors[fieldName];
    const isFieldReadonly = readonly || field.readonly;

    switch (field.type as any) {
      case "header":
        return (
          <div className={styles.sectionHeader}>{field.label}</div>
        );
      case "paragraph":
        return (
          <div className={styles.paragraphText}>{field.label}</div>
        );
      case "divider":
        return <hr className={styles.divider} />;
      case "spacer":
        return <div style={{ height: 12 }} />;
      case "text":
        return (
          <input
            type="text"
            value={value}
            onChange={(e) => handleFieldChange(fieldName, e.target.value)}
            placeholder={field.placeholder}
            disabled={isFieldReadonly}
            className={`${styles.input} ${error ? styles.inputError : ""}`}
          />
        );

      case "text_with_checkbox":
        const checkboxFieldValue = formData[`${fieldName}_checkbox`] === true || formData[`${fieldName}_checkbox`] === "true";
        return (
          <div className="flex items-center gap-2" style={{ width: '100%' }}>
            <input
              type="text"
              value={value}
              onChange={(e) => handleFieldChange(fieldName, e.target.value)}
              placeholder={field.placeholder}
              disabled={isFieldReadonly}
              className={`flex-1 ${styles.input} ${error ? styles.inputError : ""}`}
            />
            <div className="flex items-center gap-1 whitespace-nowrap">
              <input
                type="checkbox"
                checked={checkboxFieldValue}
                onChange={(e) => handleFieldChange(`${fieldName}_checkbox`, e.target.checked)}
                disabled={readonly}
                className="rounded border-gray-300"
              />
              <span className="text-sm text-gray-700">{(field as any).checkboxLabel || "체크"}</span>
            </div>
          </div>
        );

      case "text_with_select":
        const selectFieldValue = formData[`${fieldName}_select`] || "";
        return (
          <div className="flex items-center gap-2" style={{ width: '100%' }}>
            <input
              type="text"
              value={value}
              onChange={(e) => handleFieldChange(fieldName, e.target.value)}
              placeholder={field.placeholder}
              disabled={isFieldReadonly}
              className={`flex-1 ${styles.input} ${error ? styles.inputError : ""}`}
            />
            <select
              value={selectFieldValue}
              onChange={(e) => handleFieldChange(`${fieldName}_select`, e.target.value)}
              disabled={readonly}
              className={`px-2 py-1 text-sm border border-gray-300 rounded whitespace-nowrap ${error ? styles.inputError : ""}`}
            >
              <option value="">{(field as any).selectLabel || "선택"}</option>
              {field.options?.map((option, index) => (
                <option key={index} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        );

      case "text_with_radio":
        const radioFieldValue = formData[`${fieldName}_radio`] || "";
        return (
          <div style={{ width: '100%' }}>
            <div className="flex items-center gap-2 mb-2">
              <input
                type="text"
                value={value}
                onChange={(e) => handleFieldChange(fieldName, e.target.value)}
                placeholder={field.placeholder}
                disabled={isFieldReadonly}
                className={`flex-1 ${styles.input} ${error ? styles.inputError : ""}`}
              />
            </div>
            <div className="flex items-center gap-4">
              <span className="text-xs text-gray-600 whitespace-nowrap">{(field as any).radioLabel || "선택"}:</span>
              <div className="flex gap-3">
                {field.options?.map((option, index) => (
                  <label key={index} className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="radio"
                      name={`${fieldName}_radio`}
                      value={option}
                      checked={radioFieldValue === option}
                      onChange={(e) => handleFieldChange(`${fieldName}_radio`, e.target.value)}
                      disabled={readonly}
                      className="border-gray-300"
                    />
                    <span className="text-sm text-gray-700">{option}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        );

      case "date":
        return (
          <div className={styles.dateInput}>
            <input
              type="date"
              value={value}
              onChange={(e) => handleFieldChange(fieldName, e.target.value)}
              disabled={isFieldReadonly}
              className={`${styles.input} ${error ? styles.inputError : ""}`}
            />
            <Calendar size={16} className={styles.dateIcon} />
          </div>
        );

      case "date_range":
      case "dateRange":
        const startDate = formData[`${fieldName}_start`] || "";
        const endDate = formData[`${fieldName}_end`] || "";
        const days = formData[`${fieldName}_days`] || "";

        return (
          <div className={styles.dateRangeInput}>
            <div className={styles.dateRangeRow}>
              <div className={styles.dateInput}>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const newStartDate = e.target.value;
                    handleFieldChange(`${fieldName}_start`, newStartDate);
                    handleFieldChange(
                      fieldName,
                      `${newStartDate} ~ ${endDate}`
                    );

                    // 사용일수 계산
                    if (newStartDate && endDate) {
                      const start = new Date(newStartDate);
                      const end = new Date(endDate);
                      const diffTime = Math.abs(
                        end.getTime() - start.getTime()
                      );
                      const diffDays =
                        Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
                      handleFieldChange(
                        `${fieldName}_days`,
                        diffDays.toString()
                      );
                    }
                  }}
                  disabled={isFieldReadonly}
                  className={`${styles.input} ${
                    error ? styles.inputError : ""
                  }`}
                />
                <Calendar size={16} className={styles.dateIcon} />
              </div>
              <span className={styles.dateRangeSeparator}>~</span>
              <div className={styles.dateInput}>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    const newEndDate = e.target.value;
                    handleFieldChange(`${fieldName}_end`, newEndDate);
                    handleFieldChange(
                      fieldName,
                      `${startDate} ~ ${newEndDate}`
                    );

                    // 사용일수 계산
                    if (startDate && newEndDate) {
                      const start = new Date(startDate);
                      const end = new Date(newEndDate);
                      const diffTime = Math.abs(
                        end.getTime() - start.getTime()
                      );
                      let diffDays =
                        Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

                      // 휴가 유형이 오전반차 또는 오후반차인 경우 0.5일로 설정
                      const leaveType = formData.leaveType;
                      if (
                        leaveType === "오전반차" ||
                        leaveType === "오후반차"
                      ) {
                        diffDays = 0.5;
                      }

                      handleFieldChange(
                        `${fieldName}_days`,
                        diffDays.toString()
                      );
                    }
                  }}
                  disabled={isFieldReadonly}
                  className={`${styles.input} ${
                    error ? styles.inputError : ""
                  }`}
                />
                <Calendar size={16} className={styles.dateIcon} />
              </div>
            </div>
            {template.name === "휴가신청서" && (
              <div className={styles.daysDisplay}>
                <span className={styles.daysLabel}>사용일수:</span>
                <span className={styles.daysValue}>{days}일</span>
              </div>
            )}
          </div>
        );

      case "number":
        return (
          <input
            type="text"
            value={value}
            onChange={(e) =>
              handleFieldChange(fieldName, formatCurrency(e.target.value))
            }
            placeholder={field.placeholder}
            disabled={isFieldReadonly}
            className={`${styles.input} ${error ? styles.inputError : ""}`}
          />
        );

      case "select":
        return (
          <select
            value={value}
            onChange={(e) => {
              handleFieldChange(fieldName, e.target.value);

              // 휴가 유형이 변경되면 사용일수 재계산
              if (fieldName === "leaveType" && template.name === "휴가신청서") {
                const leaveType = e.target.value;
                const startDate = formData.leavePeriod_start;
                const endDate = formData.leavePeriod_end;

                if (startDate && endDate) {
                  const start = new Date(startDate);
                  const end = new Date(endDate);
                  const diffTime = Math.abs(end.getTime() - start.getTime());
                  let diffDays =
                    Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

                  // 휴가 유형이 오전반차 또는 오후반차인 경우 0.5일로 설정
                  if (leaveType === "오전반차" || leaveType === "오후반차") {
                    diffDays = 0.5;
                  }

                  handleFieldChange("leavePeriod_days", diffDays.toString());
                }
              }
            }}
            disabled={isFieldReadonly}
            className={`${styles.select} ${error ? styles.inputError : ""}`}
          >
            <option value="">선택</option>
            {(() => {
              const rawOptions = field.options || [];
              const seen = new Set<string>();
              const deduped = rawOptions.filter((opt: any) => {
                const val = typeof opt === "object" ? (opt.value ?? String(opt)) : String(opt);
                if (seen.has(val)) return false;
                seen.add(val);
                return true;
              });
              return deduped.map((option: any, index: number) => {
              const optionValue =
                typeof option === "object" ? option.value : option;
              const optionLabel =
                typeof option === "object" ? option.label : option;
              return (
                <option key={`${optionValue}-${index}`} value={optionValue}>
                  {optionLabel}
                </option>
              );
              });
            })()}
          </select>
        );

      case "radio":
        return (
          <div className={styles.radioGroup}>
            {(field.options || []).map((option: any, index: number) => {
              const optionValue =
                typeof option === "object" ? option.value ?? option : option;
              const optionLabel =
                typeof option === "object" ? option.label ?? optionValue : option;
              return (
                <label key={index} className={styles.radioLabel}>
                  <input
                    type="radio"
                    name={fieldName}
                    value={optionValue}
                    checked={value === optionValue}
                    onChange={() => handleFieldChange(fieldName, optionValue)}
                    disabled={isFieldReadonly}
                    className={styles.checkbox}
                  />
                  <span>{optionLabel}</span>
                </label>
              );
            })}
          </div>
        );

      case "textarea":
        return (
          <>
            {Array.isArray((field as any).meta?.inlineControls) && (
              <div className={styles.checkboxGroup} style={{ marginBottom: 6 }}>
                {(field as any).meta.inlineControls.map((ctl: any, idx: number) => {
                  const ctlType = ctl.type; // 'checkbox' | 'radio'
                  const ctlValue = ctl.value ?? ctl.label;
                  const ctlLabel = ctl.label ?? ctl.value;
                  if (ctlType === 'checkbox') {
                    const lines = String(value || '').split('\n').filter(Boolean);
                    const checked = lines.includes(ctlValue);
                    return (
                      <label key={idx} className={styles.radioLabel}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const set = new Set(lines);
                            if (e.target.checked) set.add(ctlValue); else set.delete(ctlValue);
                            handleFieldChange(fieldName, Array.from(set).join('\n'));
                          }}
                          disabled={isFieldReadonly}
                          className={styles.checkbox}
                        />
                        <span>{ctlLabel}</span>
                      </label>
                    );
                  }
                  if (ctlType === 'radio') {
                    return (
                      <label key={idx} className={styles.radioLabel}>
                        <input
                          type="radio"
                          name={`${fieldName}_inline`}
                          checked={String(value || '') === ctlValue}
                          onChange={() => handleFieldChange(fieldName, ctlValue)}
                          disabled={isFieldReadonly}
                          className={styles.checkbox}
                        />
                        <span>{ctlLabel}</span>
                      </label>
                    );
                  }
                  return null;
                })}
              </div>
            )}
            <textarea
              value={value}
              onChange={(e) => handleFieldChange(fieldName, e.target.value)}
              placeholder={field.placeholder}
              disabled={isFieldReadonly}
              rows={4}
              className={`${styles.textarea} ${error ? styles.inputError : ""}`}
            />
          </>
        );

      case "table":
        const tableField = field as any;
        const tableColumns = tableField.columns || [];
        const tableRows = typeof tableField.rows === 'number' ? tableField.rows : 3;
        return (
          <div className={styles.participantTable}>
            <table className={styles.table}>
              <thead>
                <tr>
                  {tableColumns.map((col: any, index: number) => (
                    <th key={index}>{col.label || `컬럼 ${index + 1}`}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: tableRows }).map((_, rowIndex) => (
                  <tr key={rowIndex}>
                    {tableColumns.map((col: any, colIndex: number) => (
                      <td key={colIndex}>
                        <input
                          type="text"
                          value={
                            formData[`${fieldName}_${rowIndex}_${col.id || colIndex}`] || ""
                          }
                          onChange={(e) =>
                            handleFieldChange(
                              `${fieldName}_${rowIndex}_${col.id || colIndex}`,
                              e.target.value
                            )
                          }
                          placeholder="입력"
                          disabled={readonly}
                          className={styles.input}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "participant_table":
        return (
          <div className={styles.participantTable}>
            <table className={styles.table}>
              <thead>
                <tr>
                  {field.columns?.map((col: any, index: number) => (
                    <th key={index}>{col.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: field.rows || 4 }).map((_, rowIndex) => (
                  <tr key={rowIndex}>
                    {field.columns?.map((col: any, colIndex: number) => (
                      <td key={colIndex}> 
                        <input
                          type="text"
                          value={
                            formData[`${fieldName}_${rowIndex}_${col.id}`] || ""
                          }
                          onChange={(e) =>
                            handleFieldChange(
                              `${fieldName}_${rowIndex}_${col.id}`,
                              e.target.value
                            )
                          }
                          placeholder={col.placeholder || "이름 / 직급"}
                          disabled={readonly}
                          className={styles.input}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "expense_table":
        // 템플릿에 정의된 행만 사용 (추가/삭제 불가)
        let baseRows: Array<{ category?: string; amount?: number | string; remarks?: string }> = Array.isArray(field.rows) ? field.rows : [];
        
        // rows가 비어있으면 기본 행 하나 추가 (디버깅용)
        if (baseRows.length === 0) {
          console.warn(`[expense_table] ${fieldName}: rows가 비어있습니다. field.rows =`, field.rows);
          baseRows = [{ category: "", amount: 0, remarks: "" }];
        }
        
        console.log(`[expense_table] ${fieldName}: baseRows =`, baseRows, "field.rows =", field.rows);

        // 합계 계산 (자동 계산값, 기본값으로 사용)
        const calculatedTotal: number = baseRows.reduce(
          (acc: number, _row: any, idx: number) => {
            const raw = String(
              formData[`${fieldName}_${idx}_amount`] || ""
            ).replace(/,/g, "");
            const num = Number(raw || 0);
            return acc + (isNaN(num) ? 0 : num);
          },
          0
        );

        // 사용자가 입력한 합계 또는 자동 계산된 합계
        const expenseTotalInput = formData[`${fieldName}_total`] || "";
        const expenseTotal = expenseTotalInput 
          ? String(expenseTotalInput).replace(/,/g, "")
          : String(calculatedTotal);

        // columns가 없으면 기본값 사용
        const expenseTableColumns = field.columns && field.columns.length > 0 
          ? field.columns 
          : [
              { id: "category", label: "항목", type: "text" },
              { id: "amount", label: "금액", type: "number" },
              { id: "remarks", label: "특이사항", type: "text" },
            ];

        return (
          <div className={styles.expenseTable}>
            <table className={styles.table}>
              <thead>
                <tr>
                  {expenseTableColumns.map((col: any, index: number) => (
                    <th key={index}>{col.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {baseRows.map(
                  (row: any, rowIndex: number) => (
                    <tr key={rowIndex}>
                      {expenseTableColumns.map((col: any, colIndex: number) => {
                        if (col.id === "category") {
                          return (
                            <td key={colIndex}>
                              <input
                                type="text"
                                value={
                                  formData[`${fieldName}_${rowIndex}_category`] || ""
                                }
                                onChange={(e) =>
                                  handleFieldChange(
                                    `${fieldName}_${rowIndex}_category`,
                                    e.target.value
                                  )
                                }
                                placeholder={row.category || "항목"}
                                disabled={readonly}
                                className={styles.input}
                              />
                            </td>
                          );
                        } else if (col.id === "amount") {
                          return (
                            <td key={colIndex}>
                              <input
                                type="text"
                                value={
                                  formatCurrency(
                                    formData[`${fieldName}_${rowIndex}_amount`] ||
                                    row.amount ||
                                      ""
                                  )
                                }
                                onChange={(e) =>
                                  handleFieldChange(
                                    `${fieldName}_${rowIndex}_amount`,
                                    formatCurrency(e.target.value)
                                  )
                                }
                                placeholder="금액"
                                disabled={readonly}
                                className={styles.input}
                              />
                            </td>
                          );
                        } else if (col.id === "remarks") {
                          return (
                            <td key={colIndex}>
                              <input
                                type="text"
                                value={
                                  formData[`${fieldName}_${rowIndex}_remarks`] ||
                                  row.remarks ||
                                  ""
                                }
                                onChange={(e) =>
                                  handleFieldChange(
                                    `${fieldName}_${rowIndex}_remarks`,
                                    e.target.value
                                  )
                                }
                                placeholder="특이사항"
                                disabled={readonly}
                                className={styles.input}
                              />
                            </td>
                          );
                        }
                        return <td key={colIndex}></td>;
                      })}
                    </tr>
                  )
                )}
              </tbody>
            </table>
            <div className={styles.expenseSummary}>
              <div className={styles.expenseSummaryBox}>
                총 합계:{" "}
                <input
                  type="text"
                  value={formatCurrency(expenseTotal)}
                  onChange={(e) =>
                    handleFieldChange(
                      `${fieldName}_total`,
                      formatCurrency(e.target.value)
                    )
                  }
                  placeholder="합계"
                  disabled={readonly}
                  style={{
                    border: "none",
                    background: "transparent",
                    fontSize: "inherit",
                    fontWeight: "inherit",
                    color: "inherit",
                    width: "200px",
                    outline: "none",
                  }}
                  onFocus={(e) => {
                    e.target.style.background = "rgba(255, 255, 255, 0.3)";
                    e.target.style.border = "1px solid #ddd";
                  }}
                  onBlur={(e) => {
                    e.target.style.background = "transparent";
                    e.target.style.border = "none";
                  }}
                />
                원
              </div>
            </div>
          </div>
        );

      case "checkbox":
        // 커스텀: 월 선택 등 복수 선택이 필요한 경우 (id === deductionMonths)
        if (fieldName === 'deductionMonths') {
          const monthOptions = [
            '1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'
          ];
          const selected = (formData[fieldName] || '').split(',').filter(Boolean);
          const toggle = (m: string) => {
            const set = new Set(selected);
            if (set.has(m)) set.delete(m); else set.add(m);
            handleFieldChange(fieldName, Array.from(set).join(','));
          };
          return (
            <div className={styles.checkGroup}>
              {monthOptions.map((m) => (
                <label key={m} className={styles.radioLabel}>
                  <input
                    type="checkbox"
                    checked={selected.includes(m)}
                    onChange={() => toggle(m)}
                    disabled={isFieldReadonly}
                    className={styles.checkbox}
                  />
                  <span>{m}</span>
                </label>
              ))}
            </div>
          );
        }
        // 옵션이 있으면 여러개 체크 가능한 그룹으로 처리 (CSV 저장)
        if (Array.isArray(field.options) && field.options.length > 0) {
          const selected = String(value || '').split(',').filter(Boolean);
          const toggle = (val: string) => {
            const set = new Set(selected);
            if (set.has(val)) set.delete(val); else set.add(val);
            handleFieldChange(fieldName, Array.from(set).join(','));
          };
          return (
            <div className={styles.checkGroup}>
              {field.options.map((opt: any, idx: number) => {
                const optValue = typeof opt === 'object' ? (opt.value ?? String(opt)) : String(opt);
                const optLabel = typeof opt === 'object' ? (opt.label ?? optValue) : optValue;
                return (
                  <label key={idx} className={styles.radioLabel}>
                    <input
                      type="checkbox"
                      checked={selected.includes(optValue)}
                      onChange={() => toggle(optValue)}
                      disabled={isFieldReadonly}
                      className={styles.checkbox}
                    />
                    <span>{optLabel}</span>
                  </label>
                );
              })}
            </div>
          );
        }
        const applyInjection = (checked: boolean) => {
          const inject = (field as any)?.meta?.injectOnCheck;
          if (!inject || !inject.targetFieldId) return;
          const targetId: string = inject.targetFieldId;
          const text: string = inject.text || "";
          const current = formData[targetId] || "";
          if (checked) {
            if (text && !String(current).split('\n').includes(text)) {
              handleFieldChange(targetId, current ? `${current}\n${text}` : text);
            }
          } else {
            if (text) {
              const removed = String(current)
                .split('\n')
                .filter((line) => line !== text)
                .join('\n');
              handleFieldChange(targetId, removed);
            }
          }
        };
        return (
          <input
            type="checkbox"
            checked={
              formData[fieldName] === "completed" ||
              formData[fieldName] === true
            }
            onChange={(e) => {
              handleFieldChange(
                fieldName,
                e.target.checked ? "completed" : "not_completed"
              );
              applyInjection(e.target.checked);
            }}
            disabled={isFieldReadonly}
            className={styles.checkbox}
          />
        );

      default:
        return null;
    }
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    const days = ["일", "월", "화", "수", "목", "금", "토"];
    return `${date.toLocaleDateString("ko-KR")}(${days[date.getDay()]})`;
  };

  // 결재 단계 배열 가져오기 (회계 문서도 템플릿의 결재선을 그대로 따르되, 구조는 정규화)
  const normalizedName =
    typeof template.name === "string"
      ? template.name.replace(/[\[\]\s]/g, "")
      : "";
  const isAccountingDoc =
    normalizedName.includes("입금요청서") ||
    normalizedName.includes("환불요청서") ||
    normalizedName.includes("법인카드");

  const approvalSteps = useMemo<any[]>(() => {
    // approval_flow가 문자열인 경우 파싱
    let approvalFlow = template.approval_flow;
    if (typeof approvalFlow === 'string') {
      try {
        approvalFlow = JSON.parse(approvalFlow);
      } catch (e) {
        console.error("[ApprovalFormRenderer] approval_flow 파싱 실패:", e);
      }
    }
    
    let steps = approvalFlow?.steps || approvalFlow;
    console.log("[ApprovalFormRenderer] 원본 approval_flow:", approvalFlow);
    console.log("[ApprovalFormRenderer] 추출된 steps (정규화 전):", steps);
    
    // steps가 배열이 아니면 approvalFlow 자체가 steps 배열일 수 있음
    if (!Array.isArray(steps) && Array.isArray(approvalFlow)) {
      steps = approvalFlow;
    }
    
    const normalizedFlowForRender = normalizeFlowLocal(steps);
    if (normalizedFlowForRender?.steps?.length) {
      steps = normalizedFlowForRender.steps as any;
    }
    
    const finalSteps = (Array.isArray(steps) ? steps : []) as any[];
    // console.log("[ApprovalFormRenderer] 최종 approvalSteps:", finalSteps);
    // console.log("[ApprovalFormRenderer] 단계 수:", finalSteps.length);
    
    return finalSteps;
  }, [template.approval_flow]);

  // 후보자 목록으로부터 이름을 로드해 결재선 상단에 표시
  const [candidateNamesByStep, setCandidateNamesByStep] = useState<string[]>([]);
  const [candidateDeptsByStep, setCandidateDeptsByStep] = useState<string[]>([]);

  useEffect(() => {
    const loadCandidateNames = async () => {
      try {
        const candidates: string[][] = (template as any)?.approval_flow?.candidates || [];
        // console.log("[ApprovalFormRenderer] candidates 로드:", candidates);

        if (Array.isArray(candidates) && candidates.length > 0) {
          const allIds = Array.from(new Set(candidates.flat().filter(Boolean)));
          // console.log("[ApprovalFormRenderer] 추출된 사용자 ID들:", allIds);
          
          if (allIds.length > 0) {
            const { data, error } = await supabase
              .from("users")
              .select("id,name,branch")
              .in("id", allIds);
            
            // console.log("[ApprovalFormRenderer] 사용자 조회 결과:", data);
            // console.log("[ApprovalFormRenderer] 사용자 조회 오류:", error);
            
            if (error) {
              logger.error("결재선 후보 이름 조회 실패", error);
            } else {
              const idToName = new Map<string, string>((data || []).map((u: any) => [u.id, u.name]));
              const idToBranch = new Map<string, string>((data || []).map((u: any) => [u.id, u.branch]));
              
              const names = candidates.map((ids) => ids.map((id) => idToName.get(id) || id).join(" / "));
              const branches = candidates.map((ids) => ids.map((id) => idToBranch.get(id) || "").join(" / "));
              
              setCandidateNamesByStep(names);
              setCandidateDeptsByStep(branches);
              return;
            }
          }
        }

        // 후보가 없거나 조회 실패 시 approverType 기준으로 브랜치별 조회
        const steps: any[] = Array.isArray(approvalSteps) ? (approvalSteps as any[]) : [];
        if (!steps.length) return;

        const namesByStep: string[] = [];
        const deptsByStep: string[] = [];
        for (let idx = 0; idx < steps.length; idx++) {
          const step = steps[idx];
          const approverType = step?.approverType || step?.approver_type || "";
          let branch = "";
          
          if (approverType === "general_manager") {
            branch = "경영지원본부";
          } else if (approverType === "ceo") {
            branch = "대표이사";
          } else if (approverType === "specific_user") {
            // specific_user인 경우 candidates에서 먼저 확인, 없으면 approver_id 사용
            const stepCandidates = Array.isArray(candidates) && candidates.length > idx ? candidates[idx] : [];
            const userIdToQuery = stepCandidates.length > 0 ? stepCandidates[0] : step?.approver_id;
            
            if (userIdToQuery) {
              // ID로 사용자 조회
              const { data: userData, error: userError } = await supabase
                .from("users")
                .select("name,branch")
                .eq("id", userIdToQuery)
                .maybeSingle(); // single() 대신 maybeSingle() 사용 (결과가 없을 수 있음)
              
              if (!userError && userData) {
                namesByStep.push(userData.name);
                deptsByStep.push(userData.branch || "");
              } else {
                // ID로 못 찾으면 이름으로 시도 (approver_id가 이름일 수 있음)
                if (step?.approver_id && typeof step.approver_id === 'string') {
                  const { data: nameData, error: nameError } = await supabase
                    .from("users")
                    .select("name,branch")
                    .eq("name", step.approver_id)
                    .maybeSingle();
                  
                  if (!nameError && nameData) {
                    namesByStep.push(nameData.name);
                    deptsByStep.push(nameData.branch || "");
                  } else {
                    namesByStep.push(step.approver_id); // 이름 자체를 표시
                    deptsByStep.push("");
                  }
                } else {
                  namesByStep.push("");
                  deptsByStep.push("");
                }
              }
            } else {
              namesByStep.push("");
              deptsByStep.push("");
            }
            continue;
          }
          
          if (!branch) {
            namesByStep.push("");
            deptsByStep.push("");
            continue;
          }
          
          const { data, error } = await supabase
            .from("users")
            .select("name")
            .eq("branch", branch);
          if (error) {
            logger.error("브랜치별 승인자 조회 실패", { branch, error });
            namesByStep.push("");
            deptsByStep.push("");
          } else {
            namesByStep.push((data || []).map((u: any) => u.name).join(" / "));
            deptsByStep.push(branch);
          }
        }
        setCandidateNamesByStep(namesByStep);
        setCandidateDeptsByStep(deptsByStep);
      } catch (e) {
        // no-op: 이름 로드 실패 시 기본 표시 사용
        logger.error("결재선 후보 로드 오류", e);
      }
    };
    loadCandidateNames();
  }, [template, approvalSteps]);

  // 동적 결재선 렌더링 (테이블 형식)
  const renderApprovalLine = () => {
    if (!approvalSteps || !Array.isArray(approvalSteps)) return null;

    const getRoleText = (step: any) => {
      switch ((step?.approverType as string) || "") {
        case "general_manager":
          return "실장";
        case "ceo":
          return "대표이사";
        default:
          return "결재자";
      }
    };

    return (
      <table className={styles.approvalTable}>
        <tbody>
          <tr>
            <td rowSpan={4} className={styles.approvalLabelCell}>
              <div className={styles.approvalLabel}>결재선</div>
            </td>
            {approvalSteps.map((step, index) => (
              <td key={index} className={styles.approverHeader}>
                {getRoleText(step)}
              </td>
            ))}
          </tr>
          <tr>
            {approvalSteps.map((step, index) => {
              // 해당 단계의 승인 히스토리 찾기
              const stepHistory = documentInfo?.approval_history?.find(
                (history: any) =>
                  (history as any).step_order === index + 1 &&
                  (history as any).action === "approve"
              );
              const isApproved = !!stepHistory;

              return (
                <td 
                  key={index} 
                  className={`${styles.approverCell} ${isApproved ? styles.approvedCell : ''}`}
                >
                  {candidateNamesByStep[index] || (step as any).name || (step as any).approver_id || "승인자"}
                </td>
              );
            })}
          </tr>
          <tr>
            {approvalSteps.map((step, index) => {
              const approverType = (step?.approverType as string) || (step?.approver_type as string) || "";
              const approverInfo = getApproverInfo(approverType);
              const dept = candidateDeptsByStep[index] || approverInfo.dept;
              return (
                <td key={index} className={styles.approverCell}>
                  {dept}
                </td>
              );
            })}
          </tr>
          <tr>
            {approvalSteps.map((step, index) => {
              // 해당 단계의 승인 히스토리 찾기
              const stepHistory = documentInfo?.approval_history?.find(
                (history: any) =>
                  (history as any).step_order === index + 1 &&
                  (history as any).action === "approve"
              );

              const isApproved = !!stepHistory;

              return (
                <td 
                  key={index} 
                  className={`${styles.approverCell} ${isApproved ? styles.approvedCell : ''}`}
                >
                  {stepHistory ? (
                    <div className={styles.approvalDate}>
                      {new Date(
                        (stepHistory as any).created_at
                      ).toLocaleDateString("ko-KR", {
                        year: "numeric",
                        month: "2-digit",
                        day: "2-digit",
                      })}
                    </div>
                  ) : (
                    <div className={styles.approvalDate}></div>
                  )}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    );
  };

  return (
    <div className={styles.container}>
      {/* 메인 양식 영역 */}
      <div className={styles.formContainer}>
        <div className={styles.formContent}>
          {/* 제목 */}
          <div className={styles.formTitle}>
            <h1>{template.name}</h1>
          </div>

          {/* 작성 정보 및 결재선 */}
          <div className={styles.headerInfo}>
            <div className={styles.writerInfo}>
              <table className={styles.infoTable}>
                <tbody>
                  <tr>
                    <td className={styles.labelCell}>작성일자</td>
                    <td className={styles.valueCell}>
                      {nowIso ? formatDate(nowIso) : ""}
                    </td>
                  </tr>
                  {/* 신청부서 필드 숨김 - 나중에 필요시 주석 해제
                  <tr>
                    <td className={styles.labelCell}>신청부서</td>
                    <td className={styles.valueCell}>
                      {documentInfo?.applicant_branch ||
                        user?.branch ||
                        "부서 미설정"}
                    </td>
                  </tr>
                  */}
                  <tr>
                    <td className={styles.labelCell}>신청자</td>
                    <td className={styles.valueCell}>
                      {documentInfo?.applicant_name ||
                        user?.name ||
                        "사용자 미설정"}
                    </td>
                  </tr>
                  <tr>
                    <td className={styles.labelCell}>참조자</td>
                    <td className={styles.valueCell}>
                      <input
                        type="text"
                        value="정채림 사원"
                        className={styles.referenceInput}
                        disabled={true}
                        readOnly
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className={styles.approvalLine}>
              <div className={styles.approverInfo}>{renderApprovalLine()}</div>
            </div>
          </div>

          {/* 긴급도 선택 */}
          <div className={styles.prioritySection}>
            <table className={styles.formTable}>
              <tbody>
                <tr className={styles.tableRow}>
                  <td className={styles.tableLabel}>
                    <span className={styles.required}>*</span>
                    긴급도
                  </td>
                  <td className={styles.tableValue}>
                    <select
                      value={formData.priority || "normal"}
                      onChange={(e) =>
                        handleFieldChange("priority", e.target.value)
                      }
                      disabled={readonly}
                      className={`${styles.input} ${styles.prioritySelect}`}
                    >
                      <option value="normal">보통</option>
                      <option value="urgent">긴급</option>
                    </select>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* 양식 필드들 - 테이블 형태 */}
          <div className={styles.formFields}>
            {/* 휴가신청서 연차 사용 가능 여부 알림 */}
            {template.name === "휴가신청서" && annualLeaveCheck && (
              <div
                className={`${styles.annualLeaveAlert} ${
                  annualLeaveCheck.canUse
                    ? styles.alertSuccess
                    : styles.alertError
                }`}
              >
                <Info size={16} />
                <span>
                  {annualLeaveCheck.canUse
                    ? `✅ 연차 사용 가능 (남은 연차: ${annualLeaveCheck.remainingDays}일)`
                    : `❌ ${annualLeaveCheck.message}`}
                </span>
              </div>
            )}

            {(template.name === "출장 신청서" || template.name === "출장신청" || template.name === "출장신청서") ? (
              // 출장 신청서 - 레이아웃 맞춤
              <div>
                {/* 출장 정보 섹션 */}
                <div className={styles.sectionTitle}>출장 정보</div>
                {(() => {
                  const findField = (id: string) =>
                    (Array.isArray(template.fields) ? template.fields.find((f: any) => f.id === id) : undefined) as any;
                  const fPeriod = findField('businessPeriod') || (Array.isArray(template.fields) ? template.fields[0] : undefined);
                  let fDest = findField('destination') || (Array.isArray(template.fields) ? template.fields[1] : undefined);
                  let fVisit = findField('visitOrg') || (Array.isArray(template.fields) ? template.fields[2] : undefined);
                  let fPurpose = findField('purpose') || (Array.isArray(template.fields) ? template.fields[3] : undefined);
                  // 안전장치: 두 필드 id가 동일하면 각각 고유 id로 복제하여 값이 서로 덮어쓰이지 않도록 처리
                  if (fVisit && fPurpose && (fVisit.id || fVisit.name) === (fPurpose.id || fPurpose.name)) {
                    fVisit = { ...(fVisit as any), id: 'visitOrg', placeholder: (fVisit as any).placeholder || '방문기관을 입력해주세요' } as any;
                    fPurpose = { ...(fPurpose as any), id: 'purpose', placeholder: (fPurpose as any).placeholder || '출장 목적을 입력해주세요' } as any;
                  }
                  // 플레이스홀더가 없으면 기본값 설정
                  if (fVisit && !(fVisit as any).placeholder) {
                    fVisit = { ...(fVisit as any), placeholder: '방문기관을 입력해주세요' } as any;
                  }
                  if (fPurpose && !(fPurpose as any).placeholder) {
                    fPurpose = { ...(fPurpose as any), placeholder: '출장 목적을 입력해주세요' } as any;
                  }
                  if (fDest && !(fDest as any).placeholder) {
                    fDest = { ...(fDest as any), placeholder: '출장지역을 입력해주세요' } as any;
                  }
                  const fParticipants = findField('participants') || (Array.isArray(template.fields) ? template.fields[4] : undefined) || {
                    id: 'participants',
                    type: 'participant_table',
                    columns: [
                      { id: 'p1', label: '성명/직급' },
                      { id: 'p2', label: '성명/직급' },
                      { id: 'p3', label: '성명/직급' },
                      { id: 'p4', label: '성명/직급' },
                    ],
                    rows: 1,
                    label: '출장자 정보'
                  } as any;
                  const fExpenses = findField('expectedExpenses') || (Array.isArray(template.fields) ? template.fields[5] : undefined) || {
                    id: 'expectedExpenses',
                    type: 'expense_table',
                    rows: [
                      { category: '교통비' },
                      { category: '숙박비' },
                      { category: '식대' },
                      { category: '기타' },
                    ],
                    label: '출장 시 필요 예상 경비'
                  } as any;
                  return (
                <>
                <table className={styles.formTable}>
                  <tbody>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>출장기간</td>
                      <td className={styles.tableValue} colSpan={3}>
                        {fPeriod && renderField(fPeriod)}
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>출장지역</td>
                      <td className={styles.tableValue} colSpan={3}>
                        {fDest && renderField(fDest)}
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>방문기관</td>
                      <td colSpan={3} className={styles.tableValue}>
                        {fVisit && renderField(fVisit)}
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>출장목적</td>
                      <td colSpan={3} className={styles.tableValue}>
                        {fPurpose && renderField(fPurpose)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* 출장자 정보 섹션 */}
                <div className={styles.sectionTitle}>출장자 정보</div>
                <table className={styles.formTable}>
                  <tbody>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableValue} colSpan={4}>
                        {fParticipants && renderField(fParticipants)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* 예상 경비 섹션 */}
                <div className={styles.sectionTitle}>출장 시 필요 예상 경비</div>
                <div className={styles.expenseTable}>
                  {fExpenses && renderField(fExpenses)}
                </div>
                </>
                  );
                })()}
              </div>
            ) : (template.name === "출장업무 보고서" || template.name === "출장 업무 보고서") ? (
              // 출장 업무 보고서 - 레이아웃 맞춤
              <div>
                {(() => {
                  const findField = (id: string) =>
                    (Array.isArray(template.fields) ? template.fields.find((f: any) => f.id === id || f.name === id) : undefined) as any;
                  const fDest = findField('destination') || (Array.isArray(template.fields) ? template.fields[0] : undefined);
                  const fPeriod = findField('businessPeriod') || findField('period') || (Array.isArray(template.fields) ? template.fields.find((f: any) => f.type === 'date_range' || f.type === 'dateRange') : undefined);
                  const fStartDate = findField('startDate') || (Array.isArray(template.fields) ? template.fields.find((f: any) => (f.id || f.name)?.includes('start')) : undefined);
                  const fEndDate = findField('endDate') || (Array.isArray(template.fields) ? template.fields.find((f: any) => (f.id || f.name)?.includes('end')) : undefined);
                  let fWorkContent = findField('workContent') || findField('work_content') || (Array.isArray(template.fields) ? template.fields.find((f: any) => (f.id || f.name)?.includes('work') || (f.id || f.name)?.includes('content')) : undefined);
                  let fResults = findField('results') || findField('result') || (Array.isArray(template.fields) ? template.fields.find((f: any) => (f.id || f.name)?.includes('result')) : undefined);
                  let fExpenses = findField('expenses') || findField('actualExpenses') || findField('actual_expenses') || (Array.isArray(template.fields) ? template.fields.find((f: any) => (f.id || f.name)?.includes('expense') || f.type === 'expense_table') : undefined);
                  
                  // 경비 필드가 없거나 expense_table이 아니면 기본값 생성
                  if (!fExpenses || fExpenses.type !== 'expense_table') {
                    fExpenses = {
                      id: 'actualExpenses',
                      type: 'expense_table',
                      rows: [
                        { category: '교통비' },
                        { category: '숙박비' },
                        { category: '식대' },
                        { category: '기타' },
                      ],
                      label: '출장 시 사용 경비'
                    } as any;
                  } else {
                    // expense_table이 있지만 rows가 4개가 아니면 강제로 4개로 설정
                    if (!Array.isArray(fExpenses.rows) || fExpenses.rows.length !== 4) {
                      fExpenses = {
                        ...(fExpenses as any),
                        rows: [
                          { category: '교통비' },
                          { category: '숙박비' },
                          { category: '식대' },
                          { category: '기타' },
                        ],
                      } as any;
                    }
                  }

                  // 레이블 단축 처리
                  if (fDest) {
                    fDest.label = '출장지';
                  }
                  if (fWorkContent) {
                    fWorkContent = { ...(fWorkContent as any), label: '출장 내용' } as any;
                  }
                  if (fResults) {
                    fResults = { ...(fResults as any), label: '출장 결과' } as any;
                  }

                  return (
                    <>
                      <table className={styles.formTable}>
                        <tbody>
                          {fDest && (
                            <tr className={styles.tableRow}>
                              <td className={styles.tableLabel}>
                                {fDest.required && <span className={styles.required}>*</span>}
                                {fDest.label || '출장지'}
                              </td>
                              <td className={styles.tableValue} colSpan={3}>
                                {renderField(fDest)}
                              </td>
                            </tr>
                          )}
                          {(fPeriod || (fStartDate && fEndDate)) && (
                            <tr className={styles.tableRow}>
                              <td className={styles.tableLabel}>
                                {(fPeriod || fStartDate)?.required && <span className={styles.required}>*</span>}
                                출장 기간
                              </td>
                              <td className={styles.tableValue} colSpan={3}>
                                {fPeriod ? renderField(fPeriod) : (
                                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                                    {fStartDate && renderField(fStartDate)}
                                    <span>~</span>
                                    {fEndDate && renderField(fEndDate)}
                                  </div>
                                )}
                              </td>
                            </tr>
                          )}
                          {fWorkContent && (
                            <tr className={styles.tableRow}>
                              <td className={styles.tableLabel}>
                                {fWorkContent.required && <span className={styles.required}>*</span>}
                                {fWorkContent.label || '출장 내용'}
                              </td>
                              <td className={styles.tableValue} colSpan={3}>
                                {renderField(fWorkContent)}
                              </td>
                            </tr>
                          )}
                          {fResults && (
                            <tr className={styles.tableRow}>
                              <td className={styles.tableLabel}>
                                {fResults.required && <span className={styles.required}>*</span>}
                                {fResults.label || '출장 결과'}
                              </td>
                              <td className={styles.tableValue} colSpan={3}>
                                {renderField(fResults)}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>

                      {/* 실제 사용 경비 섹션 */}
                      <div className={styles.sectionTitle}>출장 시 사용 경비</div>
                      <div className={styles.expenseTable}>
                        {fExpenses && renderField(fExpenses)}
                        <div className={styles.expenseNote}>※ 사용한 경비는 영수증 필참</div>
                      </div>
                    </>
                  );
                })()}
              </div>
            ) : template.name === "사원증 신청서" ? (
              // 사원증 신청서 특별 레이아웃
              <div>
                {/* 신청 상세내용 섹션 */}
                <table className={styles.formTable}>
                  <tbody>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>
                        <span className={styles.required}>*</span>
                        부서명
                      </td>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 0 &&
                          renderField(template.fields[0])}
                      </td>
                      <td className={styles.tableLabel}>
                        <span className={styles.required}>*</span>
                        이름
                      </td>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 1 &&
                          renderField(template.fields[1])}
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>
                        <span className={styles.required}>*</span>
                        영문이름
                      </td>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 2 &&
                          renderField(template.fields[2])}
                      </td>
                      <td className={styles.tableLabel}></td>
                      <td className={styles.tableValue}></td>
                    </tr>
                  </tbody>
                </table>

                {/* 증명사진 첨부파일 제출 안내 */}
                <div className={styles.idCardInstructions}>
                  <div className={styles.instructionTitle}>
                    ※ 증명사진 첨부파일 제출 안내
                  </div>

                  <div className={styles.instructionSection}>
                    <div className={styles.instructionSubtitle}>
                      1. 사진 제출 조건
                    </div>
                    <ul className={styles.instructionList}>
                      <li>
                        사진관에서 촬영한 파일 형태의 증명사진만 제출
                        가능합니다.
                      </li>
                      <li>핸드폰으로 찍은 증명사진은 제출이 불가합니다.</li>
                    </ul>
                  </div>

                  <div className={styles.instructionSection}>
                    <div className={styles.instructionSubtitle}>
                      2. 사진 배경조건
                    </div>
                    <ul className={styles.instructionList}>
                      <li>사진의 뒷 배경은 반드시 흰색 바탕이어야 합니다.</li>
                    </ul>
                  </div>

                  <div className={styles.instructionSection}>
                    <div className={styles.instructionSubtitle}>신청 자격</div>
                    <ul className={styles.instructionList}>
                      <li>※ 일반부서는 입사 후 신청 가능합니다</li>
                      <li>
                        ※ 사업부는 경력 사원 되기 직전에 신청이
                        가능합니다.(교육생 사원증은 반납해야 합니다.)
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            ) : (template.name === "명함 신청서" || template.name === "명함신청서" || (template.name || '').includes('명함')) ? (
              // 명함 신청서 특별 레이아웃
              <div>
                {/* 신청 상세내용 섹션 */}
                {(() => {
                  // 필드 레이블 및 플레이스홀더 단축 처리
                  const shortenLabel = (label: string): string => {
                    if (!label) return '';
                    // "을 입력하세요", "를 입력하세요" 제거
                    return label.replace(/을?\s*입력하세요/g, '').replace(/를?\s*입력하세요/g, '').trim();
                  };
                  
                  const findFieldByName = (name: string) =>
                    Array.isArray(template.fields) ? template.fields.find((f: any) => 
                      (f.name || f.id || '').toLowerCase().includes(name.toLowerCase()) ||
                      (f.label || '').includes(name) ||
                      shortenLabel(f.label || '').includes(name)
                    ) : undefined;
                  
                  const fields = Array.isArray(template.fields) ? template.fields.map((f: any) => {
                    const label = f.label || '';
                    const placeholder = f.placeholder || f.label || '';
                    
                    // "을 입력하세요", "를 입력하세요" 패턴 제거
                    const shortLabel = shortenLabel(label);
                    const shortPlaceholder = shortenLabel(placeholder);
                    
                    // 특정 필드에 대해 명시적으로 단축
                    if (label.includes('소속')) {
                      return { ...f, label: '소속', placeholder: '소속' };
                    }
                    if (label.includes('전화번호')) {
                      return { ...f, label: '전화번호', placeholder: '전화번호' };
                    }
                    if (label.includes('성명')) {
                      return { ...f, label: '성명', placeholder: '성명' };
                    }
                    if (label.includes('이메일')) {
                      return { ...f, label: '이메일', placeholder: '이메일' };
                    }
                    if (label.includes('주소')) {
                      return { ...f, label: '주소', placeholder: '주소' };
                    }
                    if (label.includes('직급') || (f.name || f.id || '').toLowerCase().includes('position')) {
                      return { ...f, type: 'text', label: '직급', placeholder: '직급명', options: undefined };
                    }
                    
                    // 일반적인 경우 자동 단축
                    if (label !== shortLabel || placeholder !== shortPlaceholder) {
                      return { ...f, label: shortLabel || label, placeholder: shortPlaceholder || placeholder };
                    }
                    
                    return f;
                  }) : [];
                  
                  // 수정된 fields 배열에서 필드 찾기
                  const findInFields = (name: string) => fields.find((f: any) => 
                    (f.name || f.id || '').toLowerCase().includes(name.toLowerCase()) ||
                    (f.label || '').includes(name)
                  );
                  
                  // 필드 렌더링 헬퍼 - 필드가 있으면 수정된 필드 사용, 없으면 undefined
                  const renderFieldSafe = (field: any) => {
                    if (!field) return null;
                    // 필드가 fields 배열에 있으면 수정된 버전 사용
                    const updatedField = fields.find((f: any) => 
                      (f.name === field.name && f.id === field.id) || 
                      f === field
                    ) || field;
                    return renderField(updatedField);
                  };
                  
                  const fAffiliation = findInFields('소속') || findInFields('affiliation') || (fields.length > 2 ? fields[2] : undefined);
                  const fPhone = findInFields('전화번호') || findInFields('phone') || (fields.length > 3 ? fields[3] : undefined);
                  const fName = findInFields('성명') || findInFields('name') || (fields.length > 4 ? fields[4] : undefined);
                  const fEmail = findInFields('이메일') || findInFields('email') || (fields.length > 5 ? fields[5] : undefined);
                  const fPosition = findInFields('직급') || findInFields('position') || (fields.length > 6 ? fields[6] : undefined);
                  const fAddress = findInFields('주소') || findInFields('address') || (fields.length > 7 ? fields[7] : undefined);
                  
                  // 직급 필드가 있으면 확실하게 text 타입으로 변경 및 placeholder 수정
                  if (fPosition) {
                    const posIdx = fields.findIndex((f: any) => f === fPosition || (f.name === fPosition.name && f.id === fPosition.id));
                    if (posIdx >= 0) {
                      fields[posIdx] = { 
                        ...(fPosition as any), 
                        type: 'text',
                        label: '직급', 
                        placeholder: '직급명',
                        options: undefined // select 옵션 제거
                      } as any;
                    }
                  }
                  
                  return (
                    <table className={styles.formTable}>
                      <tbody>
                        <tr className={styles.tableRow}>
                          <td className={styles.tableLabel}>
                            <span className={styles.required}>*</span>
                            부서명
                          </td>
                          <td className={styles.tableValue} colSpan={3}>
                            {fields.length > 0 && renderField(fields[0])}
                          </td>
                        </tr>
                        <tr className={styles.tableRow}>
                          <td className={styles.tableLabel}>
                            <span className={styles.required}>*</span>
                            소속
                          </td>
                          <td className={styles.tableValue}>
                            {renderFieldSafe(fAffiliation)}
                          </td>
                          <td className={styles.tableLabel}>
                            <span className={styles.required}>*</span>
                            전화번호
                          </td>
                          <td className={styles.tableValue}>
                            {renderFieldSafe(fPhone)}
                          </td>
                        </tr>
                        <tr className={styles.tableRow}>
                          <td className={styles.tableLabel}>
                            <span className={styles.required}>*</span>
                            성명
                          </td>
                          <td className={styles.tableValue}>
                            {renderFieldSafe(fName)}
                          </td>
                          <td className={styles.tableLabel}>
                            <span className={styles.required}>*</span>
                            이메일
                          </td>
                          <td className={styles.tableValue}>
                            {renderFieldSafe(fEmail)}
                          </td>
                        </tr>
                        <tr className={styles.tableRow}>
                          <td className={styles.tableLabel}>
                            <span className={styles.required}>*</span>
                            직급
                          </td>
                          <td className={styles.tableValue}>
                            {renderFieldSafe(fPosition)}
                          </td>
                          <td className={styles.tableLabel}>
                            <span className={styles.required}>*</span>
                            주소
                          </td>
                          <td className={styles.tableValue}>
                            {renderFieldSafe(fAddress)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  );
                })()}

                {/* 안내 문구 */}
                <div className={styles.businessCardNote}>
                  ※ 입사 후 2개월 차부터 신청이 가능합니다.
                  <br />※ 명함 제작은 회사에서 1회만 지원합니다.
                </div>
              </div>
            ) : template.name === "운영비 입금요청서" || template.name === "[운영비] 입금요청서" ? (
              // 운영비 입금요청서 레이아웃
              <div>
                <div className={styles.sectionTitle}>입금요청 상세내용</div>
                {(() => {
                  const f = (id: string, idx: number) =>
                    (Array.isArray(template.fields)
                      ? template.fields.find((x: any) => x.id === id) || template.fields[idx]
                      : undefined) as any;
                  const fDept = f('department', 0);
                  const fTrade = f('tradeName', 1);
                  const fCategory = f('category', 2);
                  const fDetails = f('details', 3);
                  const fBank = f('bankName', 4);
                  const fAccount = f('accountNumber', 5);
                  const fHolder = f('accountHolder', 6);
                  const fAmount = f('requestAmount', 7);
                  const fCost = f('costProcessing', 8);
                  const fNotes = f('notes', 9);
                  return (
                    <>
                      <table className={styles.formTable}>
                        <tbody>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel}>소속부서</td>
                            <td className={styles.tableValue}>{fDept && renderField(fDept)}</td>
                            <td className={styles.tableLabel}>상호명(거래처명)</td>
                            <td className={styles.tableValue}>{fTrade && renderField(fTrade)}</td>
                          </tr>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel}>구분</td>
                            <td className={styles.tableValue}>{fCategory && renderField(fCategory)}</td>
                            <td className={styles.tableLabel}>상세내역</td>
                            <td className={styles.tableValue}>{fDetails && renderField(fDetails)}</td>
                          </tr>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel}>은행명</td>
                            <td className={styles.tableValue}>{fBank && renderField(fBank)}</td>
                            <td className={styles.tableLabel}>계좌번호 - 제외</td>
                            <td className={styles.tableValue}>{fAccount && renderField(fAccount)}</td>
                          </tr>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel}>예금자명</td>
                            <td className={styles.tableValue}>{fHolder && renderField(fHolder)}</td>
                            <td className={styles.tableLabel}>요청금액</td>
                            <td className={styles.tableValue}>{fAmount && renderField(fAmount)}</td>
                          </tr>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel} >비용처리</td>
                            <td className={styles.tableValue} colSpan={3}>{fCost && renderField(fCost)}</td>
                          </tr>
                        </tbody>
                      </table>
                      <div className={styles.sectionTitle}>특이사항</div>
                      <table className={styles.formTable}>
                        <tbody>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableValue}>{fNotes && renderField(fNotes)}</td>
                          </tr>
                        </tbody>
                      </table>

                      {/* 안내 문구 */}
                      <div className={styles.businessCardNote} style={{ marginTop: '1.5rem' }}>
                        ※ 문자/고지서/이메일 청구서 수령 여부 사진 첨부
                      </div>
                    </>
                  );
                })()}
              </div>
            ) : (template.name?.includes('제휴') && (template.name?.includes('입금요청서') || template.name?.includes('환불요청서'))) ? (
              // 제휴 입/출금(환불) 요청서 레이아웃
              <div>
                <div className={styles.sectionTitle}>입금요청 상세내용</div>
                {(() => {
                  const findField = (candidates: string[]): any => {
                    if (!Array.isArray(template.fields)) return undefined as any;
                    return template.fields.find((x: any) => candidates.includes(x?.id) || candidates.includes(x?.name)) as any;
                  };

                  let fCategory = findField(['category']);
                  let fAffiliate = findField(['affiliateInstitutionName', 'partnerName']);
                  let fContact = findField(['contactMethod']);
                  let fTrade = findField(['tradeName']);
                  const fPeriod = findField(['contractPeriod']);
                  let fStart = findField(['contractStartDate']);
                  let fEnd = findField(['contractEndDate']);
                  let fBank = findField(['bankName']);
                  let fAccount = findField(['accountNumber']);
                  let fHolder = findField(['accountHolder']);
                  let fAmount = findField(['requestAmount','refundAmount']);
                  let fCost = findField(['costProcessing']);
                  const fPre = findField(['preIssuance']);
                  const fPreReason = findField(['preIssuanceReason']);
                  const fMonths = findField(['deductionMonths']);
                  let fNotes = findField(['notes','specialNotes','refundNotes']);
                  const isRefund = template.name?.includes('환불');
                  // 제휴기관명은 항상 텍스트 입력으로 표시
                  if (fAffiliate) {
                    (fAffiliate as any) = { ...(fAffiliate as any), type: 'text' } as any;
                  }
                  // 구분: 항상 셀렉트 박스로 강제 (요청 스펙)
                  if (!fCategory || (fCategory as any).type !== 'select') {
                    fCategory = {
                      id: 'category',
                      type: 'select',
                      options: ['네이버 카페', '네이버 밴드', '다음 카페', '기타']
                    } as any;
                  } else if (!(fCategory as any).options) {
                    (fCategory as any).options = ['네이버 카페', '네이버 밴드', '다음 카페', '기타'];
                  }
                  if (isRefund) {
                    // 보정: 필드가 템플릿에 없으면 기본 입력 필드 생성
                    // 환불요청서의 구분 옵션도 동일
                    if (!fCategory) fCategory = { id: 'category', type: 'select', options: ['네이버 카페', '네이버 밴드', '다음 카페', '기타'] } as any;
                    if (!fAffiliate) fAffiliate = { id: 'partnerName', type: 'text' } as any;
                    if (!fContact) fContact = { id: 'contactMethod', type: 'text' } as any;
                    if (!fTrade) fTrade = { id: 'tradeName', type: 'text' } as any;
                    if (!fStart) fStart = { id: 'contractStartDate', type: 'date' } as any;
                    if (!fEnd) fEnd = { id: 'contractEndDate', type: 'date' } as any;
                    if (!fBank) fBank = { id: 'bankName', type: 'text' } as any;
                    if (!fAccount) fAccount = { id: 'accountNumber', type: 'text' } as any;
                    if (!fHolder) fHolder = { id: 'accountHolder', type: 'text' } as any;
                    if (!fAmount) fAmount = { id: 'refundAmount', type: 'number' } as any;
                    if (!fCost) {
                      fCost = {
                        id: 'costProcessing',
                        type: 'radio',
                        options: [
                          '세금계산서 (VAT 10% 별도)',
                          '현금영수증 (지출증빙 / 227-88-03196)',
                          '기타 (특이사항 기재)'
                        ]
                      } as any;
                    }
                    if (!fNotes) {
                      fNotes = { id: 'notes', type: 'textarea', label: '특이사항' } as any;
                    }
                  }
                  return (
                    <>
                      <table className={styles.formTable}>
                        <tbody>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel}>구분</td>
                            <td className={styles.tableValue}>{fCategory && renderField(fCategory)}</td>
                            <td className={styles.tableLabel}>제휴기관명</td>
                            <td className={styles.tableValue}>{fAffiliate && renderField(fAffiliate)}</td>
                          </tr>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel}>관계자 연락수단</td>
                            <td className={styles.tableValue}>{fContact && renderField(fContact)}</td>
                            <td className={styles.tableLabel}>상호명(거래처명)</td>
                            <td className={styles.tableValue}>{fTrade && renderField(fTrade)}</td>
                          </tr>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel}>계약기간</td>
                            <td className={styles.tableValue} colSpan={3}>
                              {fPeriod ? (
                                renderField(fPeriod)
                              ) : (
                                <div className={styles.dateRangeRow}>
                                  {fStart && renderField({ ...fStart, type: 'date' })}
                                  <span className={styles.dateRangeSeparator}>~</span>
                                  {fEnd && renderField({ ...fEnd, type: 'date' })}
                                </div>
                              )}
                            </td>
                          </tr>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel}>은행명</td>
                            <td className={styles.tableValue}>{fBank && renderField({ ...fBank, type: 'text' })}</td>
                            <td className={styles.tableLabel}>계좌번호 - 제외</td>
                            <td className={styles.tableValue}>{fAccount && renderField(fAccount)}</td>
                          </tr>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel}>예금자명</td>
                            <td className={styles.tableValue}>{fHolder && renderField(fHolder)}</td>
                            <td className={styles.tableLabel}>{isRefund ? '환불금액' : '요청금액'}</td>
                            <td className={styles.tableValue}>{fAmount && renderField(fAmount)}</td>
                          </tr>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel}>비용처리</td>
                            <td className={styles.tableValue} colSpan={3}>{fCost && renderField(fCost)}</td>
                          </tr>
                        </tbody>
                      </table>

                      {!isRefund && (
                        <>
                          <div className={styles.sectionTitle}>세금계산서 선택 시 선발행 유무</div>
                          <table className={styles.formTable}>
                            <tbody>
                              <tr className={styles.tableRow}>
                                <td className={styles.tableValue}>
                                  {fPre && renderField(fPre)}
                                </td>
                                <td className={styles.tableValue}>
                                  {fPreReason && renderField(fPreReason)}
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </>
                      )}

                      <div className={styles.sectionTitle}>공제 적용 월 선택</div>
                      <table className={styles.formTable}>
                        <tbody>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableValue}>
                              {fMonths && renderField(fMonths)}
                            </td>
                          </tr>
                        </tbody>
                      </table>

                      <div className={styles.sectionTitle}>특이사항</div>
                      <table className={styles.formTable}>
                        <tbody>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableValue}>{fNotes && renderField(fNotes)}</td>
                          </tr>
                        </tbody>
                      </table>

                      {/* 안내 문구 */}
                      {isRefund ? (
                        <div className={styles.businessCardNote} style={{ marginTop: '1.5rem' }}>
                          ※ 제휴 계약서를 작성하여 첨부해주세요. (한평생교육 / 227-88-03196)
                          <br />
                          ※ 공제 적용 월 선택은 계약 기간과 관계없이 익월부터 적용합니다.
                          <br />
                          ※ 입금요청 작성이 완료되면 회계팀 확인 후 월, 수, 금 일주일에 총 3번 일괄처리 되오니 양해 부탁드립니다.
                        </div>
                      ) : (
                        <div className={styles.businessCardNote} style={{ marginTop: '1.5rem' }}>
                          ※ 제휴 계약서를 작성하여 첨부해주세요. (한평생교육 / 227-88-03196)
                          <br />
                          ※ 상호명(거래처명)은 사업자등록증에 기재되어 있는 거래처명을 뜻합니다. (제휴기관명과 다를 수 있음)
                          <br />
                          ※ 선택한 공제 적용 월의 급여명세서에 해당 금액이 반영되어 공제 처리됩니다.
                          <br />
                          (재계약 건의 경우, 전 계약과 동일한 공제 적용 월 중복 선택은 허용되지 않습니다)
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            ) : template.name === "법인카드 사용내역 제출서" ? (
              // 법인카드 사용내역 제출서 레이아웃
              <div>
                {(() => {
                  const rows = 10;
                  const deptOptions = [
                    { label: "브랜드마케팅본부", value: "브랜드마케팅본부" },
                    { label: "경영지원본부", value: "경영지원본부" },
                    { label: "에듀바이저스", value: "에듀바이저스" },
                  ];

                  // 합계 계산 (명확한 타입 지정)
                  const total: number = Array.from({ length: rows }).reduce<number>((acc: number, _: unknown, i: number) => {
                    const v = String(formData[`corpCard_${i}_amount`] || "").replace(/,/g, "");
                    const n = Number(v || 0);
                    return acc + (isNaN(n) ? 0 : n);
                  }, 0);

                  return (
                    <table className={styles.formTable}>
                      <tbody>
                        <tr className={styles.tableRow}>
                          <td className={styles.tableLabel}>결제일</td>
                          <td className={styles.tableLabel}>카드번호 뒷 4자리</td>
                          <td className={styles.tableLabel}>사용부서</td>
                          <td className={styles.tableLabel}>사용자</td>
                          <td className={styles.tableLabel}>상호명(거래처명)</td>
                          <td className={styles.tableLabel}>세부내용</td>
                          <td className={styles.tableLabel}>금액</td>
                        </tr>
                        {Array.from({ length: rows }).map((_, i) => (
                          <tr className={styles.tableRow} key={`corp-row-${i}`}>
                            <td className={styles.tableValue}>
                              <input
                                type="date"
                                className={styles.input}
                                value={formData[`corpCard_${i}_date`] || ""}
                                onChange={(e) => handleFieldChange(`corpCard_${i}_date`, e.target.value)}
                              />
                            </td>
                            <td className={styles.tableValue}>
                              <input
                                type="text"
                                className={styles.input}
                                placeholder="4자리"
                                value={formData[`corpCard_${i}_last4`] || ""}
                                onChange={(e) => handleFieldChange(`corpCard_${i}_last4`, e.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
                              />
                            </td>
                            <td className={styles.tableValue}>
                              <select
                                className={styles.select}
                                value={formData[`corpCard_${i}_dept`] || ""}
                                onChange={(e) => handleFieldChange(`corpCard_${i}_dept`, e.target.value)}
                              >
                                <option value="">-</option>
                                {deptOptions.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className={styles.tableValue}>
                              <input
                                type="text"
                                className={styles.input}
                                value={formData[`corpCard_${i}_user`] || ""}
                                onChange={(e) => handleFieldChange(`corpCard_${i}_user`, e.target.value)}
                              />
                            </td>
                            <td className={styles.tableValue}>
                              <input
                                type="text"
                                className={styles.input}
                                value={formData[`corpCard_${i}_merchant`] || ""}
                                onChange={(e) => handleFieldChange(`corpCard_${i}_merchant`, e.target.value)}
                              />
                            </td>
                            <td className={styles.tableValue}>
                              <input
                                type="text"
                                className={styles.input}
                                value={formData[`corpCard_${i}_details`] || ""}
                                onChange={(e) => handleFieldChange(`corpCard_${i}_details`, e.target.value)}
                              />
                            </td>
                            <td className={styles.tableValue}>
                              <input
                                type="text"
                                className={styles.input}
                                value={formData[`corpCard_${i}_amount`] || ""}
                                onChange={(e) => handleFieldChange(`corpCard_${i}_amount`, formatCurrency(e.target.value))}
                              />
                            </td>
                          </tr>
                        ))}
                        <tr className={styles.tableRow}>
                          <td className={styles.tableLabel} colSpan={6} style={{ textAlign: 'right', fontWeight: 700 }}>
                            합계
                          </td>
                          <td className={styles.tableValue}>
                            <input
                              type="text"
                              readOnly
                              className={styles.input}
                              value={formatCurrency(total)}
                            />
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  );
                })()}
                
                {/* 안내 문구 */}
                <div className={styles.businessCardNote} style={{ marginTop: '1.5rem' }}>
                  ※ 제출 안내<br/>
                  - 법인카드 사용 영수증은 반드시 전자결재에 첨부파일로 업로드해 주세요. (스캔 또는 사진 가능)<br/>
                  - 결제한 해당 월의 사용내역은 그 달 안에 제출해 주시기 바랍니다.
                </div>
              </div>
            ) : template.name === "[적립금] 지출결의서" ? (
              // 적립금 지출결의서 레이아웃
              <div>
                <div className={styles.sectionTitle}>문제건 상세내용(학습자)</div>
                {(() => {
                  const f = (id: string, idx: number) =>
                    (Array.isArray(template.fields)
                      ? template.fields.find((x: any) => x.id === id) || template.fields[idx]
                      : undefined) as any;
                  const fStudent = f('studentName', 0);
                  const fContact = f('contactNumber', 1);
                  const fCourse = f('progressCourse', 2);
                  const fSummary = f('contentSummary', 3);
                  const fUnit = f('unitPrice', 4);
                  const fCount = f('subjectCount', 5);
                  const fAmount = f('requestAmount', 6);
                  const fBank = f('bankName', 7);
                  const fAccount = f('accountNumber', 8);
                  const fDepositor = f('depositorName', 9);
                  return (
                    <>
                      <table className={styles.formTable}>
                        <tbody>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel}>학생 성함</td>
                            <td className={styles.tableValue}>{fStudent && renderField(fStudent)}</td>
                            <td className={styles.tableLabel}>연락처</td>
                            <td className={styles.tableValue}>{fContact && renderField(fContact)}</td>
                            <td className={styles.tableLabel}>진행과정</td>
                            <td className={styles.tableValue}>{fCourse && renderField(fCourse)}</td>
                          </tr>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel}>내용 정리</td>
                            <td className={styles.tableValue} colSpan={5}>{fSummary && renderField(fSummary)}</td>
                          </tr>
                        </tbody>
                      </table>

                      <div className={styles.sectionTitle}>지출 은행(본인)</div>
                      <table className={styles.formTable}>
                        <tbody>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel}>단가</td>
                            <td className={styles.tableValue}>{fUnit && renderField(fUnit)}</td>
                            <td className={styles.tableLabel}>과목 수</td>
                            <td className={styles.tableValue}>{fCount && renderField(fCount)}</td>
                            <td className={styles.tableLabel}>요청 금액</td>
                            <td className={styles.tableValue}>{fAmount && renderField(fAmount)}</td>
                          </tr>
                          <tr className={styles.tableRow}>
                            <td className={styles.tableLabel}>은행명</td>
                            <td className={styles.tableValue}>{fBank && renderField(fBank)}</td>
                            <td className={styles.tableLabel}>계좌번호 - 제외</td>
                            <td className={styles.tableValue}>{fAccount && renderField(fAccount)}</td>
                            <td className={styles.tableLabel}>입금자명</td>
                            <td className={styles.tableValue}>{fDepositor && renderField(fDepositor)}</td>
                          </tr>
                        </tbody>
                      </table>

                      {/* 안내 문구 */}
                      <div className={styles.businessCardNote} style={{ marginTop: '1.5rem' }}>
                        ※ 내용정리 - 육하원칙에 따라 상황과 처리 방식을 정확히 적어주세요.
                        <br />
                        ※ 지출 은행은 본인 계좌를 적어야 합니다.
                        <br />
                        ※ 학습플랜 첨부하지 않을 경우 반려됩니다.
                      </div>
                    </>
                  );
                })()}
              </div>
            ) : template.name === "퇴사확정일 요청서" ? (
              // 퇴사확정일 요청서 특별 레이아웃
              <div>
                {/* 퇴사확정일 요청 상세내용 섹션 */}
                <div className={styles.sectionTitle}>
                  퇴사확정일 요청 상세내용
                </div>
                <table className={styles.formTable}>
                  <tbody>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>
                        <span className={styles.required}>*</span>
                        사업단/부서
                      </td>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 0 &&
                          renderField(template.fields[0])}
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>
                        <span className={styles.required}>*</span>
                        입사일자
                      </td>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 1 &&
                          renderField(template.fields[1])}
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>
                        <span className={styles.required}>*</span>
                        인수인계 기간
                      </td>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 2 &&
                          renderField(template.fields[2])}
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>
                        <span className={styles.required}>*</span>
                        퇴사 후 연락처
                      </td>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 3 &&
                          renderField(template.fields[3])}
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>
                        <span className={styles.required}>*</span>
                        퇴사사유
                      </td>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 4 &&
                          renderField(template.fields[4])}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* 퇴사 전 유무 및 점검사항 섹션 */}
                <div className={styles.sectionTitle}>
                  퇴사 전 유무 및 점검사항
                </div>
                <table className={styles.formTable}>
                  <tbody>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>항목</td>
                      <td className={styles.tableLabel}>이행</td>
                      <td className={styles.tableLabel}>미이행</td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>학생관리파일</td>
                      <td className={styles.tableValue}>
                        <label className={styles.radioLabel}>
                          <input
                            type="radio"
                            name="student_management_file"
                            value="completed"
                            checked={(formData["student_management_file"] || "") === "completed"}
                            onChange={() =>
                              handleFieldChange(
                                "student_management_file",
                                "completed"
                              )
                            }
                            disabled={readonly}
                            className={styles.checkbox}
                          />
                          <span>이행</span>
                        </label>
                      </td>
                      <td className={styles.tableValue}>
                        <label className={styles.radioLabel}>
                          <input
                            type="radio"
                            name="student_management_file"
                            value="not_completed"
                            checked={formData["student_management_file"] === "not_completed"}
                            onChange={() =>
                              handleFieldChange(
                                "student_management_file",
                                "not_completed"
                              )
                            }
                            disabled={readonly}
                            className={styles.checkbox}
                          />
                          <span>미이행</span>
                        </label>
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>
                        영업 및 상담용 DB관리파일
                      </td>
                      <td className={styles.tableValue}>
                        <label className={styles.radioLabel}>
                          <input
                            type="radio"
                            name="sales_db_file"
                            value="completed"
                            checked={(formData["sales_db_file"] || "") === "completed"}
                            onChange={() =>
                              handleFieldChange("sales_db_file", "completed")
                            }
                            disabled={readonly}
                            className={styles.checkbox}
                          />
                          <span>이행</span>
                        </label>
                      </td>
                      <td className={styles.tableValue}>
                        <label className={styles.radioLabel}>
                          <input
                            type="radio"
                            name="sales_db_file"
                            value="not_completed"
                            checked={formData["sales_db_file"] === "not_completed"}
                            onChange={() =>
                              handleFieldChange(
                                "sales_db_file",
                                "not_completed"
                              )
                            }
                            disabled={readonly}
                            className={styles.checkbox}
                          />
                          <span>미이행</span>
                        </label>
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>학습플랜</td>
                      <td className={styles.tableValue}>
                        <label className={styles.radioLabel}>
                          <input
                            type="radio"
                            name="learning_plan"
                            value="completed"
                            checked={(formData["learning_plan"] || "") === "completed"}
                            onChange={() =>
                              handleFieldChange("learning_plan", "completed")
                            }
                            disabled={readonly}
                            className={styles.checkbox}
                          />
                          <span>이행</span>
                        </label>
                      </td>
                      <td className={styles.tableValue}>
                        <label className={styles.radioLabel}>
                          <input
                            type="radio"
                            name="learning_plan"
                            value="not_completed"
                            checked={formData["learning_plan"] === "not_completed"}
                            onChange={() =>
                              handleFieldChange(
                                "learning_plan",
                                "not_completed"
                              )
                            }
                            disabled={readonly}
                            className={styles.checkbox}
                          />
                          <span>미이행</span>
                        </label>
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>
                        근무 중 모든 매출파일
                      </td>
                      <td className={styles.tableValue}>
                        <label className={styles.radioLabel}>
                          <input
                            type="radio"
                            name="sales_files"
                            value="completed"
                            checked={(formData["sales_files"] || "") === "completed"}
                            onChange={() =>
                              handleFieldChange("sales_files", "completed")
                            }
                            disabled={readonly}
                            className={styles.checkbox}
                          />
                          <span>이행</span>
                        </label>
                      </td>
                      <td className={styles.tableValue}>
                        <label className={styles.radioLabel}>
                          <input
                            type="radio"
                            name="sales_files"
                            value="not_completed"
                            checked={formData["sales_files"] === "not_completed"}
                            onChange={() =>
                              handleFieldChange("sales_files", "not_completed")
                            }
                            disabled={readonly}
                            className={styles.checkbox}
                          />
                          <span>미이행</span>
                        </label>
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>전 학생 카톡 캡쳐본</td>
                      <td className={styles.tableValue}>
                        <label className={styles.radioLabel}>
                          <input
                            type="radio"
                            name="kakao_screenshots"
                            value="completed"
                            checked={(formData["kakao_screenshots"] || "") === "completed"}
                            onChange={() =>
                              handleFieldChange(
                                "kakao_screenshots",
                                "completed"
                              )
                            }
                            disabled={readonly}
                            className={styles.checkbox}
                          />
                          <span>이행</span>
                        </label>
                      </td>
                      <td className={styles.tableValue}>
                        <label className={styles.radioLabel}>
                          <input
                            type="radio"
                            name="kakao_screenshots"
                            value="not_completed"
                            checked={
                              formData["kakao_screenshots"] === "not_completed"
                            }
                            onChange={() =>
                              handleFieldChange(
                                "kakao_screenshots",
                                "not_completed"
                              )
                            }
                            disabled={readonly}
                            className={styles.checkbox}
                          />
                          <span>미이행</span>
                        </label>
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* 업무 인수인계 내용 섹션 */}
                <div className={styles.sectionTitle}>업무 인수인계 내용</div>
                <table className={styles.formTable}>
                  <tbody>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>
                        <span className={styles.required}>*</span>
                        업무 인수인계 내용
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 10 &&
                          renderField(template.fields[10])}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* 안내 문구 */}
                <div className={styles.resignationNote}>
                  ※ 인수인계 규정 서류 첨부가 안 될 시 반려됩니다.
                </div>
              </div>
            ) : template.name === "인수인계 요청서" ? (
              // 인수인계 요청서 특별 레이아웃
              <div>
                {/* 인수인계 인적사항 섹션 */}
                <div className={styles.sectionTitle}>인수인계 인적사항</div>
                <table className={styles.formTable}>
                  <tbody>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>인수자</td>
                      <td className={styles.tableLabel}>인계자</td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>이름</td>
                      <td className={styles.tableLabel}>이름</td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 0 &&
                          renderField(template.fields[0])}
                      </td>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 3 &&
                          renderField(template.fields[3])}
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>부서/직급</td>
                      <td className={styles.tableLabel}>부서/직급</td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 1 &&
                          renderField(template.fields[1])}
                      </td>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 4 &&
                          renderField(template.fields[4])}
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>업무내용</td>
                      <td className={styles.tableLabel}>업무내용</td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 2 &&
                          renderField(template.fields[2])}
                      </td>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 5 &&
                          renderField(template.fields[5])}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* 인수인계 체크리스트 섹션 */}
                <div className={styles.sectionTitle}>인수인계 체크리스트</div>
      

                {/* 안내 문구 */}
                <div className={styles.handoverNote}>
                  <span className={styles.handoverNoteText}>* 인수인계 요청서 승인 시 아래 목록을 참고하여 완료 후
                  퇴사확정 요청서를 상신할 수 있습니다.<br/><br/></span>
                  - 학생관리파일<br/>
                  - 영업 및 상담용 DB관리파일<br/>
                  - 학습플랜 (인계자 점검 후 인수자 재점검)<br/>
                  - 근무 중 모든 매출파일<br/>
                  - 전 학생 카톡 캡쳐본(이미지 파일별 이름 정리)<br/>
                  - 인수인계 내용 확인서명<br/>
                  - 학생관리파일

                </div>
              </div>
            ) : template.name === "근태사유서" ? (
              // 근태사유서 특별 레이아웃
              <div>
                <table className={styles.formTable}>
                  <tbody>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableLabel}>
                        <span className={styles.required}>*</span>
                        날짜
                      </td>
                      <td className={styles.tableLabel}>
                        <span className={styles.required}>*</span>
                        구분
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 0 &&
                          renderField(template.fields[0])}
                      </td>
                      <td className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 1 &&
                          renderField(template.fields[1])}
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td colSpan={2} className={styles.tableLabel}>
                        <span className={styles.required}>*</span>
                        {Array.isArray(template.fields) &&
                        template.fields.length > 2
                          ? template.fields[2].label || template.fields[2].name
                          : "사유"}
                      </td>
                    </tr>
                    <tr className={styles.tableRow}>
                      <td colSpan={2} className={styles.tableValue}>
                        {Array.isArray(template.fields) &&
                          template.fields.length > 2 &&
                          renderField(template.fields[2])}
                      </td>
                    </tr>
                  </tbody>
                </table>
                <div className={styles.businessCardNote} style={{ marginTop: '1.5rem' }}>
                  ※ 사유가 병원 방문이라면 진료 확인서 또는 처방전을 첨부해 주세요
                </div>
              </div>
            ) : (
              // 일반 양식 레이아웃
              <table className={styles.formTable}>
                <tbody>
                  {Array.isArray(template.fields) &&
                    template.fields.map((field, index) => {
                      const isDisplay = ["header", "paragraph", "divider", "spacer"].includes(
                        field.type as any
                      );
                      if (isDisplay) {
                        return (
                          <tr key={field.id || `field-${index}`} className={styles.tableRow}>
                            <td className={styles.tableValue} colSpan={2}>
                              {renderField(field)}
                            </td>
                          </tr>
                        );
                      }
                      // 휴가신청서의 경우 특정 필드 label 변경
                      let displayLabel = field.label || field.name;
                      if (template.name === "휴가신청서") {
                        if (displayLabel === "휴가사유를 입력해주세요" || 
                            (field.id === "leaveReason" || field.name === "leaveReason")) {
                          displayLabel = "휴가 사유";
                        }
                      }
                      
                      return (
                        <tr key={field.id || `field-${index}`} className={styles.tableRow}>
                          <td className={styles.tableLabel}>
                            {field.required && (
                              <span className={styles.required}>*</span>
                            )}
                            {displayLabel}
                          </td>
                          <td className={styles.tableValue}>
                            {renderField(field)}
                            {errors[field.name] && (
                              <div className={styles.errorMessage}>
                                {errors[field.name]}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            )}
            
            {/* 휴가신청서 안내 문구 */}
            {template.name === "휴가신청서" && (
              <div className={styles.businessCardNote} style={{ marginTop: '1.5rem' }}>
                [예비군/민방위 신청시] 통지서 스캔하여 파일 첨부<br/>
                [경조휴가 신청시] 증빙서류 스캔하여 파일 첨부 (예: 청첩장 등본 등)
              </div>
            )}
          </div>

          {/* 첨부파일 안내 */}
          {template.required_attachments &&
            template.required_attachments.length > 0 && (
              <div className={styles.attachmentGuide}>
                <h4>첨부파일 안내</h4>
                <ul>
                  {template.required_attachments.map((attachment, index) => (
                    <li key={index}>{attachment}</li>
                  ))}
                </ul>
              </div>
            )}

          {/* 파일 첨부 영역 - 읽기 전용 모드에서는 숨김 */}
          {!readonly && (
            <div className={styles.fileUploadSection}>
              <div className={styles.fileUploadHeader}>
                <label className={styles.fileUploadLabel}>
                  파일첨부
                  <Info size={14} className={styles.infoIcon} />
                </label>
              </div>
              <div
                className={`${styles.fileUploadArea} ${
                  isDragOver ? styles.dragOver : ""
                } ${isUploading ? styles.uploading : ""}`}
                onDragOver={handleDragOver}
                onDragEnter={handleDragEnter}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                <input
                  type="file"
                  multiple
                  onChange={handleFileUpload}
                  className={styles.fileInput}
                  disabled={readonly || isUploading}
                />
                <div className={styles.fileUploadContent}>
                  <Upload size={24} className={styles.uploadIcon} />
                  <p>이 곳에 파일을 드래그 하세요. 또는 파일선택</p>
                  <p className={styles.fileLimit}>최대 10MB까지 업로드 가능</p>
                </div>
              </div>
            </div>
          )}

          {/* 첨부된 파일 목록 - 항상 표시 */}
          {attachedFiles.length > 0 && (
            <div className={styles.attachedFiles}>
              <div className={styles.fileUploadHeader}>
                <label className={styles.fileUploadLabel}>첨부파일</label>
              </div>
              {attachedFiles.map((file, index) => (
                <div key={index} className={styles.attachedFile}>
                  <div className={styles.fileIcon}>
                    <FileText size={16} />
                  </div>
                  <div className={styles.fileInfo}>
                    <span className={styles.fileName}>
                      {(file as any).uploadedInfo?.originalName || file.name}
                    </span>
                    <span className={styles.fileSize}>
                      (
                      {formatFileSize(
                        (file as any).uploadedInfo?.size || file.size
                      )}
                      )
                    </span>
                  </div>
                  {(file as any).uploadedInfo ? (
                    <div className={styles.fileActions}>
                      <button
                        onClick={() => {
                          const uploadedInfo = (file as any).uploadedInfo;
                          if (uploadedInfo?.path) {
                            const downloadUrl = `/api/download?path=${encodeURIComponent(
                              uploadedInfo.path
                            )}&name=${encodeURIComponent(
                              uploadedInfo.originalName
                            )}`;
                            window.open(downloadUrl, "_blank");
                          }
                        }}
                        className={styles.downloadButton}
                        title="다운로드"
                      >
                        <Download size={14} />
                      </button>
                    </div>
                  ) : (
                    <span className={styles.uploadPending}>
                      ⏳ 업로드 중...
                    </span>
                  )}
                  {!readonly && (
                    <button
                      onClick={() => removeFile(index)}
                      className={styles.removeFileButton}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 우측 사이드바 - 결재선 */}
        <div className={styles.sidebar}>
          <div className={styles.sidebarTabs}>
            <button className={`${styles.sidebarTab} ${styles.activeTab}`}>
              결재선
            </button>
          </div>

          <div className={styles.approvalFlow}>
            {/* 기안자 */}
            <div className={styles.approvalStep}>
              <div className={styles.approverAvatar}>
                <User size={20} />
              </div>
              <div className={styles.approverDetails}>
                <div className={styles.approverName}>
                  {documentInfo?.applicant_name || user?.name || "작성자"}
                </div>
               
                <div className={styles.approvalStatus}>기안</div>
              </div>
            </div>

            {/* 동적 결재선 */}
            {Array.isArray(approvalSteps) &&
              approvalSteps.map((step, index) => {
                // candidates에서 먼저 확인
                let approverName = candidateNamesByStep[index];
                let approverDept = candidateDeptsByStep[index];
                
                // candidates에서 못 찾았으면 step의 정보 활용
                if (!approverName) {
                  const candidates = (template as any)?.approval_flow?.candidates || [];
                  const stepCandidates = Array.isArray(candidates) && candidates.length > index ? candidates[index] : [];
                  
                  // stepCandidates에서 첫 번째 사용자 ID로 조회 시도
                  if (stepCandidates.length > 0) {
                    const userId = stepCandidates[0];
                    // 이미 로드된 candidates가 있으면 사용, 없으면 임시로 ID 표시
                    approverName = userId; // 나중에 매핑될 때까지 임시로 ID 표시
                  } else {
                    // step.approver_id나 step.name 확인
                    approverName = (step as any).approver_id || (step as any).name || "승인자";
                  }
                }
                
                // 부서도 확인
                if (!approverDept) {
                  const approverType = (step as any).approverType || (step as any).approver_type || "";
                  const approverInfo = getApproverInfo(approverType);
                  approverDept = approverInfo.dept || "부서";
                }
                
                // 디버깅 로그 (필요시 주석 해제)
                // console.log(`[ApprovalFormRenderer] 사이드바 단계 ${index + 1}:`, {
                //   step,
                //   candidateName: candidateNamesByStep[index],
                //   candidateDept: candidateDeptsByStep[index],
                //   finalName: approverName,
                //   finalDept: approverDept,
                // });

                // approverType 기반 부서/직책 표기
                const approverType = (step as any).approverType || (step as any).approver_type || "";
                const approverInfo = getApproverInfo(approverType);
                const title = getApproverTitle(approverType);
                // approverDept는 위에서 이미 설정됨

                // 승인 이력에서 해당 승인자의 상태 확인
                const approvalHistory = documentInfo?.approval_history || [];
                
                // step_order로 매칭: 배열 인덱스 + 1을 step_order로 사용 (1부터 시작)
                const stepOrder = index + 1;
                
                const approverHistory = approvalHistory.find((history) => {
                  if (
                    history.action !== "approve" &&
                    history.action !== "reject"
                  ) {
                    return false;
                  }

                  // step_order로 매칭
                  const historyStepOrder = (history as any).step_order;
                  return historyStepOrder === stepOrder;
                });

                let statusText = "결재 대기";
                let statusClass = "";
                let approvalDate = "";

                if (approverHistory?.created_at) {
                  const date = new Date(approverHistory.created_at);
                  approvalDate = `${date.getFullYear()}. ${String(
                    date.getMonth() + 1
                  ).padStart(2, "0")}. ${String(date.getDate()).padStart(
                    2,
                    "0"
                  )}.`;

                  if (approverHistory.action === "approve") {
                    statusText = "결재 승인";
                    statusClass = styles.approved;
                  } else if (approverHistory.action === "reject") {
                    statusText = "결재 반려";
                    statusClass = styles.rejected;
                  }
                } else if (index === 0 && !approvalDate) {
                  statusText = "결재 대기";
                }

                return (
                  <div key={index}>
                    <div className={styles.approvalArrow}>↓</div>
                    <div className={`${styles.approvalStep} ${statusClass}`}>
                      <div className={styles.approverAvatar}>
                        <User size={20} />
                      </div>
                      <div className={styles.approverDetails}>
                        <div className={styles.approverName}>{approverName}</div>
                        <div className={styles.approverDept}>{approverDept}</div>
                        <div className={styles.approvalStatus}>
                          {statusText}
                          {approvalDate && ` ${approvalDate}`}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      </div>

      {/* 하단 액션 바 - 읽기 전용이 아닐 때만 표시 */}
      {!readonly && (
        <div className={styles.bottomActions}>
          <div className={styles.leftActions}>
            <button
              className={styles.actionButton}
              onClick={() => handleSubmit("submit")}
              disabled={isSubmitting}
            >
              <Send size={16} />
              {isSubmitting ? "제출 중..." : "결재요청"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
