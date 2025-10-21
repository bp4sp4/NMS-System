import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";

export async function POST(request: NextRequest) {
  try {
    console.log("상담게시판 파일 업로드 요청 시작");

    const data = await request.formData();
    const files = data.getAll("files") as File[];
    const fileCategory = data.get("file_category") as string || "other";
    const uploadedBy = data.get("uploaded_by") as string;

    if (!files || files.length === 0) {
      console.log("파일이 없음");
      return NextResponse.json({ success: false, error: "파일이 없습니다." });
    }

    console.log("업로드할 파일 개수:", files.length);

    const uploadedFiles: Array<{
      file_name: string;
      file_path: string;
      file_size: number;
      file_type: string;
      file_category: string;
      uploaded_by: string;
      url: string;
    }> = [];

    for (const file of files) {
      // 파일 크기 제한 (10MB)
      if (file.size > 10 * 1024 * 1024) {
        return NextResponse.json({
          success: false,
          error: `파일 ${file.name}의 크기가 10MB를 초과합니다.`,
        });
      }

      // 파일 타입 확인
      const allowedTypes = [
        'image/jpeg', 'image/png', 'image/gif', 'image/webp',
        'audio/mpeg', 'audio/wav', 'audio/mp3', 'audio/ogg', 'audio/mp4', 'audio/aac', 'audio/amr', 'audio/x-m4a',
        'application/pdf', 'text/plain',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      ];

      if (!allowedTypes.includes(file.type)) {
        return NextResponse.json({
          success: false,
          error: `지원하지 않는 파일 형식입니다: ${file.type}`,
        });
      }

      const bytes = await file.arrayBuffer();
      const buffer = Buffer.from(bytes);

      // 파일명 생성 (타임스탬프 + 원본 파일명)
      const timestamp = Date.now();
      const safeFileName = file.name.replace(/[^a-zA-Z0-9가-힣._-]/g, "_");
      const fileName = `${timestamp}_${safeFileName}`;

      console.log("Supabase Storage에 파일 업로드 중:", fileName);

      // M4A 파일의 경우 Supabase Storage에서 지원하는 MIME 타입으로 변환
      let contentType = file.type;
      console.log('원본 파일 타입:', file.type);
      if (file.type === 'audio/x-m4a') {
        contentType = 'audio/mpeg';
        console.log('M4A 파일을 audio/mpeg로 변환:', contentType);
      }
      console.log('최종 contentType:', contentType);

      // Supabase Storage에 파일 업로드
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from("consultation-files")
        .upload(`files/${fileName}`, buffer, {
          contentType: contentType,
          upsert: false,
        });

      if (uploadError) {
        console.error("Supabase Storage 업로드 오류:", uploadError);
        return NextResponse.json({
          success: false,
          error: `파일 ${file.name} 업로드 중 오류가 발생했습니다.`,
        });
      }

      console.log("Supabase Storage 업로드 완료:", uploadData.path);

      // Supabase Storage에서 공개 URL 생성
      const { data: urlData } = supabase.storage
        .from("consultation-files")
        .getPublicUrl(uploadData.path);

      uploadedFiles.push({
        file_name: file.name,
        file_path: uploadData.path,
        file_size: file.size,
        file_type: file.type,
        file_category: fileCategory,
        uploaded_by: uploadedBy,
        url: urlData.publicUrl
      });
    }

    console.log("모든 파일 업로드 완료:", uploadedFiles);

    return NextResponse.json({
      success: true,
      files: uploadedFiles
    });
  } catch (error) {
    console.error("상담게시판 파일 업로드 오류:", error);
    return NextResponse.json({
      success: false,
      error: "파일 업로드 중 오류가 발생했습니다.",
    });
  }
}
