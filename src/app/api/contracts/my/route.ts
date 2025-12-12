import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { isAdmin } from '@/lib/contractPermissions';

/**
 * GET /api/contracts/my
 * 내 계약서 목록 조회 (본인이 작성한 모든 계약서)
 * 권한: 모든 사용자 (본인 계약서만)
 */
export async function GET(request: NextRequest) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: 'Supabase admin client not available' },
        { status: 500 }
      );
    }

    // 사용자 인증 확인 - 간단하게 처리
    const authorization = request.headers.get('authorization');
    const cookies = request.headers.get('cookie') || '';
    let user: any = null;

    // 1) Bearer 토큰 확인 (가장 확실한 방법)
    if (authorization && authorization.startsWith('Bearer ')) {
      const token = authorization.split(' ')[1];
      const { data: { user: tokenUser }, error: authError } =
        await supabaseAdmin.auth.getUser(token);
      if (!authError && tokenUser) {
        user = tokenUser;
        logger.log('✅ Bearer 토큰에서 사용자 확인:', { userId: user.id, email: user.email });
      }
    }

    // 2) Supabase auth 쿠키 확인 (현재 프로젝트 우선)
    if (!user && cookies) {
      const cookieArray = cookies.split(';');
      // 현재 프로젝트의 쿠키 먼저 확인
      const currentProjectCookie = cookieArray.find(c => 
        c.trim().startsWith('sb-fajlqvzdsvxouszknkxv-auth-token=')
      );
      
      if (currentProjectCookie) {
        try {
          const value = currentProjectCookie.split('=').slice(1).join('=');
          const decodedValue = decodeURIComponent(value);
          if (decodedValue.startsWith('base64-')) {
            const base64Data = decodedValue.replace(/^base64-/, '');
            const jsonData = JSON.parse(Buffer.from(base64Data, 'base64').toString('utf-8'));
            const accessToken = jsonData.access_token;
            if (accessToken) {
              const { data: { user: tokenUser }, error: authError } =
                await supabaseAdmin.auth.getUser(accessToken);
              if (!authError && tokenUser) {
                user = tokenUser;
                logger.log('✅ Supabase auth 쿠키에서 사용자 확인:', { userId: user.id, email: user.email });
              }
            }
          }
        } catch (error) {
          logger.log('Supabase auth 쿠키 파싱 실패:', error);
        }
      }
      
      // 다른 프로젝트 쿠키도 확인
      if (!user) {
        for (const cookie of cookieArray) {
          const trimmed = cookie.trim();
          if (trimmed.startsWith('sb-') && trimmed.includes('-auth-token=') && 
              !trimmed.startsWith('sb-fajlqvzdsvxouszknkxv-auth-token=')) {
            try {
              const [name, ...valueParts] = trimmed.split('=');
              const value = valueParts.join('=');
              const decodedValue = decodeURIComponent(value);
              if (decodedValue.startsWith('base64-')) {
                const base64Data = decodedValue.replace(/^base64-/, '');
                const jsonData = JSON.parse(Buffer.from(base64Data, 'base64').toString('utf-8'));
                const accessToken = jsonData.access_token;
                if (accessToken) {
                  const { data: { user: tokenUser }, error: authError } =
                    await supabaseAdmin.auth.getUser(accessToken);
                  if (!authError && tokenUser) {
                    user = tokenUser;
                    logger.log(`✅ Supabase auth 쿠키에서 사용자 확인 (${name}):`, { userId: user.id, email: user.email });
                    break;
                  }
                }
              }
            } catch (error) {
              continue;
            }
          }
        }
      }
    }

    // 3) Fallback: userId 쿠키 (로그인 시점에 최신 값으로 덮어쓰므로 현재 사용자만 허용)
    if (!user && cookies) {
      const cookieArray = cookies.split(';');
      for (const cookie of cookieArray) {
        const [name, value] = cookie.trim().split('=');
        if (name === 'userId' && value) {
          const userId = decodeURIComponent(value);
          const { data: userData } = await supabaseAdmin
            .from('users')
            .select('*')
            .eq('id', userId)
            .single();
          if (userData) {
            user = userData;
            logger.log('⚠️ userId 쿠키에서 사용자 확인 (fallback, 최신 세션 가정):', { userId: user.id, email: user.email, name: user.name });
            break;
          }
        }
      }
    }

    if (!user) {
      logger.error('❌ 사용자 인증 실패 - 모든 인증 방법 시도 실패');
      return NextResponse.json(
        { error: '인증이 필요합니다.' },
        { status: 401 }
      );
    }
    
    logger.log('✅ 최종 사용자 정보:', { 
      userId: user.id, 
      email: user.email, 
      name: user.name,
      authMethod: '쿠키 및 토큰 검증'
    });

    // URL 파라미터에서 필터 정보 추출
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status'); // 'pending', 'in_progress', 'completed', 'rejected'

    // 사용자 권한 확인 - users 테이블에서 정보 가져오기
    const { data: userProfile, error: userProfileError } = await supabaseAdmin
      .from('users')
      .select('branch, is_admin, is_super_admin')
      .eq('id', user.id)
      .single();
    
    if (userProfileError) {
      logger.error('사용자 프로필 조회 오류:', userProfileError);
      return NextResponse.json(
        { error: '사용자 정보를 조회할 수 없습니다.' },
        { status: 500 }
      );
    }
    
    const userBranch = userProfile?.branch || user.branch || '';
    const isManagementSupport = userBranch === '경영지원본부';
    
    // 마스터 어드민 권한 확인
    let isMasterAdmin = false;
    
    // 1. is_super_admin이 true인 경우
    if (userProfile?.is_super_admin === true) {
      isMasterAdmin = true;
      logger.log('✅ is_super_admin으로 마스터 어드민 확인');
    }
    
    // 2. user_permissions 테이블에서 master_admin 확인
    if (!isMasterAdmin) {
      try {
        const { data: permissionData, error: permError } = await supabaseAdmin
          .from('user_permissions')
          .select('permission_type')
          .eq('user_id', user.id)
          .single();
        
        if (!permError && permissionData && permissionData.permission_type === 'master_admin') {
          isMasterAdmin = true;
          logger.log('✅ user_permissions에서 마스터 어드민 확인');
        }
      } catch (error) {
        // user_permissions에 데이터가 없어도 기존 로직 사용
        logger.log('user_permissions 조회 오류 (무시):', error);
      }
    }
    
    // 제출된 계약서를 볼 수 있는 권한: 마스터어드민 또는 경영지원본부
    const canViewSubmittedContracts = isMasterAdmin || isManagementSupport;

    // 디버깅 로그
    logger.log('📋 계약서 조회 권한 확인:', {
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userBranch,
      isMasterAdmin,
      isManagementSupport,
      canViewSubmittedContracts,
      isSuperAdmin: userProfile?.is_super_admin,
      isAdmin: userProfile?.is_admin,
      statusFilter: status
    });

    // 본인에게 할당된 계약서 조회 (제출자 정보 포함)
    // 마스터어드민/경영지원본부: 제출된 계약서만 조회
    // 일반 사용자: 제출되지 않은 본인 계약서만 조회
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
      `);

    // 쿼리 필터링
    // 마스터어드민/경영지원본부: 모든 계약서 조회 (assigned_to 필터 없음)
    // 일반 사용자: 본인에게 할당된 계약서만 조회
    if (!canViewSubmittedContracts) {
      query = query.eq('assigned_to', user.id);
      logger.log('🔒 일반 사용자 - assigned_to 필터 적용:', user.id);
    } else {
      logger.log('🔓 마스터어드민/경영지원본부 - 모든 계약서 조회');
    }
    
    query = query.order('assigned_at', { ascending: false });

    // 상태 필터 적용
    // 관리권한(마스터/경영지원)은 status 파라미터를 적용
    // 일반 사용자는 status 파라미터를 무시하고 본인 계약을 모두 반환 (미작성 포함)
    if (status && canViewSubmittedContracts) {
      query = query.eq('status', status);
      logger.log('📌 상태 필터 적용:', status);
    }

    const { data: assignments, error: assignmentsError } = await query;

    if (assignmentsError) {
      logger.error('할당 조회 오류:', assignmentsError);
      return NextResponse.json(
        { error: '계약서 조회 중 오류가 발생했습니다.' },
        { status: 500 }
      );
    }

    // 계약서 정보 정리
    let contracts = (assignments || [])
      .filter((assignment: any) => {
        // contract가 null인 경우 제외
        if (!assignment.contract) {
          return false;
        }
        return true;
      })
      .map((assignment: any) => ({
        ...assignment.contract,
        assignment_id: assignment.id,
        assignment_status: assignment.status,
        assigned_at: assignment.assigned_at,
        completed_at: assignment.completed_at,
        assigned_user: assignment.assigned_user,
        assigner: assignment.assigner,
        assigned_to: assignment.assigned_to, // 필터링을 위해 추가
      }));
    
    // 디버깅: 필터링 전 계약서 수
    logger.log('📊 필터링 전 계약서 수:', {
      totalContracts: contracts.length,
      canViewSubmittedContracts,
      contractsWithSubmittedAt: contracts.filter((c: any) => c.submitted_at != null).length,
      contractsWithoutSubmittedAt: contracts.filter((c: any) => c.submitted_at == null).length
    });
    
    // 최종 필터링
    contracts = contracts.filter((contract: any) => {
      const assignedToMatch = contract.assigned_to === user.id;
      const assignedUserMatch = contract.assigned_user && contract.assigned_user.id === user.id;

      if (canViewSubmittedContracts) {
        // 마스터어드민/경영지원본부: 제출된 계약서만 표시
        return contract.submitted_at != null;
      }

      // 일반 사용자
      if (status === 'completed') {
        // 제출된 것만, 그리고 내 할당 건만
        return contract.submitted_at != null && (assignedToMatch || assignedUserMatch);
      }

      // 기본: 내 할당 건 모두 (제출 여부 무관)
      return assignedToMatch || assignedUserMatch;
    });
    
    // 디버깅: 필터링 후 계약서 수
    logger.log('✅ 필터링 후 계약서 수:', contracts.length);

    return NextResponse.json({
      success: true,
      contracts,
      count: contracts.length,
    });

  } catch (error) {
    logger.error('계약서 조회 오류:', error);
    return NextResponse.json(
      { error: '계약서 조회 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}


