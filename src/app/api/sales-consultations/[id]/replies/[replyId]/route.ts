import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';

// PUT: 답변 수정
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; replyId: string }> }
) {
  try {
    console.log('답변 수정 API 시작');
    
    if (!supabaseAdmin) {
      console.error('Supabase admin client not available');
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    const { id, replyId } = await params;
    const body = await request.json();
    const { content } = body;

    console.log('답변 수정 요청:', { id, replyId, content });

    // 답변 수정
    const { data: reply, error } = await supabaseAdmin
      .from('sales_consultation_replies')
      .update({
        content: content.trim(),
        updated_at: new Date().toISOString()
      })
      .eq('id', replyId)
      .eq('consultation_id', id)
      .select(`
        *,
        author:users(
          id, name, email, branch, team,
          user_profiles!user_profiles_user_id_fkey(avatar)
        )
      `)
      .single();

    if (error) {
      console.error('답변 수정 오류:', error);
      return NextResponse.json({ 
        error: '답변 수정에 실패했습니다.',
        details: error.message
      }, { status: 500 });
    }

    console.log('답변 수정 성공:', reply);
    return NextResponse.json({ reply });
  } catch (error) {
    console.error('답변 수정 API 오류:', error);
    return NextResponse.json({ 
      error: '답변 수정 중 오류가 발생했습니다.',
      details: error instanceof Error ? error.message : '알 수 없는 오류'
    }, { status: 500 });
  }
}

// DELETE: 답변 삭제
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; replyId: string }> }
) {
  try {
    console.log('답변 삭제 API 시작');
    
    if (!supabaseAdmin) {
      console.error('Supabase admin client not available');
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    const { id, replyId } = await params;

    console.log('답변 삭제 요청:', { id, replyId });

    // 답변 삭제
    const { error } = await supabaseAdmin
      .from('sales_consultation_replies')
      .delete()
      .eq('id', replyId)
      .eq('consultation_id', id);

    if (error) {
      console.error('답변 삭제 오류:', error);
      return NextResponse.json({ 
        error: '답변 삭제에 실패했습니다.',
        details: error.message
      }, { status: 500 });
    }

    console.log('답변 삭제 성공');
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('답변 삭제 API 오류:', error);
    return NextResponse.json({ 
      error: '답변 삭제 중 오류가 발생했습니다.',
      details: error instanceof Error ? error.message : '알 수 없는 오류'
    }, { status: 500 });
  }
}
