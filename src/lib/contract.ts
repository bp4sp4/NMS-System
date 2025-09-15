import { supabase } from "./supabase";
import type {
  Contract,
  ContractSignature,
  ContractApprovalHistory,
  ContractNotification,
  ContractAttachment,
  CreateContractRequest,
  ContractApprovalRequest,
  ContractSignatureRequest,
  ContractFilter,
  ContractStats,
  ContractApiResponse,
  ContractType,
  ContractStatus,
} from "@/types/contract";

// 계약서 템플릿 관련 함수들
export async function getContractTemplates(): Promise<
  ContractApiResponse<any[]>
> {
  try {
    const { data, error } = await supabase
      .from("approval_form_templates")
      .select("*")
      .eq("category", "계약서")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error) throw error;

    return { success: true, data: data || [] };
  } catch (error) {
    console.error("계약서 템플릿 조회 오류:", error);
    return {
      success: false,
      error: "계약서 템플릿을 불러오는데 실패했습니다.",
    };
  }
}

export async function getContractTemplate(
  templateId: string
): Promise<ContractApiResponse<any>> {
  try {
    const { data, error } = await supabase
      .from("approval_form_templates")
      .select("*")
      .eq("id", templateId)
      .eq("category", "계약서")
      .eq("is_active", true)
      .single();

    if (error) throw error;

    return { success: true, data };
  } catch (error) {
    console.error("계약서 템플릿 조회 오류:", error);
    return {
      success: false,
      error: "계약서 템플릿을 불러오는데 실패했습니다.",
    };
  }
}

// 계약서 관련 함수들
export async function getContracts(
  userId?: string,
  status?: ContractStatus
): Promise<ContractApiResponse<Contract[]>> {
  try {
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    let query = supabase
      .from("contracts")
      .select(
        `
        *,
        applicant:users!contracts_applicant_id_fkey(name, branch),
        current_approver:users!contracts_current_approver_id_fkey(name),
        template:approval_form_templates(*),
        customer:customers(*)
      `
      )
      .eq("applicant_id", userId)
      .order("created_at", { ascending: false });

    if (status) {
      query = query.eq("status", status);
    }

    const { data, error } = await query;

    if (error) throw error;

    // 신청자 이름 추가
    const contractsWithNames = (data || []).map((contract) => ({
      ...contract,
      applicant_name: contract.applicant?.name || "신청자",
      applicant_branch: contract.applicant?.branch || "부서",
      current_approver_name: contract.current_approver?.name,
    }));

    return { success: true, data: contractsWithNames };
  } catch (error) {
    console.error("계약서 조회 오류:", error);
    return { success: false, error: "계약서를 불러오는데 실패했습니다." };
  }
}

// 승인 대기 중인 계약서들 조회 (승인자가 볼 수 있는 계약서들)
export async function getPendingContracts(
  userId?: string
): Promise<ContractApiResponse<Contract[]>> {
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
      return { success: false, error: "사용자 정보를 찾을 수 없습니다." };
    }

    // 경영지원본부는 모든 계약서 승인 가능
    // 그 외는 이사(level 5) 이상만 승인 가능
    const userBranch = userData.branch;
    if (userBranch !== "경영지원본부") {
      // 직급 확인
      const { data: positionData } = await supabase
        .from("positions")
        .select("level")
        .eq("id", userData.position_id)
        .single();

      if (!positionData || positionData.level < 5) {
        return { success: true, data: [] }; // 빈 배열 반환
      }
    }

    const query = supabase
      .from("contracts")
      .select(
        `
        *,
        applicant:users!contracts_applicant_id_fkey(name, branch),
        current_approver:users!contracts_current_approver_id_fkey(name),
        template:approval_form_templates(*),
        customer:customers(*)
      `
      )
      .eq("current_approver_id", userId)
      .in("status", ["pending"])
      .order("created_at", { ascending: false });

    const { data, error } = await query;

    if (error) throw error;

    // 신청자 이름 추가
    const contractsWithNames = (data || []).map((contract) => ({
      ...contract,
      applicant_name: contract.applicant?.name || "신청자",
      applicant_branch: contract.applicant?.branch || "부서",
      current_approver_name: contract.current_approver?.name,
    }));

    return { success: true, data: contractsWithNames };
  } catch (error) {
    console.error("승인 대기 계약서 조회 오류:", error);
    return {
      success: false,
      error: "승인 대기 계약서를 불러오는데 실패했습니다.",
    };
  }
}

export async function getContract(
  contractId: string,
  userId?: string
): Promise<ContractApiResponse<Contract>> {
  try {
    const { data, error } = await supabase
      .from("contracts")
      .select(
        `
        *,
        applicant:users!contracts_applicant_id_fkey(name, branch),
        current_approver:users!contracts_current_approver_id_fkey(name),
        template:approval_form_templates(*),
        customer:customers(*)
      `
      )
      .eq("id", contractId)
      .single();

    if (error) throw error;

    // 권한 확인: 신청자 또는 현재 승인자만 계약서를 볼 수 있음
    if (
      userId &&
      data.applicant_id !== userId &&
      data.current_approver_id !== userId
    ) {
      return { success: false, error: "이 계약서를 조회할 권한이 없습니다." };
    }

    // 신청자 이름 추가
    const contractWithNames = {
      ...data,
      applicant_name: data.applicant?.name || "신청자",
      applicant_branch: data.applicant?.branch || "부서",
      current_approver_name: data.current_approver?.name,
    };

    return { success: true, data: contractWithNames };
  } catch (error) {
    console.error("계약서 조회 오류:", error);
    return { success: false, error: "계약서를 불러오는데 실패했습니다." };
  }
}

export async function createContract(
  request: CreateContractRequest,
  userId?: string
): Promise<ContractApiResponse<Contract>> {
  try {
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    // 템플릿 정보 가져오기
    const templateResult = await getContractTemplate(request.template_id);
    if (!templateResult.success || !templateResult.data) {
      return { success: false, error: "계약서 템플릿을 찾을 수 없습니다." };
    }

    const template = templateResult.data;

    // 승인자 결정 로직
    const currentApproverId = await determineContractApprover(
      template.approval_flow,
      userId,
      request.contract_data
    );

    const contractData = {
      template_id: request.template_id,
      title: request.title,
      contract_type: request.contract_type,
      customer_id: request.customer_id,
      customer_name: request.customer_name,
      customer_phone: request.customer_phone,
      customer_email: request.customer_email,
      contract_data: request.contract_data,
      contract_amount: request.contract_amount || 0,
      contract_period_start: request.contract_period_start,
      contract_period_end: request.contract_period_end,
      applicant_id: userId,
      current_approver_id: currentApproverId,
      status: "draft" as const,
      priority: request.priority || "normal",
      approval_flow: template.approval_flow,
      notes: request.notes,
    };

    const { data, error } = await supabase
      .from("contracts")
      .insert(contractData)
      .select()
      .single();

    if (error) throw error;

    return { success: true, data };
  } catch (error) {
    console.error("계약서 생성 오류:", error);
    return { success: false, error: "계약서 생성에 실패했습니다." };
  }
}

export async function submitContract(
  contractId: string
): Promise<ContractApiResponse<Contract>> {
  try {
    const { data, error } = await supabase
      .from("contracts")
      .update({
        status: "pending",
        updated_at: new Date().toISOString(),
      })
      .eq("id", contractId)
      .select()
      .single();

    if (error) throw error;

    return { success: true, data };
  } catch (error) {
    console.error("계약서 제출 오류:", error);
    return { success: false, error: "계약서 제출에 실패했습니다." };
  }
}

export async function updateContract(
  contractId: string,
  updateData: Partial<Contract>
): Promise<ContractApiResponse<Contract>> {
  try {
    const { data, error } = await supabase
      .from("contracts")
      .update(updateData)
      .eq("id", contractId)
      .select()
      .single();

    if (error) throw error;

    return { success: true, data };
  } catch (error) {
    console.error("계약서 수정 오류:", error);
    return { success: false, error: "계약서 수정에 실패했습니다." };
  }
}

// 계약서 승인 처리 함수
export async function processContractApproval(
  request: ContractApprovalRequest,
  userId?: string
): Promise<ContractApiResponse<Contract>> {
  try {
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    // 사용자 정보 조회하여 권한 확인
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("name, branch")
      .eq("id", userId)
      .single();

    if (userError || !userData) {
      return { success: false, error: "사용자 정보를 찾을 수 없습니다." };
    }

    // 계약서 정보 조회하여 현재 승인자 확인
    const { data: contractData, error: contractError } = await supabase
      .from("contracts")
      .select("current_approver_id, status")
      .eq("id", request.contract_id)
      .single();

    if (contractError || !contractData) {
      return { success: false, error: "계약서를 찾을 수 없습니다." };
    }

    // 현재 승인자가 본인이 아니거나 계약서 상태가 승인 대기 중이 아닌 경우
    if (
      contractData.current_approver_id !== userId ||
      contractData.status !== "pending"
    ) {
      return {
        success: false,
        error:
          "승인 권한이 없습니다. 현재 승인자가 아니거나 승인 대기 중인 계약서가 아닙니다.",
      };
    }

    // 승인 이력 추가
    const { error: historyError } = await supabase
      .from("contract_approval_history")
      .insert({
        contract_id: request.contract_id,
        approver_id: userId,
        action: request.action,
        comment: request.comment,
        step_order: 1, // 실제로는 현재 단계 계산
      });

    if (historyError) throw historyError;

    // 계약서 상태 업데이트
    let newStatus: ContractStatus;
    if (request.action === "approve") {
      newStatus = "approved";
    } else if (request.action === "return") {
      newStatus = "draft";
    } else {
      newStatus = "rejected";
    }

    const { data, error } = await supabase
      .from("contracts")
      .update({
        status: newStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", request.contract_id)
      .select()
      .single();

    if (error) throw error;

    return { success: true, data };
  } catch (error) {
    console.error("계약서 승인 처리 오류:", error);
    return { success: false, error: "계약서 승인 처리에 실패했습니다." };
  }
}

// 계약서 서명 함수
export async function signContract(
  request: ContractSignatureRequest,
  userId?: string
): Promise<ContractApiResponse<ContractSignature>> {
  try {
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    // 계약서 상태 확인
    const { data: contractData, error: contractError } = await supabase
      .from("contracts")
      .select("status, applicant_id")
      .eq("id", request.contract_id)
      .single();

    if (contractError || !contractData) {
      return { success: false, error: "계약서를 찾을 수 없습니다." };
    }

    if (contractData.status !== "approved") {
      return { success: false, error: "승인된 계약서만 서명할 수 있습니다." };
    }

    // 서명 데이터 저장
    const signatureData = {
      contract_id: request.contract_id,
      signer_type: request.signer_type,
      signer_id: request.signer_type === "internal" ? userId : undefined,
      signer_name: request.signer_name,
      signer_email: request.signer_email,
      signature_data: request.signature_data,
    };

    const { data, error } = await supabase
      .from("contract_signatures")
      .insert(signatureData)
      .select()
      .single();

    if (error) throw error;

    // 계약서 상태를 서명완료로 업데이트
    await supabase
      .from("contracts")
      .update({
        status: "signed",
        signed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", request.contract_id);

    return { success: true, data };
  } catch (error) {
    console.error("계약서 서명 오류:", error);
    return { success: false, error: "계약서 서명에 실패했습니다." };
  }
}

// 승인자 결정 로직
async function determineContractApprover(
  approvalFlow: any,
  applicantId: string,
  contractData: Record<string, any>
): Promise<string | null> {
  try {
    // 첫 번째 승인 단계의 승인자 찾기
    const firstStep = approvalFlow.steps?.[0];
    if (!firstStep) return null;

    // 사용자 정보 조회
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("branch, team, position_id")
      .eq("id", applicantId)
      .single();

    if (userError || !userData) {
      console.error("사용자 정보 조회 실패:", userError);
      return null;
    }

    // 승인자 타입에 따른 승인자 찾기
    const approverType = firstStep.approverType;

    // 승인자 매핑 정보 사용 (기존 approval.ts의 함수 활용)
    const approverInfo = getApproverInfo(approverType);

    // 실제 승인자 ID 찾기
    const { data: approverData, error: approverError } = await supabase
      .from("users")
      .select("id")
      .eq("name", approverInfo.name)
      .eq("branch", approverInfo.dept)
      .single();

    if (approverError || !approverData) {
      console.error("승인자 조회 실패:", approverError);
      return null;
    }

    return approverData.id;
  } catch (error) {
    console.error("승인자 결정 오류:", error);
    return null;
  }
}

// 승인자 정보 매핑 함수 (기존 approval.ts에서 가져옴)
function getApproverInfo(approverType: string): {
  name: string;
  dept: string;
} {
  const approverMap: Record<string, { name: string; dept: string }> = {
    hr_manager: { name: "경영실장", dept: "경영지원본부" },
    general_manager: { name: "경영실장", dept: "경영지원본부" },
    accounting_manager: { name: "경영실장", dept: "경영지원본부" },
    purchase_manager: { name: "경영실장", dept: "경영지원본부" },
    sales_manager: { name: "경영실장", dept: "경영지원본부" },
    director: { name: "이사", dept: "경영지원본부" },
    ceo: { name: "대표이사", dept: "경영지원본부" },
  };

  return approverMap[approverType] || { name: "승인자", dept: "부서" };
}

// 계약서 승인 이력 조회 함수
export async function getContractApprovalHistory(
  contractId: string
): Promise<ContractApiResponse<ContractApprovalHistory[]>> {
  try {
    const { data, error } = await supabase
      .from("contract_approval_history")
      .select(
        `
        *,
        approver:users!contract_approval_history_approver_id_fkey(name)
      `
      )
      .eq("contract_id", contractId)
      .order("created_at", { ascending: true });

    if (error) throw error;

    // 승인자 이름 추가
    const historyWithNames = (data || []).map((history) => ({
      ...history,
      approver_name: history.approver?.name || "승인자",
    }));

    return { success: true, data: historyWithNames };
  } catch (error) {
    console.error("계약서 승인 이력 조회 오류:", error);
    return {
      success: false,
      error: "계약서 승인 이력을 불러오는데 실패했습니다.",
    };
  }
}

// 계약서 서명 이력 조회 함수
export async function getContractSignatures(
  contractId: string
): Promise<ContractApiResponse<ContractSignature[]>> {
  try {
    const { data, error } = await supabase
      .from("contract_signatures")
      .select("*")
      .eq("contract_id", contractId)
      .order("signed_at", { ascending: true });

    if (error) throw error;

    return { success: true, data: data || [] };
  } catch (error) {
    console.error("계약서 서명 이력 조회 오류:", error);
    return {
      success: false,
      error: "계약서 서명 이력을 불러오는데 실패했습니다.",
    };
  }
}

// CRM 고객 정보 조회 함수
export async function getCustomersForContract(): Promise<
  ContractApiResponse<any[]>
> {
  try {
    const { data, error } = await supabase
      .from("customers")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    return { success: true, data: data || [] };
  } catch (error) {
    console.error("고객 정보 조회 오류:", error);
    return { success: false, error: "고객 정보를 불러오는데 실패했습니다." };
  }
}

// 계약서 통계 조회 함수
export async function getContractStats(
  userId: string
): Promise<ContractApiResponse<ContractStats>> {
  try {
    // 실제 구현에서는 복잡한 통계 쿼리 실행
    const stats: ContractStats = {
      total_contracts: 0,
      pending_approvals: 0,
      my_contracts: 0,
      signed_this_month: 0,
      expired_this_month: 0,
      total_contract_amount: 0,
      average_contract_amount: 0,
    };

    return { success: true, data: stats };
  } catch (error) {
    console.error("계약서 통계 조회 오류:", error);
    return { success: false, error: "계약서 통계를 불러오는데 실패했습니다." };
  }
}
