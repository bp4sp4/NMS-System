import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin, supabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';

// GET: 사용자 목록 조회
export async function GET(request: NextRequest) {
  try {
    // supabaseAdmin이 없으면 일반 supabase 클라이언트 사용
    const client = supabaseAdmin || supabase;
    
    if (!client) {
      logger.error('Supabase client not available');
      return NextResponse.json({ error: 'Supabase client not available' }, { status: 500 });
    }
    
    logger.log('Supabase client available:', !!client);

    // 쿠키에서 사용자 정보 확인
    const cookies = request.headers.get('cookie');
    let userId: string | null = null;
    let userBranch: string | null = null;
    
    if (cookies) {
      try {
        const cookieArray = cookies.split(';');
        for (const cookie of cookieArray) {
          const trimmedCookie = cookie.trim();
          if (trimmedCookie.includes('=')) {
            const [name, value] = trimmedCookie.split('=');
            if (name === 'userId' && value) {
              userId = decodeURIComponent(value);
            } else if (name === 'userBranch' && value) {
              userBranch = decodeURIComponent(value);
            }
          }
        }
      } catch (cookieError) {
        logger.error('쿠키 파싱 오류:', cookieError);
      }
    }
    
    logger.log('사용자 목록 조회 - 사용자 정보:', { userId, userBranch });
    logger.log('쿠키 전체:', cookies);
    
    if (!userId) {
      logger.warn('사용자 ID가 없음:', { userId, userBranch });
      return NextResponse.json({ error: '사용자 정보가 없습니다.' }, { status: 401 });
    }

    // URL 파라미터에서 필터링 옵션 확인
    const url = new URL(request.url);
    const branch = url.searchParams.get('branch');
    const team = url.searchParams.get('team');
    const search = url.searchParams.get('search');

    let query = client
      .from('users')
      .select('id, name, email, branch, team, position_id, is_admin, is_super_admin, created_at')
      .order('name', { ascending: true });

    logger.log('사용자 목록 쿼리 실행 전:', { branch, team, search });

    // 필터링 적용
    if (branch) {
      query = query.eq('branch', branch);
    }
    if (team) {
      query = query.eq('team', team);
    }
    if (search) {
      query = query.or(`name.ilike.%${search}%,email.ilike.%${search}%`);
    }

    const { data: users, error } = await query;
    
    logger.log('사용자 목록 쿼리 결과:', { usersCount: users?.length || 0, error });
    
    if (error) {
      logger.error('사용자 목록 조회 오류:', error);
      logger.error('오류 세부사항:', {
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint
      });
      return NextResponse.json({ 
        error: '사용자 목록을 불러오는 중 오류가 발생했습니다.',
        details: error.message,
        code: error.code,
        hint: error.hint,
        type: 'database_error'
      }, { status: 500 });
    }

    logger.log('사용자 목록 성공:', { users: users?.slice(0, 3) }); // 처음 3명만 로그

    return NextResponse.json({ users: users || [] });
  } catch (error) {
    logger.error('사용자 목록 조회 오류:', error);
    return NextResponse.json({ 
      error: '서버 오류가 발생했습니다.',
      details: error instanceof Error ? error.message : '알 수 없는 오류',
      stack: error instanceof Error ? error.stack : undefined,
      type: 'server_error'
    }, { status: 500 });
  }
}
