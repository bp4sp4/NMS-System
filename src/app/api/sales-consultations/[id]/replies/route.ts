import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';

// GET: 상담게시판 답글 목록 조회
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    const { id } = await params;

    const { data: replies, error } = await supabaseAdmin
      .from('sales_consultation_replies')
      .select(`
        *,
        author:users(
          id, name, email, branch, team,
          user_profiles!user_profiles_user_id_fkey(avatar)
        )
      `)
      .eq('consultation_id', id)
      .order('created_at', { ascending: true });

    if (error) {
      logger.error('답글 조회 오류:', error);
      return NextResponse.json({ error: '답글을 불러오는 중 오류가 발생했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ replies: replies || [] });
  } catch (error) {
    logger.error('답글 조회 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

// POST: 상담게시판 답글 작성
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    // 쿠키에서 사용자 정보 확인
    const cookies = request.headers.get('cookie');
    let userId: string | null = null;
    
    if (cookies) {
      const cookieArray = cookies.split(';');
      for (const cookie of cookieArray) {
        const [name, value] = cookie.trim().split('=');
        if (name === 'userId') {
          userId = decodeURIComponent(value);
        }
      }
    }
    
    if (!userId) {
      return NextResponse.json({ error: '사용자 정보가 없습니다.' }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const { content, is_internal } = body;

    if (!content) {
      return NextResponse.json({ error: '답글 내용은 필수입니다.' }, { status: 400 });
    }

    // 상담게시판 존재 확인
    const { data: consultation, error: consultationError } = await supabaseAdmin
      .from('sales_consultations')
      .select('id, author_id, assigned_to, status')
      .eq('id', id)
      .single();

    if (consultationError || !consultation) {
      return NextResponse.json({ error: '상담게시판을 찾을 수 없습니다.' }, { status: 404 });
    }

    const replyData = {
      consultation_id: id,
      author_id: userId,
      content,
      is_internal: is_internal || false
    };

    const { data: reply, error } = await supabaseAdmin
      .from('sales_consultation_replies')
      .insert(replyData)
      .select(`
        *,
        author:users(
          id, name, email, branch, team,
          user_profiles!user_profiles_user_id_fkey(avatar)
        )
      `)
      .single();

    if (error) {
      logger.error('답글 작성 오류:', error);
      return NextResponse.json({ error: '답글 작성에 실패했습니다.' }, { status: 500 });
    }

    // 상담게시판 상태 업데이트 (답글이 작성되면 in_progress로 변경)
    if (consultation.status === 'pending') {
      await supabaseAdmin
        .from('sales_consultations')
        .update({ 
          status: 'in_progress',
          updated_at: new Date().toISOString()
        })
        .eq('id', id);
    }

    return NextResponse.json({ reply });
  } catch (error) {
    logger.error('답글 작성 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
