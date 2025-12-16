import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { logger } from "@/lib/logger";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;
    const userId = formData.get("userId") as string;
    const boardId = formData.get("boardId") as string;

    if (!file || !userId) {
      return NextResponse.json(
        { error: "필수 파라미터가 누락되었습니다." },
        { status: 400 }
      );
    }

    // 이미지 파일만 허용
    if (!file.type.startsWith('image/')) {
      return NextResponse.json(
        { error: "이미지 파일만 업로드 가능합니다." },
        { status: 400 }
      );
    }

    // 파일 크기 제한 (10MB)
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: "파일 크기는 10MB를 초과할 수 없습니다." },
        { status: 400 }
      );
    }

    // 파일 확장자 추출
    const fileExt = file.name.split(".").pop();
    const fileName = boardId 
      ? `${userId}/${boardId}-background-${Date.now()}.${fileExt}`
      : `${userId}/background-${Date.now()}.${fileExt}`;

    // 파일을 Buffer로 변환
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    logger.log("배경 이미지 업로드 시작:", fileName);

    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "서버 설정 오류: Supabase Admin 클라이언트를 사용할 수 없습니다." },
        { status: 500 }
      );
    }

    // Supabase Storage에 업로드 (todo-covers 버킷 재사용)
    const { data: uploadData, error: uploadError } = await supabaseAdmin.storage
      .from("todo-covers")
      .upload(fileName, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      logger.error("Storage 업로드 오류:", uploadError);
      return NextResponse.json(
        { error: `파일 업로드 실패: ${uploadError.message}` },
        { status: 500 }
      );
    }

    logger.log("Storage 업로드 완료:", uploadData.path);

    // 공개 URL 생성
    const { data: urlData } = supabaseAdmin.storage
      .from("todo-covers")
      .getPublicUrl(fileName);

    return NextResponse.json({
      success: true,
      url: urlData.publicUrl,
      path: uploadData.path,
    });
  } catch (error) {
    logger.error("배경 이미지 업로드 오류:", error);
    return NextResponse.json(
      { error: "배경 이미지 업로드 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}

