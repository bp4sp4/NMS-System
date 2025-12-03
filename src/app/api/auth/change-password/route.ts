import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { logger } from "@/lib/logger";
import crypto from "crypto";

// 비밀번호 해시 함수 (auth.ts와 동일)
const hashPassword = (password: string): string => {
  const salt = "NMS_2024_SECURE_SALT";
  const combined = password + salt;
  const hash = btoa(combined);
  const finalHash = btoa(hash + "_SECURE");
  return finalHash;
};

// 비밀번호 검증 함수 (auth.ts와 동일)
const verifyPassword = (password: string, hashedPassword: string): boolean => {
  const inputHash = hashPassword(password);
  const isValid = inputHash === hashedPassword;
  return isValid;
};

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

    // 현재 비밀번호 검증 (base64 인코딩 방식과 SHA256 해시 방식 모두 지원)
    let isPasswordValid = false;
    
    // 먼저 base64 인코딩 방식으로 확인
    if (verifyPassword(currentPassword, passwordData.password_hash)) {
      isPasswordValid = true;
    } else {
      // SHA256 해시 방식으로 확인
      const currentPasswordHash = crypto
        .createHash("sha256")
        .update(currentPassword)
        .digest("hex");
      
      if (passwordData.password_hash === currentPasswordHash) {
        isPasswordValid = true;
      }
    }

    if (!isPasswordValid) {
      logger.error("비밀번호 검증 실패:", {
        userId,
        storedHashLength: passwordData.password_hash?.length,
        storedHashPrefix: passwordData.password_hash?.substring(0, 20)
      });
      return NextResponse.json(
        { error: "현재 비밀번호가 일치하지 않습니다." },
        { status: 401 }
      );
    }

    // 새 비밀번호 해시 (base64 인코딩 방식 사용)
    const newPasswordHash = hashPassword(newPassword);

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

