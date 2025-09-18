import { supabase } from "./supabase";

// 과목유형 상수 정의
export const COURSE_TYPES = {
  GENERAL: "일반과목",
  FACE_TO_FACE: "대면과목",
  POLICE: "경찰",
  ELECTRIC: "전기",
  FIRE: "소방",
  COMPUTER_ENGINEERING: "컴퓨터공학",
  LIBRARY_INFO_SCIENCE: "문헌정보학",
  BEAUTY: "미용",
  REMOTE: "원격",
  KOREAN: "한국어",
} as const;

export type CourseType = (typeof COURSE_TYPES)[keyof typeof COURSE_TYPES];

// 과목유형별 세부 분류
export const COURSE_TYPE_DETAILS = {
  [COURSE_TYPES.FACE_TO_FACE]: {
    name: "대면과목",
    subCategories: ["서사평 대면", "이젠 대면"],
  },
  [COURSE_TYPES.POLICE]: {
    name: "경찰",
    subCategories: ["뉴엠교육원"],
  },
  [COURSE_TYPES.ELECTRIC]: {
    name: "전기",
    subCategories: ["뉴엠교육원"],
  },
  [COURSE_TYPES.FIRE]: {
    name: "소방",
    subCategories: ["뉴엠교육원"],
  },
  [COURSE_TYPES.COMPUTER_ENGINEERING]: {
    name: "컴퓨터공학",
    subCategories: ["아이티뱅크"],
  },
  [COURSE_TYPES.LIBRARY_INFO_SCIENCE]: {
    name: "문헌정보학",
    subCategories: ["이젠에듀"],
  },
  [COURSE_TYPES.GENERAL]: {
    name: "일반과목",
    subCategories: [],
  },
  [COURSE_TYPES.BEAUTY]: {
    name: "미용",
    subCategories: ["드림교육원"],
  },
  [COURSE_TYPES.REMOTE]: {
    name: "원격",
    subCategories: ["드림교육원"],
  },
  [COURSE_TYPES.KOREAN]: {
    name: "한국어",
    subCategories: ["드림교육원"],
  },
} as const;

export interface CommissionRule {
  id: string;
  institution_name: string;
  course_type: string;
  sales_amount: number;
  applied_sales: number;
  commission_rate: number;
  is_active: boolean;
}

export interface CommissionCalculation {
  id: string;
  user_id: string;
  institution_name: string;
  course_type: string;
  sales_amount: number;
  applied_sales: number;
  commission_rate: number;
  calculated_commission: number;
  calculation_date: string;
  created_at: string;
}

export interface CommissionCalculationInput {
  institution_name: string;
  course_type: CourseType;
  sales_amount: number;
}

// 수당 기준 조회
export async function getCommissionRules(): Promise<CommissionRule[]> {
  try {
    const { data, error } = await supabase
      .from("commission_rules")
      .select("*")
      .eq("is_active", true)
      .order("institution_name", { ascending: true })
      .order("sales_amount", { ascending: false });

    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error("수당 기준 조회 오류:", error);
    return [];
  }
}

// 특정 기관의 수당 기준 조회
export async function getCommissionRulesByInstitution(
  institutionName: string,
  courseType: CourseType = COURSE_TYPES.GENERAL
): Promise<CommissionRule[]> {
  try {
    const { data, error } = await supabase
      .from("commission_rules")
      .select("*")
      .eq("institution_name", institutionName)
      .eq("course_type", courseType)
      .eq("is_active", true)
      .order("sales_amount", { ascending: false });

    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error("기관별 수당 기준 조회 오류:", error);
    return [];
  }
}

// 수당 계산
export async function calculateCommission(
  userId: string,
  input: CommissionCalculationInput
): Promise<{
  success: boolean;
  data?: CommissionCalculation | any;
  error?: string;
}> {
  try {
    // 해당 기관의 수당 기준 조회
    const rules = await getCommissionRulesByInstitution(
      input.institution_name,
      input.course_type
    );

    if (rules.length === 0) {
      return {
        success: false,
        error: `${input.institution_name} 기관의 수당 기준을 찾을 수 없습니다.`,
      };
    }

    // 매출 금액에 맞는 기준 찾기 (정확히 일치하는 기준 우선, 없으면 가장 가까운 낮은 금액)
    const exactMatch = rules.find(
      (rule) => input.sales_amount === rule.sales_amount
    );
    const matchingRule =
      exactMatch ||
      rules.find((rule) => input.sales_amount >= rule.sales_amount) ||
      rules[rules.length - 1]; // 가장 낮은 기준

    // 수당 계산
    const calculatedCommission = Math.floor(
      (matchingRule.applied_sales * matchingRule.commission_rate) / 100
    );

    // 계산 결과 저장 (선택적)
    try {
      const { data, error } = await supabase
        .from("commission_calculations")
        .insert({
          user_id: userId,
          institution_name: input.institution_name,
          course_type: input.course_type,
          sales_amount: input.sales_amount,
          applied_sales: matchingRule.applied_sales,
          commission_rate: matchingRule.commission_rate,
          calculated_commission: calculatedCommission,
          calculation_date: new Date().toISOString().split("T")[0],
        })
        .select()
        .single();

      if (error) {
        console.warn("수당 계산 기록 저장 실패:", error);
        // 저장 실패해도 계산 결과는 반환
        return {
          success: true,
          data: {
            calculated_commission: calculatedCommission,
            applied_sales: matchingRule.applied_sales,
            commission_rate: matchingRule.commission_rate,
          },
        };
      }

      return {
        success: true,
        data: data,
      };
    } catch (saveError) {
      console.warn("수당 계산 기록 저장 중 오류:", saveError);
      // 저장 실패해도 계산 결과는 반환
      return {
        success: true,
        data: {
          calculated_commission: calculatedCommission,
          applied_sales: matchingRule.applied_sales,
          commission_rate: matchingRule.commission_rate,
        },
      };
    }
  } catch (error) {
    console.error("수당 계산 오류:", error);
    console.error("오류 상세:", JSON.stringify(error, null, 2));
    return {
      success: false,
      error: `수당 계산 중 오류가 발생했습니다: ${
        (error as any)?.message || error
      }`,
    };
  }
}

// 사용자별 수당 계산 기록 조회
export async function getUserCommissionCalculations(
  userId: string,
  startDate?: string,
  endDate?: string
): Promise<CommissionCalculation[]> {
  try {
    let query = supabase
      .from("commission_calculations")
      .select("*")
      .eq("user_id", userId)
      .order("calculation_date", { ascending: false })
      .order("created_at", { ascending: false });

    if (startDate) {
      query = query.gte("calculation_date", startDate);
    }
    if (endDate) {
      query = query.lte("calculation_date", endDate);
    }

    const { data, error } = await query;

    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error("사용자 수당 기록 조회 오류:", error);
    return [];
  }
}

// 기관별 수당 통계 조회
export async function getCommissionStatistics(
  startDate?: string,
  endDate?: string
): Promise<
  {
    institution_name: string;
    total_sales: number;
    total_commission: number;
    calculation_count: number;
  }[]
> {
  try {
    let query = supabase
      .from("commission_calculations")
      .select("institution_name, sales_amount, calculated_commission");

    if (startDate) {
      query = query.gte("calculation_date", startDate);
    }
    if (endDate) {
      query = query.lte("calculation_date", endDate);
    }

    const { data, error } = await query;

    if (error) throw error;

    // 기관별로 집계
    const statistics = (data || []).reduce((acc, record) => {
      const institution = record.institution_name;
      if (!acc[institution]) {
        acc[institution] = {
          institution_name: institution,
          total_sales: 0,
          total_commission: 0,
          calculation_count: 0,
        };
      }
      acc[institution].total_sales += record.sales_amount;
      acc[institution].total_commission += record.calculated_commission;
      acc[institution].calculation_count += 1;
      return acc;
    }, {} as Record<string, any>);

    return Object.values(statistics);
  } catch (error) {
    console.error("수당 통계 조회 오류:", error);
    return [];
  }
}

// 수당 기준 추가/수정
export async function upsertCommissionRule(
  rule: CommissionRule
): Promise<{ success: boolean; error?: string }> {
  try {
    // 데이터 검증
    if (
      !rule.institution_name ||
      !rule.course_type ||
      rule.sales_amount <= 0 ||
      rule.applied_sales <= 0 ||
      rule.commission_rate <= 0
    ) {
      return {
        success: false,
        error: "모든 필드를 올바르게 입력해주세요.",
      };
    }

    // 새 규칙인지 확인 (id가 빈 문자열이면 새 규칙)
    if (!rule.id || rule.id === "") {
      // 새 규칙 삽입
      console.log("새 규칙 삽입 시도:", {
        institution_name: rule.institution_name,
        course_type: rule.course_type,
        sales_amount: rule.sales_amount,
        applied_sales: rule.applied_sales,
        commission_rate: rule.commission_rate,
        is_active: rule.is_active,
      });

      const { error } = await supabase.from("commission_rules").insert({
        institution_name: rule.institution_name,
        course_type: rule.course_type,
        sales_amount: rule.sales_amount,
        applied_sales: rule.applied_sales,
        commission_rate: rule.commission_rate,
        is_active: rule.is_active,
      });

      if (error) {
        console.error("새 규칙 삽입 오류:", error);
        throw error;
      }
    } else {
      // 기존 규칙 업데이트
      const { error } = await supabase
        .from("commission_rules")
        .update({
          institution_name: rule.institution_name,
          course_type: rule.course_type,
          sales_amount: rule.sales_amount,
          applied_sales: rule.applied_sales,
          commission_rate: rule.commission_rate,
          is_active: rule.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq("id", rule.id);

      if (error) throw error;
    }

    return { success: true };
  } catch (error) {
    console.error("수당 기준 저장 오류:", error);
    return {
      success: false,
      error: `저장 중 오류가 발생했습니다: ${
        error instanceof Error ? error.message : "알 수 없는 오류"
      }`,
    };
  }
}

// 수당 기준 삭제
export async function deleteCommissionRule(
  ruleId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from("commission_rules")
      .update({ is_active: false })
      .eq("id", ruleId);

    if (error) throw error;

    return { success: true };
  } catch (error) {
    console.error("수당 기준 삭제 오류:", error);
    return {
      success: false,
      error: "수당 기준 삭제 중 오류가 발생했습니다.",
    };
  }
}

// 과목유형 유틸리티 함수들

// 모든 과목유형 목록 반환
export function getAllCourseTypes(): CourseType[] {
  return Object.values(COURSE_TYPES);
}

// 과목유형별 세부 분류 정보 반환
export function getCourseTypeDetails(courseType: CourseType) {
  return COURSE_TYPE_DETAILS[courseType];
}

// 과목유형이 유효한지 확인
export function isValidCourseType(
  courseType: string
): courseType is CourseType {
  return Object.values(COURSE_TYPES).includes(courseType as CourseType);
}

// 과목유형별 기관 목록 반환 (실제 데이터에서 조회)
export async function getInstitutionsByCourseType(
  courseType: CourseType
): Promise<string[]> {
  try {
    const { data, error } = await supabase
      .from("commission_rules")
      .select("institution_name")
      .eq("course_type", courseType)
      .eq("is_active", true);

    if (error) throw error;

    // 중복 제거하고 정렬
    const institutions = [
      ...new Set(data?.map((item) => item.institution_name) || []),
    ];
    return institutions.sort();
  } catch (error) {
    console.error("과목유형별 기관 조회 오류:", error);
    return [];
  }
}

// 과목유형별 통계 조회
export async function getCommissionStatisticsByCourseType(
  courseType?: CourseType,
  startDate?: string,
  endDate?: string
): Promise<
  {
    course_type: string;
    institution_name: string;
    total_sales: number;
    total_commission: number;
    calculation_count: number;
  }[]
> {
  try {
    let query = supabase
      .from("commission_calculations")
      .select(
        "course_type, institution_name, sales_amount, calculated_commission"
      );

    if (courseType) {
      query = query.eq("course_type", courseType);
    }
    if (startDate) {
      query = query.gte("calculation_date", startDate);
    }
    if (endDate) {
      query = query.lte("calculation_date", endDate);
    }

    const { data, error } = await query;

    if (error) throw error;

    // 과목유형별, 기관별로 집계
    const statistics = (data || []).reduce((acc, record) => {
      const key = `${record.course_type}-${record.institution_name}`;
      if (!acc[key]) {
        acc[key] = {
          course_type: record.course_type,
          institution_name: record.institution_name,
          total_sales: 0,
          total_commission: 0,
          calculation_count: 0,
        };
      }
      acc[key].total_sales += record.sales_amount;
      acc[key].total_commission += record.calculated_commission;
      acc[key].calculation_count += 1;
      return acc;
    }, {} as Record<string, any>);

    return Object.values(statistics);
  } catch (error) {
    console.error("과목유형별 수당 통계 조회 오류:", error);
    return [];
  }
}

// 매출 등록 관련 인터페이스
export interface SalesRegistrationInput {
  user_id: string;
  institution_name: string;
  course_type: CourseType;
  sales_amount: number;
  registration_date: string;
  student_name?: string;
  notes?: string;
}

export interface SalesRegistration {
  id: string;
  user_id: string;
  institution_name: string;
  course_type: string;
  sales_amount: number;
  registration_date: string;
  student_name?: string;
  notes?: string;
  calculated_commission: number;
  created_at: string;
}

// 매출 등록
export async function registerSales(
  input: SalesRegistrationInput
): Promise<{ success: boolean; data?: SalesRegistration; error?: string }> {
  try {
    // 해당 기관의 수당 기준 조회
    const rules = await getCommissionRulesByInstitution(
      input.institution_name,
      input.course_type
    );

    if (rules.length === 0) {
      return {
        success: false,
        error: `${input.institution_name} 기관의 ${input.course_type} 수당 기준을 찾을 수 없습니다.`,
      };
    }

    // 매출 금액에 맞는 기준 찾기
    const matchingRule =
      rules.find((rule) => input.sales_amount >= rule.sales_amount) ||
      rules[rules.length - 1];

    // 수당 계산
    const calculatedCommission = Math.floor(
      (matchingRule.applied_sales * matchingRule.commission_rate) / 100
    );

    // 매출 등록
    const { data, error } = await supabase
      .from("commission_calculations")
      .insert({
        user_id: input.user_id,
        institution_name: input.institution_name,
        course_type: input.course_type,
        sales_amount: input.sales_amount,
        applied_sales: matchingRule.applied_sales,
        commission_rate: matchingRule.commission_rate,
        calculated_commission: calculatedCommission,
        calculation_date: input.registration_date,
      })
      .select()
      .single();

    if (error) throw error;

    return {
      success: true,
      data: {
        id: data.id,
        user_id: data.user_id,
        institution_name: data.institution_name,
        course_type: data.course_type,
        sales_amount: data.sales_amount,
        registration_date: data.calculation_date,
        student_name: input.student_name,
        notes: input.notes,
        calculated_commission: data.calculated_commission,
        created_at: data.created_at,
      },
    };
  } catch (error) {
    console.error("매출 등록 오류:", error);
    return {
      success: false,
      error: "매출 등록 중 오류가 발생했습니다.",
    };
  }
}

// 매출 등록 목록 조회
export async function getSalesRegistrations(
  userId?: string,
  startDate?: string,
  endDate?: string
): Promise<SalesRegistration[]> {
  try {
    let query = supabase
      .from("commission_calculations")
      .select("*")
      .order("calculation_date", { ascending: false })
      .order("created_at", { ascending: false });

    if (userId) {
      query = query.eq("user_id", userId);
    }
    if (startDate) {
      query = query.gte("calculation_date", startDate);
    }
    if (endDate) {
      query = query.lte("calculation_date", endDate);
    }

    const { data, error } = await query;

    if (error) throw error;

    return (data || []).map((record) => ({
      id: record.id,
      user_id: record.user_id,
      institution_name: record.institution_name,
      course_type: record.course_type,
      sales_amount: record.sales_amount,
      registration_date: record.calculation_date,
      calculated_commission: record.calculated_commission,
      created_at: record.created_at,
    }));
  } catch (error) {
    console.error("매출 등록 목록 조회 오류:", error);
    return [];
  }
}
