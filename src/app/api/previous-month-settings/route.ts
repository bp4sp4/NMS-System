import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { logger } from "@/lib/logger";

// 서버 측 Supabase 클라이언트 (서비스 역할 키 사용)
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

export async function GET(request: NextRequest) {
  try {
    // 전월처리 설정은 하나만 존재 (singleton)
    const { data, error } = await supabaseAdmin
      .from("previous_month_settings")
      .select("*")
      .eq("is_active", true)
      .single();

    if (error && error.code !== "PGRST116") {
      logger.error("전월처리 설정 조회 오류:", error);
      return NextResponse.json(
        { error: "전월처리 설정을 조회할 수 없습니다." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      setting: data || null,
    });
  } catch (error) {
    logger.error("API 오류:", error);
    return NextResponse.json(
      { error: "서버 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { targetYear, targetMonth, isActive, userId } = body;

    if (targetMonth === undefined || typeof isActive !== "boolean") {
      return NextResponse.json(
        { error: "필수 파라미터가 누락되었습니다." },
        { status: 400 }
      );
    }

    if (targetMonth < 1 || targetMonth > 12) {
      return NextResponse.json(
        { error: "대상 월은 1월부터 12월까지입니다." },
        { status: 400 }
      );
    }

    if (targetYear !== null && targetYear !== undefined) {
      const currentYear = new Date().getFullYear();
      if (targetYear < currentYear - 2 || targetYear > currentYear + 2) {
        return NextResponse.json(
          { error: "대상 년도는 현재 년도 기준 ±2년 이내여야 합니다." },
          { status: 400 }
        );
      }
    }

    // 사용자 권한 확인 (masteradmin만 허용)
    if (userId) {
      const { data: userData, error: userError } = await supabaseAdmin
        .from("users")
        .select("id, email, is_super_admin")
        .eq("id", userId)
        .single();

      if (userError || !userData) {
        return NextResponse.json(
          { error: "사용자 정보를 찾을 수 없습니다." },
          { status: 404 }
        );
      }

      if (!userData.is_super_admin) {
        return NextResponse.json(
          { error: "masteradmin 권한이 필요합니다." },
          { status: 403 }
        );
      }
    }

    // 기존 활성화된 설정이 있으면 비활성화
    if (isActive) {
      await supabaseAdmin
        .from("previous_month_settings")
        .update({ is_active: false })
        .eq("is_active", true);
    }

    // 기존 레코드 확인
    const { data: existingData, error: checkError } = await supabaseAdmin
      .from("previous_month_settings")
      .select("id")
      .eq("target_month", targetMonth)
      .eq("target_year", targetYear ?? null)
      .single();

    const settingData = {
      target_year: targetYear,
      target_month: targetMonth,
      is_active: isActive,
      updated_at: new Date().toISOString(),
    };

    let result;
    if (checkError && checkError.code === "PGRST116") {
      // 레코드가 없으면 INSERT
      const { data, error } = await supabaseAdmin
        .from("previous_month_settings")
        .insert(settingData)
        .select()
        .single();
      result = { data, error };
    } else if (existingData) {
      // 레코드가 있으면 UPDATE
      const { data, error } = await supabaseAdmin
        .from("previous_month_settings")
        .update(settingData)
        .eq("target_month", targetMonth)
        .eq("target_year", targetYear ?? null)
        .select()
        .single();
      result = { data, error };
    } else {
      result = { data: null, error: checkError };
    }

    if (result.error) {
      logger.error("전월처리 설정 오류:", result.error);
      return NextResponse.json(
        { error: result.error.message || "전월처리 설정에 실패했습니다." },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error("API 오류:", error);
    return NextResponse.json(
      { error: "서버 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
