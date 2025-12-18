import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin, supabase } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  try {
    const userId = request.cookies.get("userId")?.value;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const client = supabaseAdmin || supabase;
    if (!client) {
      return NextResponse.json({ error: "Database client not available" }, { status: 500 });
    }

    // 특정 보드 ID가 쿼리 파라미터로 전달된 경우
    const boardId = request.nextUrl.searchParams.get("id");
    
    if (boardId) {
      // 특정 보드 조회 (소유자 또는 멤버)
      const { data: board, error: boardError } = await client
        .from("todo_boards")
        .select("*")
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
        .select("role")
        .eq("board_id", boardId)
        .eq("user_id", userId)
        .single();

      if (!isOwner && !memberCheck) {
        return NextResponse.json(
          { error: "권한이 없습니다." },
          { status: 403 }
        );
      }

      // role 속성 추가
      const boardWithRole = {
        ...board,
        role: isOwner ? "owner" : (memberCheck?.role || "member"),
      };

      return NextResponse.json({ board: boardWithRole });
    }

    // 보드 ID가 없으면 첫 번째 보드 조회 (하위 호환성)
    const { data, error } = await client
      .from("todo_boards")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error && error.code !== "PGRST116") {
      throw error;
    }

    return NextResponse.json({ board: data || null });
  } catch (error: any) {
    console.error("보드 조회 오류:", error);
    return NextResponse.json(
      { error: error.message || "보드 조회에 실패했습니다." },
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
    const { name, background_type, background_value, type } = body;

    if (!name) {
      return NextResponse.json(
        { error: "보드 이름이 필요합니다." },
        { status: 400 }
      );
    }

    const client = supabaseAdmin || supabase;
    if (!client) {
      return NextResponse.json({ error: "Database client not available" }, { status: 500 });
    }

    // 개인 보드는 하나만 허용, 팀 보드는 3개로 제한
    const boardType = type || "personal";
    if (boardType === "personal") {
      const { data: existingPersonalBoard } = await client
        .from("todo_boards")
        .select("id")
        .eq("user_id", userId)
        .eq("type", "personal")
        .single();
      
      if (existingPersonalBoard) {
        return NextResponse.json(
          { error: "개인 보드는 하나만 가질 수 있습니다. 기존 개인 보드를 삭제하거나 팀 보드를 생성해주세요." },
          { status: 400 }
        );
      }
    } else if (boardType === "team") {
      const { data: existingTeamBoards } = await client
        .from("todo_boards")
        .select("id")
        .eq("user_id", userId)
        .eq("type", "team");
      
      if (existingTeamBoards && existingTeamBoards.length >= 3) {
        return NextResponse.json(
          { error: "팀 보드는 최대 3개까지 생성할 수 있습니다. 기존 팀 보드를 삭제한 후 다시 시도해주세요." },
          { status: 400 }
        );
      }
    }

    const { data, error } = await client
      .from("todo_boards")
      .insert({
        user_id: userId,
        name,
        background_type,
        background_value,
        type: boardType,
      })
      .select()
      .single();

    // 팀 보드인 경우 소유자를 멤버로 추가
    if (data && (type === "team" || data.type === "team")) {
      try {
        const { error: memberError } = await client
          .from("todo_board_members")
          .insert({
            board_id: data.id,
            user_id: userId,
            role: "owner",
          });
        
        if (memberError) {
          console.error("멤버 추가 오류 (무시 가능):", memberError);
        }
      } catch (err) {
        console.error("멤버 추가 오류 (무시 가능):", err);
      }
    }

    if (error) throw error;

    return NextResponse.json({ board: data });
  } catch (error: any) {
    console.error("보드 생성 오류:", error);
    return NextResponse.json(
      { error: error.message || "보드 생성에 실패했습니다." },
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
    const { id, name, background_type, background_value, custom_columns, type } = body;

    if (!id) {
      return NextResponse.json(
        { error: "보드 ID가 필요합니다." },
        { status: 400 }
      );
    }

    const client = supabaseAdmin || supabase;
    if (!client) {
      return NextResponse.json({ error: "Database client not available" }, { status: 500 });
    }

    // 보드 접근 권한 확인 (소유자만 수정 가능)
    const { data: existingBoard, error: checkError } = await client
      .from("todo_boards")
      .select("user_id")
      .eq("id", id)
      .single();

    if (checkError || !existingBoard) {
      return NextResponse.json(
        { error: "보드를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    // 소유자만 수정 가능
    if (existingBoard.user_id !== userId) {
      return NextResponse.json(
        { error: "보드 소유자만 수정할 수 있습니다." },
        { status: 403 }
      );
    }

    const updateData: any = {
      updated_at: new Date().toISOString(),
    };

    if (name !== undefined) updateData.name = name;
    if (background_type !== undefined) updateData.background_type = background_type;
    if (background_value !== undefined) updateData.background_value = background_value;
    if (custom_columns !== undefined) updateData.custom_columns = custom_columns;
    if (type !== undefined) updateData.type = type;
    
    // 타입이 team으로 변경되는 경우, 소유자를 멤버로 추가 (없는 경우만)
    if (type === 'team' && existingBoard.user_id === userId) {
      const { data: existingMember } = await client
        .from("todo_board_members")
        .select("id")
        .eq("board_id", id)
        .eq("user_id", userId)
        .single();
      
      if (!existingMember) {
        try {
          const { error: memberError } = await client
            .from("todo_board_members")
            .insert({
              board_id: id,
              user_id: userId,
              role: "owner",
            });
          
          if (memberError) {
            console.error("멤버 추가 오류 (무시 가능):", memberError);
          }
        } catch (err) {
          console.error("멤버 추가 오류 (무시 가능):", err);
        }
      }
    }

    const { data, error } = await client
      .from("todo_boards")
      .update(updateData)
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ board: data });
  } catch (error: any) {
    console.error("보드 업데이트 오류:", error);
    return NextResponse.json(
      { error: error.message || "보드 업데이트에 실패했습니다." },
      { status: 500 }
    );
  }
}

// 보드 삭제
export async function DELETE(request: NextRequest) {
  try {
    const userId = request.cookies.get("userId")?.value;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const boardId = request.nextUrl.searchParams.get("id");

    if (!boardId) {
      return NextResponse.json(
        { error: "보드 ID가 필요합니다." },
        { status: 400 }
      );
    }

    const client = supabaseAdmin || supabase;
    if (!client) {
      return NextResponse.json({ error: "Database client not available" }, { status: 500 });
    }

    // 보드 접근 권한 확인 (소유자만 삭제 가능)
    const { data: existingBoard, error: checkError } = await client
      .from("todo_boards")
      .select("id, user_id, type")
      .eq("id", boardId)
      .single();

    if (checkError || !existingBoard) {
      return NextResponse.json(
        { error: "보드를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    // 소유자만 삭제 가능
    if (existingBoard.user_id !== userId) {
      return NextResponse.json(
        { error: "보드 소유자만 삭제할 수 있습니다." },
        { status: 403 }
      );
    }

    // 보드 삭제 (CASCADE로 카드와 멤버도 자동 삭제됨)
    const { error: deleteError } = await client
      .from("todo_boards")
      .delete()
      .eq("id", boardId);

    if (deleteError) throw deleteError;

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("보드 삭제 오류:", error);
    return NextResponse.json(
      { error: error.message || "보드 삭제에 실패했습니다." },
      { status: 500 }
    );
  }
}


