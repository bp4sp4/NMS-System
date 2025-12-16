import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { logger } from "@/lib/logger";

export async function DELETE(request: NextRequest) {
  try {
    const attachmentId = request.nextUrl.searchParams.get("id");
    const cardId = request.nextUrl.searchParams.get("cardId");

    if (!attachmentId || !cardId) {
      return NextResponse.json(
        { error: "attachmentId와 cardId가 필요합니다." },
        { status: 400 }
      );
    }

    if (!supabaseAdmin) {
      return NextResponse.json({ error: "Database client not available" }, { status: 500 });
    }

    // 카드의 첨부파일 목록 가져오기
    const { data: cardData, error: cardError } = await supabaseAdmin
      .from("todo_cards")
      .select("attachments")
      .eq("id", cardId)
      .single();

    if (cardError || !cardData) {
      return NextResponse.json(
        { error: "카드를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    // attachments 필드 파싱
    let attachments: any[] = [];
    try {
      if (cardData.attachments) {
        if (typeof cardData.attachments === 'string') {
          attachments = JSON.parse(cardData.attachments);
        } else if (Array.isArray(cardData.attachments)) {
          attachments = cardData.attachments;
        }
      }
    } catch (parseError) {
      logger.error("첨부파일 파싱 오류:", parseError);
      attachments = [];
    }
    const attachmentToDelete = attachments.find((a: any) => a.id === attachmentId);

    if (!attachmentToDelete) {
      return NextResponse.json(
        { error: "첨부파일을 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    // Storage에서 파일 삭제
    const filePath = attachmentToDelete.file_url.split("/").slice(-2).join("/");
    const { error: deleteError } = await supabaseAdmin.storage
      .from("todo-covers")
      .remove([filePath]);

    if (deleteError) {
      logger.error("Storage 파일 삭제 오류:", deleteError);
      // Storage 삭제 실패해도 DB에서는 삭제 진행
    }

    // 데이터베이스에서 첨부파일 정보 제거
    const updatedAttachments = attachments.filter((a: any) => a.id !== attachmentId);

    const { error: updateError } = await supabaseAdmin
      .from("todo_cards")
      .update({ attachments: updatedAttachments })
      .eq("id", cardId);

    if (updateError) {
      logger.error("첨부파일 삭제 오류:", updateError);
      return NextResponse.json(
        { error: "첨부파일 삭제에 실패했습니다." },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    logger.error("첨부파일 삭제 오류:", error);
    return NextResponse.json(
      { error: error.message || "첨부파일 삭제에 실패했습니다." },
      { status: 500 }
    );
  }
}

