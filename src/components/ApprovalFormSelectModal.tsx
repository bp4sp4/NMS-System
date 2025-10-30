"use client";

import { useState, useEffect } from "react";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { X, Search, Folder, FileText, Star, Plus } from "lucide-react";
import Image from "next/image";
import styles from "./ApprovalFormSelectModal.module.css";
import type {
  FormTemplate,
  FormField,
  ApprovalFlow,
  ApprovalStep,
} from "@/types/approval";

interface ApprovalFormSelectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (template: FormTemplate) => void;
  userBranch?: string;
  userId?: string;
}

export default function ApprovalFormSelectModal({
  isOpen,
  onClose,
  onSelect,
  userBranch = "전체",
  userId,
}: ApprovalFormSelectModalProps) {
  const [templates, setTemplates] = useState<FormTemplate[]>([]);
  const [filteredTemplates, setFilteredTemplates] = useState<FormTemplate[]>(
    []
  );
  const [selectedTemplate, setSelectedTemplate] = useState<FormTemplate | null>(
    null
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(
    new Set()
  );
  const [favoriteForms, setFavoriteForms] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [approvalPreset, setApprovalPreset] = useState<string>("");

  const approvalPresets: Record<string, any> = {
    basic: { steps: [ { step: 1, approverType: "general_manager", required: true }, { step: 2, approverType: "ceo", required: true } ] },
    simple: { steps: [ { step: 1, approverType: "general_manager", required: true } ] },
    finance: { steps: [ { step: 1, approverType: "finance_manager", required: true }, { step: 2, approverType: "general_manager", required: true }, { step: 3, approverType: "ceo", required: true } ] },
  };

  // 안전한 JSON 파서 (문자열이면 파싱, 아니면 기본값 반환)
  const safeParseJson = <T,>(value: any, fallback: T): T => {
    if (value == null) return fallback;
    if (Array.isArray(fallback) && Array.isArray(value)) return value as T;
    if (typeof value === "object" && !Array.isArray(value)) return value as T;
    if (typeof value === "string") {
      try {
        const parsed = JSON.parse(value);
        return parsed ?? fallback;
      } catch {
        return fallback;
      }
    }
    return fallback;
  };

  // 부서별 필터링된 양식 로드
  useEffect(() => {
    if (isOpen) {
      loadTemplates();
      loadFavoriteForms();
    }
  }, [isOpen, userBranch]);

  // 검색어에 따른 필터링
  useEffect(() => {
    if (searchTerm.trim() === "") {
      setFilteredTemplates(templates);
    } else {
      const filtered = templates.filter(
        (template) =>
          template.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          template.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
          template.description.toLowerCase().includes(searchTerm.toLowerCase())
      );
      setFilteredTemplates(filtered);
    }
  }, [searchTerm, templates]);

  const loadTemplates = async () => {
    setLoading(true);
    try {
      logger.log("양식 로드 시작...");
      logger.log("Supabase 인스턴스:", supabase);

      // 임시 데이터를 먼저 설정 (항상 표시되도록)
      const tempData: FormTemplate[] = [
        // 출장 카테고리
        {
          id: "temp-1",
          name: "출장신청",
          category: "출장",
          description: "직원 출장 신청서",
          fields: [
            {
              name: "destination",
              type: "text" as const,
              label: "출장지",
              required: true,
            },
            {
              name: "startDate",
              type: "date" as const,
              label: "출장 시작일",
              required: true,
            },
            {
              name: "endDate",
              type: "date" as const,
              label: "출장 종료일",
              required: true,
            },
            {
              name: "purpose",
              type: "textarea" as const,
              label: "출장 목적",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 2, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-2",
          name: "출장업무 보고서",
          category: "출장",
          description: "출장 완료 후 업무 보고서",
          fields: [
            {
              name: "destination",
              type: "text" as const,
              label: "출장지",
              required: true,
            },
            {
              name: "startDate",
              type: "date" as const,
              label: "출장 시작일",
              required: true,
            },
            {
              name: "endDate",
              type: "date" as const,
              label: "출장 종료일",
              required: true,
            },
            {
              name: "workContent",
              type: "textarea" as const,
              label: "출장 업무 내용",
              required: true,
            },
            {
              name: "results",
              type: "textarea" as const,
              label: "출장 성과 및 결과",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 2, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        // 인사 카테고리
        {
          id: "temp-3",
          name: "휴가신청서",
          category: "인사",
          description: "직원 휴가 신청서",
          fields: [
            {
              name: "leaveType",
              type: "select" as const,
              label: "휴가 종류",
              required: true,
              options: ["연차", "반차", "병가", "경조사", "기타"],
            },
            {
              name: "leavePeriod",
              type: "dateRange" as const,
              label: "휴가 기간",
              required: true,
            },
            {
              name: "reason",
              type: "textarea" as const,
              label: "휴가 사유",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 2,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-4",
          name: "근태사유서",
          category: "인사",
          description: "지각, 조퇴, 결근 등 근태 이상 사유서",
          fields: [
            {
              name: "attendanceType",
              type: "select" as const,
              label: "근태 유형",
              required: true,
              options: ["지각", "조퇴", "결근", "외출", "기타"],
            },
            {
              name: "date",
              type: "date" as const,
              label: "해당 일자",
              required: true,
            },
            {
              name: "reason",
              type: "textarea" as const,
              label: "사유",
              required: true,
            },
            {
              name: "prevention",
              type: "textarea" as const,
              label: "재발 방지 대책",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 2, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 3,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-5",
          name: "인수인계요청서",
          category: "인사",
          description: "업무 인수인계 요청서",
          fields: [
            {
              name: "handoverType",
              type: "select" as const,
              label: "인수인계 유형",
              required: true,
              options: ["부서이동", "직책변경", "휴직", "퇴사", "기타"],
            },
            {
              name: "effectiveDate",
              type: "date" as const,
              label: "인수인계 일자",
              required: true,
            },
            {
              name: "handoverContent",
              type: "textarea" as const,
              label: "인수인계 업무 내용",
              required: true,
            },
            {
              name: "handoverPerson",
              type: "text" as const,
              label: "인수인계자",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 2, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 4,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-6",
          name: "퇴사확정일 요청서",
          category: "인사",
          description: "퇴사 확정일 요청서",
          fields: [
            {
              name: "resignationDate",
              type: "date" as const,
              label: "퇴사 예정일",
              required: true,
            },
            {
              name: "reason",
              type: "textarea" as const,
              label: "퇴사 사유",
              required: true,
            },
            {
              name: "handoverPlan",
              type: "textarea" as const,
              label: "업무 인수인계 계획",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 2, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 5,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-7",
          name: "명함신청서",
          category: "인사",
          description: "명함 제작 신청서",
          fields: [
            {
              name: "quantity",
              type: "number" as const,
              label: "수량",
              required: true,
            },
            {
              name: "position",
              type: "text" as const,
              label: "직책",
              required: true,
            },
            {
              name: "department",
              type: "text" as const,
              label: "부서",
              required: true,
            },
            {
              name: "phone",
              type: "text" as const,
              label: "연락처",
              required: true,
            },
            {
              name: "email",
              type: "text" as const,
              label: "이메일",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 6,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-8",
          name: "사원증신청서",
          category: "인사",
          description: "사원증 제작 신청서",
          fields: [
            {
              name: "employeeId",
              type: "text" as const,
              label: "사번",
              required: true,
            },
            {
              name: "name",
              type: "text" as const,
              label: "성명",
              required: true,
            },
            {
              name: "department",
              type: "text" as const,
              label: "부서",
              required: true,
            },
            {
              name: "position",
              type: "text" as const,
              label: "직책",
              required: true,
            },
            {
              name: "photoRequired",
              type: "select" as const,
              label: "사진 필요 여부",
              required: true,
              options: ["필요", "불필요"],
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 7,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        // 회계 카테고리
        {
          id: "temp-9",
          name: "[운영비]입금요청서",
          category: "회계",
          description: "운영비 입금 요청서",
          fields: [
            {
              name: "amount",
              type: "number" as const,
              label: "입금 금액",
              required: true,
            },
            {
              name: "depositDate",
              type: "date" as const,
              label: "입금 예정일",
              required: true,
            },
            {
              name: "purpose",
              type: "textarea" as const,
              label: "입금 목적",
              required: true,
            },
            {
              name: "accountInfo",
              type: "text" as const,
              label: "입금 계좌 정보",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "finance_manager" as const,
                required: true,
              },
              {
                step: 2,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 3, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: ["bank_statement"],
          is_active: true,
          sort_order: 8,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-10",
          name: "[제휴]입금요청서",
          category: "회계",
          description: "제휴 관련 입금 요청서",
          fields: [
            {
              name: "amount",
              type: "number" as const,
              label: "입금 금액",
              required: true,
            },
            {
              name: "depositDate",
              type: "date" as const,
              label: "입금 예정일",
              required: true,
            },
            {
              name: "partnerName",
              type: "text" as const,
              label: "제휴사명",
              required: true,
            },
            {
              name: "purpose",
              type: "textarea" as const,
              label: "입금 목적",
              required: true,
            },
            {
              name: "accountInfo",
              type: "text" as const,
              label: "입금 계좌 정보",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "finance_manager" as const,
                required: true,
              },
              {
                step: 2,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 3, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: ["partnership_agreement", "bank_statement"],
          is_active: true,
          sort_order: 9,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-11",
          name: "[적립금] 지출결의서",
          category: "회계",
          description: "적립금 지출 결의서",
          fields: [
            {
              name: "amount",
              type: "number" as const,
              label: "지출 금액",
              required: true,
            },
            {
              name: "expenseDate",
              type: "date" as const,
              label: "지출 일자",
              required: true,
            },
            {
              name: "expenseType",
              type: "select" as const,
              label: "지출 유형",
              required: true,
              options: ["마케팅비", "교육비", "장비구입", "기타"],
            },
            {
              name: "description",
              type: "textarea" as const,
              label: "지출 내역",
              required: true,
            },
            {
              name: "receiptNumber",
              type: "text" as const,
              label: "영수증 번호",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "finance_manager" as const,
                required: true,
              },
              {
                step: 2,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 3, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: ["receipt", "invoice"],
          is_active: true,
          sort_order: 10,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-12",
          name: "[제휴] 환불요청서",
          category: "회계",
          description: "제휴 관련 환불 요청서",
          fields: [
            {
              name: "refundAmount",
              type: "number" as const,
              label: "환불 금액",
              required: true,
            },
            {
              name: "partnerName",
              type: "text" as const,
              label: "제휴사명",
              required: true,
            },
            {
              name: "refundReason",
              type: "textarea" as const,
              label: "환불 사유",
              required: true,
            },
            {
              name: "originalTransactionDate",
              type: "date" as const,
              label: "원래 거래 일자",
              required: true,
            },
            {
              name: "accountInfo",
              type: "text" as const,
              label: "환불 계좌 정보",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 2, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: ["original_receipt", "partnership_agreement"],
          is_active: true,
          sort_order: 11,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-13",
          name: "법인카드 사용내역 제출서",
          category: "회계",
          description: "법인카드 사용내역 제출서",
          fields: [
            {
              name: "cardNumber",
              type: "text" as const,
              label: "카드 번호 (뒷자리 4자리)",
              required: true,
            },
            {
              name: "usagePeriod",
              type: "text" as const,
              label: "사용 기간",
              required: true,
            },
            {
              name: "totalAmount",
              type: "number" as const,
              label: "총 사용 금액",
              required: true,
            },
            {
              name: "usageDetails",
              type: "textarea" as const,
              label: "사용 내역",
              required: true,
            },
            {
              name: "businessPurpose",
              type: "textarea" as const,
              label: "업무 목적",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "finance_manager" as const,
                required: true,
              },
              {
                step: 2,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 3, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: ["card_statement", "receipts"],
          is_active: true,
          sort_order: 12,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      // 임시 데이터를 먼저 설정
      setTemplates(tempData);
      setFilteredTemplates(tempData);
      const categories = new Set(tempData.map((t) => t.category));
      setExpandedCategories(categories);

      // Supabase에서 데이터를 가져와서 병합 시도
      try {
        const { data: supabaseData, error: supabaseError } = await supabase
          .from("approval_form_templates")
          .select("*")
          .eq("is_active", true)
          .order("sort_order", { ascending: true });

        if (!supabaseError && supabaseData && supabaseData.length > 0) {
          logger.log("Supabase 데이터 로드 성공:", supabaseData);
          // Supabase 데이터 정규화: JSON 문자열 필드 파싱
          const normalized = supabaseData.map((t: any) => ({
            ...t,
            fields: safeParseJson<any[]>(t.fields, []),
            approval_flow: safeParseJson<any>(t.approval_flow, t.approval_flow ?? {}),
            required_attachments: safeParseJson<string[]>(t.required_attachments, []),
          }));
          setTemplates(normalized);
          setFilteredTemplates(normalized);
          const supabaseCategories = new Set(
            normalized.map((t) => t.category)
          );
          setExpandedCategories(supabaseCategories);
        } else {
          logger.log("Supabase 데이터 없음, 임시 데이터 사용:", supabaseError);
        }
      } catch (supabaseError) {
        logger.log("Supabase 연결 실패, 임시 데이터 사용:", supabaseError);
      }

      return;
    } catch (error) {
      logger.error("양식 템플릿 로드 오류:", error);
      logger.error("에러 상세:", error);

      // 에러 발생 시에도 임시 데이터 사용
      const tempData: FormTemplate[] = [
        {
          id: "temp-1",
          name: "출장신청",
          category: "출장",
          description: "직원 출장 신청서",
          fields: [
            {
              name: "destination",
              type: "text" as const,
              label: "출장지",
              required: true,
            },
            {
              name: "startDate",
              type: "date" as const,
              label: "출장 시작일",
              required: true,
            },
            {
              name: "endDate",
              type: "date" as const,
              label: "출장 종료일",
              required: true,
            },
            {
              name: "purpose",
              type: "textarea" as const,
              label: "출장 목적",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 2, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-2",
          name: "휴가신청서",
          category: "인사",
          description: "직원 휴가 신청서",
          fields: [
            {
              name: "leaveType",
              type: "select" as const,
              label: "휴가 종류",
              required: true,
              options: ["연차", "반차", "병가", "경조사", "기타"],
            },
            {
              name: "leavePeriod",
              type: "dateRange" as const,
              label: "휴가 기간",
              required: true,
            },
            {
              name: "reason",
              type: "textarea" as const,
              label: "휴가 사유",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      setTemplates(tempData);
      setFilteredTemplates(tempData);
      const categories = new Set(tempData.map((t) => t.category));
      setExpandedCategories(categories);
    } finally {
      setLoading(false);
    }
  };

  const loadFavoriteForms = async () => {
    try {
      if (!userId) return;

      const { data, error } = await supabase
        .from("user_favorite_forms")
        .select("template_id")
        .eq("user_id", userId);

      if (error) throw error;

      const favoriteIds = new Set(data?.map((item) => item.template_id) || []);
      setFavoriteForms(favoriteIds);
    } catch (error) {
      logger.error("즐겨찾기 로드 오류:", error);
    }
  };

  const toggleCategory = (category: string) => {
    const newExpanded = new Set(expandedCategories);
    if (newExpanded.has(category)) {
      newExpanded.delete(category);
    } else {
      newExpanded.add(category);
    }
    setExpandedCategories(newExpanded);
  };

  const toggleFavorite = async (templateId: string) => {
    try {
      if (!userId) return;

      const isFavorite = favoriteForms.has(templateId);

      if (isFavorite) {
        // 즐겨찾기 제거
        const { error } = await supabase
          .from("user_favorite_forms")
          .delete()
          .eq("user_id", userId)
          .eq("template_id", templateId);

        if (error) throw error;

        const newFavorites = new Set(favoriteForms);
        newFavorites.delete(templateId);
        setFavoriteForms(newFavorites);
      } else {
        // 즐겨찾기 추가
        const { error } = await supabase.from("user_favorite_forms").insert({
          user_id: userId,
          template_id: templateId,
        });

        if (error) throw error;

        const newFavorites = new Set(favoriteForms);
        newFavorites.add(templateId);
        setFavoriteForms(newFavorites);
      }
    } catch (error) {
      logger.error("즐겨찾기 토글 오류:", error);
    }
  };

  const handleSelect = () => {
    if (selectedTemplate) {
      const preset = approvalPresets[approvalPreset];
      const merged = preset
        ? { ...selectedTemplate, approval_flow: preset }
        : selectedTemplate;
      onSelect(merged);
      onClose();
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case "출장":
        return "✈️";
      case "인사":
        return "👥";
      case "회계":
        return "💰";
      case "업무":
        return "💼";
      case "비용":
        return "💰";
      case "고객":
        return "👤";
      case "마케팅":
        return (
          <Image
            src="/images/megaphone.png"
            alt="마케팅"
            width={16}
            height={16}
          />
        );
      default:
        return "📄";
    }
  };

  const getCategoryTemplates = (category: string) => {
    return filteredTemplates.filter(
      (template) => template.category === category
    );
  };

  const categories = Array.from(
    new Set(filteredTemplates.map((t) => t.category))
  ).sort((a, b) => {
    const desired = ["출장", "인사", "회계"];
    const ia = desired.indexOf(a);
    const ib = desired.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });

  if (!isOpen) return null;

  return (
    <div className={styles.modalOverlay}>
      <div className={styles.modal}>
        <div className={styles.modalHeader}>
          <h2 className={styles.modalTitle}>결재양식 선택</h2>
          <button onClick={onClose} className={styles.closeButton}>
            <X size={20} />
          </button>
        </div>

        <div className={styles.modalContent}>
          <div className={styles.leftPanel}>
            <div className={styles.searchSection}>
              <div className={styles.searchBar}>
                <input
                  type="text"
                  placeholder="양식제목"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className={styles.searchInput}
                />
                <button className={styles.searchButton}>
                  <Search size={16} />
                </button>
              </div>
              <button className={styles.addFavoriteButton}>
                <Plus size={16} />
                자주 쓰는 양식으로 추가
              </button>
            </div>

            <div className={styles.formTree}>
              <div className={styles.treeItem}>
                <div className={styles.treeHeader}>
                  <span className={styles.treeIcon}>📁</span>
                  <span className={styles.treeLabel}>양식</span>
                </div>

                {loading ? (
                  <div className={styles.loading}>양식을 불러오는 중...</div>
                ) : (
                  <div className={styles.treeContent}>
                    {categories.map((category) => {
                      const categoryTemplates = getCategoryTemplates(category);
                      const isExpanded = expandedCategories.has(category);

                      return (
                        <div key={category} className={styles.categoryGroup}>
                          <div
                            className={styles.categoryHeader}
                            onClick={() => toggleCategory(category)}
                          >
                            <span className={styles.categoryIcon}>
                              {isExpanded ? "📂" : "📁"}
                            </span>
                            <span className={styles.categoryLabel}>
                              {category}
                            </span>
                            <span className={styles.categoryCount}>
                              ({categoryTemplates.length})
                            </span>
                          </div>

                          {isExpanded && (
                            <div className={styles.templateList}>
                              {categoryTemplates.map((template) => (
                                <div
                                  key={template.id}
                                  className={`${styles.templateItem} ${
                                    selectedTemplate?.id === template.id
                                      ? styles.selected
                                      : ""
                                  }`}
                                  onClick={() => setSelectedTemplate(template)}
                                >
                                  <span className={styles.templateIcon}>
                                    <FileText size={16} />
                                  </span>
                                  <span className={styles.templateName}>
                                    {template.name}
                                  </span>
                                  <button
                                    className={`${styles.favoriteButton} ${
                                      favoriteForms.has(template.id)
                                        ? styles.favorited
                                        : ""
                                    }`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleFavorite(template.id);
                                    }}
                                  >
                                    <Star size={14} />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className={styles.rightPanel}>
            <h3 className={styles.detailTitle}>양식 미리보기</h3>
            {selectedTemplate ? (
              <div className={styles.detailContent}>
                <div className={styles.detailField}>
                  <label>결재선 프리셋</label>
                  <div>
                    <select
                      value={approvalPreset}
                      onChange={(e) => setApprovalPreset(e.target.value)}
                      className={styles.searchInput}
                    >
                      <option value="">변경 안 함</option>
                      <option value="basic">기본 (실장 → 대표)</option>
                      <option value="simple">간편 (실장)</option>
                      <option value="finance">재무 (재무담당 → 실장 → 대표)</option>
                    </select>
                  </div>
                </div>
                <div className={styles.detailField}>
                  <label>제목</label>
                  <div className={styles.detailValue}>
                    {selectedTemplate.name}
                  </div>
                </div>
                <div className={styles.detailField}>
                  <label>카테고리</label>
                  <div className={styles.detailValue}>
                    {selectedTemplate.category}
                  </div>
                </div>
                <div className={styles.detailField}>
                  <label>설명</label>
                  <div className={styles.detailValue}>
                    {selectedTemplate.description}
                  </div>
                </div>

                {/* 양식 필드 미리보기 */}
                <div className={styles.detailField}>
                  <label>양식 필드</label>
                  <div className={styles.formPreview}>
                    {(() => {
                      const fields = Array.isArray(selectedTemplate.fields)
                        ? selectedTemplate.fields
                        : safeParseJson<any[]>(selectedTemplate.fields, []);
                      return fields && fields.length > 0 ? (
                        fields.map((field, index) => (
                        <div key={index} className={styles.fieldPreview}>
                          <div className={styles.fieldLabel}>
                            {field.required && (
                              <span className={styles.required}>*</span>
                            )}
                            {field.label}
                          </div>
                          <div className={styles.fieldType}>
                            {field.type === "text" && "텍스트 입력"}
                            {field.type === "date" && "날짜 선택"}
                            {field.type === "number" && "숫자 입력"}
                            {field.type === "select" &&
                              `선택 (${field.options?.length || 0}개 옵션)`}
                            {field.type === "textarea" && "긴 텍스트 입력"}
                          </div>
                        </div>
                        ))
                      ) : (
                        <div className={styles.noFields}>
                          양식 필드가 없습니다.
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* 결재선 미리보기 */}
                <div className={styles.detailField}>
                  <label>결재선</label>
                  <div className={styles.approvalPreview}>
                    {(() => {
                      const flow = safeParseJson<any>(
                        selectedTemplate.approval_flow,
                        selectedTemplate.approval_flow ?? {}
                      );
                      const steps = Array.isArray(flow?.steps)
                        ? flow.steps
                        : safeParseJson<any[]>(flow?.steps, []);
                      return steps && steps.length > 0 ? (
                        steps.map(
                        (step, index) => (
                          <div key={index} className={styles.approvalStep}>
                            <span className={styles.stepNumber}>
                              {step.step}단계
                            </span>
                            <span className={styles.approverType}>
                              {step.approverType === "general_manager" &&
                                "실장"}
                              {step.approverType === "ceo" && "대표이사"}
                              {step.approverType === "direct_manager" &&
                                "직속상관"}
                              {step.approverType === "department_head" &&
                                "부서장"}
                              {step.approverType === "finance_manager" &&
                                "재무담당자"}
                              {step.approverType === "facility_manager" &&
                                "시설담당자"}
                              {step.approverType === "hr_manager" &&
                                "인사담당자"}
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className={styles.noApproval}>
                          결재선이 설정되지 않았습니다.
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* 필수 첨부서류 */}
                {(() => {
                  const attachments = Array.isArray(
                    selectedTemplate.required_attachments
                  )
                    ? selectedTemplate.required_attachments
                    : safeParseJson<string[]>(
                        selectedTemplate.required_attachments,
                        []
                      );
                  return attachments && attachments.length > 0 ? (
                    <div className={styles.detailField}>
                      <label>필수 첨부서류</label>
                      <div className={styles.attachmentsList}>
                        {attachments.map(
                          (attachment, index) => (
                            <span key={index} className={styles.attachmentTag}>
                              {attachment}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  ) : null;
                })()}
              </div>
            ) : (
              <div className={styles.noSelection}>
                왼쪽에서 양식을 선택해주세요.
              </div>
            )}
          </div>
        </div>

        <div className={styles.modalFooter}>
          <button
            className={styles.confirmButton}
            onClick={handleSelect}
            disabled={!selectedTemplate}
          >
            확인
          </button>
          <button className={styles.cancelButton} onClick={onClose}>
            취소
          </button>
        </div>
      </div>
    </div>
  );
}
