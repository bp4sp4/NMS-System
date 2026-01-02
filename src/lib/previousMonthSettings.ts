import { supabase } from "./supabase";
import { logger } from "./logger";

export interface PreviousMonthWithYear {
  year: number;
  month: number;
}

export interface PreviousMonthSetting {
  id: string;
  target_year: number | null; // 대상 년도 (null이면 자동 계산)
  target_month: number; // 1-12 (1월부터 12월까지)
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * 전월처리 설정을 가져옵니다
 */
export async function getPreviousMonthSetting(): Promise<{
  success: boolean;
  data?: PreviousMonthSetting | null;
  error?: string;
}> {
  try {
    const response = await fetch("/api/previous-month-settings");

    if (!response.ok) {
      return {
        success: false,
        error: "전월처리 설정을 불러올 수 없습니다",
      };
    }

    const data = await response.json();
    return {
      success: true,
      data: data.setting || null,
    };
  } catch (error) {
    logger.error("전월처리 설정 조회 오류:", error);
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
 * 전월처리 설정을 저장합니다 (어드민용)
 */
export async function setPreviousMonthSetting(
  targetYear: number | null,
  targetMonth: number,
  isActive: boolean,
  userId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await fetch("/api/previous-month-settings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        targetYear,
        targetMonth,
        isActive,
        userId,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      return {
        success: false,
        error: data.error || "전월처리 설정에 실패했습니다",
      };
    }

    return { success: true };
  } catch (error) {
    logger.error("전월처리 설정 오류:", error);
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
 * 현재 활성화된 전월처리 설정이 있는지 확인하고, 있다면 대상 월을 반환합니다
 */
export async function getActivePreviousMonth(): Promise<number | null> {
  try {
    const result = await getPreviousMonthSetting();
    if (result.success && result.data && result.data.is_active) {
      return result.data.target_month;
    }
    return null;
  } catch (error) {
    logger.error("전월처리 설정 확인 오류:", error);
    return null;
  }
}

/**
 * 현재 활성화된 전월처리 설정의 년도와 월을 반환합니다
 * target_year가 설정되어 있을 때만 반환합니다 (자동 계산하지 않음)
 */
export async function getActivePreviousMonthWithYear(): Promise<{
  year: number;
  month: number;
} | null> {
  try {
    const result = await getPreviousMonthSetting();
    if (
      result.success &&
      result.data &&
      result.data.is_active &&
      result.data.target_year !== null
    ) {
      return {
        year: result.data.target_year,
        month: result.data.target_month,
      };
    }
    return null;
  } catch (error) {
    logger.error("전월처리 설정 확인 오류:", error);
    return null;
  }
}
