import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { logger } from "@/lib/logger";
import crypto from "crypto";

export async function POST(request: NextRequest) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "서버 설정 오류가 발생했습니다." },
        { status: 500 }
      );
    }

    const body = await request.json();
    const { userId, currentPassword, newPassword } = body;

    if (!userId || !currentPassword || !newPassword) {
      return NextResponse.json(
        { error: "필수 필드가 누락되었습니다." },
        { status: 400 }
      );
    }

    if (newPassword.length < 6) {
      return NextResponse.json(
        { error: "비밀번호는 최소 6자 이상이어야 합니다." },
        { status: 400 }
      );
    }

    // 현재 비밀번호 확인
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

    // 현재 비밀번호 검증
    const currentPasswordHash = crypto
      .createHash("sha256")
      .update(currentPassword)
      .digest("hex");

    if (passwordData.password_hash !== currentPasswordHash) {
      return NextResponse.json(
        { error: "현재 비밀번호가 일치하지 않습니다." },
        { status: 401 }
      );
    }

    // 새 비밀번호 해시
    const newPasswordHash = crypto
      .createHash("sha256")
      .update(newPassword)
      .digest("hex");

    // 비밀번호 업데이트
    const { error: updateError } = await supabaseAdmin
      .from("user_passwords")
      .update({ password_hash: newPasswordHash })
      .eq("user_id", userId);

    if (updateError) {
      logger.error("비밀번호 변경 오류:", updateError);
      return NextResponse.json(
        { error: "비밀번호 변경 중 오류가 발생했습니다." },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    logger.error("비밀번호 변경 API 오류:", error);
    return NextResponse.json(
      { error: error.message || "서버 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}

