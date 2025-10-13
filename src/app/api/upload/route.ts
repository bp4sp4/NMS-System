import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";

export async function POST(request: NextRequest) {
  try {
    logger.log("파일 업로드 요청 시작");

    const data = await request.formData();
    const file: File | null = data.get("file") as unknown as File;
    const documentId = data.get("documentId") as string;

    if (!file) {
      logger.log("파일이 없음");
      return NextResponse.json({ success: false, error: "파일이 없습니다." });
    }

    logger.log("업로드할 파일:", file.name, "크기:", file.size);

    // 파일 크기 제한 (10MB)
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({
        success: false,
        error: "파일 크기가 10MB를 초과합니다.",
      });
    }

    // 파일 타입 제한 (거의 모든 타입 허용)
    const allowedTypes = [
      // 이미지
      "image/jpeg",
      "image/png",
      "image/gif",
      "image/webp",
      "image/svg+xml",
      "image/bmp",
      // 압축 파일
      "application/zip",
      "application/x-zip-compressed",
      "application/x-7z-compressed",
      "application/x-rar-compressed",
      "application/x-tar",
      "application/x-gzip",
      "application/x-bzip2",
      "application/x-compressed",
      // CSV 파일
      "text/csv",
      "application/csv",
      "text/comma-separated-values",
      // Excel
      "application/excel",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      // PowerPoint
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      // Word
      "application/msword",
      "application/vnd.ms-word",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      // HWP (한글)
      "application/haansofthwp",
      "application/x-hwp",
      "application/vnd.hancom.hwp",
      "application/octet-stream", // HWP는 종종 이 타입으로 인식됨
      // PDF
      "application/pdf",
      // Text
      "text/plain",
      "text/html",
      "text/xml",
      "application/xml",
      "application/json",
    ];

    // HWP 파일은 확장자로도 체크
    const isHwpFile =
      file.name.toLowerCase().endsWith(".hwp") ||
      file.name.toLowerCase().endsWith(".hwpx");

    if (!allowedTypes.includes(file.type) && !isHwpFile) {
      logger.log("지원되지 않는 파일 타입:", file.type, "파일명:", file.name);
      return NextResponse.json({
        success: false,
        error: `지원되지 않는 파일 형식입니다. (${file.type})`,
      });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // 파일명 생성 (타임스탬프 + 원본 파일명)
    const timestamp = Date.now();
    // 특수문자 제거 및 안전한 파일명 생성
    const safeFileName = file.name.replace(/[^a-zA-Z0-9가-힣._-]/g, "_");
    const fileName = `${timestamp}_${safeFileName}`;

    logger.log("Supabase Storage에 파일 업로드 중:", fileName);

    // Supabase Storage에 파일 업로드
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from("post-attachments")
      .upload(`approval/${fileName}`, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      logger.error("Supabase Storage 업로드 오류:", uploadError);
      return NextResponse.json({
        success: false,
        error: "파일 업로드 중 오류가 발생했습니다.",
      });
    }

    logger.log("Supabase Storage 업로드 완료:", uploadData.path);

    // 데이터베이스에 파일 정보 저장 (documentId가 없어도 저장)
    const { data: attachmentData, error: attachmentError } = await supabase
      .from("approval_attachments")
      .insert({
        document_id: documentId || null, // documentId가 없으면 null로 저장
        file_name: file.name,
        file_path: uploadData.path,
        file_size: file.size,
        mime_type: file.type,
        uploaded_by: null, // TODO: 사용자 ID 추가
      })
      .select()
      .single();

    let attachmentId = null;
    if (attachmentError) {
      logger.error("데이터베이스 저장 오류:", attachmentError);
    } else {
      attachmentId = attachmentData.id;
      logger.log("데이터베이스 저장 완료:", attachmentId);
    }

    // Supabase Storage에서 공개 URL 생성
    const { data: urlData } = supabase.storage
      .from("post-attachments")
      .getPublicUrl(uploadData.path);

    const result = {
      success: true,
      data: {
        id: attachmentId,
        fileName,
        originalName: file.name,
        size: file.size,
        type: file.type,
        url: urlData.publicUrl,
        path: uploadData.path,
      },
    };

    logger.log("업로드 성공:", result);
    return NextResponse.json(result);
  } catch (error) {
    logger.error("파일 업로드 오류:", error);
    return NextResponse.json({
      success: false,
      error: "파일 업로드 중 오류가 발생했습니다.",
    });
  }
}
