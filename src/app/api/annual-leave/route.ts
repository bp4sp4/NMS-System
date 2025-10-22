import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const year = searchParams.get("year") || new Date().getFullYear().toString();

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "사용자 ID가 필요합니다." },
        { status: 400 }
      );
    }

    if (!supabaseAdmin) {
      return NextResponse.json(
        { success: false, error: "서버 설정 오류" },
        { status: 500 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("user_annual_leaves")
      .select("*")
      .eq("user_id", userId)
      .eq("year", parseInt(year))
      .single();

    if (error) {
      console.error("연차 정보 조회 오류:", error);
      return NextResponse.json(
        { success: false, error: "연차 정보 조회 실패" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        totalDays: data.total_days,
        usedDays: data.used_days,
        remainingDays: data.remaining_days,
      },
    });
  } catch (error) {
    console.error("연차 정보 API 오류:", error);
    return NextResponse.json(
      { success: false, error: "서버 오류" },
      { status: 500 }
    );
  }
}
