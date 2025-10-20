import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';

export async function GET() {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }
    
    const { data: contracts, error } = await supabaseAdmin
      .from('contracts')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('계약서 조회 오류:', error);
      return NextResponse.json({ error: '계약서를 불러오는 중 오류가 발생했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ contracts: contracts || [] });
  } catch (error) {
    logger.error('계약서 조회 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }
    
    const body = await request.json();
    const { template_id, template_name, title, form_data, rendered_content, created_by } = body;

    // template_name 또는 title 중 하나는 있어야 함
    const contractTitle = title || template_name;
    
    if (!template_id || !contractTitle || !form_data || !rendered_content) {
      return NextResponse.json({ 
        error: '필수 필드가 누락되었습니다.',
        details: {
          template_id: !!template_id,
          title: !!contractTitle,
          form_data: !!form_data,
          rendered_content: !!rendered_content
        }
      }, { status: 400 });
    }
    
    // 계약서 번호 생성 (YYYYMMDD-XXXX 형식)
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
    const randomNum = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    const contractNumber = `${dateStr}-${randomNum}`;

    // contracts 테이블에 맞는 필드만 사용
    const insertData = {
      template_id,
      title: contractTitle,
      contract_number: contractNumber,
      contract_type: 'general', // 기본 계약서 타입
      amount: 0, // 기본 금액
      form_data,
      rendered_content,
      status: 'draft',
      created_at: new Date().toISOString()
    };

    const { data: contract, error } = await supabaseAdmin
      .from('contracts')
      .insert(insertData)
      .select()
      .single();

    if (error) {
      logger.error('계약서 생성 오류:', error);
      return NextResponse.json({ error: '계약서 생성에 실패했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ contract });
  } catch (error) {
    logger.error('계약서 생성 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
