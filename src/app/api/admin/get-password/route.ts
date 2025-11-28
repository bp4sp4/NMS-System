import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { logger } from "@/lib/logger";
import { decryptPassword } from "@/lib/auth";

export async function GET(request: NextRequest) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "서버 설정 오류가 발생했습니다." },
        { status: 500 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const userId = searchParams.get("userId");

    if (!userId) {
      return NextResponse.json(
        { error: "사용자 ID가 필요합니다." },
        { status: 400 }
      );
    }

    // 사용자 정보 확인 (어드민 권한 체크는 클라이언트에서)
    const { data: userData, error: userError } = await supabaseAdmin
      .from("users")
      .select("id, email, name, is_super_admin")
      .eq("id", userId)
      .single();

    if (userError || !userData) {
      return NextResponse.json(
        { error: "사용자를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    // 비밀번호 조회
    const { data: passwordData, error: passwordError } = await supabaseAdmin
      .from("user_passwords")
      .select("password_hash")
      .eq("user_id", userId)
      .single();

    if (passwordError || !passwordData) {
      return NextResponse.json(
        { error: "비밀번호를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    // 비밀번호 복호화 시도
    const decryptedPassword = decryptPassword(passwordData.password_hash);

    if (!decryptedPassword) {
      // SHA256 해시 등 복호화 불가능한 경우
      return NextResponse.json(
        { 
          error: "이 비밀번호는 복호화할 수 없습니다. (SHA256 해시 방식)",
          canDecrypt: false
        },
        { status: 200 }
      );
    }

    return NextResponse.json({
      success: true,
      password: decryptedPassword,
      canDecrypt: true,
      user: {
        id: userData.id,
        email: userData.email,
        name: userData.name,
      }
    });
  } catch (error) {
    logger.error("비밀번호 조회 오류:", error);
    return NextResponse.json(
      { error: "비밀번호 조회 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}

