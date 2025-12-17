import { supabase } from "./supabase";
import { logger } from "./logger";

export interface CommissionRule {
  id: string;
  institution_name: string;
  sales_amount: number;
  applied_sales: number;
  commission_rate: number;
  is_active: boolean;
}

export interface InstitutionBaseAmounts {
  [institutionName: string]: number[];
}

/**
 * 수수료 규칙을 생성하거나 업데이트합니다
 */
export async function upsertCommissionRule(rule: {
  id?: string;
  institution_name: string;
  sales_amount: number;
  applied_sales?: number;
  commission_rate: number;
  is_active?: boolean;
}): Promise<{
  success: boolean;
  data?: CommissionRule;
  error?: string;
}> {
  try {
    logger.log("upsertCommissionRule 호출됨:", rule);

    logger.log("upsertCommissionRule: RLS 비활성화로 자유로운 접근 허용");

    const upsertData: any = {
      institution_name: rule.institution_name,
      sales_amount: rule.sales_amount,
      applied_sales: rule.applied_sales ?? rule.sales_amount, // applied_sales 필드 추가
      commission_rate: rule.commission_rate,
      is_active: rule.is_active ?? true,
    };

    // id가 있고 빈 문자열이 아니면 업데이트, 없거나 빈 문자열이면 새로 생성
    if (rule.id && rule.id.trim() !== "") {
      upsertData.id = rule.id;
      logger.log("기존 규칙 업데이트 모드");
    } else {
      logger.log("새 규칙 생성 모드");
    }

    logger.log("upsert 데이터:", upsertData);

    const { data, error } = await supabase
      .from("commission_rules")
      .upsert(upsertData, {
        onConflict:
          rule.id && rule.id.trim() !== ""
            ? "id"
            : "institution_name,sales_amount",
      })
      .select()
      .single();

    if (error) {
      logger.error("Supabase upsert 오류:", error);
      return {
        success: false,
        error: error.message,
      };
    }

    logger.log("upsert 성공:", data);
    return {
      success: true,
      data: data as CommissionRule,
    };
  } catch (error) {
    logger.error("upsertCommissionRule 전체 오류:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "알 수 없는 오류가 발생했습니다",
    };
  }
}

/**
 * 데이터베이스에서 모든 활성화된 수수료 규칙을 가져옵니다
 */
export async function getCommissionRules(): Promise<CommissionRule[]> {
  try {
    // commission_rules 테이블은 공개 읽기 권한이 있으므로 인증 체크 없이 접근 가능

    const { data, error } = await supabase
      .from("commission_rules")
      .select(
        "id, institution_name, sales_amount, applied_sales, commission_rate, is_active"
      )
      .eq("is_active", true)
      .order("institution_name")
      .order("sales_amount");

    if (error) {
      logger.error("수수료 규칙 조회 오류:", error);
      throw error;
    }

    return data || [];
  } catch (error) {
    logger.error("getCommissionRules 전체 오류:", error);
    throw error;
  }
}

/**
 * 기관별 기본 금액 배열을 생성합니다 (1~8배 검증용)
 */
export async function getInstitutionBaseAmounts(): Promise<InstitutionBaseAmounts> {
  const rules = await getCommissionRules();
  const institutionAmounts: InstitutionBaseAmounts = {};

  rules.forEach((rule) => {
    if (!institutionAmounts[rule.institution_name]) {
      institutionAmounts[rule.institution_name] = [];
    }

    // 중복 제거를 위해 includes 체크
    if (
      !institutionAmounts[rule.institution_name].includes(rule.sales_amount)
    ) {
      institutionAmounts[rule.institution_name].push(rule.sales_amount);
    }
  });

  // 각 기관의 금액을 정렬
  Object.keys(institutionAmounts).forEach((institution) => {
    institutionAmounts[institution].sort((a, b) => a - b);
  });

  return institutionAmounts;
}

/**
 * 특정 기관의 허용된 결제 금액들을 반환합니다 (1~8배)
 */
export async function getAllowedPaymentAmounts(
  institutionName: string
): Promise<number[]> {
  const institutionAmounts = await getInstitutionBaseAmounts();
  const baseAmounts = institutionAmounts[institutionName];

  if (!baseAmounts) {
    return [];
  }

  const allowedAmounts: number[] = [];
  baseAmounts.forEach((baseAmount) => {
    for (let i = 1; i <= 8; i++) {
      allowedAmounts.push(baseAmount * i);
    }
  });

  return allowedAmounts;
}

/**
 * 결제 금액과 과목 수가 유효한지 검증합니다
 */
export async function validatePaymentAmount(
  institutionName: string,
  paymentAmount: number,
  subjectCount: number,
  specialNote?: string
): Promise<{
  isValid: boolean;
  message?: string;
  expectedSubjectCount?: number;
}> {
  // 특이사항이 "단체건"인 경우 먼저 검증 (1과목당 60000원)
  if (specialNote === "단체건" && paymentAmount > 0 && subjectCount > 0) {
    const expectedPaymentAmount = subjectCount * 60000;
    if (paymentAmount === expectedPaymentAmount) {
      return { isValid: true };
    } else {
      return {
        isValid: false,
        message: `단체건은 1과목당 60000원입니다. ${subjectCount}과목이면 ${expectedPaymentAmount.toLocaleString()}원이어야 합니다. (현재: ${paymentAmount.toLocaleString()}원)`,
        expectedSubjectCount: Math.round(paymentAmount / 60000),
      };
    }
  }
  
  // 특정 기관들은 60000원을 정상 금액으로 허용 (1과목당 60000원)
  const allowed60000Institutions = ["해밀", "올티칭", "올패스", "서사평", "이젠에듀", "서사에"];
  const isAllowed60000Institution = allowed60000Institutions.includes(institutionName);
  
  // 60000원 검증: 특정 6개 기관이 아닌 경우 60000원은 단체건으로 처리
  if (paymentAmount === 60000 && !isAllowed60000Institution && subjectCount === 1) {
    return {
      isValid: false,
      message: `${institutionName} 기관은 60000원이 단체건입니다. 특이사항을 "단체건"으로 선택해주세요.`,
    };
  }

  const institutionAmounts = await getInstitutionBaseAmounts();
  const baseAmounts = institutionAmounts[institutionName];

  if (!baseAmounts) {
    return {
      isValid: false,
      message: `${institutionName} 기관에 대한 수수료 규칙을 찾을 수 없습니다`,
    };
  }

  // 특정 기관들은 60000원도 허용 금액에 추가
  const allowedAmounts: number[] = [];
  baseAmounts.forEach((baseAmount) => {
    for (let i = 1; i <= 8; i++) {
      allowedAmounts.push(baseAmount * i);
    }
  });
  
  // 특정 기관들은 60000원도 허용 (1과목당 60000원)
  if (isAllowed60000Institution && !allowedAmounts.includes(60000)) {
    for (let i = 1; i <= 8; i++) {
      if (!allowedAmounts.includes(60000 * i)) {
        allowedAmounts.push(60000 * i);
      }
    }
  }

  if (!allowedAmounts.includes(paymentAmount)) {
    // 특정 기관들의 경우 60000원도 안내에 포함
    const baseAmountStr = baseAmounts
      .map((amount) => amount.toLocaleString())
      .join(", ");
    const allowedStr = isAllowed60000Institution 
      ? `${baseAmountStr}원 또는 60000원의 1~8배 금액만 허용됩니다`
      : `${baseAmountStr}원의 1~8배 금액만 허용됩니다`;
    return {
      isValid: false,
      message: `${institutionName} 기관은 ${allowedStr}`,
    };
  }

  // 과목 수와 금액이 일치하는지 확인
  let isValidSubjectCount = false;
  const expectedSubjectCounts: number[] = [];

  baseAmounts.forEach((baseAmount) => {
    for (let i = 1; i <= 8; i++) {
      if (paymentAmount === baseAmount * i) {
        if (subjectCount === i) {
          isValidSubjectCount = true;
        }
        if (!expectedSubjectCounts.includes(i)) {
          expectedSubjectCounts.push(i);
        }
      }
    }
  });
  
  // 특정 기관들은 60000원도 확인 (1과목당 60000원)
  if (isAllowed60000Institution) {
    for (let i = 1; i <= 8; i++) {
      if (paymentAmount === 60000 * i) {
        if (subjectCount === i) {
          isValidSubjectCount = true;
        }
        if (!expectedSubjectCounts.includes(i)) {
          expectedSubjectCounts.push(i);
        }
      }
    }
  }

  if (!isValidSubjectCount && expectedSubjectCounts.length > 0) {
    // 숫자 오름차순 정렬
    expectedSubjectCounts.sort((a, b) => a - b);

    const expectedCountsStr =
      expectedSubjectCounts.length > 1
        ? expectedSubjectCounts.join("개 또는 ") + "개"
        : expectedSubjectCounts[0] + "개";

    return {
      isValid: false,
      message: `${paymentAmount.toLocaleString()}원은 과목수 ${expectedCountsStr}와 일치해야 합니다 (현재: ${subjectCount}개)`,
      expectedSubjectCount: expectedSubjectCounts[0],
    };
  }

  return { isValid: true };
}

/**
 * 결제 금액에 대한 수수료를 계산합니다
 */
export async function calculateCommission(
  institutionName: string,
  paymentAmount: number,
  subjectCount: number,
  specialNote?: string
): Promise<{
  commission: number | null;
  message?: string;
}> {
  const rules = await getCommissionRules();
  const institutionRules = rules.filter(
    (rule) => rule.institution_name === institutionName
  );

  if (institutionRules.length === 0) {
    return {
      commission: null,
      message: `${institutionName} 기관에 대한 수수료 규칙을 찾을 수 없습니다`,
    };
  }

  // 검증 먼저 수행
  const validation = await validatePaymentAmount(
    institutionName,
    paymentAmount,
    subjectCount,
    specialNote
  );
  if (!validation.isValid) {
    return {
      commission: null,
      message: validation.message,
    };
  }

  // 과목당 금액 계산
  const amountPerSubject = paymentAmount / subjectCount;

  // 해당 금액에 맞는 수수료율 찾기
  const matchingRule = institutionRules.find(
    (rule) => rule.sales_amount === amountPerSubject
  );

  if (!matchingRule) {
    return {
      commission: null,
      message: `${amountPerSubject.toLocaleString()}원에 해당하는 수수료 규칙을 찾을 수 없습니다`,
    };
  }

  const commission = Math.round(
    matchingRule.applied_sales *
      subjectCount *
      (matchingRule.commission_rate / 100)
  );

  return {
    commission,
    message: undefined,
  };
}

/**
 * 기존 calculateCommission 함수 (호환성을 위해 유지)
 */
export async function calculateCommissionLegacy(
  userId: string,
  params: {
    institution_name: string;
    sales_amount: number;
  }
): Promise<{
  success: boolean;
  data?: {
    calculated_commission: number;
  };
  error?: string;
}> {
  try {
    const rules = await getCommissionRules();
    const matchingRule = rules.find(
      (rule) =>
        rule.institution_name === params.institution_name &&
        rule.sales_amount === params.sales_amount
    );

    if (!matchingRule) {
      return {
        success: false,
        error: `${params.institution_name} 기관의 ${params.sales_amount}원 규칙을 찾을 수 없습니다`,
      };
    }

    const commission = Math.round(
      matchingRule.applied_sales * (matchingRule.commission_rate / 100)
    );

    return {
      success: true,
      data: {
        calculated_commission: commission,
      },
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "알 수 없는 오류가 발생했습니다",
    };
  }
}

/**
 * 수수료 규칙을 삭제합니다
 */
export async function deleteCommissionRule(ruleId: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const { error } = await supabase
      .from("commission_rules")
      .delete()
      .eq("id", ruleId);

    if (error) {
      return {
        success: false,
        error: error.message,
      };
    }

    return {
      success: true,
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "알 수 없는 오류가 발생했습니다",
    };
  }
}

/**
 * 모든 기관명 목록을 가져옵니다
 */
export async function getAllInstitutions(): Promise<string[]> {
  try {
    const { data, error } = await supabase
      .from("commission_rules")
      .select("institution_name")
      .eq("is_active", true)
      .order("institution_name");

    if (error) {
      logger.error("기관 목록 조회 오류:", error);
      return [];
    }

    // 중복 제거
    const uniqueInstitutions = Array.from(
      new Set(data.map((item) => item.institution_name))
    );
    return uniqueInstitutions;
  } catch (error) {
    logger.error("기관 목록 조회 오류:", error);
    return [];
  }
}

/**
 * 수수료 통계를 가져옵니다
 */
export async function getCommissionStatistics(): Promise<{
  totalRules: number;
  totalInstitutions: number;
  averageCommissionRate: number;
}> {
  try {
    const rules = await getCommissionRules();
    const institutions = await getAllInstitutions();

    const averageCommissionRate =
      rules.length > 0
        ? rules.reduce((sum, rule) => sum + Number(rule.commission_rate), 0) /
          rules.length
        : 0;

    return {
      totalRules: rules.length,
      totalInstitutions: institutions.length,
      averageCommissionRate: Math.round(averageCommissionRate * 100) / 100,
    };
  } catch (error) {
    logger.error("수수료 통계 조회 오류:", error);
    return {
      totalRules: 0,
      totalInstitutions: 0,
      averageCommissionRate: 0,
    };
  }
}
