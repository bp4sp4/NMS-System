import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin, supabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';

// POST: 고객 활동 로그 기록
export async function POST(request: NextRequest) {
  try {
    // supabaseAdmin 우선 사용
    const client = supabaseAdmin || supabase;
    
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

    // 필수 필드 검증
    if (!customer_id || !action || !actor_id || !actor_name) {
      return NextResponse.json({ 
        error: '필수 필드가 누락되었습니다.' 
      }, { status: 400 });
    }

    // 액션 타입 검증
    if (!['CREATE', 'UPDATE', 'DELETE'].includes(action)) {
      return NextResponse.json({ 
        error: '유효하지 않은 액션 타입입니다.' 
      }, { status: 400 });
    }

    const logData = {
      customer_id,
      action,
      actor_id,
      actor_name,
      actor_branch: actor_branch || null,
      actor_team: actor_team || null,
      customer_data: customer_data || null,
      changed_fields: changed_fields || null,
    };

    const { error } = await client
      .from('customers_activity_logs')
      .insert(logData);

    if (error) {
      logger.error('고객 활동 로그 기록 오류:', error);
      return NextResponse.json({ 
        error: '로그 기록에 실패했습니다.',
        details: error.message 
      }, { status: 500 });
    }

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
