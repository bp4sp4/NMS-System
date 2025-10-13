import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { logger } from "@/lib/logger";

// 연차 정보 초기화 API (서버 사이드에서만 실행)
export async function POST(request: NextRequest) {
  try {
    const { userId, year } = await request.json();

    if (!userId || !year) {
      return NextResponse.json(
        { error: "userId와 year는 필수입니다." },
        { status: 400 }
      );
    }

    // supabaseAdmin 체크
    if (!supabaseAdmin) {
      logger.error("SUPABASE_SERVICE_ROLE_KEY가 설정되지 않았습니다!");
      return NextResponse.json(
        { error: "서버 설정 오류: Service Role Key가 필요합니다." },
        { status: 500 }
      );
    }

    // 기존 연차 정보 확인
    const { data: existingData, error: checkError } = await supabaseAdmin
      .from("user_annual_leaves")
      .select("*")
      .eq("user_id", userId)
      .eq("year", year)
      .single();

    if (checkError && checkError.code !== "PGRST116") {
      logger.error("연차 정보 확인 오류:", checkError);
      return NextResponse.json(
        { error: "연차 정보 확인 중 오류가 발생했습니다." },
        { status: 500 }
      );
    }

    // 이미 존재하면 반환
    if (existingData) {
      return NextResponse.json({
        success: true,
        data: {
          totalDays: existingData.total_days,
          usedDays: existingData.used_days,
          remainingDays: existingData.remaining_days || existingData.total_days,
        },
      });
    }

    // 새로 생성
    const { data: newData, error: insertError } = await supabaseAdmin
      .from("user_annual_leaves")
      .insert({
        user_id: userId,
        year: year,
        total_days: 12,
        used_days: 0,
      })
      .select()
      .single();

    if (insertError) {
      logger.error("연차 정보 생성 오류:", insertError);
      return NextResponse.json(
        { error: "연차 정보 생성 중 오류가 발생했습니다." },
        { status: 500 }
      );
    }

    logger.log(`${userId} 사용자의 ${year}년 연차 정보 생성 완료`);

    return NextResponse.json({
      success: true,
      data: {
        totalDays: newData.total_days,
        usedDays: newData.used_days,
        remainingDays: newData.remaining_days || newData.total_days,
      },
    });
  } catch (error) {
    logger.error("연차 정보 초기화 오류:", error);
    return NextResponse.json(
      { error: "연차 정보 초기화 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
