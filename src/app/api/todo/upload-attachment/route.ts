import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { logger } from "@/lib/logger";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;
    const userId = formData.get("userId") as string;
    const cardId = formData.get("cardId") as string;

    if (!file) {
      return NextResponse.json({ error: "파일이 필요합니다." }, { status: 400 });
    }

    if (!userId || !cardId) {
      return NextResponse.json({ error: "userId와 cardId가 필요합니다." }, { status: 400 });
    }

    if (!supabaseAdmin) {
      return NextResponse.json({ error: "Database client not available" }, { status: 500 });
    }

    // 파일 크기 제한 (10MB)
    const maxSize = 10 * 1024 * 1024;
    if (file.size > maxSize) {
      return NextResponse.json({ error: "파일 크기는 10MB를 초과할 수 없습니다." }, { status: 400 });
    }

    // 파일을 ArrayBuffer로 변환
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 파일명 생성
    const timestamp = Date.now();
    const safeFileName = file.name.replace(/[^a-zA-Z0-9가-힣._-]/g, "_");
    const fileName = `${userId}/${cardId}/${timestamp}_${safeFileName}`;

    logger.log("첨부파일 업로드 중:", fileName);

    // Supabase Storage에 파일 업로드
    const { data: uploadData, error: uploadError } = await supabaseAdmin.storage
      .from("todo-covers")
      .upload(fileName, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      logger.error("Storage 업로드 오류:", uploadError);
      return NextResponse.json(
        { error: "파일 업로드 중 오류가 발생했습니다." },
        { status: 500 }
      );
    }

    logger.log("Storage 업로드 완료:", uploadData.path);

    // 공개 URL 생성
    const { data: urlData } = supabaseAdmin.storage
      .from("todo-covers")
      .getPublicUrl(uploadData.path);

    // 데이터베이스에 첨부파일 정보 저장
    // attachments 필드가 없을 수 있으므로 먼저 카드 조회
    const { data: cardData, error: cardError } = await supabaseAdmin
      .from("todo_cards")
      .select("*")
      .eq("id", cardId)
      .single();

    if (cardError) {
      logger.error("카드 조회 오류:", cardError);
      return NextResponse.json(
        { error: `카드를 찾을 수 없습니다: ${cardError.message}` },
        { status: 404 }
      );
    }

    // attachments 필드가 없으면 빈 배열로 시작
    let existingAttachments: any[] = [];
    try {
      if (cardData.attachments) {
        if (typeof cardData.attachments === 'string') {
          existingAttachments = JSON.parse(cardData.attachments);
        } else if (Array.isArray(cardData.attachments)) {
          existingAttachments = cardData.attachments;
        }
      }
    } catch (parseError) {
      logger.error("첨부파일 파싱 오류:", parseError);
      existingAttachments = [];
    }

    const newAttachment = {
      id: `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      file_name: file.name,
      file_url: urlData.publicUrl,
      file_size: file.size,
      mime_type: file.type,
      created_at: new Date().toISOString(),
    };

    const updatedAttachments = [...existingAttachments, newAttachment];

    // attachments 필드가 없을 수 있으므로, 먼저 컬럼 추가 시도 (실패해도 무시)
    try {
      const { error: updateError } = await supabaseAdmin
        .from("todo_cards")
        .update({ attachments: updatedAttachments })
        .eq("id", cardId);

      if (updateError) {
        // attachments 컬럼이 없을 수 있음 - 에러 메시지 확인
        logger.error("첨부파일 정보 저장 오류:", updateError);
        
        // 컬럼이 없다는 에러인 경우 안내 메시지
        if (updateError.message?.includes('column') || updateError.message?.includes('does not exist')) {
          return NextResponse.json(
            { 
              error: "데이터베이스에 attachments 필드가 없습니다. 다음 SQL을 실행해주세요: ALTER TABLE todo_cards ADD COLUMN IF NOT EXISTS attachments JSONB DEFAULT '[]'::jsonb;" 
            },
            { status: 500 }
          );
        }
        
        return NextResponse.json(
          { error: `첨부파일 정보 저장에 실패했습니다: ${updateError.message}` },
          { status: 500 }
        );
      }
    } catch (updateErr: any) {
      logger.error("업데이트 예외:", updateErr);
      return NextResponse.json(
        { error: `첨부파일 정보 저장 중 오류: ${updateErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      attachment: newAttachment,
    });
  } catch (error: any) {
    logger.error("첨부파일 업로드 오류:", error);
    return NextResponse.json(
      { error: error.message || "첨부파일 업로드에 실패했습니다." },
      { status: 500 }
    );
  }
}

