import { supabase } from "./supabase";
import { logger } from "./logger";

export interface KPIData {
  id?: string;
  type: "total" | "branch";
  name: string;
  target_amount: number;
  current_amount: number;
  year: number;
  month?: number;
  created_at?: string;
  updated_at?: string;
}

// 실제 매출 데이터 계산 (연간)
async function calculateActualSales() {
  try {
    const currentYear = new Date().getFullYear();

    // 현재 년도의 매출 데이터 조회
    const { data: salesData, error } = await supabase
      .from("customers")
      .select("branch, payment_amount, created_at")
      .eq("customer_type", "계약고객")
      .not("payment_amount", "is", null);

    if (error) {
      logger.error("매출 데이터 조회 오류:", error);
      return null;
    }

    // 현재 년도의 데이터 필터링
    const currentYearSales =
      salesData?.filter((item) => {
        const createdDate = new Date(item.created_at);
        return createdDate.getFullYear() === currentYear;
      }) || [];

    // 연간 전체 매출 계산
    const yearlyTotalSales = currentYearSales.reduce(
      (sum, item) => sum + (item.payment_amount || 0),
      0
    );

    // 연간 지점별 매출 계산
    const yearlyBranchSales: { [key: string]: number } = {};
    currentYearSales.forEach((item) => {
      const branch = item.branch || "미분류";
      yearlyBranchSales[branch] =
        (yearlyBranchSales[branch] || 0) + (item.payment_amount || 0);
    });

    return {
      yearlyTotalSales,
      yearlyBranchSales,
    };
  } catch (error) {
    logger.error("매출 계산 오류:", error);
    return null;
  }
}

// KPI 목표 데이터 가져오기
export async function getKPITargets(): Promise<KPIData[]> {
  try {
    // 실제 매출 데이터 계산
    const actualSales = await calculateActualSales();

    const { data, error } = await supabase
      .from("kpi_targets")
      .select("*")
      .order("type", { ascending: false })
      .order("name");

    if (error) {
      logger.error("KPI 데이터 조회 오류:", error);
      // 테이블이 없거나 오류가 있을 경우 기본 데이터 반환
      return getDefaultKPIData(actualSales);
    }

    if (data && data.length > 0) {
      // 실제 연간 매출 데이터로 current_amount 업데이트
      const updatedData = data.map((item) => {
        if (actualSales) {
          if (item.type === "total") {
            return { ...item, current_amount: actualSales.yearlyTotalSales };
          } else if (item.type === "branch") {
            const branchSales = actualSales.yearlyBranchSales[item.name] || 0;
            return { ...item, current_amount: branchSales };
          }
        }
        return item;
      });
      return updatedData;
    } else {
      // 데이터가 없을 경우 기본 데이터 반환
      return getDefaultKPIData(actualSales);
    }
  } catch (error) {
    logger.error("KPI 데이터 로드 오류:", error);
    return getDefaultKPIData(null);
  }
}

// 기본 KPI 데이터
export function getDefaultKPIData(
  actualSales: {
    yearlyTotalSales: number;
    yearlyBranchSales: { [key: string]: number };
  } | null
): KPIData[] {
  const currentYear = new Date().getFullYear();

  // 실제 연간 매출이 없으면 0으로 설정
  const yearlyTotalSales = actualSales?.yearlyTotalSales || 0;
  const yearlyAioSales = actualSales?.yearlyBranchSales["AIO지점"] || 0;
  const yearlyWidmeSales = actualSales?.yearlyBranchSales["위드업지점"] || 0;

  return [
    {
      type: "total",
      name: "전체 매출",
      target_amount: 6000000000, // 연간 목표
      current_amount: yearlyTotalSales, // 연간 누적 매출
      year: currentYear,
    },
    {
      type: "branch",
      name: "AIO지점",
      target_amount: 600000000, // 연간 목표
      current_amount: yearlyAioSales, // 연간 누적 매출
      year: currentYear,
    },
    {
      type: "branch",
      name: "위드업지점",
      target_amount: 960000000, // 연간 목표
      current_amount: yearlyWidmeSales, // 연간 누적 매출
      year: currentYear,
    },
  ];
}

// 진행률 계산
export function getProgressPercentage(current: number, target: number): number {
  return target > 0 ? Math.min((current / target) * 100, 100) : 0;
}

// 금액 포맷팅
export function formatAmount(amount: number): string {
  return amount.toLocaleString("ko-KR");
}
