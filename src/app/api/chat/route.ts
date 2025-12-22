import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { findResponseByKeyword, defaultResponse } from "@/lib/chatResponses";

export async function POST(request: NextRequest) {
  try {
    const { messages, conversationId } = await request.json();

    if (!messages || !Array.isArray(messages)) {
      return NextResponse.json(
        { error: "메시지 배열이 필요합니다." },
        { status: 400 }
      );
    }

    // 마지막 사용자 메시지 가져오기
    const lastMessage = messages[messages.length - 1];
    if (!lastMessage || lastMessage.role !== "user") {
      return NextResponse.json(
        { error: "사용자 메시지가 필요합니다." },
        { status: 400 }
      );
    }

    // 키워드 기반 자동 응답
    const matchedResponse = findResponseByKeyword(lastMessage.content);
    const message = matchedResponse ? matchedResponse.response : defaultResponse;

    // 사용자 인증 확인 및 대화 저장
    let finalConversationId = conversationId || undefined;
    
    try {
      if (supabaseAdmin) {
        // 쿠키에서 사용자 ID 확인 (다른 API와 동일한 방식)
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

        console.log("대화 저장 시도 - userId:", userId);
        console.log("대화 저장 시도 - conversationId:", conversationId);
        console.log("대화 저장 시도 - finalConversationId:", finalConversationId);

        // 사용자 인증이 확인되면 대화 저장
        if (userId) {
          // 새 대화 생성 또는 기존 대화 사용
          if (!finalConversationId) {
            // 첫 번째 사용자 메시지로 제목 생성 (최대 50자)
            const firstUserMessage = messages.find((msg: any) => msg.role === 'user');
            const title = firstUserMessage?.content?.substring(0, 50) || '새 대화';

            console.log("새 대화 생성 시도 - title:", title);

            const { data: newConversation, error: convError } = await supabaseAdmin
              .from('chat_conversations')
              .insert({
                user_id: userId,
                title: title,
              })
              .select()
              .single();

            if (convError) {
              console.error("대화 생성 오류:", convError);
              console.error("대화 생성 오류 상세:", JSON.stringify(convError, null, 2));
            }

            if (!convError && newConversation) {
              finalConversationId = newConversation.id;
              console.log("새 대화 생성 성공:", finalConversationId);
            } else {
              console.log("대화 생성 실패 - newConversation:", newConversation);
            }
          } else {
            console.log("기존 대화 사용:", finalConversationId);
          }

          // 메시지 저장
          if (finalConversationId) {
            // 사용자 메시지 저장
            const { error: userMsgError } = await supabaseAdmin
              .from('chat_messages')
              .insert({
                conversation_id: finalConversationId,
                role: 'user',
                content: lastMessage.content,
              });

            if (userMsgError) {
              console.error("사용자 메시지 저장 오류:", userMsgError);
            } else {
              console.log("사용자 메시지 저장 성공");
            }

            // 어시스턴트 메시지 저장
            const { error: assistantMsgError } = await supabaseAdmin
              .from('chat_messages')
              .insert({
                conversation_id: finalConversationId,
                role: 'assistant',
                content: message,
              });

            if (assistantMsgError) {
              console.error("어시스턴트 메시지 저장 오류:", assistantMsgError);
            } else {
              console.log("어시스턴트 메시지 저장 성공");
            }
          } else {
            console.log("conversationId가 없어서 메시지 저장 안 함");
          }
        } else {
          console.log("userId가 없어서 대화 저장 안 함");
        }
      } else {
        console.log("supabaseAdmin이 없어서 대화 저장 안 함");
      }
    } catch (saveError) {
      // 대화 저장 실패해도 응답은 반환
      console.error("대화 저장 오류:", saveError);
    }

    return NextResponse.json({ 
      message,
      conversationId: finalConversationId,
    });
  } catch (error: any) {
    console.error("챗봇 API 오류:", error);
    
    let errorMessage = "서버 오류가 발생했습니다.";
    if (error.message) {
      errorMessage = error.message;
    }
    
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}
