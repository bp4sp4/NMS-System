import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const filePath = searchParams.get("path");
    const fileName = searchParams.get("name");

    if (!filePath) {
      return NextResponse.json(
        {
          success: false,
          error: "파일 경로가 필요합니다.",
        },
        { status: 400 }
      );
    }

    logger.log("등본/통장사본 다운로드 요청:", filePath);

    // Supabase Storage에서 파일 다운로드
    const { data, error } = await supabase.storage
      .from("user-documents")
      .download(filePath);

    if (error) {
      logger.error("파일 다운로드 오류:", error);
      return NextResponse.json(
        {
          success: false,
          error: "파일을 찾을 수 없습니다.",
        },
        { status: 404 }
      );
    }

    // 파일을 ArrayBuffer로 변환
    const arrayBuffer = await data.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 파일명 설정
    const downloadFileName =
      fileName || filePath.split("/").pop() || "download";

    return new NextResponse(buffer, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(
          downloadFileName
        )}"`,
        "Content-Length": buffer.length.toString(),
      },
    });
  } catch (error) {
    logger.error("파일 다운로드 오류:", error);
    return NextResponse.json(
      {
        success: false,
        error: "파일 다운로드 중 오류가 발생했습니다.",
      },
      { status: 500 }
    );
  }
}

