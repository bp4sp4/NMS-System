import { supabase } from "./supabase";
import { logger } from "./logger";

export interface KPIData {
  id?: string;
  type: "total" | "branch";
  name: string;
  target_amount: number; // 상반기/하반기 목표
  yearly_target_amount?: number; // 연간 목표
  current_amount: number; // 현재 상반기/하반기 매출
  yearly_current_amount?: number; // 현재 연간 매출
  year: number;
  month?: number;
  period: "first_half" | "second_half"; // 상반기/하반기 구분
  created_at?: string;
  updated_at?: string;
}

// 실제 매출 데이터 계산 (상반기/하반기)
async function calculateActualSales(year: number, period: "first_half" | "second_half") {
  try {
    // 선택된 년도의 매출 데이터 조회
    const { data: salesData, error } = await supabase
      .from("customers")
      .select("branch, payment_amount, created_at")
      .eq("customer_type", "계약고객")
      .not("payment_amount", "is", null);

    if (error) {
      logger.error("매출 데이터 조회 오류:", error);
      return null;
    }

    // 상반기/하반기 데이터 필터링
    const periodSales = salesData?.filter((item) => {
      const createdDate = new Date(item.created_at);
      const month = createdDate.getMonth() + 1; // 1-12월
      
      if (period === "first_half") {
        return createdDate.getFullYear() === year && month >= 1 && month <= 6;
      } else {
        return createdDate.getFullYear() === year && month >= 7 && month <= 12;
      }
    }) || [];

    // 상반기/하반기 전체 매출 계산
    const periodTotalSales = periodSales.reduce(
      (sum, item) => sum + (item.payment_amount || 0),
      0
    );

    // 상반기/하반기 지점별 매출 계산
    const periodBranchSales: { [key: string]: number } = {};
    periodSales.forEach((item) => {
      const branch = item.branch || "미분류";
      periodBranchSales[branch] =
        (periodBranchSales[branch] || 0) + (item.payment_amount || 0);
    });

    return {
      periodTotalSales,
      periodBranchSales,
    };
  } catch (error) {
    logger.error("매출 계산 오류:", error);
    return null;
  }
}

// KPI 목표 데이터 가져오기 (상반기/하반기)
export async function getKPITargets(year?: number, period?: "first_half" | "second_half"): Promise<KPIData[]> {
  try {
    const currentYear = year || new Date().getFullYear();
    const currentPeriod = period || (new Date().getMonth() + 1 <= 6 ? "first_half" : "second_half");
    
    // 실제 매출 데이터 계산
    const actualSales = await calculateActualSales(currentYear, currentPeriod);

    const { data, error } = await supabase
      .from("kpi_targets")
      .select("*")
      .eq("year", currentYear)
      .eq("period", currentPeriod)
      .order("type", { ascending: false })
      .order("name");

    if (error) {
      logger.error("KPI 데이터 조회 오류:", error);
      // 테이블이 없거나 오류가 있을 경우 기본 데이터 반환
      return getDefaultKPIData(actualSales, currentPeriod);
    }

    if (data && data.length > 0) {
      // 실제 상반기/하반기 매출 데이터로 current_amount 업데이트
      const updatedData = data.map((item) => {
        if (actualSales) {
          if (item.type === "total") {
            return { ...item, current_amount: actualSales.periodTotalSales };
          } else if (item.type === "branch") {
            const branchSales = actualSales.periodBranchSales[item.name] || 0;
            return { ...item, current_amount: branchSales };
          }
        }
        return item;
      });
      return updatedData;
    } else {
      // 데이터가 없을 경우 기본 데이터 반환
      return getDefaultKPIData(actualSales, currentPeriod);
    }
  } catch (error) {
    logger.error("KPI 데이터 로드 오류:", error);
    return getDefaultKPIData(null, "first_half");
  }
}

// 기본 KPI 데이터
export function getDefaultKPIData(
  actualSales: {
    periodTotalSales: number;
    periodBranchSales: { [key: string]: number };
  } | null,
  period: "first_half" | "second_half"
): KPIData[] {
  const currentYear = new Date().getFullYear();

  // 실제 상반기/하반기 매출이 없으면 0으로 설정
  const periodTotalSales = actualSales?.periodTotalSales || 0;
  const periodAioSales = actualSales?.periodBranchSales["AIO지점"] || 0;
  const periodWidmeSales = (actualSales?.periodBranchSales["에듀바이저스"] || 0) + (actualSales?.periodBranchSales["위드업지점"] || 0);

  // 상반기/하반기 목표 금액 (연간 목표의 절반)
  const periodTargetTotal = 3000000000; // 30억원 (연간 60억원의 절반)
  const periodTargetAio = 500000000; // 5억원 (연간 10억원의 절반)
  const periodTargetWidme = 480000000; // 4.8억원 (연간 9.6억원의 절반)

  return [
    {
      type: "total",
      name: "전체 매출",
      target_amount: periodTargetTotal,
      yearly_target_amount: 6000000000, // 연간 목표
      current_amount: periodTotalSales,
      yearly_current_amount: 0, // 연간 매출은 별도 계산 필요
      year: currentYear,
      period: period,
    },
    {
      type: "branch",
      name: "AIO지점",
      target_amount: periodTargetAio,
      yearly_target_amount: 1000000000, // 연간 목표
      current_amount: periodAioSales,
      yearly_current_amount: 0, // 연간 매출은 별도 계산 필요
      year: currentYear,
      period: period,
    },
    {
      type: "branch",
      name: "에듀바이저스",
      target_amount: periodTargetWidme,
      yearly_target_amount: 960000000, // 연간 목표
      current_amount: periodWidmeSales,
      yearly_current_amount: 0, // 연간 매출은 별도 계산 필요
      year: currentYear,
      period: period,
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
