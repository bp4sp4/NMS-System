import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

// GET: 사용자의 대화 목록 조회
export async function GET(request: NextRequest) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "Supabase admin client not available" },
        { status: 500 }
      );
    }

    // 사용자 인증 확인 (다른 API와 동일한 방식)
    let userId: string | null = null;
    
    // Next.js의 request.cookies 사용
    const userIdCookie = request.cookies.get("userId")?.value;
    if (userIdCookie) {
      userId = decodeURIComponent(userIdCookie);
    }

    // 쿠키에 없으면 Authorization 헤더 확인
    if (!userId) {
      const authorization = request.headers.get('authorization');
      if (authorization && authorization.startsWith('Bearer ')) {
        const token = authorization.split(' ')[1];
        const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
        if (!authError && user) {
          userId = user.id;
        }
      }
    }

    // 여전히 없으면 수동 쿠키 파싱
    if (!userId) {
      const cookies = request.headers.get('cookie') || '';
      if (cookies) {
        const cookieArray = cookies.split(';');
        for (const cookie of cookieArray) {
          const trimmedCookie = cookie.trim();
          if (trimmedCookie.includes('=')) {
            const [name, value] = trimmedCookie.split('=');
            if (name === 'userId' && value) {
              userId = decodeURIComponent(value);
              break;
            }
          }
        }
      }
    }

    console.log("대화 목록 조회 - userId:", userId);

    if (!userId) {
      return NextResponse.json(
        { error: "인증이 필요합니다." },
        { status: 401 }
      );
    }

    // 대화 목록 조회 (최신순)
    const { data: conversations, error } = await supabaseAdmin
      .from('chat_conversations')
      .select('id, title, created_at, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(50);

    if (error) {
      console.error("대화 목록 조회 오류:", error);
      return NextResponse.json(
        { error: "대화 목록을 불러올 수 없습니다." },
        { status: 500 }
      );
    }

    return NextResponse.json({ conversations: conversations || [] });
  } catch (error: any) {
    console.error("대화 목록 API 오류:", error);
    return NextResponse.json(
      { error: error.message || "서버 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}

// DELETE: 대화 삭제
export async function DELETE(request: NextRequest) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "Supabase admin client not available" },
        { status: 500 }
      );
    }

    // 사용자 인증 확인
    const authorization = request.headers.get('authorization');
    const cookies = request.headers.get('cookie') || '';
    let userId: string | null = null;

    if (authorization && authorization.startsWith('Bearer ')) {
      const token = authorization.split(' ')[1];
      const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
      if (!authError && user) {
        userId = user.id;
      }
    }

    if (!userId && cookies) {
      const cookieArray = cookies.split(';');
      for (const cookie of cookieArray) {
        const trimmedCookie = cookie.trim();
        if (trimmedCookie.includes('=')) {
          const [name, value] = trimmedCookie.split('=');
          if (name === 'userId' && value) {
            userId = decodeURIComponent(value);
            break;
          }
        }
      }
    }

    if (!userId) {
      return NextResponse.json(
        { error: "인증이 필요합니다." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const conversationId = searchParams.get('id');

    if (!conversationId) {
      return NextResponse.json(
        { error: "대화 ID가 필요합니다." },
        { status: 400 }
      );
    }

    // 대화 소유권 확인 후 삭제
    const { error } = await supabaseAdmin
      .from('chat_conversations')
      .delete()
      .eq('id', conversationId)
      .eq('user_id', userId);

    if (error) {
      console.error("대화 삭제 오류:", error);
      return NextResponse.json(
        { error: "대화를 삭제할 수 없습니다." },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("대화 삭제 API 오류:", error);
    return NextResponse.json(
      { error: error.message || "서버 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}


