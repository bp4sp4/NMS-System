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

    const { data, error } = await client
      .from("todo_boards")
      .select("*")
      .eq("user_id", userId)
      .single();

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
    const { name, background_type, background_value } = body;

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

    const { data, error } = await client
      .from("todo_boards")
      .insert({
        user_id: userId,
        name,
        background_type,
        background_value,
      })
      .select()
      .single();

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
    const { id, name, background_type, background_value, custom_columns } = body;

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

    // 사용자 소유 확인
    const { data: existingBoard, error: checkError } = await client
      .from("todo_boards")
      .select("user_id")
      .eq("id", id)
      .single();

    if (checkError || existingBoard?.user_id !== userId) {
      return NextResponse.json(
        { error: "권한이 없습니다." },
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


