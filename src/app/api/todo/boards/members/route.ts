import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin, supabase } from "@/lib/supabase";

// 보드 멤버 목록 조회
export async function GET(request: NextRequest) {
  try {
    const userId = request.cookies.get("userId")?.value;
    const boardId = request.nextUrl.searchParams.get("board_id");

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!boardId) {
      return NextResponse.json(
        { error: "board_id가 필요합니다." },
        { status: 400 }
      );
    }

    const client = supabaseAdmin || supabase;
    if (!client) {
      return NextResponse.json({ error: "Database client not available" }, { status: 500 });
    }

    // 보드 접근 권한 확인
    const { data: board, error: boardError } = await client
      .from("todo_boards")
      .select("id, user_id, created_at")
      .eq("id", boardId)
      .single();

    if (boardError || !board) {
      return NextResponse.json(
        { error: "보드를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    // 소유자이거나 멤버인지 확인
    const isOwner = board.user_id === userId;
    const { data: memberCheck } = await client
      .from("todo_board_members")
      .select("id")
      .eq("board_id", boardId)
      .eq("user_id", userId)
      .single();

    if (!isOwner && !memberCheck) {
      return NextResponse.json(
        { error: "권한이 없습니다." },
        { status: 403 }
      );
    }

    // 멤버 목록 조회 (소유자 포함)
    const { data: members, error: membersError } = await client
      .from("todo_board_members")
      .select(`
        id,
        user_id,
        role,
        created_at
      `)
      .eq("board_id", boardId)
      .order("created_at", { ascending: true });

    if (membersError) throw membersError;

    // 멤버들의 사용자 정보 조회
    const memberUserIds = (members || []).map((m: any) => m.user_id);
    const { data: memberUsers } = memberUserIds.length > 0
      ? await client
          .from("users")
          .select("id, email, name")
          .in("id", memberUserIds)
      : { data: [] };

    // 멤버 목록에 사용자 정보 추가
    const membersWithUsers = (members || []).map((member: any) => {
      const user = (memberUsers || []).find((u: any) => u.id === member.user_id);
      return {
        ...member,
        auth: {
          users: user || {
            id: member.user_id,
            email: '',
            raw_user_meta_data: { name: '' }
          }
        }
      };
    });

    // 소유자도 멤버 목록에 포함 (멤버 테이블에 없을 수 있음)
    const { data: ownerData } = await client
      .from("users")
      .select("id, email, name")
      .eq("id", board.user_id)
      .single();

    const allMembers = [
      ...membersWithUsers,
      ...(ownerData && !members?.some((m: any) => m.user_id === ownerData.id)
        ? [
            {
              id: `owner-${board.user_id}`,
              user_id: ownerData.id,
              role: "owner",
              created_at: board.created_at,
              auth: {
                users: {
                  id: ownerData.id,
                  email: ownerData.email,
                  raw_user_meta_data: { name: ownerData.name || '' }
                }
              },
            },
          ]
        : []),
    ];

    return NextResponse.json({ members: allMembers });
  } catch (error: any) {
    console.error("멤버 목록 조회 오류:", error);
    return NextResponse.json(
      { error: error.message || "멤버 목록 조회에 실패했습니다." },
      { status: 500 }
    );
  }
}

// 멤버 초대
export async function POST(request: NextRequest) {
  try {
    const userId = request.cookies.get("userId")?.value;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { board_id, user_email } = body;

    if (!board_id || !user_email) {
      return NextResponse.json(
        { error: "board_id와 user_email이 필요합니다." },
        { status: 400 }
      );
    }

    const client = supabaseAdmin || supabase;
    if (!client) {
      return NextResponse.json({ error: "Database client not available" }, { status: 500 });
    }

    // 보드 소유자 확인
    const { data: board, error: boardError } = await client
      .from("todo_boards")
      .select("id, user_id, type")
      .eq("id", board_id)
      .single();

    if (boardError || !board) {
      return NextResponse.json(
        { error: "보드를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    // 소유자만 초대 가능
    if (board.user_id !== userId) {
      return NextResponse.json(
        { error: "보드 소유자만 멤버를 초대할 수 있습니다." },
        { status: 403 }
      );
    }

    // 팀 보드만 멤버 초대 가능
    if (board.type !== "team") {
      return NextResponse.json(
        { error: "팀 보드만 멤버를 초대할 수 있습니다." },
        { status: 400 }
      );
    }

    // 이메일로 사용자 찾기 (users 테이블에서 검색)
    const { data: targetUser, error: userError } = await client
      .from("users")
      .select("id, email")
      .eq("email", user_email)
      .single();

    if (userError || !targetUser) {
      return NextResponse.json(
        { error: "해당 이메일의 사용자를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    // 자기 자신은 초대 불가
    if (targetUser.id === userId) {
      return NextResponse.json(
        { error: "자기 자신은 초대할 수 없습니다." },
        { status: 400 }
      );
    }

    // 이미 멤버인지 확인
    const { data: existingMember } = await client
      .from("todo_board_members")
      .select("id")
      .eq("board_id", board_id)
      .eq("user_id", targetUser.id)
      .single();

    if (existingMember) {
      return NextResponse.json(
        { error: "이미 멤버로 등록된 사용자입니다." },
        { status: 400 }
      );
    }

    // 멤버 추가
    const { data: newMember, error: insertError } = await client
      .from("todo_board_members")
      .insert({
        board_id,
        user_id: targetUser.id,
        role: "member",
      })
      .select()
      .single();

    if (insertError) throw insertError;

    return NextResponse.json({ member: newMember });
  } catch (error: any) {
    console.error("멤버 초대 오류:", error);
    return NextResponse.json(
      { error: error.message || "멤버 초대에 실패했습니다." },
      { status: 500 }
    );
  }
}

// 멤버 제거
export async function DELETE(request: NextRequest) {
  try {
    const userId = request.cookies.get("userId")?.value;
    const boardId = request.nextUrl.searchParams.get("board_id");
    const memberId = request.nextUrl.searchParams.get("member_id");

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!boardId || !memberId) {
      return NextResponse.json(
        { error: "board_id와 member_id가 필요합니다." },
        { status: 400 }
      );
    }

    const client = supabaseAdmin || supabase;
    if (!client) {
      return NextResponse.json({ error: "Database client not available" }, { status: 500 });
    }

    // 보드 소유자 확인
    const { data: board, error: boardError } = await client
      .from("todo_boards")
      .select("id, user_id")
      .eq("id", boardId)
      .single();

    if (boardError || !board) {
      return NextResponse.json(
        { error: "보드를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    // 소유자만 멤버 제거 가능
    if (board.user_id !== userId) {
      return NextResponse.json(
        { error: "보드 소유자만 멤버를 제거할 수 있습니다." },
        { status: 403 }
      );
    }

    // 멤버 제거
    const { error: deleteError } = await client
      .from("todo_board_members")
      .delete()
      .eq("id", memberId)
      .eq("board_id", boardId);

    if (deleteError) throw deleteError;

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("멤버 제거 오류:", error);
    return NextResponse.json(
      { error: error.message || "멤버 제거에 실패했습니다." },
      { status: 500 }
    );
  }
}


