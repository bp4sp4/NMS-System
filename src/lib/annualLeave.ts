import { supabase } from "./supabase";
import { logger } from "./logger";

export interface UserAnnualLeave {
  id: string;
  user_id: string;
  year: number;
  total_days: number;
  used_days: number;
  remaining_days: number;
  created_at: string;
  updated_at: string;
}

export interface AnnualLeaveStats {
  totalDays: number;
  usedDays: number;
  remainingDays: number;
}

// 사용자의 연차 정보 조회
export async function getUserAnnualLeave(
  userId: string,
  year?: number
): Promise<AnnualLeaveStats | null> {
  try {
    const targetYear = year || new Date().getFullYear();
    
    logger.log(`연차 정보 조회 시작: userId=${userId}, year=${targetYear}`);

    const { data, error } = await supabase
      .from("user_annual_leaves")
      .select("*")
      .eq("user_id", userId)
      .eq("year", targetYear)
      .single()
      .abortSignal(AbortSignal.timeout(5000)); // 5초 타임아웃

    logger.log(`연차 정보 조회 결과:`, { data, error });

    if (error) {
      // 406 오류나 테이블이 없는 경우 기본값 반환
      if (error.code === "PGRST116" || error.code === "PGRST301" || error.message?.includes("406")) {
        logger.log(
          `${userId} 사용자의 ${targetYear}년 연차 정보가 없습니다. 기본값을 반환합니다.`
        );
        
        // 기본 연차 정보 반환 (12일)
        return {
          totalDays: 12,
          usedDays: 0,
          remainingDays: 12,
        };
      }

      logger.error("연차 정보 조회 오류:", error);
      return null;
    }

    const result = {
      totalDays: data.total_days,
      usedDays: data.used_days,
      remainingDays: data.remaining_days,
    };
    
    logger.log(`연차 정보 조회 성공:`, result);
    return result;
  } catch (error) {
    logger.error("연차 정보 조회 오류:", error);
    // 에러가 발생해도 기본값 반환
    return {
      totalDays: 12,
      usedDays: 0,
      remainingDays: 12,
    };
  }
}

// 모든 사용자의 연차 정보 조회 (관리자용)
export async function getAllUsersAnnualLeave(
  year?: number
): Promise<UserAnnualLeave[]> {
  try {
    const targetYear = year || new Date().getFullYear();

    const { data, error } = await supabase
      .from("user_annual_leaves")
      .select(
        `
        *,
        users!inner(name, branch, team, email)
      `
      )
      .eq("year", targetYear)
      .order("remaining_days", { ascending: false });

    if (error) {
      logger.error("전체 연차 정보 조회 오류:", error);
      return [];
    }

    return data || [];
  } catch (error) {
    logger.error("전체 연차 정보 조회 오류:", error);
    return [];
  }
}

// 연차 사용 가능 여부 확인
export async function checkAnnualLeaveAvailability(
  userId: string,
  requestedDays: number,
  year?: number
): Promise<{ canUse: boolean; message: string; remainingDays: number }> {
  try {
    const annualLeave = await getUserAnnualLeave(userId, year);

    if (!annualLeave) {
      return {
        canUse: false,
        message: "연차 정보를 조회할 수 없습니다.",
        remainingDays: 0,
      };
    }

    if (annualLeave.remainingDays < requestedDays) {
      return {
        canUse: false,
        message: `남은 연차가 부족합니다. (남은 연차: ${annualLeave.remainingDays}일, 신청 일수: ${requestedDays}일)`,
        remainingDays: annualLeave.remainingDays,
      };
    }

    return {
      canUse: true,
      message: "연차 사용이 가능합니다.",
      remainingDays: annualLeave.remainingDays,
    };
  } catch (error) {
    logger.error("연차 사용 가능 여부 확인 오류:", error);
    return {
      canUse: false,
      message: "연차 사용 가능 여부를 확인할 수 없습니다.",
      remainingDays: 0,
    };
  }
}

// 연차 신청서 생성 (전자결재와 연동)
export async function createAnnualLeaveRequest(
  userId: string,
  leaveData: {
    startDate: string;
    endDate: string;
    days: number;
    reason?: string;
  }
): Promise<{ success: boolean; message: string; documentId?: string }> {
  try {
    // 먼저 남은 연차가 충분한지 확인
    const annualLeave = await getUserAnnualLeave(userId);
    if (!annualLeave) {
      return {
        success: false,
        message: "연차 정보를 조회할 수 없습니다.",
      };
    }

    if (annualLeave.remainingDays < leaveData.days) {
      return {
        success: false,
        message: `남은 연차가 부족합니다. (남은 연차: ${annualLeave.remainingDays}일)`,
      };
    }

    // 연차 신청서를 전자결재 시스템에 생성
    const { data, error } = await supabase
      .from("approval_documents")
      .insert({
        title: `${leaveData.startDate} ~ ${leaveData.endDate} 연차 신청`,
        content: `연차 신청서\n\n기간: ${leaveData.startDate} ~ ${
          leaveData.endDate
        }\n일수: ${leaveData.days}일\n사유: ${leaveData.reason || "개인 사정"}`,
        form_data: {
          leaveType: "annual_leave",
          startDate: leaveData.startDate,
          endDate: leaveData.endDate,
          days: leaveData.days,
          reason: leaveData.reason,
        },
        applicant_id: userId,
        status: "draft",
        leave_type: "annual_leave",
        leave_start_date: leaveData.startDate,
        leave_end_date: leaveData.endDate,
        leave_days: leaveData.days,
      })
      .select()
      .single();

    if (error) {
      logger.error("연차 신청서 생성 오류:", error);
      return {
        success: false,
        message: "연차 신청서 생성 중 오류가 발생했습니다.",
      };
    }

    return {
      success: true,
      message: "연차 신청서가 생성되었습니다.",
      documentId: data.id,
    };
  } catch (error) {
    logger.error("연차 신청서 생성 오류:", error);
    return {
      success: false,
      message: "연차 신청서 생성 중 오류가 발생했습니다.",
    };
  }
}

// 연차 사용 내역 조회
export async function getAnnualLeaveHistory(
  userId: string,
  year?: number
): Promise<any[]> {
  try {
    const targetYear = year || new Date().getFullYear();

    const { data, error } = await supabase
      .from("approval_documents")
      .select("*")
      .eq("applicant_id", userId)
      .eq("leave_type", "annual_leave")
      .gte("leave_start_date", `${targetYear}-01-01`)
      .lte("leave_end_date", `${targetYear}-12-31`)
      .order("created_at", { ascending: false });

    if (error) {
      logger.error("연차 사용 내역 조회 오류:", error);
      return [];
    }

    return data || [];
  } catch (error) {
    logger.error("연차 사용 내역 조회 오류:", error);
    return [];
  }
}

// 연차 정보 업데이트 및 사용 처리는 annualLeave.server.ts를 사용하세요
// (서버 전용 함수들은 API Routes나 Server Components에서만 import)
