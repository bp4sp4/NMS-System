import { supabase } from "./supabase";
import { logger } from "./logger";
import type {
  Contract,
  ContractSignature,
  ContractApprovalHistory,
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
    logger.error("계약서 템플릿 조회 오류:", error);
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
    logger.error("계약서 템플릿 조회 오류:", error);
    return {
      success: false,
      error: "계약서 템플릿을 불러오는데 실패했습니다.",
    };
  }
}

// 계약서 관련 함수들
export async function getContracts(
  userId?: string | null,
  status?: ContractStatus
): Promise<ContractApiResponse<Contract[]>> {
  try {
    let query = supabase
      .from("contracts")
      .select("*")
      .order("created_at", { ascending: false });

    // userId가 null이면 전체 조회, 있으면 해당 사용자만 조회
    if (userId) {
      query = query.eq("applicant_id", userId);
    }

    if (status) {
      query = query.eq("status", status);
    }

    const { data, error } = await query;

    if (error) throw error;

    // 신청자 이름 추가 및 contract_data 파싱
    const contractsWithNames = await Promise.all(
      (data || []).map(async (contract) => {
        let parsedContractData = null;
        if (contract.terms) {
          try {
            const termsData = JSON.parse(contract.terms);
            parsedContractData = termsData.contract_data;
          } catch (e) {
            logger.error("terms 파싱 오류:", e);
          }
        }

        // 신청자 정보 조회
        let applicantName = "신청자";
        let applicantBranch = "부서";

        if (contract.applicant_id) {
          const { data: applicantData } = await supabase
            .from("users")
            .select("name, branch")
            .eq("id", contract.applicant_id)
            .single();

          if (applicantData) {
            applicantName = applicantData.name;
            applicantBranch = applicantData.branch || "부서";
          }
        }

        return {
          ...contract,
          applicant_name: applicantName,
          applicant_branch: applicantBranch,
          current_approver_name: null,
          contract_data: parsedContractData,
        };
      })
    );

    return { success: true, data: contractsWithNames };
  } catch (error) {
    logger.error("계약서 조회 오류:", error);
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
    // 그 외는 대표이사(level 6)만 승인 가능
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
      .select("*")
      .eq("current_approver_id", userId)
      .in("status", ["pending"])
      .order("created_at", { ascending: false });

    const { data, error } = await query;

    if (error) throw error;

    // 신청자 이름 추가 (기본값으로 설정)
    const contractsWithNames = (data || []).map((contract) => ({
      ...contract,
      applicant_name: "신청자",
      applicant_branch: "부서",
      current_approver_name: null,
    }));

    return { success: true, data: contractsWithNames };
  } catch (error) {
    logger.error("승인 대기 계약서 조회 오류:", error);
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
    // userId가 없으면 권한 없음
    if (!userId) {
      logger.warn(
        `로그인하지 않은 사용자의 계약서 조회 시도 - 계약서: ${contractId}`
      );
      return { success: false, error: "접근권한이 없습니다." };
    }

    const { data, error } = await supabase
      .from("contracts")
      .select("*")
      .eq("id", contractId)
      .single();

    if (error) throw error;

    // 사용자 권한 확인
    let hasManagementPermission = false;
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("branch, name")
      .eq("id", userId)
      .single();

    if (!userError && userData) {
      hasManagementPermission =
        userData.branch === "경영지원본부" ||
        userData.branch === "대표이사" ||
        userData.name === "양병웅";

      logger.info(
        `계약서 조회 - 사용자: ${userData.name}(${userData.branch}), 작성자ID: ${data.applicant_id}, 경영지원권한: ${hasManagementPermission}`
      );
    }

    // 권한 확인: 신청자, 현재 승인자, 또는 경영지원본부만 계약서를 볼 수 있음
    const isApplicant = data.applicant_id === userId;
    const isCurrentApprover = data.current_approver_id === userId;
    const hasPermission =
      isApplicant || isCurrentApprover || hasManagementPermission;

    if (!hasPermission) {
      logger.warn(
        `⛔ 권한 없는 계약서 조회 차단 - 사용자ID: ${userId}, 계약서ID: ${contractId}, 작성자ID: ${data.applicant_id}`
      );
      return { success: false, error: "이 계약서를 조회할 권한이 없습니다." };
    }

    // 사용자 정보 조회하여 이름 추가
    let applicantName = "신청자";
    let applicantBranch = "부서";
    let currentApproverName = null;

    if (data.applicant_id) {
      const { data: applicantData } = await supabase
        .from("users")
        .select("name, branch")
        .eq("id", data.applicant_id)
        .single();

      if (applicantData) {
        applicantName = applicantData.name;
        applicantBranch = applicantData.branch;
      }
    }

    if (data.current_approver_id) {
      const { data: approverData } = await supabase
        .from("users")
        .select("name")
        .eq("id", data.current_approver_id)
        .single();

      if (approverData) {
        currentApproverName = approverData.name;
      }
    }

    // terms 필드에서 contract_data 파싱
    let parsedContractData = null;
    if (data.terms) {
      try {
        const termsData = JSON.parse(data.terms);
        parsedContractData = termsData.contract_data;
      } catch (e) {
        logger.error("terms 파싱 오류:", e);
      }
    }

    const contractWithNames = {
      ...data,
      applicant_name: applicantName,
      applicant_branch: applicantBranch,
      current_approver_name: currentApproverName,
      contract_data: parsedContractData,
    };

    return { success: true, data: contractWithNames };
  } catch (error) {
    logger.error("계약서 조회 오류:", error);
    return { success: false, error: "계약서를 불러오는데 실패했습니다." };
  }
}

// 승인자 결정 함수
async function determineContractApprover(
  approvalFlow: any[],
  userId: string,
  contractData: any
): Promise<string | null> {
  try {
    if (!approvalFlow || approvalFlow.length === 0) {
      return null;
    }

    const firstStep = approvalFlow[0];

    // 특정 승인자가 지정된 경우
    if (firstStep.specific_approver) {
      const { data: approver } = await supabase
        .from("users")
        .select("id")
        .eq("name", firstStep.specific_approver)
        .eq("branch", firstStep.department)
        .single();

      return approver?.id || null;
    }

    // 부서별 승인자 찾기
    const { data: approver } = await supabase
      .from("users")
      .select("id")
      .eq("branch", firstStep.department)
      .eq("position_id", firstStep.level)
      .single();

    return approver?.id || null;
  } catch (error) {
    logger.error("승인자 결정 오류:", error);
    return null;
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

    let currentApproverId: string | null = null;

    // 기본 UUID가 아닌 경우에만 템플릿 조회
    if (request.template_id !== "00000000-0000-0000-0000-000000000000") {
      // 템플릿 정보 가져오기
      const templateResult = await getContractTemplate(request.template_id);
      if (!templateResult.success || !templateResult.data) {
        return { success: false, error: "계약서 템플릿을 찾을 수 없습니다." };
      }

      const template = templateResult.data;

      // 승인자 결정 로직
      currentApproverId = await determineContractApprover(
        template.approval_flow,
        userId,
        request.contract_data
      );
    }

    // 현재 날짜를 YYYY-MM-DD 형식으로 변환
    const today = new Date().toISOString().split("T")[0];

    const contractData = {
      template_id:
        request.template_id === "00000000-0000-0000-0000-000000000000"
          ? null
          : request.template_id,
      contract_number: `CONTRACT-${Date.now()}`,
      contract_type: request.contract_type,
      start_date: request.contract_period_start || today,
      end_date: request.contract_period_end || null,
      amount: request.contract_amount || 0,
      status: "draft" as const,
      terms: JSON.stringify({
        notes: request.notes || "",
        contract_data: request.contract_data,
        customer_name: request.customer_name,
        customer_phone: request.customer_phone,
        customer_email: request.customer_email,
        priority: request.priority || "normal",
      }),
      customer_id: request.customer_id || null,
      applicant_id: userId,
      current_approver_id: currentApproverId,
      title: request.title,
      contract_amount: request.contract_amount || 0,
      contract_period_start: request.contract_period_start || today,
      contract_period_end: request.contract_period_end || null,
    };

    const { data, error } = await supabase
      .from("contracts")
      .insert(contractData)
      .select()
      .single();

    if (error) throw error;

    return { success: true, data };
  } catch (error) {
    logger.error("계약서 생성 오류:", error);
    console.error("계약서 생성 상세 오류:", {
      error,
      request,
      userId,
      errorMessage: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
    });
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
    logger.error("계약서 제출 오류:", error);
    return { success: false, error: "계약서 제출에 실패했습니다." };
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
    logger.error("계약서 승인 처리 오류:", error);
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
    logger.error("계약서 서명 오류:", error);
    return { success: false, error: "계약서 서명에 실패했습니다." };
  }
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
    logger.error("계약서 승인 이력 조회 오류:", error);
    return {
      success: false,
      error: "계약서 승인 이력을 불러오는데 실패했습니다.",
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
    logger.error("고객 정보 조회 오류:", error);
    return { success: false, error: "고객 정보를 불러오는데 실패했습니다." };
  }
}

// 계약서 삭제 함수
export async function deleteContract(
  contractId: string,
  userId?: string
): Promise<ContractApiResponse<boolean>> {
  try {
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    // 계약서 존재 여부 및 권한 확인
    const { data: contract, error: fetchError } = await supabase
      .from("contracts")
      .select("applicant_id")
      .eq("id", contractId)
      .single();

    if (fetchError) throw fetchError;

    if (!contract) {
      return { success: false, error: "계약서를 찾을 수 없습니다." };
    }

    // 사용자 권한 확인
    let hasManagementPermission = false;
    const { data: userData } = await supabase
      .from("users")
      .select("branch, name")
      .eq("id", userId)
      .single();

    hasManagementPermission =
      userData?.branch === "경영지원본부" ||
      userData?.branch === "대표이사" ||
      userData?.name === "양병웅";

    // 권한 확인: 신청자 또는 경영지원본부만 삭제 가능
    if (contract.applicant_id !== userId && !hasManagementPermission) {
      return { success: false, error: "계약서를 삭제할 권한이 없습니다." };
    }

    // 계약서 삭제
    const { error: deleteError } = await supabase
      .from("contracts")
      .delete()
      .eq("id", contractId);

    if (deleteError) throw deleteError;

    return { success: true, data: true };
  } catch (error) {
    logger.error("계약서 삭제 오류:", error);
    return { success: false, error: "계약서 삭제에 실패했습니다." };
  }
}

// 계약서 수정 함수
export async function updateContract(
  contractId: string,
  request: CreateContractRequest,
  userId?: string
): Promise<ContractApiResponse<Contract>> {
  try {
    if (!userId) {
      return { success: false, error: "사용자 ID가 필요합니다." };
    }

    // 계약서 존재 여부 및 권한 확인
    const { data: existingContract, error: fetchError } = await supabase
      .from("contracts")
      .select("applicant_id, status")
      .eq("id", contractId)
      .single();

    if (fetchError) throw fetchError;

    if (!existingContract) {
      return { success: false, error: "계약서를 찾을 수 없습니다." };
    }

    // 사용자 권한 확인
    let hasManagementPermission = false;
    const { data: userData } = await supabase
      .from("users")
      .select("branch, name")
      .eq("id", userId)
      .single();

    hasManagementPermission =
      userData?.branch === "경영지원본부" ||
      userData?.branch === "대표이사" ||
      userData?.name === "양병웅";

    // 권한 확인: 신청자 또는 경영지원본부만 수정 가능
    if (existingContract.applicant_id !== userId && !hasManagementPermission) {
      return { success: false, error: "계약서를 수정할 권한이 없습니다." };
    }

    // draft 상태만 수정 가능 (경영지원본부는 모든 상태 수정 가능)
    if (existingContract.status !== "draft" && !hasManagementPermission) {
      return { success: false, error: "승인된 계약서는 수정할 수 없습니다." };
    }

    // 현재 날짜를 YYYY-MM-DD 형식으로 변환
    const today = new Date().toISOString().split("T")[0];

    const contractData = {
      template_id:
        request.template_id === "00000000-0000-0000-0000-000000000000"
          ? null
          : request.template_id,
      contract_type: request.contract_type,
      start_date: request.contract_period_start || today,
      end_date: request.contract_period_end || null,
      amount: request.contract_amount || 0,
      terms: JSON.stringify({
        notes: request.notes || "",
        contract_data: request.contract_data,
        customer_name: request.customer_name,
        customer_phone: request.customer_phone,
        customer_email: request.customer_email,
        priority: request.priority || "normal",
      }),
      customer_id: request.customer_id || null,
      title: request.title,
      contract_amount: request.contract_amount || 0,
      contract_period_start: request.contract_period_start || today,
      contract_period_end: request.contract_period_end || null,
    };

    const { data, error } = await supabase
      .from("contracts")
      .update(contractData)
      .eq("id", contractId)
      .select()
      .single();

    if (error) throw error;

    return { success: true, data };
  } catch (error) {
    logger.error("계약서 수정 오류:", error);
    return { success: false, error: "계약서 수정에 실패했습니다." };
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
    logger.error("계약서 통계 조회 오류:", error);
    return { success: false, error: "계약서 통계를 불러오는데 실패했습니다." };
  }
}

// 서명 관련 함수들
export async function saveContractSignature(
  contractId: string,
  signerId: string,
  signatureData: string
): Promise<ContractApiResponse<ContractSignature>> {
  try {
    const { data, error } = await supabase
      .from("contract_signatures")
      .insert({
        contract_id: contractId,
        signer_id: signerId,
        signature_data: signatureData,
      })
      .select("*")
      .single();

    if (error) throw error;

    return { success: true, data };
  } catch (error) {
    logger.error("서명 저장 오류:", error);
    return { success: false, error: "서명 저장에 실패했습니다." };
  }
}

export async function getContractSignatures(
  contractId: string
): Promise<ContractApiResponse<ContractSignature[]>> {
  try {
    const { data, error } = await supabase
      .from("contract_signatures")
      .select(
        `
        *,
        signer:users(name, branch)
      `
      )
      .eq("contract_id", contractId)
      .order("signed_at", { ascending: false });

    if (error) throw error;

    return { success: true, data: data || [] };
  } catch (error) {
    logger.error("서명 조회 오류:", error);
    return { success: false, error: "서명 조회에 실패했습니다." };
  }
}
