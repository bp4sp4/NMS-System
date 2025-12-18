import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { canSubmitContract, canEditContract, isAdmin } from '@/lib/contractPermissions';

/**
 * POST /api/contracts/[id]/submit
 * 계약서 제출
 * 권한: 본인 계약서만
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: 'Supabase admin client not available' },
        { status: 500 }
      );
    }

    const resolvedParams = await params;
    const contractId = resolvedParams.id;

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

    // 계약서 조회
    const { data: contract, error: contractError } = await supabaseAdmin
      .from('contracts')
      .select('*')
      .eq('id', contractId)
      .single();

    if (contractError || !contract) {
      return NextResponse.json(
        { error: '계약서를 찾을 수 없습니다.' },
        { status: 404 }
      );
    }

    // 마스터 어드민은 모든 계약서 제출 가능
    const isUserAdmin = isAdmin(user);
    
    // 할당 정보 조회 (마스터 어드민이 아닌 경우에만 필요)
    // assignment 타입 명시 (할당 정보가 없을 수도 있으므로 넓은 타입)
    let assignment: {
      id?: string;
      assigned_to?: string | null;
      status?: string | null;
      [key: string]: any;
    } | null = null;
    if (!isUserAdmin) {
      const { data: assignmentData, error: assignmentError } = await supabaseAdmin
        .from('contract_assignments')
        .select('*')
        .eq('contract_id', contractId)
        .eq('assigned_to', user.id)
        .single();

      if (assignmentError || !assignmentData) {
        return NextResponse.json(
          { error: '할당 정보를 찾을 수 없습니다. 이 계약서를 제출할 권한이 없습니다.' },
          { status: 403 }
        );
      }
      assignment = assignmentData;
    } else {
      // 마스터 어드민인 경우 할당 정보 조회 (없어도 됨)
      const { data: assignmentData } = await supabaseAdmin
        .from('contract_assignments')
        .select('*')
        .eq('contract_id', contractId)
        .maybeSingle();
      assignment = assignmentData;
    }

    // 권한 체크: 마스터 어드민이거나 할당된 계약서이고, 수정 권한이 있으면 제출 가능
    if (!isUserAdmin) {
      const contractWithAssignment = {
        ...contract,
        assigned_to: assignment?.assigned_to || contract.assigned_to,
        status: assignment?.status || contract.status,
      };

      if (!canEditContract(user, contractWithAssignment)) {
        return NextResponse.json(
          { error: '계약서 제출 권한이 없습니다.' },
          { status: 403 }
        );
      }
    }

    // 요청 본문 파싱
    const body = await request.json();
    const { form_data, rendered_content } = body;

    // 계약서 업데이트
    const { data: updatedContract, error: updateError } = await supabaseAdmin
      .from('contracts')
      .update({
        form_data: form_data || contract.form_data,
        rendered_content: rendered_content || contract.rendered_content,
        status: 'completed',
        submitted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', contractId)
      .select()
      .single();

    if (updateError) {
      logger.error('계약서 업데이트 오류:', updateError);
      return NextResponse.json(
        { error: '계약서 업데이트 중 오류가 발생했습니다.' },
        { status: 500 }
      );
    }

    // 할당 정보 업데이트 (할당 정보가 있는 경우에만)
    if (assignment) {
      const { error: assignmentUpdateError } = await supabaseAdmin
        .from('contract_assignments')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', assignment.id);

      if (assignmentUpdateError) {
        logger.error('할당 정보 업데이트 오류:', assignmentUpdateError);
        // 계약서는 업데이트되었으므로 경고만 로그
      }
    }

    return NextResponse.json({
      success: true,
      message: '계약서가 제출되었습니다.',
      contract: updatedContract,
    });

  } catch (error) {
    logger.error('계약서 제출 오류:', error);
    return NextResponse.json(
      { error: '계약서 제출 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}


















