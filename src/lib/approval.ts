import { supabase } from "./supabase";
import { logger } from "./logger";
import { deductAnnualLeave } from "./annualLeave.server";
import type {
  FormTemplate,
  ApprovalDocument,
  ApprovalHistory,
  UserFavoriteForm,
  CreateDocumentRequest,
  ApprovalActionRequest,
  DocumentFilter,
  ApprovalStats,
  ApprovalApiResponse,
} from "@/types/approval";

// 양식 템플릿 관련 함수들
export async function getFormTemplates(
  category?: string,
  userBranch?: string
): Promise<ApprovalApiResponse<FormTemplate[]>> {
  try {
    let query = supabase
      .from("approval_form_templates")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (category) {
      query = query.eq("category", category);
    }

    const { data, error } = await query;

    if (error) throw error;

    // 부서별 필터링 로직
    let filteredData = data || [];

    if (userBranch) {
      filteredData = filterTemplatesByBranch(filteredData, userBranch);
    }

    return { success: true, data: filteredData };
  } catch (error) {
    logger.error("양식 템플릿 조회 오류:", error);
    return { success: false, error: "양식 템플릿을 불러오는데 실패했습니다." };
  }
}

export async function getFormTemplate(
  templateId: string
): Promise<ApprovalApiResponse<FormTemplate>> {
  try {
    // 임시 데이터 ID인 경우 임시 데이터 반환
    if (templateId.startsWith("temp-")) {
      const tempTemplates = getTempFormTemplates();
      const template = tempTemplates.find((t) => t.id === templateId);
      if (template) {
        return { success: true, data: template };
      }
    }

    const { data, error } = await supabase
      .from("approval_form_templates")
      .select("*")
      .eq("id", templateId)
      .eq("is_active", true)
      .single();

    if (error) throw error;

    // 정규화: 문자열 JSON 필드를 파싱하고, 빌더 전용 타입을 렌더러 호환으로 변환
    const safeParse = <T,>(v: any, fb: T): T => {
      if (v == null) return fb;
      if (typeof v === "string") {
        try {
          const parsed = JSON.parse(v);
          return (parsed ?? fb) as T;
        } catch {
          return fb;
        }
      }
      return (v as T) ?? fb;
    };

    const rawFields = safeParse<any[]>(data.fields, Array.isArray(data.fields) ? (data.fields as any[]) : []);
    // 표시 전용 필드도 포함하여 순서대로 렌더되도록 유지
    const filteredFields = (rawFields || [])
      .filter((f) => !["image", "link"].includes(f?.type))
      .map((f: any, idx: number) => {
        // 렌더러가 사용하는 필드 스펙으로 정규화
        const name = f.name || f.id || `field_${idx}`;
        const options = Array.isArray(f.options) ? f.options : undefined;
        // 일부 타입 매핑
        const typeMap: Record<string, string> = {
          dropdown: "select",
          select: "select",
          textarea: "textarea",
          text: "text",
          number: "number",
          date: "date",
          time: "text", // 시간 전용 입력은 아직 별도 처리 없음
          radio: "radio",
          checkbox: "checkbox",
          header: "header",
          paragraph: "paragraph",
          divider: "divider",
          spacer: "spacer",
        };
        const normalizedType = (typeMap[f.type] as any) || f.type || "text";
        return {
          id: f.id || name,
          name,
          type: normalizedType,
          label: f.label || f.placeholder || name,
          required: Boolean(f.required),
          options,
          placeholder: f.placeholder,
          defaultValue: f.defaultValue,
          readonly: Boolean(f.readonly),
          // expense_table과 table 필드의 rows, columns 보존
          ...(f.rows && { rows: f.rows }),
          ...(f.columns && { columns: f.columns }),
          // 기타 모든 원본 속성 유지 (position, width, height 등)
          ...Object.keys(f).reduce((acc, key) => {
            if (!['id', 'name', 'type', 'label', 'required', 'options', 'placeholder', 'defaultValue', 'readonly', 'rows', 'columns'].includes(key)) {
              acc[key] = f[key];
            }
            return acc;
          }, {} as any),
        } as any;
      });

    let approvalFlow = safeParse<any>(data.approval_flow, data.approval_flow ?? { steps: [] });
    console.log("[getFormTemplate] 원본 approval_flow:", approvalFlow);
    console.log("[getFormTemplate] candidates 존재 여부:", Array.isArray(approvalFlow?.candidates) && approvalFlow.candidates.length > 0);

    // 후보자가 비어 있으면 단계의 approverType 기준으로 기본 후보 목록 채우기
    // 단, 이미 candidates가 있고 값이 있으면 보존 (템플릿에서 설정한 값 우선)
    try {
      const stepsForCandidates: any[] = Array.isArray(approvalFlow?.steps) ? approvalFlow.steps : [];
      const hasValidCandidates = Array.isArray(approvalFlow?.candidates) && 
                                 approvalFlow.candidates.length > 0 &&
                                 approvalFlow.candidates.some((c: any) => Array.isArray(c) && c.length > 0);
      
      console.log("[getFormTemplate] hasValidCandidates:", hasValidCandidates);
      console.log("[getFormTemplate] 기존 candidates:", approvalFlow?.candidates);
      
      // candidates가 없거나 모두 비어있을 때만 자동으로 채우기
      if (stepsForCandidates.length > 0 && !hasValidCandidates) {
        console.log("[getFormTemplate] candidates 자동 채우기 실행");
        const { data: userRows, error: userErr } = await supabase
          .from('users')
          .select('id, branch');
        if (!userErr) {
          const gmIds = (userRows || []).filter((u: any) => u.branch === '경영지원본부').map((u: any) => u.id);
          const ceoIds = (userRows || []).filter((u: any) => u.branch === '대표이사').map((u: any) => u.id);
          const candidates = stepsForCandidates.map((s: any) => {
            if (s?.approverType === 'general_manager') return gmIds;
            if (s?.approverType === 'ceo') return ceoIds;
            return [] as string[];
          });
          approvalFlow = { ...approvalFlow, candidates };
          console.log("[getFormTemplate] 자동 채운 candidates:", candidates);
        }
      } else {
        console.log("[getFormTemplate] 기존 candidates 보존:", approvalFlow?.candidates);
      }
    } catch (e) {
      console.error("[getFormTemplate] candidates 처리 오류:", e);
      // ignore enrichment failures
    }
    
    console.log("[getFormTemplate] 최종 approval_flow:", approvalFlow);

    const normalized: FormTemplate = {
      ...(data as any),
      fields: filteredFields,
      approval_flow: approvalFlow,
      required_attachments: safeParse<string[]>(data.required_attachments, []),
    } as any;

    return { success: true, data: normalized };
  } catch (error) {
    logger.error("양식 템플릿 조회 오류:", error);
    return { success: false, error: "양식 템플릿을 불러오는데 실패했습니다." };
  }
}

// 임시 양식 템플릿 데이터를 반환하는 함수
function getTempFormTemplates(): any[] {
  return [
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
          { step: 1, approverType: "general_manager" as const, required: true },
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
          { step: 1, approverType: "general_manager" as const, required: true },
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
          { step: 1, approverType: "general_manager" as const, required: true },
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
          { step: 1, approverType: "general_manager" as const, required: true },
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
          { step: 1, approverType: "general_manager" as const, required: true },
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
          { step: 1, approverType: "general_manager" as const, required: true },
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
          { step: 1, approverType: "general_manager" as const, required: true },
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
          { step: 1, approverType: "general_manager" as const, required: true },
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
          { step: 1, approverType: "finance_manager" as const, required: true },
          { step: 2, approverType: "general_manager" as const, required: true },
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
          { step: 1, approverType: "finance_manager" as const, required: true },
          { step: 2, approverType: "general_manager" as const, required: true },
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
          { step: 1, approverType: "finance_manager" as const, required: true },
          { step: 2, approverType: "general_manager" as const, required: true },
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
          { step: 1, approverType: "general_manager" as const, required: true },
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
          { step: 1, approverType: "finance_manager" as const, required: true },
          { step: 2, approverType: "general_manager" as const, required: true },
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
}

// 직급 매핑 함수
export function getApproverTitle(approverType: string): string {
  const titleMap: Record<string, string> = {
    general_manager: "실장",
    ceo: "대표이사",
    direct_manager: "직속상관",
    department_head: "부서장",
    finance_manager: "재무담당자",
    facility_manager: "시설담당자",
    hr_manager: "인사담당자",
  };

  return titleMap[approverType] || approverType;
}

// 승인자 정보 매핑 함수
export function getApproverInfo(approverType: string): {
  name: string;
  dept: string;
} {
  const approverMap: Record<string, { name: string; dept: string }> = {
    general_manager: { name: "유현모", dept: "경영지원본부" },
    ceo: { name: "양병웅", dept: "대표이사" },
    direct_manager: { name: "직속상관", dept: "해당부서" },
    department_head: { name: "부서장", dept: "해당부서" },
    finance_manager: { name: "정채림", dept: "경영지원본부" },
    facility_manager: { name: "시설담당자", dept: "경영지원본부" },
    hr_manager: { name: "인사담당자", dept: "경영지원본부" },
  };

  return approverMap[approverType] || { name: "승인자", dept: "부서" };
}

// 승인자 이름으로 승인자 타입을 찾는 함수 (보안 강화)
function getApproverTypeFromName(name: string): string {
  // 이름 기반 매핑은 보안상 취약하므로 최소화
  // 실제로는 데이터베이스에서 사용자의 positions 정보를 조회해야 함
  const nameToTypeMap: Record<string, string> = {
    유현모: "general_manager",
    "양병웅 대표이사": "ceo",
  };

  return nameToTypeMap[name] || "";
}

// 부서별 양식 필터링 함수
function filterTemplatesByBranch(
  templates: FormTemplate[],
  branch: string
): FormTemplate[] {
  switch (branch) {
    case "브랜드마케팅본부":
      return templates.filter(
        (template) =>
          template.category === "고객" ||
          template.category === "마케팅" ||
          template.name.includes("할인") ||
          template.name.includes("마케팅")
      );

    case "인사팀":
      return templates.filter(
        (template) =>
          template.category === "인사" ||
          template.name.includes("휴가") ||
          template.name.includes("출장") ||
          template.name.includes("인사")
      );

    case "경영지원본부":
      return templates.filter(
        (template) =>
          template.category === "비용" ||
          template.name.includes("구매") ||
          template.name.includes("경비") ||
          template.name.includes("정산")
      );

    case "교육개발팀":
      return templates.filter(
        (template) =>
          template.category === "업무" ||
          template.name.includes("교육") ||
          template.name.includes("과정") ||
          template.name.includes("강사")
      );

    default:
      return templates;
  }
}

// 전자결재 문서 관련 함수들
export async function getApprovalDocuments(
  userId?: string,
  status?: string,
  page: number = 1,
  pageSize: number = 10
): Promise<
  ApprovalApiResponse<{
    documents: ApprovalDocument[];
    totalCount: number;
    totalPages: number;
  }>
> {
  try {
    // userId가 필수
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    // 사용자 정보 확인
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("*")
      .eq("id", userId)
      .single();

    if (userError || !userData) {
      logger.error("사용자 정보 조회 오류:", userError);
      return { success: false, error: "사용자 정보를 찾을 수 없습니다." };
    }

    // 직급 정보 별도 조회
    let userLevel = 0;
    if (userData.position_id) {
      const { data: positionData, error: positionError } = await supabase
        .from("positions")
        .select("level")
        .eq("id", userData.position_id)
        .single();

      if (!positionError && positionData) {
        userLevel = positionData.level || 0;
      }
    }
    const userBranch = userData.branch;

    let query = supabase
      .from("approval_documents")
      .select(
        `
        *,
        applicant:users!approval_documents_applicant_id_fkey(name),
        current_approver:users!approval_documents_current_approver_id_fkey(name),
        template:approval_form_templates(*),
        approval_attachments(*)
      `
      )
      .order("created_at", { ascending: false });

    // 개인문서함은 모든 사용자가 자신이 작성한 문서만 조회
    query = query.eq("applicant_id", userId);

    // 상태 필터 적용
    if (status) {
      query = query.eq("status", status);
    } else {
      // 상태 필터가 없으면 승인/반려 완료된 문서는 제외 (내 문서에서는 완료된 문서 제외)
      query = query.not("status", "in", "(approved,rejected)");
    }

    // 전체 개수 조회 (별도 쿼리)
    let countQuery = supabase
      .from("approval_documents")
      .select("*", { count: "exact", head: true })
      .eq("applicant_id", userId);

    if (status) {
      countQuery = countQuery.eq("status", status);
    } else {
      // 상태 필터가 없으면 승인/반려 완료된 문서는 제외
      countQuery = countQuery.not("status", "in", "(approved,rejected)");
    }

    const { count, error: countError } = await countQuery;
    if (countError) throw countError;

    const totalCount = count || 0;
    const totalPages = Math.ceil(totalCount / pageSize);

    // 페이징 적용
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    query = query.range(from, to);

    const { data, error } = await query;

    if (error) throw error;

    logger.log("getApprovalDocuments 결과:", data);

    // 첨부파일 정보를 별도로 조회하여 추가
    if (data && data.length > 0) {
      const documentIds = data.map((doc) => doc.id);
      logger.log("조회할 문서 ID들:", documentIds);

      const { data: attachmentsData, error: attachmentsError } = await supabase
        .from("approval_attachments")
        .select("*")
        .in("document_id", documentIds);

      logger.log("첨부파일 조회 결과:", attachmentsData);
      logger.log("첨부파일 조회 오류:", attachmentsError);

      if (!attachmentsError && attachmentsData) {
        // 각 문서에 첨부파일 정보 추가
        const documentsWithAttachments = data.map((doc) => ({
          ...doc,
          attachments: attachmentsData.filter(
            (att) => att.document_id === doc.id
          ),
        }));

        logger.log("첨부파일 포함된 문서들:", documentsWithAttachments);

        // 첨부파일이 있는 문서들만 로그로 출력
        const documentsWithFiles = documentsWithAttachments.filter(
          (doc) => doc.attachments && doc.attachments.length > 0
        );
        if (documentsWithFiles.length > 0) {
          logger.log(
            "첨부파일이 있는 문서들:",
            documentsWithFiles.map((doc) => ({
              title: doc.title,
              attachments: doc.attachments,
            }))
          );
        } else {
          logger.log("첨부파일이 있는 문서가 없습니다.");
        }

        return {
          success: true,
          data: {
            documents: documentsWithAttachments,
            totalCount,
            totalPages,
          },
        };
      }
    }

    return {
      success: true,
      data: {
        documents: data || [],
        totalCount,
        totalPages,
      },
    };
  } catch (error) {
    logger.error("결재 문서 조회 오류:", error);
    return { success: false, error: "결재 문서를 불러오는데 실패했습니다." };
  }
}

// 결재 대기 중인 문서들 조회 (결재자가 볼 수 있는 문서들)
export async function getPendingApprovalDocuments(
  userId?: string,
  page: number = 1,
  pageSize: number = 10
): Promise<
  ApprovalApiResponse<{
    documents: ApprovalDocument[];
    totalCount: number;
    totalPages: number;
  }>
> {
  try {
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    // 사용자 직급 확인
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("*")
      .eq("id", userId)
      .single();

    if (userError || !userData) {
      logger.error("사용자 정보 조회 오류:", userError);
      return { success: false, error: "사용자 정보를 찾을 수 없습니다." };
    }

    // 직급 정보 별도 조회
    let userLevel = 0;
    if (userData.position_id) {
      const { data: positionData, error: positionError } = await supabase
        .from("positions")
        .select("level")
        .eq("id", userData.position_id)
        .single();

      if (!positionError && positionData) {
        userLevel = positionData.level || 0;
      }
    }
    const userBranch = userData.branch;
    logger.log(
      "getPendingApprovalDocuments - userLevel:",
      userLevel,
      "userBranch:",
      userBranch
    );

    // 경영지원본부는 직급과 관계없이 결재 권한 있음
    // 대표이사(level 6)는 모든 결재 문서 조회 가능
    // 양병웅 대표이사는 무조건 권한 있음
    const hasApprovalPermission =
      userBranch === "경영지원본부" ||
      userBranch === "대표이사" ||
      userLevel >= 6 ||
      userData.name === "양병웅"; // 이름으로도 체크

    if (!hasApprovalPermission) {
      return {
        success: true,
        data: {
          documents: [],
          totalCount: 0,
          totalPages: 0,
        },
      }; // 빈 배열 반환
    }

    let query = supabase
      .from("approval_documents")
      .select(
        `
        *,
        applicant:users!approval_documents_applicant_id_fkey(name),
        current_approver:users!approval_documents_current_approver_id_fkey(name),
        template:approval_form_templates(*),
        approval_attachments(*)
      `
      )
      .in("status", ["submitted", "pending"]) // 제출됨 또는 승인대기 상태
      .order("created_at", { ascending: false });

    // 경영지원본부는 직급과 관계없이 모든 결재 문서를 볼 수 있음
    // 단, 사원(level 2)은 회계 카테고리 문서만 결재 가능
    const canViewAllDocuments =
      (userBranch === "경영지원본부" && userLevel > 2) || userLevel === 6;

    // 경영지원본부 소속 사원(level 2)은 회계 카테고리 문서만 결재 가능
    // 단, 정채림은 현재 승인자인 모든 문서를 볼 수 있음
    const isAccountingStaff = userBranch === "경영지원본부" && userLevel === 2;
    const isChaerim = userData.name === "정채림";
    let accountingTemplateIds: string[] = [];

    // 기본적으로 현재 승인자가 자신인 문서만 조회
    // 특정 권한이 있는 사용자는 추가 필터 적용
    if (canViewAllDocuments) {
      // 경영지원본부 실장 이상 또는 대표이사는 현재 승인자가 자신인 문서만 조회
      query = query.eq("current_approver_id", userId);
      logger.log("[getPendingApprovalDocuments] 현재 승인자 필터 적용:", userId);
    } else if (isAccountingStaff && !isChaerim) {
      // 경영지원본부 소속 사원(정채림 제외)은 회계 카테고리 문서만 조회
      // 먼저 회계 카테고리 템플릿 ID들을 조회
      const { data: accountingTemplates, error: templateError } = await supabase
        .from("approval_form_templates")
        .select("id")
        .in("name", [
          "[운영비]입금요청서",
          "[운영비] 입금요청서",
          "[제휴]입금요청서",
          "[제휴] 입금요청서",
          "[적립금] 지출결의서",
          "[제휴] 환불요청서",
          "법인카드 사용내역 제출서",
        ])
        .eq("is_active", true);

      if (
        templateError ||
        !accountingTemplates ||
        accountingTemplates.length === 0
      ) {
        // 회계 템플릿이 없으면 빈 결과 반환
        return {
          success: true,
          data: {
            documents: [],
            totalCount: 0,
            totalPages: 0,
          },
        };
      }

      accountingTemplateIds = accountingTemplates.map((t) => t.id);
      // 회계 담당자도 현재 승인자가 자신인 문서만 조회
      query = query
        .eq("current_approver_id", userId)
        .in("template_id", accountingTemplateIds);
      logger.log("[getPendingApprovalDocuments] 회계 담당자(정채림 제외) 필터 적용:", userId, accountingTemplateIds);
    } else if (isChaerim) {
      // 정채림은 현재 승인자가 자신인 모든 문서 조회 (회계 템플릿 제한 없음)
      query = query.eq("current_approver_id", userId);
      logger.log("[getPendingApprovalDocuments] 정채림 필터 적용 (모든 문서):", userId);
    } else {
      // 다른 사용자는 자신이 결재해야 할 문서만 조회 (현재 승인자가 자신인 문서)
      query = query.eq("current_approver_id", userId);
      logger.log("[getPendingApprovalDocuments] 일반 사용자 필터 적용:", userId);
    }

    // 전체 개수 조회 (별도 쿼리)
    let countQuery = supabase
      .from("approval_documents")
      .select("*", { count: "exact", head: true })
      .in("status", ["submitted", "pending"]);

    if (canViewAllDocuments) {
      // 경영지원본부 실장 이상 또는 대표이사는 현재 승인자가 자신인 문서만 조회
      countQuery = countQuery.eq("current_approver_id", userId);
      logger.log("[getPendingApprovalDocuments] countQuery 현재 승인자 필터 적용:", userId);
    } else if (isAccountingStaff && !isChaerim) {
      // 경영지원본부 소속 사원(정채림 제외)은 회계 카테고리 문서만 조회
      // 위에서 이미 조회한 accountingTemplateIds 사용
      if (accountingTemplateIds && accountingTemplateIds.length > 0) {
        // 회계 담당자도 현재 승인자가 자신인 문서만 조회
        countQuery = countQuery
          .eq("current_approver_id", userId)
          .in("template_id", accountingTemplateIds);
        logger.log("[getPendingApprovalDocuments] countQuery 회계 담당자(정채림 제외) 필터 적용:", userId, accountingTemplateIds);
      } else {
        // 회계 템플릿이 없으면 빈 결과 반환
        return {
          success: true,
          data: {
            documents: [],
            totalCount: 0,
            totalPages: 0,
          },
        };
      }
    } else if (isChaerim) {
      // 정채림은 현재 승인자가 자신인 모든 문서 조회 (회계 템플릿 제한 없음)
      countQuery = countQuery.eq("current_approver_id", userId);
      logger.log("[getPendingApprovalDocuments] countQuery 정채림 필터 적용 (모든 문서):", userId);
    } else {
      // 다른 사용자는 자신이 결재해야 할 문서만 조회 (현재 승인자가 자신인 문서)
      countQuery = countQuery.eq("current_approver_id", userId);
      logger.log("[getPendingApprovalDocuments] countQuery 일반 사용자 필터 적용:", userId);
    }

    const { count, error: countError } = await countQuery;
    if (countError) {
      logger.error("문서 개수 조회 오류:", countError);
      return {
        success: false,
        error: "문서 개수 조회 중 오류가 발생했습니다.",
      };
    }

    const totalCount = count ?? 0;
    const totalPages = Math.ceil(totalCount / pageSize);

    // 페이징 적용
    const from = (page - 1) * pageSize;
    const to = Math.max(from, from + pageSize - 1);
    query = query.range(from, to);

    const { data, error } = await query;

    if (error) throw error;

    logger.log("getPendingApprovalDocuments 결과:", data);

    // 첨부파일 정보를 별도로 조회하여 추가
    if (data && data.length > 0) {
      const documentIds = data.map((doc) => doc.id);
      const { data: attachmentsData, error: attachmentsError } = await supabase
        .from("approval_attachments")
        .select("*")
        .in("document_id", documentIds);

      if (!attachmentsError && attachmentsData) {
        // 각 문서에 첨부파일 정보 추가
        const documentsWithAttachments = data.map((doc) => ({
          ...doc,
          attachments: attachmentsData.filter(
            (att) => att.document_id === doc.id
          ),
        }));

        logger.log(
          "getPendingApprovalDocuments 첨부파일 포함된 문서들:",
          documentsWithAttachments
        );
        return {
          success: true,
          data: {
            documents: documentsWithAttachments,
            totalCount,
            totalPages,
          },
        };
      }
    }

    return {
      success: true,
      data: {
        documents: data || [],
        totalCount,
        totalPages,
      },
    };
  } catch (error) {
    logger.error("결재 대기 문서 조회 오류:", error);
    return {
      success: false,
      error: "결재 대기 문서를 불러오는데 실패했습니다.",
    };
  }
}

// 참조/열람 대기 문서 조회
export async function getReferenceDocuments(
  userId?: string,
  page: number = 1,
  pageSize: number = 10
): Promise<
  ApprovalApiResponse<{
    documents: ApprovalDocument[];
    totalCount: number;
    totalPages: number;
  }>
> {
  try {
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    // 사용자 정보 조회
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("*")
      .eq("id", userId)
      .single();

    if (userError || !userData) {
      logger.error("사용자 정보 조회 오류:", userError);
      return { success: false, error: "사용자 정보를 찾을 수 없습니다." };
    }

    // 직급 정보 조회
    let userLevel = 0;
    if (userData.position_id) {
      const { data: positionData, error: positionError } = await supabase
        .from("positions")
        .select("level")
        .eq("id", userData.position_id)
        .single();

      if (!positionError && positionData) {
        userLevel = positionData.level || 0;
      }
    }
    const userBranch = userData.branch;
    logger.log(
      "getReferenceDocuments - userLevel:",
      userLevel,
      "userBranch:",
      userBranch
    );

    // 모든 결재자는 참조/열람 대기 문서를 볼 수 있음
    const hasReferencePermission =
      userBranch === "경영지원본부" ||
      userBranch === "대표이사" ||
      userLevel >= 6 ||
      userData.name === "양병웅";

    if (!hasReferencePermission) {
      // 권한이 없으면 빈 결과 반환
      return {
        success: true,
        data: {
          documents: [],
          totalCount: 0,
          totalPages: 0,
        },
      };
    }

    // 모든 결재자는 모든 문서를 참조/열람할 수 있음

    // 모든 문서 조회 (제출됨, 승인대기, 반려됨 포함)
    let query = supabase
      .from("approval_documents")
      .select(
        `
        *,
        applicant:users!approval_documents_applicant_id_fkey(name),
        current_approver:users!approval_documents_current_approver_id_fkey(name),
        template:approval_form_templates(*),
        approval_attachments(*)
      `
      )
      .in("status", ["submitted", "pending", "rejected"])
      .order("created_at", { ascending: false });

    // 전체 개수 조회
    const countQuery = supabase
      .from("approval_documents")
      .select("*", { count: "exact", head: true })
      .in("status", ["submitted", "pending", "rejected"]);

    const { count, error: countError } = await countQuery;
    if (countError) {
      logger.error("문서 개수 조회 오류:", countError);
      return {
        success: false,
        error: "문서 개수 조회 중 오류가 발생했습니다.",
      };
    }

    const totalCount = count ?? 0;
    const totalPages = Math.ceil(totalCount / pageSize);

    // 페이징 적용
    const from = (page - 1) * pageSize;
    const to = Math.max(from, from + pageSize - 1);
    query = query.range(from, to);

    const { data, error } = await query;

    if (error) {
      logger.error("참조/열람 대기 문서 조회 오류:", error);
      return {
        success: false,
        error: "참조/열람 대기 문서를 불러오는데 실패했습니다.",
      };
    }

    logger.log("getReferenceDocuments 결과:", data);

    // 문서 상태별로 구분하여 로깅
    if (data) {
      const submittedDocs = data.filter((doc) => doc.status === "submitted");
      const pendingDocs = data.filter((doc) => doc.status === "pending");
      const rejectedDocs = data.filter((doc) => doc.status === "rejected");

      logger.log("참조/열람 대기 문서 - 제출됨:", submittedDocs.length);
      logger.log("참조/열람 대기 문서 - 승인대기:", pendingDocs.length);
      logger.log("참조/열람 대기 문서 - 반려됨:", rejectedDocs.length);
      logger.log(
        "참조/열람 대기 문서 - 반려된 문서 목록:",
        rejectedDocs.map((doc) => ({
          id: doc.id,
          title: doc.title,
          status: doc.status,
        }))
      );
    }

    // 첨부파일 정보를 별도로 조회하여 추가
    if (data && data.length > 0) {
      const documentIds = data.map((doc) => doc.id);
      const { data: attachmentsData, error: attachmentsError } = await supabase
        .from("approval_attachments")
        .select("*")
        .in("document_id", documentIds);

      if (!attachmentsError && attachmentsData) {
        // 각 문서에 첨부파일 정보 추가
        const documentsWithAttachments = data.map((doc) => ({
          ...doc,
          attachments: attachmentsData.filter(
            (att) => att.document_id === doc.id
          ),
        }));

        logger.log(
          "getReferenceDocuments 첨부파일 포함된 문서들:",
          documentsWithAttachments
        );
        return {
          success: true,
          data: {
            documents: documentsWithAttachments,
            totalCount,
            totalPages,
          },
        };
      }
    }

    return {
      success: true,
      data: {
        documents: data || [],
        totalCount,
        totalPages,
      },
    };
  } catch (error) {
    logger.error("참조/열람 대기 문서 조회 오류:", error);
    return {
      success: false,
      error: "참조/열람 대기 문서를 불러오는데 실패했습니다.",
    };
  }
}

// 결재 완료된 문서들 조회 (경영지원본부 실장, 대표이사만)
export async function getApprovedDocuments(
  userId?: string,
  page: number = 1,
  pageSize: number = 10
): Promise<
  ApprovalApiResponse<{
    documents: ApprovalDocument[];
    totalCount: number;
    totalPages: number;
  }>
> {
  try {
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    // 사용자 직급 확인
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("*")
      .eq("id", userId)
      .single();

    if (userError || !userData) {
      logger.error("사용자 정보 조회 오류:", userError);
      return { success: false, error: "사용자 정보를 찾을 수 없습니다." };
    }

    // 직급 정보 별도 조회
    let userLevel = 0;
    if (userData.position_id) {
      const { data: positionData, error: positionError } = await supabase
        .from("positions")
        .select("level")
        .eq("id", userData.position_id)
        .single();

      if (!positionError && positionData) {
        userLevel = positionData.level || 0;
      }
    }
    const userBranch = userData.branch;

    // 경영지원본부는 직급과 관계없이 결재 권한 있음
    // 대표이사(level 6)는 모든 결재 문서 조회 가능
    // 양병웅 대표이사는 무조건 권한 있음
    const hasApprovalPermission =
      userBranch === "경영지원본부" ||
      userBranch === "대표이사" ||
      userLevel >= 6 ||
      userData.name === "양병웅"; // 이름으로도 체크

    // 권한이 없는 사용자는 자신이 작성한 문서만 조회 가능
    if (!hasApprovalPermission) {
      // 자신이 작성한 결재 완료 문서만 조회
      let query = supabase
        .from("approval_documents")
        .select(
          `
          *,
          applicant:users!approval_documents_applicant_id_fkey(name),
          current_approver:users!approval_documents_current_approver_id_fkey(name),
          template:approval_form_templates(*),
          approval_attachments(*)
        `
        )
        .eq("applicant_id", userId) // 자신이 작성한 문서만
        .eq("status", "approved") // 승인완료 상태만
        .order("created_at", { ascending: false });

      // 전체 개수 조회
      const countQuery = supabase
        .from("approval_documents")
        .select("*", { count: "exact", head: true })
        .eq("applicant_id", userId)
        .eq("status", "approved");

      const { count, error: countError } = await countQuery;
      if (countError) throw countError;

      const totalCount = count || 0;
      const totalPages = Math.ceil(totalCount / pageSize);

      // 페이징 적용
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      query = query.range(from, to);

      const { data, error } = await query;
      if (error) throw error;

      // 데이터 변환
      const transformedDocuments: ApprovalDocument[] = (data || []).map(
        (doc: any) => ({
          id: doc.id,
          title: doc.title,
          status: doc.status,
          priority: doc.priority,
          template_id: doc.template_id,
          form_data: doc.form_data,
          applicant_id: doc.applicant_id,
          approval_flow: doc.approval_flow,
          applicant_name: doc.applicant?.name || "알 수 없음",
          current_approver_name: doc.current_approver?.name || null,
          created_at: doc.created_at,
          updated_at: doc.updated_at,
          attachments: doc.approval_attachments || [],
        })
      );

      return {
        success: true,
        data: {
          documents: transformedDocuments,
          totalCount,
          totalPages,
        },
      };
    }

    let query = supabase
      .from("approval_documents")
      .select(
        `
        *,
        applicant:users!approval_documents_applicant_id_fkey(name),
        current_approver:users!approval_documents_current_approver_id_fkey(name),
        template:approval_form_templates(*),
        approval_attachments(*)
      `
      )
      .in("status", ["approved", "pending"]) // 승인완료 또는 승인대기 상태
      .order("created_at", { ascending: false });

    // 모든 사용자는 자신이 승인한 문서만 조회
    // 먼저 승인 이력에서 해당 사용자가 승인한 문서 ID들을 가져옴
    logger.log("getApprovedDocuments - 사용자 정보:", {
      userId,
      userName: userData.name,
      userBranch,
      userLevel,
      hasApprovalPermission,
    });

    const { data: approvedDocs } = await supabase
      .from("approval_history")
      .select("document_id")
      .eq("approver_id", userId)
      .eq("action", "approve");

    logger.log("getApprovedDocuments - 승인한 문서들:", approvedDocs);

    if (approvedDocs && approvedDocs.length > 0) {
      const documentIds = approvedDocs.map((doc) => doc.document_id);
      query = query.in("id", documentIds);
    } else {
      // 승인한 문서가 없으면 빈 결과 반환
      return {
        success: true,
        data: {
          documents: [],
          totalCount: 0,
          totalPages: 0,
        },
      };
    }

    // 전체 개수 조회 (별도 쿼리)
    let countQuery = supabase
      .from("approval_documents")
      .select("*", { count: "exact", head: true })
      .in("status", ["approved", "pending"]);

    // 모든 사용자는 자신이 승인한 문서만 조회
    // 먼저 승인 이력에서 해당 사용자가 승인한 문서 ID들을 가져옴
    const { data: approvedDocsForCount } = await supabase
      .from("approval_history")
      .select("document_id")
      .eq("approver_id", userId)
      .eq("action", "approve");

    if (approvedDocsForCount && approvedDocsForCount.length > 0) {
      const documentIds = approvedDocsForCount.map((doc) => doc.document_id);
      countQuery = countQuery.in("id", documentIds);
    } else {
      // 승인한 문서가 없으면 개수는 0
      const totalCount = 0;
      const totalPages = 0;
      return {
        success: true,
        data: {
          documents: [],
          totalCount,
          totalPages,
        },
      };
    }

    const { count, error: countError } = await countQuery;
    if (countError) throw countError;

    const totalCount = count || 0;
    const totalPages = Math.ceil(totalCount / pageSize);

    // 페이징 적용
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    query = query.range(from, to);

    const { data, error } = await query;

    if (error) throw error;

    logger.log("getApprovedDocuments 결과:", data);

    // 첨부파일 정보를 별도로 조회하여 추가
    if (data && data.length > 0) {
      const documentIds = data.map((doc) => doc.id);
      const { data: attachmentsData, error: attachmentsError } = await supabase
        .from("approval_attachments")
        .select("*")
        .in("document_id", documentIds);

      if (!attachmentsError && attachmentsData) {
        // 각 문서에 첨부파일 정보 추가
        const documentsWithAttachments = data.map((doc) => ({
          ...doc,
          attachments: attachmentsData.filter(
            (att) => att.document_id === doc.id
          ),
        }));

        logger.log(
          "getApprovedDocuments 첨부파일 포함된 문서들:",
          documentsWithAttachments
        );
        return {
          success: true,
          data: {
            documents: documentsWithAttachments,
            totalCount,
            totalPages,
          },
        };
      }
    }

    return {
      success: true,
      data: {
        documents: data || [],
        totalCount,
        totalPages,
      },
    };
  } catch (error) {
    logger.error("결재 완료 문서 조회 오류:", error);
    return {
      success: false,
      error: "결재 완료 문서를 불러오는데 실패했습니다.",
    };
  }
}

// 첨부파일을 문서와 연결하는 함수
export async function linkAttachmentsToDocument(
  documentId: string,
  attachmentIds: string[]
): Promise<ApprovalApiResponse<void>> {
  try {
    const { error } = await supabase
      .from("approval_attachments")
      .update({ document_id: documentId })
      .in("id", attachmentIds);

    if (error) throw error;

    return { success: true };
  } catch (error) {
    logger.error("첨부파일 연결 오류:", error);
    return { success: false, error: "첨부파일 연결에 실패했습니다." };
  }
}

// 승인 이력 조회 함수
export async function getApprovalHistory(
  documentId: string
): Promise<ApprovalApiResponse<any[]>> {
  try {
    const { data, error } = await supabase
      .from("approval_history")
      .select(
        `
        *,
        approver:users!approval_history_approver_id_fkey(name)
      `
      )
      .eq("document_id", documentId)
      .order("created_at", { ascending: true });

    if (error) throw error;

    return { success: true, data: data || [] };
  } catch (error) {
    logger.error("승인 이력 조회 오류:", error);
    return { success: false, error: "승인 이력을 불러오는데 실패했습니다." };
  }
}

export async function getApprovalDocument(
  documentId: string,
  userId?: string
): Promise<ApprovalApiResponse<ApprovalDocument>> {
  try {
    const { data, error } = await supabase
      .from("approval_documents")
      .select(
        `
        *,
        current_approver:users!approval_documents_current_approver_id_fkey(name),
        template:approval_form_templates(*)
      `
      )
      .eq("id", documentId)
      .single();

    if (error) throw error;

    // 권한 확인: 신청자, 현재 결재자, 또는 특별 권한자만 문서를 볼 수 있음
    if (userId) {
      // 사용자 정보 확인
      const { data: userData, error: userError } = await supabase
        .from("users")
        .select("*")
        .eq("id", userId)
        .single();

      if (userError || !userData) {
        logger.error("사용자 정보 조회 오류:", userError);
        return { success: false, error: "사용자 정보를 찾을 수 없습니다." };
      }

      // 직급 정보 별도 조회
      let userLevel = 0;
      if (userData.position_id) {
        const { data: positionData, error: positionError } = await supabase
          .from("positions")
          .select("level")
          .eq("id", userData.position_id)
          .single();

        if (!positionError && positionData) {
          userLevel = positionData.level || 0;
        }
      }
      const userBranch = userData.branch;

      // 특별 권한자 체크: 경영지원본부는 직급과 관계없이 또는 대표이사
      const hasSpecialPermission =
        userBranch === "경영지원본부" ||
        userBranch === "대표이사" ||
        userLevel >= 6 ||
        userData.name === "양병웅";

      // 일반 권한 체크 (신청자 또는 현재 결재자)
      const hasGeneralPermission =
        data.applicant_id === userId || data.current_approver_id === userId;

      // 디버깅 로그
      logger.log("getApprovalDocument 권한 체크:", {
        userName: userData.name,
        userBranch: userBranch,
        userLevel: userLevel,
        hasSpecialPermission: hasSpecialPermission,
        hasGeneralPermission: hasGeneralPermission,
        applicantId: data.applicant_id,
        currentApproverId: data.current_approver_id,
        userId: userId,
      });

      // 결재 완료된 문서는 작성자도 볼 수 있음
      const isCompletedDocument =
        data.status === "approved" || data.status === "rejected";
      const canViewCompletedDocument =
        isCompletedDocument && data.applicant_id === userId;

      if (
        !hasSpecialPermission &&
        !hasGeneralPermission &&
        !canViewCompletedDocument
      ) {
        return { success: false, error: "이 문서를 조회할 권한이 없습니다." };
      }
    }

    // 신청자 정보 별도 조회
    const { data: applicantData, error: applicantError } = await supabase
      .from("users")
      .select("name, branch")
      .eq("id", data.applicant_id)
      .single();

    if (applicantError) {
      logger.error("신청자 정보 조회 오류:", applicantError);
    }

    // 승인 이력 조회
    const { data: approvalHistoryData, error: historyError } = await supabase
      .from("approval_history")
      .select(
        `
        *,
        approver:users!approval_history_approver_id_fkey(name)
      `
      )
      .eq("document_id", documentId)
      .order("created_at", { ascending: true });

    if (historyError) {
      logger.error("승인 이력 조회 오류:", historyError);
    } else {
      logger.log("승인 이력 조회 성공:", approvalHistoryData);
    }

    // 첨부파일 조회
    const { data: attachmentsData, error: attachmentsError } = await supabase
      .from("approval_attachments")
      .select("*")
      .eq("document_id", documentId)
      .order("created_at", { ascending: true });

    if (attachmentsError) {
      logger.error("첨부파일 조회 오류:", attachmentsError);
    }

    // 템플릿 정규화: getFormTemplate과 동일한 로직 적용
    let normalizedTemplate = data.template;
    if (data.template && data.template.id) {
      const templateResult = await getFormTemplate(data.template.id);
      if (templateResult.success && templateResult.data) {
        normalizedTemplate = templateResult.data;
      }
    }

    const document = {
      ...data,
      applicant_name: applicantData?.name || "신청자",
      applicant_branch: applicantData?.branch || "부서",
      current_approver_name: data.current_approver?.name,
      template: normalizedTemplate, // 정규화된 템플릿 사용
      approval_history:
        approvalHistoryData?.map((history) => {
          const approverType = getApproverTypeFromName(history.approver?.name);
          logger.log("승인 이력 매핑:", {
            historyId: history.id,
            approverName: history.approver?.name,
            action: history.action,
            stepOrder: history.step_order,
            createdAt: history.created_at,
            approverType,
          });
          return {
            ...history,
            approver_name: history.approver?.name,
            approver_type: approverType,
          };
        }) || [],
      attachments: attachmentsData || [],
    };

    return { success: true, data: document };
  } catch (error) {
    logger.error("결재 문서 조회 오류:", error);
    return { success: false, error: "결재 문서를 불러오는데 실패했습니다." };
  }
}

export async function createApprovalDocument(
  request: CreateDocumentRequest,
  userId?: string,
  isSubmit: boolean = false
): Promise<ApprovalApiResponse<ApprovalDocument>> {
  try {
    // userId가 제공되지 않은 경우 클라이언트에서 전달받아야 함
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    // 템플릿 정보 가져오기
    const templateResult = await getFormTemplate(request.template_id);
    if (!templateResult.success || !templateResult.data) {
      return { success: false, error: "양식 템플릿을 찾을 수 없습니다." };
    }

    const template = templateResult.data;

    // 임시 템플릿 ID인 경우 실제 데이터베이스에 저장
    let actualTemplateId = request.template_id;
    if (request.template_id.startsWith("temp-")) {
      // 임시 템플릿을 데이터베이스에 저장
      const { data: savedTemplate, error: templateError } = await supabase
        .from("approval_form_templates")
        .insert({
          name: template.name,
          category: template.category,
          description: template.description,
          fields: template.fields,
          approval_flow: template.approval_flow,
          required_attachments: template.required_attachments,
          is_active: true,
          sort_order: template.sort_order,
        })
        .select()
        .single();

      if (templateError) {
        logger.error("템플릿 저장 오류:", templateError);

        // 오류 객체의 모든 속성을 로깅
        if (templateError && typeof templateError === "object") {
          logger.error("템플릿 오류 객체 속성들:", Object.keys(templateError));
          logger.error(
            "템플릿 오류 메시지:",
            (templateError as any).message || "메시지 없음"
          );
          logger.error(
            "템플릿 오류 코드:",
            (templateError as any).code || "코드 없음"
          );
          logger.error(
            "템플릿 오류 상세:",
            (templateError as any).details || "상세 없음"
          );
          logger.error(
            "템플릿 오류 힌트:",
            (templateError as any).hint || "힌트 없음"
          );
        } else {
          logger.error("템플릿 오류 타입:", typeof templateError);
          logger.error("템플릿 오류 값:", String(templateError));
        }

        logger.error("저장하려는 템플릿 데이터:", {
          name: template.name,
          category: template.category,
          description: template.description,
          fields: template.fields,
          approval_flow: template.approval_flow,
          required_attachments: template.required_attachments,
          is_active: true,
          sort_order: template.sort_order,
        });

        return { success: false, error: "템플릿 저장에 실패했습니다." };
      }

      actualTemplateId = savedTemplate.id;
      logger.log("임시 템플릿이 데이터베이스에 저장됨:", actualTemplateId);
    }

    // 승인자 결정 로직
    // 클라이언트가 결재선(approval_flow)을 전달한 경우 이를 우선 사용하고, 없으면 템플릿의 결재선을 사용
    let effectiveApprovalFlow: any =
      (request.form_data && (request.form_data as any).approval_flow) ||
      template.approval_flow;

    // approval_flow가 문자열이면 파싱
    if (typeof effectiveApprovalFlow === 'string') {
      try {
        effectiveApprovalFlow = JSON.parse(effectiveApprovalFlow);
      } catch (e) {
        logger.error("approval_flow 파싱 실패:", e);
      }
    }

    logger.log("createApprovalDocument - effectiveApprovalFlow:", effectiveApprovalFlow);
    logger.log("createApprovalDocument - candidates:", effectiveApprovalFlow?.candidates);

    // 결재선이 비어있거나 첫 스텝이 유효하지 않으면 템플릿 이름 기반 기본 결재선 보정
    const ensureValidFirstStep = (flow: any): boolean => {
      if (!flow) return false;
      if (Array.isArray(flow)) return flow.length > 0 && typeof flow[0] === "object" && Object.keys(flow[0] || {}).length > 0;
      if (flow.steps && Array.isArray(flow.steps)) return flow.steps.length > 0 && typeof flow.steps[0] === "object" && Object.keys(flow.steps[0] || {}).length > 0;
      return false;
    };

    // candidates가 있으면 보존하면서 steps만 보정
    const hasCandidates = effectiveApprovalFlow?.candidates && 
                          Array.isArray(effectiveApprovalFlow.candidates) && 
                          effectiveApprovalFlow.candidates.length > 0 &&
                          effectiveApprovalFlow.candidates.some((c: any) => Array.isArray(c) && c.length > 0);

    if (!ensureValidFirstStep(effectiveApprovalFlow)) {
      // 회계 관련 문서 기본 결재선: 재무담당자 -> 실장 -> 대표이사
      const name = template.name || "";
      const isAccounting = [
        "[운영비]입금요청서",
        "[운영비] 입금요청서",
        "[제휴]입금요청서",
        "[제휴] 입금요청서",
        "[적립금] 지출결의서",
        "[제휴] 환불요청서",
        "법인카드 사용내역 제출서",
      ].some((n) => name.includes(n) || name === n);

      if (isAccounting) {
        effectiveApprovalFlow = {
          steps: [
            { step: 1, approverType: "finance_manager", required: true },
            { step: 2, approverType: "general_manager", required: true },
            { step: 3, approverType: "ceo", required: true },
          ],
          // candidates가 있으면 보존
          ...(hasCandidates ? { candidates: effectiveApprovalFlow.candidates } : {}),
        };
      } else {
        // 일반 기본 결재선: 실장 -> 대표이사
        effectiveApprovalFlow = {
          steps: [
            { step: 1, approverType: "general_manager", required: true },
            { step: 2, approverType: "ceo", required: true },
          ],
          // candidates가 있으면 보존
          ...(hasCandidates ? { candidates: effectiveApprovalFlow.candidates } : {}),
        };
      }
      logger.log("결재선 보정 적용:", effectiveApprovalFlow);
    } else if (hasCandidates) {
      // candidates가 있으면 보존 (steps는 이미 유효함)
      logger.log("candidates 보존:", effectiveApprovalFlow.candidates);
    }

    const currentApproverId = await determineApprover(
      effectiveApprovalFlow,
      userId,
      request.form_data
    );

    logger.log("문서 생성 요청:", request);
    logger.log("긴급도:", request.priority);

    const documentData: any = {
      template_id: actualTemplateId,
      title: request.title,
      form_data: request.form_data,
      applicant_id: userId,
      current_approver_id: currentApproverId,
      status: isSubmit ? ("submitted" as const) : ("draft" as const),
      priority: request.priority || "normal",
      approval_flow: effectiveApprovalFlow,
    };

    // 휴가신청서인 경우 연차 관련 필드 자동 설정
    if (template.name === "휴가신청서" && request.form_data) {
      const formData = request.form_data;

      // leaveType 매핑
      const leaveTypeMapping: { [key: string]: string } = {
        연차: "annual_leave",
        오전반차: "morning_half_day_leave",
        오후반차: "afternoon_half_day_leave",
        병가: "sick_leave",
        경조사: "family_event_leave",
        기타: "other_leave",
      };

      documentData.leave_type =
        leaveTypeMapping[formData.leaveType] || "other_leave";

      // 휴가 기간 설정
      if (formData.leavePeriod_start && formData.leavePeriod_end) {
        documentData.leave_start_date = formData.leavePeriod_start;
        documentData.leave_end_date = formData.leavePeriod_end;
      }

      // 휴가 일수 설정 (오전반차/오후반차는 0.5일)
      if (formData.leavePeriod_days) {
        let days = parseInt(formData.leavePeriod_days) || 1;

        // 오전반차 또는 오후반차인 경우 0.5일로 설정
        if (
          formData.leaveType === "오전반차" ||
          formData.leaveType === "오후반차"
        ) {
          days = 0.5;
        }

        documentData.leave_days = days;
      }

      logger.log("휴가신청서 자동 설정:", {
        leave_type: documentData.leave_type,
        leave_start_date: documentData.leave_start_date,
        leave_end_date: documentData.leave_end_date,
        leave_days: documentData.leave_days,
      });
    }

    logger.log("저장할 문서 데이터:", documentData);

    const { data, error } = await supabase
      .from("approval_documents")
      .insert(documentData)
      .select()
      .single();

    if (error) throw error;

    // 긴급도에 따른 알림 전송 (제출된 경우에만)
    if (isSubmit && data) {
      const { data: userData } = await supabase
        .from("users")
        .select("name")
        .eq("id", userId)
        .single();

      if (userData) {
        await sendUrgentNotifications(
          data.id,
          request.priority || "normal",
          request.title,
          userData.name
        );
      }
    }

    return { success: true, data };
  } catch (error) {
    logger.error("결재 문서 생성 오류:", error);

    // 오류 객체의 모든 속성을 로깅
    if (error && typeof error === "object") {
      logger.error("오류 객체 속성들:", Object.keys(error));
      logger.error("오류 메시지:", (error as any).message || "메시지 없음");
      logger.error("오류 코드:", (error as any).code || "코드 없음");
      logger.error("오류 상세:", (error as any).details || "상세 없음");
      logger.error("오류 힌트:", (error as any).hint || "힌트 없음");
    } else {
      logger.error("오류 타입:", typeof error);
      logger.error("오류 값:", String(error));
    }

    logger.error("요청 데이터:", request);
    logger.error("사용자 ID:", userId);

    return { success: false, error: "결재 문서 생성에 실패했습니다." };
  }
}

export async function submitApprovalDocument(
  documentId: string
): Promise<ApprovalApiResponse<ApprovalDocument>> {
  try {
    const { data, error } = await supabase
      .from("approval_documents")
      .update({
        status: "submitted",
        updated_at: new Date().toISOString(),
      })
      .eq("id", documentId)
      .select()
      .single();

    if (error) throw error;

    return { success: true, data };
  } catch (error) {
    logger.error("결재 문서 제출 오류:", error);
    return { success: false, error: "결재 문서 제출에 실패했습니다." };
  }
}

export async function updateApprovalDocument(
  documentId: string,
  updateData: Partial<ApprovalDocument>
): Promise<ApprovalApiResponse<ApprovalDocument>> {
  try {
    const { data, error } = await supabase
      .from("approval_documents")
      .update(updateData)
      .eq("id", documentId)
      .select()
      .single();

    if (error) throw error;

    return { success: true, data };
  } catch (error) {
    logger.error("결재 문서 수정 오류:", error);
    return { success: false, error: "결재 문서 수정에 실패했습니다." };
  }
}

// 승인자 결정 로직
async function determineApprover(
  approvalFlow: any,
  applicantId: string,
  formData: Record<string, any>
): Promise<string | null> {
  try {
    // 두 가지 형식 지원: steps 배열 또는 직접 배열
    let firstStep;
    if (approvalFlow.steps && approvalFlow.steps.length > 0) {
      firstStep = approvalFlow.steps[0];
    } else if (Array.isArray(approvalFlow) && approvalFlow.length > 0) {
      firstStep = approvalFlow[0];
    } else {
      return null;
    }

    logger.log("[determineApprover] 첫 번째 결재 단계:", firstStep);
    logger.log("[determineApprover] approvalFlow:", approvalFlow);
    logger.log("[determineApprover] approvalFlow.candidates:", approvalFlow.candidates);

    // candidates가 있으면 첫 번째 단계의 첫 번째 사용자 ID를 직접 사용
    if (approvalFlow.candidates && Array.isArray(approvalFlow.candidates) && approvalFlow.candidates.length > 0) {
      const firstStepCandidates = approvalFlow.candidates[0];
      logger.log("[determineApprover] firstStepCandidates:", firstStepCandidates);
      
      if (Array.isArray(firstStepCandidates) && firstStepCandidates.length > 0) {
        const firstApproverId = firstStepCandidates[0];
        logger.log("[determineApprover] candidates에서 첫 번째 승인자 ID 사용:", firstApproverId);
        
        // ID가 유효한지 확인
        if (firstApproverId && typeof firstApproverId === 'string') {
          const { data: approverData, error: approverError } = await supabase
            .from("users")
            .select("id, name")
            .eq("id", firstApproverId)
            .maybeSingle();
          
          logger.log("[determineApprover] 승인자 조회 결과:", { data: approverData, error: approverError });
          
          if (approverData) {
            logger.log("[determineApprover] candidates에서 승인자 ID 확인 성공:", approverData.id, "이름:", approverData.name);
            return approverData.id;
          } else {
            logger.error("[determineApprover] candidates의 ID로 사용자를 찾을 수 없음:", firstApproverId);
          }
        }
      } else {
        logger.warn("[determineApprover] firstStepCandidates가 비어있음");
      }
    } else {
      logger.warn("[determineApprover] candidates가 없거나 비어있음");
    }

    // 사용자 정보 조회
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("branch, team, position_id")
      .eq("id", applicantId)
      .single();

    if (userError || !userData) {
      logger.error("사용자 정보 조회 실패:", userError);
      return null;
    }

    // 승인자 찾기 - 새로운 형식 지원
    let approverName, approverDept;

    if (firstStep.approver_id) {
      // approver_id가 사용자 ID인 경우 직접 사용
      const { data: approverData } = await supabase
        .from("users")
        .select("id")
        .eq("id", firstStep.approver_id)
        .maybeSingle();
      
      if (approverData) {
        logger.log("approver_id에서 승인자 ID 확인 성공:", approverData.id);
        return approverData.id;
      }
      
      // approver_id가 이름일 수 있음
      approverName = firstStep.approver_id;
      approverDept = firstStep.approver_type || "specific_user";
      logger.log("approver_id를 이름으로 사용:", {
        name: approverName,
        type: approverDept,
      });
    } else if (firstStep.approverType) {
      // 기존 형식: approverType 사용
      const approverInfo = getApproverInfo(firstStep.approverType);
      approverName = approverInfo.name;
      approverDept = approverInfo.dept;
      logger.log("승인자 타입:", firstStep.approverType);
      logger.log("승인자 정보:", approverInfo);
    } else if (firstStep.name && firstStep.role) {
      // 기존 형식: name과 role 직접 사용
      approverName = firstStep.name;
      approverDept = firstStep.role;
      logger.log("직접 승인자 정보:", {
        name: approverName,
        dept: approverDept,
      });
    } else {
      logger.error("승인자 정보를 찾을 수 없습니다:", firstStep);
      return null;
    }

    // 실제 승인자 ID 찾기 - 더 유연한 검색
    const approverQuery = supabase
      .from("users")
      .select("id")
      .eq("name", approverName);

    // 부서가 일치하는 경우 우선 검색 (부서 정보가 있을 때만)
    if (approverDept && approverDept !== "specific_user") {
      const { data: approverData, error: approverError } = await approverQuery
        .eq("branch", approverDept)
        .maybeSingle();

      if (!approverError && approverData) {
        logger.log("승인자 ID 찾기 성공 (부서 일치):", approverData.id);
        return approverData.id;
      }
    }

    // 부서가 일치하지 않거나 specific_user인 경우 이름만으로 검색
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("users")
      .select("id")
      .eq("name", approverName)
      .maybeSingle();

    if (!fallbackError && fallbackData) {
      logger.log("승인자 ID 찾기 성공 (이름만으로):", fallbackData.id);
      return fallbackData.id;
    }

    logger.error("승인자 조회 실패:", {
      approverError: null,
      fallbackError: fallbackError?.message || fallbackError,
      approverName,
      approverDept,
    });
    
    // 마지막 수단으로 관리자 사용
    const { data: adminData } = await supabase
      .from("users")
      .select("id")
      .eq("name", "관리자")
      .maybeSingle();

    return adminData?.id || null;
  } catch (error) {
    logger.error("승인자 결정 오류:", error);
    return null;
  }
}

// 승인 처리 함수 (클라이언트용)
export async function processApproval(
  request: ApprovalActionRequest,
  userId?: string
): Promise<ApprovalApiResponse<ApprovalDocument>> {
  try {
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    const response = await fetch("/api/approval/process", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        documentId: request.document_id,
        approverId: userId,
        action: request.action,
        comment: request.comment,
      }),
    });

    const result = await response.json();

    if (!response.ok) {
      logger.error("승인 처리 API 오류:", result);
      return {
        success: false,
        error: result.error || "승인 처리에 실패했습니다.",
      };
    }

    return result;
  } catch (error) {
    logger.error("승인 처리 오류:", error);
    return { success: false, error: "승인 처리에 실패했습니다." };
  }
}

// 승인 처리 함수 (서버용)
export async function processApprovalServer(
  request: ApprovalActionRequest,
  userId?: string
): Promise<ApprovalApiResponse<ApprovalDocument>> {
  try {
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    // 사용자 정보 조회하여 권한 확인
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("name, branch, position_id")
      .eq("id", userId)
      .single();

    if (userError || !userData) {
      logger.error("사용자 정보 조회 오류:", userError);
      return { success: false, error: "사용자 정보를 찾을 수 없습니다." };
    }

    // 직급 정보 별도 조회
    let userLevel = 0;
    if (userData.position_id) {
      const { data: positionData, error: positionError } = await supabase
        .from("positions")
        .select("level")
        .eq("id", userData.position_id)
        .single();

      if (!positionError && positionData) {
        userLevel = positionData.level || 0;
      }
    }

    // 문서 정보 조회하여 현재 결재자 및 템플릿 정보 확인
    const { data: currentDocumentData, error: documentError } = await supabase
      .from("approval_documents")
      .select(
        `
        current_approver_id, 
        status,
        template:approval_form_templates(name)
      `
      )
      .eq("id", request.document_id)
      .single();

    if (documentError || !currentDocumentData) {
      return { success: false, error: "문서를 찾을 수 없습니다." };
    }

    // 권한 체크: 직급과 부서 기반으로 안전하게 확인
    const userBranch = userData.branch;

    // 현재 결재자인지 확인
    const isCurrentApprover =
      currentDocumentData.current_approver_id === userId;

    // 사용자 역할 체크
    const isCEO = userLevel >= 6 || userData.name === "양병웅"; // 대표이사 레벨 또는 양병웅 (임시)
    const isAccountingManager = userData.name === "정채림"; // 회계 담당자 (임시)

    // 정채림의 경우 회계 관련 문서에 대해서만 승인 권한 부여
    let templateName: string | null = null;
    if (currentDocumentData.template) {
      if (Array.isArray(currentDocumentData.template)) {
        templateName = currentDocumentData.template[0]?.name || null;
      } else {
        templateName = (currentDocumentData.template as any)?.name || null;
      }
    }

    const isAccountingDocument =
      templateName &&
      [
        "[운영비]입금요청서",
        "[제휴]입금요청서",
        "[적립금] 지출결의서",
        "[제휴] 환불요청서",
        "법인카드 사용내역 제출서",
      ].includes(templateName);

    const hasChaerimAccountingPermission =
      userData.name === "정채림" && isAccountingDocument;

    // CEO가 승인할 수 없는 문서 유형 (휴가, 사원증, 명함 등)
    const isCEORestrictedDocument =
      isCEO &&
      templateName &&
      [
        "휴가신청서",
        "사원증신청서",
        "사원증 신청서",
        "명함신청서",
        "명함 신청서",
      ].includes(templateName);

    // CEO는 제한된 문서가 아닌 경우 승인 가능
    const isCEOApprovalLine = isCEO && !isCEORestrictedDocument;

    // 경영지원본부는 직급과 관계없이 승인 가능
    // 단, 회계 담당자와 CEO는 별도 처리
    const hasGeneralApprovalPermission =
      userBranch === "경영지원본부" && !isAccountingManager && !isCEO;

    // 순서대로 승인하도록 수정: 현재 결재자만 승인 가능
    // 단, currentApproverId가 null인 경우는 일반 권한 사용 (임시 해결책)
    const hasApprovalPermission =
      isCurrentApprover ||
      hasChaerimAccountingPermission ||
      (currentDocumentData.current_approver_id === null &&
        hasGeneralApprovalPermission);

    if (
      !hasApprovalPermission ||
      !["submitted", "pending"].includes(currentDocumentData.status)
    ) {
      return {
        success: false,
        error:
          "승인 권한이 없습니다. 현재 결재자가 아니거나 승인 대기 중인 문서가 아닙니다.",
      };
    }

    // 문서의 결재선 정보 가져오기
    const { data: approvalFlowData } = await supabase
      .from("approval_documents")
      .select("approval_flow")
      .eq("id", request.document_id)
      .single();

    let approvalFlow = approvalFlowData?.approval_flow;
    
    // approval_flow가 문자열이면 파싱
    if (typeof approvalFlow === 'string') {
      try {
        approvalFlow = JSON.parse(approvalFlow);
      } catch (e) {
        logger.error("[processApprovalServer] approval_flow 파싱 실패:", e);
      }
    }

    // 현재 승인자의 실제 단계를 candidates를 기반으로 정확히 찾기
    let currentStepOrder = 1;
    
    // candidates를 우선 사용하여 현재 승인자의 단계 찾기
    if (approvalFlow?.candidates && Array.isArray(approvalFlow.candidates)) {
      logger.log("[processApprovalServer] candidates 기반 단계 찾기:", approvalFlow.candidates);
      for (let i = 0; i < approvalFlow.candidates.length; i++) {
        const stepCandidates = approvalFlow.candidates[i];
        if (Array.isArray(stepCandidates) && stepCandidates.length > 0 && stepCandidates.includes(userId)) {
          currentStepOrder = i + 1;
          logger.log("[processApprovalServer] candidates에서 현재 승인자 단계 찾음:", currentStepOrder, "userId:", userId);
          break;
        }
      }
    }
    
    // candidates가 비어있거나 찾지 못한 경우, steps 배열과 approval_history를 기반으로 단계 찾기
    if (currentStepOrder === 1) {
      // 이미 승인한 단계 확인
      const { data: approvalHistory } = await supabase
        .from("approval_history")
        .select("step_order")
        .eq("document_id", request.document_id)
        .eq("action", "approve")
        .order("step_order", { ascending: true });
      
      const approvedSteps = (approvalHistory || []).map((h: any) => h.step_order);
      logger.log("[processApprovalServer] 이미 승인한 단계:", approvedSteps);
      
      // steps 배열에서 현재 승인자 찾기
      const steps = Array.isArray(approvalFlow) ? approvalFlow : (approvalFlow?.steps || []);
      if (Array.isArray(steps) && steps.length > 0) {
        for (let i = 0; i < steps.length; i++) {
          const step = steps[i];
          let stepUserId: string | null = null;
          
          // approver_id가 UUID인 경우
          if (step?.approver_id && step.approver_id === userId) {
            stepUserId = step.approver_id;
          }
          // approver_id가 이름인 경우
          else if (step?.approver_id && typeof step.approver_id === 'string' && step.approver_id === userData.name) {
            stepUserId = userId;
          }
          // approverType 기반으로 찾기
          else if (step?.approverType) {
            const approverInfo = getApproverInfo(step.approverType);
            if (approverInfo.name === userData.name || approverInfo.dept === userBranch) {
              stepUserId = userId;
            }
          }
          
          // 현재 단계가 아직 승인되지 않았고, 현재 사용자가 해당 단계의 승인자인 경우
          if (stepUserId === userId && !approvedSteps.includes(i + 1)) {
            currentStepOrder = i + 1;
            logger.log("[processApprovalServer] steps 배열에서 현재 승인자 단계 찾음:", currentStepOrder, "step:", step);
            break;
          }
        }
      }
      
      // 여전히 찾지 못한 경우, current_approver_id와 일치하는 단계 찾기
      if (currentStepOrder === 1 && currentDocumentData.current_approver_id === userId) {
        const steps = Array.isArray(approvalFlow) ? approvalFlow : (approvalFlow?.steps || []);
        if (Array.isArray(steps) && steps.length > 0) {
          // 이미 승인한 단계를 제외하고 다음 단계 찾기
          for (let i = 0; i < steps.length; i++) {
            if (!approvedSteps.includes(i + 1)) {
              currentStepOrder = i + 1;
              logger.log("[processApprovalServer] current_approver_id 기반으로 단계 찾음:", currentStepOrder);
              break;
            }
          }
        }
      }
    }
    
    logger.log("[processApprovalServer] 최종 currentStepOrder:", currentStepOrder);

    logger.log("현재 승인자 정보:", {
      userName: userData.name,
      userBranch,
      userLevel,
      currentStepOrder,
      approvalFlow,
    });

    // 중복 승인 방지: 이미 해당 단계에서 승인했는지 확인
    const { data: existingApproval } = await supabase
      .from("approval_history")
      .select("id")
      .eq("document_id", request.document_id)
      .eq("approver_id", userId)
      .eq("action", "approve")
      .single();

    if (existingApproval) {
      return {
        success: false,
        error: "이미 해당 단계에서 승인하셨습니다. 중복 승인은 불가능합니다.",
      };
    }

    // 승인 이력 추가
    const { data: historyData, error: historyError } = await supabase
      .from("approval_history")
      .insert({
        document_id: request.document_id,
        approver_id: userId,
        action: request.action,
        comment: request.comment,
        step_order: currentStepOrder,
      })
      .select()
      .single();

    if (historyError) {
      logger.error("승인 이력 저장 오류:", historyError);
      throw historyError;
    }

    logger.log("승인 이력 저장 완료:", historyData);
    logger.log("문서의 결재선:", approvalFlow);

    // 다음 결재자 결정 및 문서 상태 업데이트
    let newStatus = "submitted";
    let nextApproverId: string | null = null;

    if (request.action === "approve") {
      logger.log("승인 처리 시작:", {
        userName: userData.name,
        userBranch,
        userLevel,
        action: request.action,
      });

      // 다음 단계 결정 - candidates를 우선 사용
      // currentStepOrder는 1부터 시작하는 단계 번호
      // 예: currentStepOrder = 1 (첫 번째 단계) -> 다음 단계는 2번째 단계 -> 배열 인덱스는 1
      // 예: currentStepOrder = 2 (두 번째 단계) -> 다음 단계는 3번째 단계 -> 배열 인덱스는 2
      const nextStepIndex = currentStepOrder; // 다음 단계의 배열 인덱스 (currentStepOrder와 동일)
      logger.log("현재 단계:", currentStepOrder, "다음 단계 인덱스:", nextStepIndex, "candidates 길이:", approvalFlow?.candidates?.length);

      // candidates를 우선 사용하여 다음 승인자 ID 직접 가져오기
      if (approvalFlow?.candidates && Array.isArray(approvalFlow.candidates)) {
        if (nextStepIndex < approvalFlow.candidates.length) {
          const nextStepCandidates = approvalFlow.candidates[nextStepIndex];
          if (Array.isArray(nextStepCandidates) && nextStepCandidates.length > 0) {
            nextApproverId = nextStepCandidates[0]; // 첫 번째 후보 사용
            newStatus = "pending";
            logger.log("[processApprovalServer] candidates에서 다음 승인자 ID 가져옴:", nextApproverId, "다음 단계:", nextStepIndex + 1);
          } else {
            // 다음 단계에 후보가 없으면 문서 완료
            newStatus = "approved";
            logger.log("[processApprovalServer] 다음 단계 후보 없음 - 문서 완료");
          }
        } else {
          // 다음 단계가 없으면 문서 완료
          newStatus = "approved";
          logger.log("[processApprovalServer] 마지막 단계 승인 - 문서 완료 (nextStepIndex:", nextStepIndex, ">= candidates.length:", approvalFlow.candidates.length);
        }
      } else {
        // candidates 배열이 없으면 steps 배열 사용 (아래 로직에서 처리)
        logger.log("[processApprovalServer] candidates 배열 없음 - steps 배열 사용");
      }

      // candidates가 없거나 다음 단계가 없는 경우, steps 배열 사용
      if (!nextApproverId) {
        const currentStepIndex = currentStepOrder - 1; // currentStepOrder는 1부터 시작하므로 -1
        let nextStep = null;

        if (Array.isArray(approvalFlow)) {
          // approval_flow가 직접 배열인 경우
          nextStep = approvalFlow[currentStepIndex + 1];
        } else if (approvalFlow?.steps) {
          // approval_flow.steps 구조인 경우
          nextStep = approvalFlow.steps[currentStepIndex + 1];
        }

        logger.log("현재 승인자 단계 인덱스:", currentStepIndex);
        logger.log("다음 단계:", nextStep);

        if (nextStep) {
          // 다음 단계가 있으면 다음 승인자로 넘어감
          const stepApproverId = (nextStep as any).approver_id;
          let nextApproverName = "";
          let isUUID = false;

          // UUID 형식인지 확인 (일반적으로 36자 길이의 하이픈 포함 문자열)
          if (stepApproverId && typeof stepApproverId === 'string' && stepApproverId.length === 36 && stepApproverId.includes('-')) {
            // approver_id가 UUID인 경우
            nextApproverId = stepApproverId;
            isUUID = true;
            logger.log("다음 승인자 ID (UUID):", nextApproverId);
          } else if (stepApproverId) {
            // approver_id가 이름인 경우
            nextApproverName = stepApproverId;
          } else if (Array.isArray(approvalFlow)) {
            // 직접 배열 구조인 경우
            nextApproverName = (nextStep as any).name;
          } else {
            // steps 구조인 경우
            const nextApproverInfo = getApproverInfo(
              (nextStep as any).approverType
            );
            nextApproverName = nextApproverInfo.name;
          }

          if (!isUUID && nextApproverName) {
            logger.log("다음 승인자 이름:", nextApproverName);

            // 다음 승인자 ID 찾기 (이름으로)
            const { data: nextApproverData } = await supabase
              .from("users")
              .select("id")
              .eq("name", nextApproverName)
              .maybeSingle();

            if (nextApproverData) {
              nextApproverId = nextApproverData.id;
              newStatus = "pending";
              logger.log("다음 결재자 설정 (이름으로 찾음):", nextApproverId, "상태:", newStatus);
            } else {
              newStatus = "approved";
              logger.log("다음 승인자 없음 - 문서 완료 (이름으로 찾기 실패)");
            }
          } else if (isUUID && nextApproverId) {
            // UUID인 경우 바로 사용
            newStatus = "pending";
            logger.log("다음 결재자 설정 (UUID):", nextApproverId, "상태:", newStatus);
          } else {
            newStatus = "approved";
            logger.log("다음 승인자 정보 없음 - 문서 완료");
          }
        } else {
          // 다음 단계가 없으면 문서 완료
          newStatus = "approved";
          logger.log("마지막 단계 승인 - 문서 완료");
        }
      }
    } else if (request.action === "reject") {
      // 유현모 실장이 반려하면 양병웅 대표이사도 자동 반려 처리
      if (userBranch === "경영지원본부" && userLevel >= 8) {
        logger.log("유현모 실장 반려 - 양병웅 대표이사도 자동 반려 처리");

        // 양병웅 대표이사에게도 반려 이력 추가
        const { data: ceoData } = await supabase
          .from("users")
          .select("id")
          .eq("name", "양병웅 대표이사")
          .single();

        if (ceoData) {
          // 양병웅 대표이사 반려 이력 추가
          await supabase.from("approval_history").insert({
            document_id: request.document_id,
            approver_id: ceoData.id,
            action: "reject",
            comment: "유현모 실장 반려로 인한 자동 반려",
            step_order: 2,
          });
        }
      }

      newStatus = "rejected";
      logger.log("문서 반려 처리:", newStatus);
    } else if (request.action === "return") {
      newStatus = "draft";
      logger.log("문서 반려 처리:", newStatus);
    }

    const updateData: any = {
      status: newStatus,
      updated_at: new Date().toISOString(),
    };

    // 다음 결재자가 있으면 current_approver_id 업데이트
    if (nextApproverId) {
      updateData.current_approver_id = nextApproverId;
    }

    logger.log("문서 상태 업데이트 데이터:", updateData);

    const { data, error } = await supabase
      .from("approval_documents")
      .update(updateData)
      .eq("id", request.document_id)
      .select()
      .single();

    if (error) {
      logger.error("문서 상태 업데이트 오류:", error);
      throw error;
    }

    logger.log("문서 상태 업데이트 완료:", data);

    // 연차 신청이 최종 승인된 경우 연차 차감 처리
    logger.log("승인 완료 후 연차 차감 체크:", {
      newStatus,
      leave_type: data.leave_type,
      leave_days: data.leave_days,
      applicant_id: data.applicant_id,
      title: data.title,
    });

    // 연차, 오전반차, 오후반차인 경우 연차 차감
    const shouldDeductAnnualLeave =
      newStatus === "approved" &&
      (data.leave_type === "annual_leave" ||
        data.leave_type === "morning_half_day_leave" ||
        data.leave_type === "afternoon_half_day_leave");

    if (shouldDeductAnnualLeave) {
      logger.log("연차/반차 신청 승인 완료 - 연차 차감 시작");

      const leaveDays = data.leave_days || 0;
      const applicantId = data.applicant_id;

      if (leaveDays > 0 && applicantId) {
        const result = await deductAnnualLeave(applicantId, leaveDays);

        if (result.success) {
          logger.log(
            `연차 차감 완료: 사용자 ${applicantId}, ${leaveDays}일 차감 (유형: ${data.leave_type})`
          );
        } else {
          logger.error("연차 차감 실패:", result.message);
          // 연차 차감 실패는 경고로 처리하고 승인은 유지
        }
      } else {
        logger.warn("연차 차감 정보 누락:", {
          leaveDays,
          applicantId,
        });
      }
    } else {
      logger.log("연차 차감 조건 불만족:", {
        isApproved: newStatus === "approved",
        shouldDeductAnnualLeave,
        leaveType: data.leave_type,
      });
    }

    return { success: true, data };
  } catch (error) {
    logger.error("승인 처리 오류:", error);
    return { success: false, error: "승인 처리에 실패했습니다." };
  }
}

// 즐겨찾기 관련 함수들
export async function getFavoriteForms(
  userId: string
): Promise<ApprovalApiResponse<UserFavoriteForm[]>> {
  try {
    const { data, error } = await supabase
      .from("user_favorite_forms")
      .select(
        `
        *,
        template:approval_form_templates(*)
      `
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (error) throw error;

    return { success: true, data: data || [] };
  } catch (error) {
    logger.error("즐겨찾기 조회 오류:", error);
    return { success: false, error: "즐겨찾기를 불러오는데 실패했습니다." };
  }
}

export async function toggleFavoriteForm(
  templateId: string,
  userId?: string
): Promise<ApprovalApiResponse<boolean>> {
  try {
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    // 기존 즐겨찾기 확인
    const { data: existing } = await supabase
      .from("user_favorite_forms")
      .select("id")
      .eq("user_id", userId)
      .eq("template_id", templateId)
      .single();

    if (existing) {
      // 즐겨찾기 제거
      const { error } = await supabase
        .from("user_favorite_forms")
        .delete()
        .eq("user_id", userId)
        .eq("template_id", templateId);

      if (error) throw error;
      return { success: true, data: false };
    } else {
      // 즐겨찾기 추가
      const { error } = await supabase.from("user_favorite_forms").insert({
        user_id: userId,
        template_id: templateId,
      });

      if (error) throw error;
      return { success: true, data: true };
    }
  } catch (error) {
    logger.error("즐겨찾기 토글 오류:", error);
    return { success: false, error: "즐겨찾기 처리에 실패했습니다." };
  }
}

// 알림 전송 함수
async function sendApprovalNotification(
  documentId: string,
  userId: string,
  notificationType: string,
  title: string,
  message: string,
  priority: string = "normal"
) {
  try {
    await supabase.from("approval_notifications").insert({
      document_id: documentId,
      user_id: userId,
      notification_type: notificationType,
      title,
      message,
      priority,
    });
  } catch (error) {
    logger.error("알림 전송 오류:", error);
  }
}

// 긴급도에 따른 알림 전송
async function sendUrgentNotifications(
  documentId: string,
  priority: string,
  title: string,
  applicantName: string
) {
  if (priority === "very_urgent") {
    // 매우긴급인 경우 모든 결재자에게 알림
    const { data: approvers } = await supabase
      .from("users")
      .select("id, name")
      .or("name.eq.유현모,name.eq.양병웅 대표이사");

    if (approvers) {
      for (const approver of approvers) {
        await sendApprovalNotification(
          documentId,
          approver.id,
          "urgent_document",
          `🚨 매우긴급 결재 요청: ${title}`,
          `${applicantName}님이 매우긴급 결재를 요청했습니다. 즉시 확인해주세요.`,
          "very_urgent"
        );
      }
    }
  } else if (priority === "urgent") {
    // 긴급인 경우 현재 결재자에게만 알림
    const { data: document } = await supabase
      .from("approval_documents")
      .select("current_approver_id")
      .eq("id", documentId)
      .single();

    if (document?.current_approver_id) {
      await sendApprovalNotification(
        documentId,
        document.current_approver_id,
        "urgent_document",
        `⚠️ 긴급 결재 요청: ${title}`,
        `${applicantName}님이 긴급 결재를 요청했습니다.`,
        "urgent"
      );
    }
  }
}

// 결재자가 반려한 문서들 조회
export async function getMyRejectedDocuments(
  userId?: string,
  page: number = 1,
  pageSize: number = 10
): Promise<
  ApprovalApiResponse<{
    documents: ApprovalDocument[];
    totalCount: number;
    totalPages: number;
  }>
> {
  try {
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    // approval_history에서 해당 사용자가 반려한 문서들을 조회
    const { data: historyData, error: historyError } = await supabase
      .from("approval_history")
      .select(
        `
        document_id,
        action,
        comment,
        created_at
      `
      )
      .eq("approver_id", userId)
      .eq("action", "reject")
      .order("created_at", { ascending: false });

    if (historyError) throw historyError;

    if (!historyData || historyData.length === 0) {
      return {
        success: true,
        data: {
          documents: [],
          totalCount: 0,
          totalPages: 0,
        },
      };
    }

    // 문서 ID 목록 추출
    const documentIds = historyData.map((h) => h.document_id);

    // 해당 문서들의 상세 정보 조회
    let query = supabase
      .from("approval_documents")
      .select(
        `
        *,
        applicant:users!approval_documents_applicant_id_fkey(name),
        current_approver:users!approval_documents_current_approver_id_fkey(name),
        template:approval_form_templates(*),
        approval_attachments(*)
      `
      )
      .in("id", documentIds)
      .eq("status", "rejected") // 반려된 문서만
      .order("created_at", { ascending: false });

    // 전체 개수 조회
    const countQuery = supabase
      .from("approval_documents")
      .select("*", { count: "exact", head: true })
      .in("id", documentIds)
      .eq("status", "rejected");

    const { count, error: countError } = await countQuery;
    if (countError) throw countError;

    const totalCount = count || 0;
    const totalPages = Math.ceil(totalCount / pageSize);

    // 페이징 적용
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    query = query.range(from, to);

    const { data, error } = await query;

    if (error) throw error;

    logger.log("getMyRejectedDocuments 결과:", data);

    // 첨부파일 정보를 별도로 조회하여 추가
    if (data && data.length > 0) {
      const docIds = data.map((doc) => doc.id);
      const { data: attachmentsData, error: attachmentsError } = await supabase
        .from("approval_attachments")
        .select("*")
        .in("document_id", docIds);

      if (!attachmentsError && attachmentsData) {
        // 첨부파일을 문서별로 그룹화
        const attachmentsByDocument = attachmentsData.reduce(
          (acc: any, attachment: any) => {
            if (!acc[attachment.document_id]) {
              acc[attachment.document_id] = [];
            }
            acc[attachment.document_id].push(attachment);
            return acc;
          },
          {}
        );

        // 각 문서에 첨부파일 정보 추가
        data.forEach((doc: any) => {
          doc.attachments = attachmentsByDocument[doc.id] || [];
        });
      }
    }

    return {
      success: true,
      data: {
        documents: data || [],
        totalCount,
        totalPages,
      },
    };
  } catch (error) {
    logger.error("반려한 문서 조회 오류:", error);
    return { success: false, error: "반려한 문서 조회에 실패했습니다." };
  }
}

// 자기가 올린 결재 완료된 문서들 조회 (승인/반려 완료)
export async function getMyCompletedDocuments(
  userId?: string,
  page: number = 1,
  pageSize: number = 10
): Promise<
  ApprovalApiResponse<{
    documents: ApprovalDocument[];
    totalCount: number;
    totalPages: number;
  }>
> {
  try {
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    let query = supabase
      .from("approval_documents")
      .select(
        `
        *,
        applicant:users!approval_documents_applicant_id_fkey(name),
        current_approver:users!approval_documents_current_approver_id_fkey(name),
        template:approval_form_templates(*),
        approval_attachments(*)
      `
      )
      .eq("applicant_id", userId) // 자기가 올린 문서만
      .in("status", ["approved", "rejected"]) // 승인 또는 반려 완료된 문서만
      .order("created_at", { ascending: false });

    logger.log("getMyCompletedDocuments 쿼리 실행:", {
      userId,
      statusFilter: ["approved", "rejected"],
    });

    // 전체 개수 조회 (별도 쿼리)
    const countQuery = supabase
      .from("approval_documents")
      .select("*", { count: "exact", head: true })
      .eq("applicant_id", userId)
      .in("status", ["approved", "rejected"]);

    const { count, error: countError } = await countQuery;
    if (countError) throw countError;

    const totalCount = count || 0;
    const totalPages = Math.ceil(totalCount / pageSize);

    // 페이징 적용
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    query = query.range(from, to);

    const { data, error } = await query;

    if (error) throw error;

    logger.log("getMyCompletedDocuments 결과:", data);

    // 반려된 문서와 승인된 문서를 구분하여 로깅
    if (data) {
      const approvedDocs = data.filter((doc) => doc.status === "approved");
      const rejectedDocs = data.filter((doc) => doc.status === "rejected");

      logger.log("승인된 문서 수:", approvedDocs.length);
      logger.log("반려된 문서 수:", rejectedDocs.length);
      logger.log(
        "반려된 문서 목록:",
        rejectedDocs.map((doc) => ({
          id: doc.id,
          title: doc.title,
          status: doc.status,
        }))
      );
    }

    // 첨부파일 정보를 별도로 조회하여 추가
    if (data && data.length > 0) {
      const documentIds = data.map((doc) => doc.id);
      const { data: attachmentsData, error: attachmentsError } = await supabase
        .from("approval_attachments")
        .select("*")
        .in("document_id", documentIds);

      if (!attachmentsError && attachmentsData) {
        // 각 문서에 첨부파일 정보 추가
        const documentsWithAttachments = data.map((doc) => ({
          ...doc,
          attachments: attachmentsData.filter(
            (att) => att.document_id === doc.id
          ),
        }));

        logger.log(
          "getMyCompletedDocuments 첨부파일 포함된 문서들:",
          documentsWithAttachments
        );
        return {
          success: true,
          data: {
            documents: documentsWithAttachments,
            totalCount,
            totalPages,
          },
        };
      }
    }

    return {
      success: true,
      data: {
        documents: data || [],
        totalCount,
        totalPages,
      },
    };
  } catch (error) {
    logger.error("내 완료 문서 조회 오류:", error);
    return {
      success: false,
      error: "완료된 문서를 불러오는데 실패했습니다.",
    };
  }
}

// 통계 관련 함수
export async function getApprovalStats(
  userId: string
): Promise<ApprovalApiResponse<ApprovalStats>> {
  try {
    // 실제 구현에서는 복잡한 통계 쿼리 실행
    const stats: ApprovalStats = {
      total_documents: 0,
      pending_approvals: 0,
      my_documents: 0,
      approved_this_month: 0,
      rejected_this_month: 0,
      average_approval_time: 0,
    };

    return { success: true, data: stats };
  } catch (error) {
    logger.error("통계 조회 오류:", error);
    return { success: false, error: "통계를 불러오는데 실패했습니다." };
  }
}

// 승인된 휴가 신청 데이터 가져오기 (달력용)
export async function getApprovedVacationRequests(): Promise<
  ApprovalDocument[]
> {
  try {
    // 먼저 휴가신청 템플릿 ID들을 가져오기
    const { data: templates, error: templateError } = await supabase
      .from("approval_form_templates")
      .select("id")
      .eq("name", "휴가신청서")
      .eq("is_active", true);

    if (templateError) throw templateError;

    if (!templates || templates.length === 0) {
      return [];
    }

    const templateIds = templates.map((t) => t.id);

    // 승인된 휴가 신청 문서들 가져오기
    const { data, error } = await supabase
      .from("approval_documents")
      .select(
        `
        *,
        users!approval_documents_applicant_id_fkey(name, branch),
        template:approval_form_templates(*)
      `
      )
      .eq("status", "approved")
      .in("template_id", templateIds)
      .order("created_at", { ascending: false });

    if (error) throw error;

    // 데이터를 평면화하여 반환
    return (data || []).map((doc: any) => ({
      ...doc,
      applicant_name: doc.users?.name || "",
      applicant_branch: doc.users?.branch || "",
    }));
  } catch (error) {
    logger.error("휴가 신청 데이터 조회 오류:", error);
    return [];
  }
}
