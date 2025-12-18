import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin, supabase } from "@/lib/supabase";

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

    // 보드 접근 권한 확인 (소유자 또는 멤버)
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

    // 소유자인지 확인
    const isOwner = board.user_id === userId;
    
    // 멤버인지 확인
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

    const { data, error } = await client
      .from("todo_cards")
      .select("*")
      .eq("board_id", boardId)
      .order("position", { ascending: true });

    if (error) throw error;

    return NextResponse.json({ cards: data || [] });
  } catch (error: any) {
    console.error("카드 조회 오류:", error);
    return NextResponse.json(
      { error: error.message || "카드 조회에 실패했습니다." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = request.cookies.get("userId")?.value;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { board_id, title, description, status, position } = body;

    if (!board_id || !title) {
      return NextResponse.json(
        { error: "board_id와 title이 필요합니다." },
        { status: 400 }
      );
    }

    const client = supabaseAdmin || supabase;
    if (!client) {
      return NextResponse.json({ error: "Database client not available" }, { status: 500 });
    }

    // 보드 접근 권한 확인 (소유자 또는 멤버)
    const { data: board, error: boardError } = await client
      .from("todo_boards")
      .select("id, user_id")
      .eq("id", board_id)
      .single();

    if (boardError || !board) {
      return NextResponse.json(
        { error: "보드를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    // 소유자인지 확인
    const isOwner = board.user_id === userId;
    
    // 멤버인지 확인
    const { data: memberCheck } = await client
      .from("todo_board_members")
      .select("id")
      .eq("board_id", board_id)
      .eq("user_id", userId)
      .single();

    if (!isOwner && !memberCheck) {
      return NextResponse.json(
        { error: "권한이 없습니다." },
        { status: 403 }
      );
    }

    // 상태에 따른 자동 라벨 생성
    const getStatusLabel = (cardStatus: string) => {
      const statusMap: { [key: string]: { name: string; color: string } } = {
        todo: { name: "예정", color: "#ef4444" }, // 빨간색
        doing: { name: "진행중", color: "#f59e0b" }, // 노란색
        done: { name: "완료", color: "#10b981" }, // 초록색
      };
      return statusMap[cardStatus] || null;
    };

    const cardStatus = status || "todo";
    const statusLabel = getStatusLabel(cardStatus);
    const initialLabels = statusLabel
      ? [
          {
            id: `status-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            name: statusLabel.name,
            color: statusLabel.color,
          },
        ]
      : [];

    const { data, error } = await client
      .from("todo_cards")
      .insert({
        board_id,
        title: title.trim(),
        description: description || null,
        status: cardStatus,
        position: position ?? 0,
        labels: initialLabels,
      })
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ card: data });
  } catch (error: any) {
    console.error("카드 생성 오류:", error);
    return NextResponse.json(
      { error: error.message || "카드 생성에 실패했습니다." },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const userId = request.cookies.get("userId")?.value;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { id, title, description, status, position, cover_image, labels, checklist, board_id } = body;

    if (!id) {
      return NextResponse.json(
        { error: "카드 ID가 필요합니다." },
        { status: 400 }
      );
    }

    const client = supabaseAdmin || supabase;
    if (!client) {
      return NextResponse.json({ error: "Database client not available" }, { status: 500 });
    }

    // 카드 접근 권한 확인 (보드를 통해)
    const { data: card, error: cardError } = await client
      .from("todo_cards")
      .select("board_id, todo_boards!inner(id, user_id)")
      .eq("id", id)
      .single();

    if (cardError || !card) {
      return NextResponse.json(
        { error: "카드를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    const board = card.todo_boards as any;
    const boardId = board.id;
    
    // 소유자인지 확인
    const isOwner = board.user_id === userId;
    
    // 멤버인지 확인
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

    const updateData: any = {
      updated_at: new Date().toISOString(),
    };

    if (title !== undefined) updateData.title = title.trim();
    if (description !== undefined) updateData.description = description || null;
    if (status !== undefined) updateData.status = status;
    if (position !== undefined) updateData.position = position;
    if (cover_image !== undefined) updateData.cover_image = cover_image;
    if (labels !== undefined) updateData.labels = labels;
    if (checklist !== undefined) updateData.checklist = checklist;
    
    // board_id 변경 시 권한 확인
    if (board_id !== undefined && board_id !== card.board_id) {
      // 타겟 보드 접근 권한 확인
      const { data: targetBoard, error: targetBoardError } = await client
        .from("todo_boards")
        .select("id, user_id")
        .eq("id", board_id)
        .single();

      if (targetBoardError || !targetBoard) {
        return NextResponse.json(
          { error: "이동할 보드를 찾을 수 없습니다." },
          { status: 404 }
        );
      }

      // 타겟 보드 접근 권한 확인
      const isTargetOwner = targetBoard.user_id === userId;
      const { data: targetMemberCheck } = await client
        .from("todo_board_members")
        .select("id")
        .eq("board_id", board_id)
        .eq("user_id", userId)
        .single();

      if (!isTargetOwner && !targetMemberCheck) {
        return NextResponse.json(
          { error: "이동할 보드에 대한 권한이 없습니다." },
          { status: 403 }
        );
      }

      updateData.board_id = board_id;
    }

    const { data, error } = await client
      .from("todo_cards")
      .update(updateData)
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ card: data });
  } catch (error: any) {
    console.error("카드 업데이트 오류:", error);
    return NextResponse.json(
      { error: error.message || "카드 업데이트에 실패했습니다." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const userId = request.cookies.get("userId")?.value;
    const id = request.nextUrl.searchParams.get("id");

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!id) {
      return NextResponse.json(
        { error: "카드 ID가 필요합니다." },
        { status: 400 }
      );
    }

    const client = supabaseAdmin || supabase;
    if (!client) {
      return NextResponse.json({ error: "Database client not available" }, { status: 500 });
    }

    // 카드 접근 권한 확인
    const { data: card, error: cardError } = await client
      .from("todo_cards")
      .select("board_id, todo_boards!inner(id, user_id)")
      .eq("id", id)
      .single();

    if (cardError || !card) {
      return NextResponse.json(
        { error: "카드를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    const board = card.todo_boards as any;
    const boardId = board.id;
    
    // 소유자인지 확인
    const isOwner = board.user_id === userId;
    
    // 멤버인지 확인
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

    const { error } = await client.from("todo_cards").delete().eq("id", id);

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("카드 삭제 오류:", error);
    return NextResponse.json(
      { error: error.message || "카드 삭제에 실패했습니다." },
      { status: 500 }
    );
  }
}


