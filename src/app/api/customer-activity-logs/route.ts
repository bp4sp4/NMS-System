import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin, supabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';

// POST: 고객 활동 로그 기록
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
      action, 
      actor_id, 
      actor_name, 
      actor_branch, 
      actor_team, 
      customer_data, 
      changed_fields 
    } = body;

    // 필수 필드 검증 (DELETE 액션의 경우 customer_id는 선택적)
    if (!action || !actor_id || !actor_name) {
      return NextResponse.json({ 
        error: '필수 필드가 누락되었습니다.' 
      }, { status: 400 });
    }

    // CREATE, UPDATE의 경우 customer_id 필수
    if (action !== 'DELETE' && !customer_id) {
      return NextResponse.json({ 
        error: 'customer_id가 필요합니다.' 
      }, { status: 400 });
    }

    // 액션 타입 검증
    if (!['CREATE', 'UPDATE', 'DELETE'].includes(action)) {
      return NextResponse.json({ 
        error: '유효하지 않은 액션 타입입니다.' 
      }, { status: 400 });
    }

    const logData = {
      customer_id: customer_id || null, // DELETE의 경우 null 허용
      action,
      actor_id,
      actor_name,
      actor_branch: actor_branch || null,
      actor_team: actor_team || null,
      customer_data: customer_data || null,
      changed_fields: changed_fields || null,
    };

    logger.log('로그 기록 시도:', {
      action,
      customer_id: customer_id || 'null',
      actor_name,
    });

    const { error } = await client
      .from('customers_activity_logs')
      .insert(logData);

    if (error) {
      logger.error('고객 활동 로그 기록 오류:', {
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

    logger.log('로그 기록 성공:', { action, customer_id: customer_id || 'null' });

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('고객 활동 로그 기록 중 예외 발생:', error);
    return NextResponse.json({ 
      error: '서버 오류가 발생했습니다.' 
    }, { status: 500 });
  }
}

// GET: 고객 활동 로그 조회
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
      .from('customers_activity_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (customerId) {
      query = query.eq('customer_id', customerId);
    }

    const { data, error } = await query;

    if (error) {
      logger.error('고객 활동 로그 조회 오류:', error);
      return NextResponse.json({ 
        error: '로그 조회에 실패했습니다.',
        details: error.message 
      }, { status: 500 });
    }

    return NextResponse.json({ logs: data || [] });
  } catch (error) {
    logger.error('고객 활동 로그 조회 중 예외 발생:', error);
    return NextResponse.json({ 
      error: '서버 오류가 발생했습니다.' 
    }, { status: 500 });
  }
}
