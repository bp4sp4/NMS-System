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
    const { searchParams } = new URL(request.url);
    const pagePath = searchParams.get("page_path");

    if (pagePath) {
      // 특정 페이지의 점검 모드 상태 확인
      const { data, error } = await supabaseAdmin
        .from("page_maintenance")
        .select("is_maintenance, message")
        .eq("page_path", pagePath)
        .single();

      if (error && error.code !== "PGRST116") {
        logger.error("점검 모드 상태 확인 오류:", error);
        return NextResponse.json(
          { error: "점검 모드 상태를 확인할 수 없습니다." },
          { status: 500 }
        );
      }

      return NextResponse.json({
        isMaintenance: data?.is_maintenance ?? false,
        message: data?.message || "점검 중인 페이지입니다",
      });
    } else {
      // 모든 페이지의 점검 모드 상태 가져오기
      const { data, error } = await supabaseAdmin
        .from("page_maintenance")
        .select("*")
        .order("page_path");

      if (error) {
        logger.error("점검 모드 목록 조회 오류:", error);
        return NextResponse.json(
          { error: "점검 모드 목록을 불러올 수 없습니다." },
          { status: 500 }
        );
      }

      return NextResponse.json(data || []);
    }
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
    const { pagePath, isMaintenance, message, userId } = body;

    if (!pagePath || typeof isMaintenance !== "boolean") {
      return NextResponse.json(
        { error: "필수 파라미터가 누락되었습니다." },
        { status: 400 }
      );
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

    // 기존 레코드 확인
    const { data: existingData, error: checkError } = await supabaseAdmin
      .from("page_maintenance")
      .select("id")
      .eq("page_path", pagePath)
      .single();

    const maintenanceData = {
      page_path: pagePath,
      is_maintenance: isMaintenance,
      message: message || "점검 중인 페이지입니다",
      updated_at: new Date().toISOString(),
    };

    let result;
    if (checkError && checkError.code === "PGRST116") {
      // 레코드가 없으면 INSERT
      const { data, error } = await supabaseAdmin
        .from("page_maintenance")
        .insert(maintenanceData)
        .select()
        .single();
      result = { data, error };
    } else if (existingData) {
      // 레코드가 있으면 UPDATE
      const { data, error } = await supabaseAdmin
        .from("page_maintenance")
        .update(maintenanceData)
        .eq("page_path", pagePath)
        .select()
        .single();
      result = { data, error };
    } else {
      result = { data: null, error: checkError };
    }

    if (result.error) {
      logger.error("점검 모드 설정 오류:", result.error);
      return NextResponse.json(
        { error: result.error.message || "점검 모드 설정에 실패했습니다." },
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

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const pagePath = searchParams.get("page_path");
    const userId = searchParams.get("user_id");

    if (!pagePath) {
      return NextResponse.json(
        { error: "페이지 경로가 필요합니다." },
        { status: 400 }
      );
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

    const { error } = await supabaseAdmin
      .from("page_maintenance")
      .delete()
      .eq("page_path", pagePath);

    if (error) {
      logger.error("점검 모드 삭제 오류:", error);
      return NextResponse.json(
        { error: error.message || "점검 모드 삭제에 실패했습니다." },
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

