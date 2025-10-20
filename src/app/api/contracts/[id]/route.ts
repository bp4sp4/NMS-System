import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';

// GET: 특정 계약서 조회
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    const { id } = await params;
    const { data: contract, error } = await supabaseAdmin
      .from('contracts')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      logger.error('계약서 조회 오류:', error);
      return NextResponse.json({ error: '계약서를 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ contract });
  } catch (error) {
    logger.error('계약서 조회 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

// PUT: 계약서 수정
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    const { id } = await params;
    const body = await request.json();
    const { title, form_data, rendered_content } = body;

    if (!title || !form_data || !rendered_content) {
      return NextResponse.json({ 
        error: '필수 필드가 누락되었습니다.',
        details: {
          title: !!title,
          form_data: !!form_data,
          rendered_content: !!rendered_content
        }
      }, { status: 400 });
    }

    const updateData = {
      title,
      form_data,
      rendered_content,
      updated_at: new Date().toISOString()
    };

    const { data: contract, error } = await supabaseAdmin
      .from('contracts')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      logger.error('계약서 수정 오류:', error);
      return NextResponse.json({ error: '계약서 수정에 실패했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ contract });
  } catch (error) {
    logger.error('계약서 수정 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

// DELETE: 계약서 삭제
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    const { id } = await params;
    const { error } = await supabaseAdmin
      .from('contracts')
      .delete()
      .eq('id', id);

    if (error) {
      logger.error('계약서 삭제 오류:', error);
      return NextResponse.json({ error: '계약서 삭제에 실패했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ message: '계약서가 삭제되었습니다.' });
  } catch (error) {
    logger.error('계약서 삭제 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}