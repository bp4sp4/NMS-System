import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

// GET: 특정 대화의 메시지 조회
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "Supabase admin client not available" },
        { status: 500 }
      );
    }

    const { id: conversationId } = await params;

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

    // 대화 소유권 확인
    const { data: conversation, error: convError } = await supabaseAdmin
      .from('chat_conversations')
      .select('id, user_id, title')
      .eq('id', conversationId)
      .single();

    if (convError || !conversation) {
      return NextResponse.json(
        { error: "대화를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    if (conversation.user_id !== userId) {
      return NextResponse.json(
        { error: "권한이 없습니다." },
        { status: 403 }
      );
    }

    // 메시지 조회
    const { data: messages, error: messagesError } = await supabaseAdmin
      .from('chat_messages')
      .select('id, role, content, created_at')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    if (messagesError) {
      console.error("메시지 조회 오류:", messagesError);
      return NextResponse.json(
        { error: "메시지를 불러올 수 없습니다." },
        { status: 500 }
      );
    }

    return NextResponse.json({ 
      conversation: {
        id: conversation.id,
        title: conversation.title,
      },
      messages: messages || [],
    });
  } catch (error: any) {
    console.error("대화 조회 API 오류:", error);
    return NextResponse.json(
      { error: error.message || "서버 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}


