import { NextRequest, NextResponse } from "next/server";
import { processApprovalServer } from "@/lib/approval";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { documentId, approverId, action, comment } = body;

    if (!documentId || !approverId || !action) {
      return NextResponse.json(
        { success: false, error: "필수 필드가 누락되었습니다." },
        { status: 400 }
      );
    }

    // ApprovalActionRequest 형태로 변환
    const approvalRequest = {
      document_id: documentId,
      action: action,
      comment: comment,
    };

    const result = await processApprovalServer(approvalRequest, approverId);

    if (result.success) {
      return NextResponse.json(result);
    } else {
      return NextResponse.json(result, { status: 400 });
    }
  } catch (error) {
    console.error("승인 처리 API 오류:", error);
    return NextResponse.json(
      { success: false, error: "승인 처리 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
