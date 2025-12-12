import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { isManagementSupport, isAdmin } from '@/lib/contractPermissions';

/**
 * GET /api/contracts/admin
 * 모든 계약서 조회 (경영지원본부만)
 * 권한: 경영지원본부만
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

    // 권한 체크: 경영지원본부 또는 어드민
    if (!isManagementSupport(user) && !isAdmin(user)) {
      return NextResponse.json(
        { error: '권한이 없습니다. 경영지원본부/어드민만 접근 가능합니다.' },
        { status: 403 }
      );
    }

    // URL 파라미터에서 필터 정보 추출
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const assignedTo = searchParams.get('assigned_to');
    const page = parseInt(searchParams.get('page') || '1');
    const pageSize = parseInt(searchParams.get('pageSize') || '20');
    const offset = (page - 1) * pageSize;

    // 모든 계약서 조회 (할당 정보 포함)
    let query = supabaseAdmin
      .from('contract_assignments')
      .select(`
        *,
        contract:contracts (
          id,
          title,
          template_id,
          form_data,
          rendered_content,
          status,
          submitted_at,
          created_at,
          updated_at,
          template:contract_templates (
            id,
            name,
            description
          )
        ),
        assigned_user:users!contract_assignments_assigned_to_fkey (
          id,
          name,
          email,
          branch
        ),
        assigner:users!contract_assignments_assigned_by_fkey (
          id,
          name,
          email
        )
      `, { count: 'exact' })
      .order('assigned_at', { ascending: false })
      .range(offset, offset + pageSize - 1);

    // 상태 필터 적용
    if (status) {
      query = query.eq('status', status);
    }

    // 할당된 사용자 필터 적용
    if (assignedTo) {
      query = query.eq('assigned_to', assignedTo);
    }

    const { data: assignments, error: assignmentsError, count } = await query;

    if (assignmentsError) {
      logger.error('계약서 조회 오류:', assignmentsError);
      return NextResponse.json(
        { error: '계약서 조회 중 오류가 발생했습니다.' },
        { status: 500 }
      );
    }

    // 계약서 정보 정리
    const contracts = (assignments || []).map((assignment: any) => ({
      ...assignment.contract,
      assignment_id: assignment.id,
      assignment_status: assignment.status,
      assigned_at: assignment.assigned_at,
      completed_at: assignment.completed_at,
      assigned_user: assignment.assigned_user,
      assigner: assignment.assigner,
    }));

    return NextResponse.json({
      success: true,
      contracts,
      count: count || 0,
      page,
      pageSize,
      totalPages: Math.ceil((count || 0) / pageSize),
    });

  } catch (error) {
    logger.error('계약서 조회 오류:', error);
    return NextResponse.json(
      { error: '계약서 조회 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}


