import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin, supabase } from "@/lib/supabase";

// 모든 보드 목록 조회 (개인 보드 + 멤버로 참여한 팀 보드)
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

    // 1. 사용자가 소유한 보드들
    const { data: ownedBoards, error: ownedError } = await client
      .from("todo_boards")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (ownedError) throw ownedError;

    // 2. 사용자가 멤버로 참여한 보드들
    const { data: memberBoards, error: memberError } = await client
      .from("todo_board_members")
      .select(`
        board_id,
        role,
        todo_boards (*)
      `)
      .eq("user_id", userId)
      .neq("role", "owner"); // 소유자는 이미 위에서 가져왔으므로 제외

    if (memberError) throw memberError;

    // 3. 데이터 정리
    const boards = [
      ...(ownedBoards || []).map((board: any) => ({
        ...board,
        role: "owner",
      })),
      ...(memberBoards || [])
        .map((mb: any) => ({
          ...mb.todo_boards,
          role: mb.role,
        }))
        .filter((board: any) => board && board.id), // null 체크
    ];

    // 4. 타입별로 분류
    const personalBoards = boards.filter((b: any) => b.type === "personal");
    const teamBoards = boards.filter((b: any) => b.type === "team");

    return NextResponse.json({
      boards,
      personalBoards,
      teamBoards,
    });
  } catch (error: any) {
    console.error("보드 목록 조회 오류:", error);
    return NextResponse.json(
      { error: error.message || "보드 목록 조회에 실패했습니다." },
      { status: 500 }
    );
  }
}


