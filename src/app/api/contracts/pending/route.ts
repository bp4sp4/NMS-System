import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';

/**
 * GET /api/contracts/pending
 * 작성해야 할 계약서 목록 조회 (본인에게 할당된 대기중/진행중 계약서)
 * 권한: 모든 사용자 (본인 계약서만)
 */
export async function GET(request: NextRequest) {
  try {
    const supabaseAdminClient = supabaseAdmin;

    if (!supabaseAdminClient) {
      return NextResponse.json(
        { error: 'Supabase admin client not available' },
        { status: 500 }
      );
    }

    // 사용자 인증 확인
    const authorization = request.headers.get('authorization');
    let user: any = null;

    // 1) Bearer 토큰
    if (authorization && authorization.startsWith('Bearer ')) {
      const token = authorization.split(' ')[1];
      const { data: { user: tokenUser }, error: authError } = 
        await supabaseAdminClient.auth.getUser(token);
      
      if (!authError && tokenUser) {
        user = tokenUser;
        logger.log('✅ Bearer 토큰에서 사용자 확인:', { userId: user.id, email: user.email });
      }
    }

    // 2) Supabase auth 쿠키 (현재 프로젝트 우선)
    if (!user) {
      const cookies = request.headers.get('cookie') || '';
      const cookieArray = cookies.split(';');

      const currentProjectCookie = cookieArray.find(c => 
        c.trim().startsWith('sb-fajlqvzdsvxouszknkxv-auth-token=')
      );

      const tryDecodeCookie = async (cookieValue: string) => {
        try {
          const decodedValue = decodeURIComponent(cookieValue);
          if (!decodedValue.startsWith('base64-')) return null;
          const base64Data = decodedValue.replace(/^base64-/, '');
          const jsonData = JSON.parse(Buffer.from(base64Data, 'base64').toString('utf-8'));
          const accessToken = jsonData.access_token;
          if (!accessToken) return null;
          const { data: { user: tokenUser }, error: authError } =
            await supabaseAdminClient.auth.getUser(accessToken);
          if (!authError && tokenUser) {
            return tokenUser;
          }
        } catch (error) {
          logger.log('Supabase auth 쿠키 파싱 실패:', error);
        }
        return null;
      };

      if (currentProjectCookie) {
        const value = currentProjectCookie.split('=').slice(1).join('=');
        user = await tryDecodeCookie(value);
      }

      // 다른 프로젝트 쿠키도 확인
      if (!user) {
        for (const cookie of cookieArray) {
          const trimmed = cookie.trim();
          if (trimmed.startsWith('sb-') && trimmed.includes('-auth-token=') && 
              !trimmed.startsWith('sb-fajlqvzdsvxouszknkxv-auth-token=')) {
            const [, ...valueParts] = trimmed.split('=');
            const value = valueParts.join('=');
            user = await tryDecodeCookie(value);
            if (user) {
              logger.log('✅ Supabase auth 쿠키에서 사용자 확인:', { userId: user.id, email: user.email });
              break;
            }
          }
        }
      }
    }

    // 3) Fallback: userId 쿠키 (로그인 시 최신 값으로 덮어쓰인다고 가정)
    if (!user) {
      const cookies = request.headers.get('cookie') || '';
      const cookieArray = cookies.split(';');
      for (const cookie of cookieArray) {
        const [name, value] = cookie.trim().split('=');
        if (name === 'userId' && value) {
          const userId = decodeURIComponent(value);
          const { data: userData } = await supabaseAdminClient
            .from('users')
            .select('*')
            .eq('id', userId)
            .single();
          if (userData) {
            user = userData;
            logger.log('⚠️ userId 쿠키에서 사용자 확인 (fallback):', { userId: user.id, email: user.email, name: user.name });
            break;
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

    // 사용자 ID 확인 (문자열로 변환)
    let userId: string;
    if (typeof user.id === 'string') {
      userId = user.id;
    } else if (user.id) {
      userId = String(user.id);
    } else {
      // users 테이블에서 조회한 경우
      userId = (user as any).id;
    }

    if (!userId) {
      return NextResponse.json(
        { error: '사용자 ID를 확인할 수 없습니다.' },
        { status: 400 }
      );
    }

    // 본인에게 할당된 대기중/진행중 계약서 조회
    const { data: assignments, error: assignmentsError } = await supabaseAdminClient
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
          created_at,
          updated_at,
          template:contract_templates (
            id,
            name,
            description
          )
        )
      `)
      .eq('assigned_to', userId)
      .in('status', ['pending', 'in_progress'])
      .order('assigned_at', { ascending: false });

    if (assignmentsError) {
      logger.error('할당 조회 오류:', assignmentsError);
      return NextResponse.json(
        { error: '계약서 조회 중 오류가 발생했습니다.' },
        { status: 500 }
      );
    }

    // 계약서 정보 정리 (contract가 null인 경우 제외)
    const contracts = (assignments || [])
      .filter((assignment: any) => assignment.contract !== null)
      .map((assignment: any) => ({
        ...assignment.contract,
        assignment_id: assignment.id,
        assignment_status: assignment.status,
        assigned_at: assignment.assigned_at,
      }));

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


