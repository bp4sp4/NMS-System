// 서버 전용 연차 관리 함수 (admin 권한 필요)
// 이 파일은 API Routes나 Server Components에서만 import하세요!

import { supabaseAdmin } from "./supabase";
import { logger } from "./logger";

// 연차 정보 업데이트 (관리자용)
export async function updateUserAnnualLeave(
  userId: string,
  year: number,
  totalDays: number
): Promise<{ success: boolean; message: string }> {
  try {
    if (!supabaseAdmin) {
      logger.error("SUPABASE_SERVICE_ROLE_KEY가 설정되지 않았습니다!");
      return {
        success: false,
        message: "서버 설정 오류: Service Role Key가 필요합니다.",
      };
    }

    const { error } = await supabaseAdmin.from("user_annual_leaves").upsert(
      {
        user_id: userId,
        year: year,
        total_days: totalDays,
        used_days: 0, // 새로 설정할 때는 사용일수 0으로 초기화
      },
      {
        onConflict: "user_id,year",
      }
    );

    if (error) {
      logger.error("연차 정보 업데이트 오류:", error);
      return {
        success: false,
        message: "연차 정보 업데이트 중 오류가 발생했습니다.",
      };
    }

    return {
      success: true,
      message: "연차 정보가 업데이트되었습니다.",
    };
  } catch (error) {
    logger.error("연차 정보 업데이트 오류:", error);
    return {
      success: false,
      message: "연차 정보 업데이트 중 오류가 발생했습니다.",
    };
  }
}

// 연차 사용 처리 (전자결재 승인 시 호출)
export async function useAnnualLeaveServer(
  userId: string,
  days: number
): Promise<{ success: boolean; message: string }> {
  try {
    // Service Role Key 확인
    logger.log("환경 변수 디버깅:", {
      hasServiceRoleKey: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
      serviceRoleKeyLength: process.env.SUPABASE_SERVICE_ROLE_KEY?.length || 0,
      serviceRoleKeyPrefix:
        process.env.SUPABASE_SERVICE_ROLE_KEY?.substring(0, 20) + "...",
    });

    if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !supabaseAdmin) {
      logger.error(
        "SUPABASE_SERVICE_ROLE_KEY가 설정되지 않았거나 supabaseAdmin이 초기화되지 않았습니다!"
      );
      return {
        success: false,
        message: "서버 설정 오류: Service Role Key가 필요합니다.",
      };
    }

    const targetYear = new Date().getFullYear();

    // 현재 연차 정보 조회
    const { data: currentLeaveData, error: selectError } = await supabaseAdmin
      .from("user_annual_leaves")
      .select("*")
      .eq("user_id", userId)
      .eq("year", targetYear)
      .single();

    let currentLeave = currentLeaveData;

    // 연차 정보가 없으면 자동 생성
    if (selectError || !currentLeave) {
      logger.log(
        `${userId} 사용자의 ${targetYear}년 연차 정보가 없습니다. 자동 생성합니다.`
      );
      logger.error("연차 정보 조회 오류 상세:", selectError);

      const { data: newLeave, error: insertError } = await supabaseAdmin
        .from("user_annual_leaves")
        .upsert(
          {
            user_id: userId,
            year: targetYear,
            total_days: 12,
            used_days: 0,
          },
          {
            onConflict: "user_id,year",
          }
        )
        .select()
        .single();

      if (insertError) {
        logger.error("연차 정보 자동 생성 오류:", insertError);
        logger.error("연차 정보 생성 오류 상세:", {
          message: insertError.message,
          details: insertError.details,
          hint: insertError.hint,
          code: insertError.code,
        });
        return {
          success: false,
          message: "연차 정보 생성 중 오류가 발생했습니다.",
        };
      }

      currentLeave = newLeave;
      logger.log(`${userId} 사용자의 ${targetYear}년 연차 정보 생성 완료.`);
    }

    // 남은 연차 확인
    const remainingDays =
      currentLeave.remaining_days ||
      currentLeave.total_days - currentLeave.used_days;
    if (remainingDays < days) {
      return {
        success: false,
        message: `남은 연차가 부족합니다. (남은 연차: ${remainingDays}일)`,
      };
    }

    // 연차 사용 처리
    const newUsedDays = currentLeave.used_days + days;

    const { error } = await supabaseAdmin
      .from("user_annual_leaves")
      .update({
        used_days: newUsedDays,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq("year", targetYear);

    if (error) {
      logger.error("연차 사용 처리 오류:", error);
      return {
        success: false,
        message: "연차 사용 처리 중 오류가 발생했습니다.",
      };
    }

    logger.log(
      `${userId} 사용자의 연차 ${days}일 차감 완료 (총 사용: ${newUsedDays}일)`
    );

    return {
      success: true,
      message: `연차 ${days}일이 차감되었습니다.`,
    };
  } catch (error) {
    logger.error("연차 사용 처리 오류:", error);
    return {
      success: false,
      message: "연차 사용 처리 중 오류가 발생했습니다.",
    };
  }
}
