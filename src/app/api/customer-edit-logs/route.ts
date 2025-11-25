import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin, supabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';

// POST: 고객 수정 로그 기록
export async function POST(request: NextRequest) {
  try {
    // 서버 측에서는 supabaseAdmin 우선 사용
    let client = supabaseAdmin;
    
    // supabaseAdmin이 없으면 일반 supabase 사용 (개발 환경 대비)
    if (!client) {
      logger.log('supabaseAdmin이 없어 일반 supabase 클라이언트 사용');
      client = supabase;
    }
    
    if (!client) {
      logger.error('Supabase client not available');
      return NextResponse.json({ error: 'Supabase client not available' }, { status: 500 });
    }

    const body = await request.json();
    const { 
      customer_id, 
      edited_by, 
      edited_by_name, 
      edited_by_branch, 
      edited_by_team, 
      edited_fields, 
      previous_value, 
      new_value 
    } = body;

    // 필수 필드 검증
    if (!customer_id || !edited_by || !edited_by_name) {
      return NextResponse.json({ 
        error: '필수 필드가 누락되었습니다.' 
      }, { status: 400 });
    }

    const logData = {
      customer_id,
      edited_by,
      edited_by_name,
      edited_by_branch: edited_by_branch || null,
      edited_by_team: edited_by_team || null,
      edited_fields: edited_fields || null,
      previous_value: previous_value || null,
      new_value: new_value || null,
    };

    logger.log('고객 수정 로그 기록 시도:', {
      customer_id,
      edited_by_name,
      edited_fields_count: edited_fields ? Object.keys(edited_fields).length : 0,
    });

    const { error } = await client
      .from('customer_edit_logs')
      .insert(logData);

    if (error) {
      logger.error('고객 수정 로그 기록 오류:', {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
      return NextResponse.json({ 
        error: '로그 기록에 실패했습니다.',
        details: error.message,
        code: error.code,
      }, { status: 500 });
    }

    logger.log('고객 수정 로그 기록 성공:', { customer_id, edited_by_name });

    // 주의: Electron 앱은 주기적으로 /api/notifications를 폴링하여 알림을 받습니다
    // 웹에서 직접 Electron 앱으로 보내는 것이 아니라, Electron 앱이 새 요청을 감지합니다

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('고객 수정 로그 기록 중 예외 발생:', error);
    return NextResponse.json({ 
      error: '서버 오류가 발생했습니다.' 
    }, { status: 500 });
  }
}

// GET: 고객 수정 로그 조회
export async function GET(request: NextRequest) {
  try {
    const client = supabaseAdmin || supabase;
    
    if (!client) {
      logger.error('Supabase client not available');
      return NextResponse.json({ error: 'Supabase client not available' }, { status: 500 });
    }

    const url = new URL(request.url);
    const customerId = url.searchParams.get('customer_id');
    const limit = parseInt(url.searchParams.get('limit') || '100');

    let query = client
      .from('customer_edit_logs')
      .select('*')
      .order('edited_at', { ascending: false })
      .limit(limit);

    if (customerId) {
      query = query.eq('customer_id', customerId);
    }

    const { data, error } = await query;

    if (error) {
      logger.error('고객 수정 로그 조회 오류:', error);
      return NextResponse.json({ 
        error: '로그 조회에 실패했습니다.',
        details: error.message 
      }, { status: 500 });
    }

    return NextResponse.json({ logs: data || [] });
  } catch (error) {
    logger.error('고객 수정 로그 조회 중 예외 발생:', error);
    return NextResponse.json({ 
      error: '서버 오류가 발생했습니다.' 
    }, { status: 500 });
  }
}

