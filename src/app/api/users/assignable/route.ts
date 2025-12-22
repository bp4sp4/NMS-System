import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { canAssignContract } from '@/lib/contractPermissions';

/**
 * GET /api/users/assignable
 * 계약서 할당 가능한 사용자 목록 조회
 * 권한: 어드민만
 */
export async function GET(request: NextRequest) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: 'Supabase admin client not available' },
        { status: 500 }
      );
    }

    // 사용자 인증 확인
    const authorization = request.headers.get('authorization');
    let user: any = null;

    if (authorization && authorization.startsWith('Bearer ')) {
      const token = authorization.split(' ')[1];
      const { data: { user: tokenUser }, error: authError } = 
        await supabaseAdmin.auth.getUser(token);
      
      if (!authError && tokenUser) {
        user = tokenUser;
      }
    }

    // 쿠키에서 사용자 정보 확인
    if (!user) {
      const cookies = request.headers.get('cookie');
      if (cookies) {
        const cookieArray = cookies.split(';');
        for (const cookie of cookieArray) {
          const [name, value] = cookie.trim().split('=');
          if (name === 'userId') {
            const userId = decodeURIComponent(value);
            const { data: userData } = await supabaseAdmin
              .from('users')
              .select('*')
              .eq('id', userId)
              .single();
            if (userData) {
              user = userData;
            }
          }
        }
      }
    }

    if (!user) {
      return NextResponse.json(
        { error: '인증이 필요합니다.' },
        { status: 401 }
      );
    }

    // 권한 체크
    if (!canAssignContract(user)) {
      return NextResponse.json(
        { error: '사용자 목록 조회 권한이 없습니다.' },
        { status: 403 }
      );
    }

    // URL 파라미터에서 검색 정보 추출
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search');
    const branch = searchParams.get('branch');

    // 사용자 목록 조회
    let query = supabaseAdmin
      .from('users')
      .select('id, name, email, branch, is_admin, is_super_admin, created_at')
      .order('name', { ascending: true });

    // 검색 필터 적용
    if (search) {
      query = query.or(`name.ilike.%${search}%,email.ilike.%${search}%`);
    }

    // 지점 필터 적용
    if (branch) {
      query = query.eq('branch', branch);
    }

    const { data: users, error: usersError } = await query;

    if (usersError) {
      logger.error('사용자 조회 오류:', usersError);
      return NextResponse.json(
        { error: '사용자 조회 중 오류가 발생했습니다.' },
        { status: 500 }
      );
    }

    // 본인 제외 (선택사항)
    const filteredUsers = (users || []).filter((u: any) => u.id !== user.id);

    return NextResponse.json({
      success: true,
      users: filteredUsers,
      count: filteredUsers.length,
    });

  } catch (error) {
    logger.error('사용자 조회 오류:', error);
    return NextResponse.json(
      { error: '사용자 조회 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}





























