import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { canViewContract } from '@/lib/contractPermissions';

// GET: 특정 계약서 조회
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    // Authorization 헤더에서 토큰 추출 (선택적)
    const authorization = request.headers.get('authorization');
    let token: string | null = null;
    let user: any = null;
    let authError: any = null;
    
    if (authorization && authorization.startsWith('Bearer ')) {
      token = authorization.split(' ')[1];
      // 토큰으로 사용자 정보 확인
      const result = await supabaseAdmin.auth.getUser(token);
      user = result.data.user;
      authError = result.error;
    }
    
    let userId: string | null = null;
    let userBranch: string | null = null;
    let isManagementSupport = false;
    
    if (authError || !user) {
      logger.warn('토큰 인증 실패, 쿠키 인증 시도');
      
      // 쿠키에서 사용자 정보 확인
      const cookies = request.headers.get('cookie');
      
      if (cookies) {
        const cookieArray = cookies.split(';');
        for (const cookie of cookieArray) {
          const [name, value] = cookie.trim().split('=');
          if (name === 'userId') {
            userId = decodeURIComponent(value);
          } else if (name === 'userBranch') {
            userBranch = decodeURIComponent(value);
          }
        }
      }
      
      logger.log('쿠키에서 사용자 정보 확인:', { userId, userBranch });
      
      if (!userId) {
        return NextResponse.json({ error: '사용자 정보가 없습니다. 로그인이 필요합니다.' }, { status: 401 });
      }
      
      // userBranch가 없으면 DB에서 조회
      if (!userBranch) {
        const { data: userProfile, error: profileError } = await supabaseAdmin
          .from('users')
          .select('branch')
          .eq('id', userId)
          .single();
        
        if (profileError || !userProfile) {
          logger.warn('사용자 프로필 조회 오류:', profileError);
          return NextResponse.json({ error: '사용자 정보를 불러오는 중 오류가 발생했습니다.' }, { status: 500 });
        }
        
        userBranch = userProfile.branch;
      }
      
      isManagementSupport = userBranch === '경영지원본부';
    } else {
      // 토큰 인증 성공 시 사용자 정보 조회
      const { data: userProfile, error: profileError } = await supabaseAdmin
        .from('users')
        .select('branch')
        .eq('id', user.id)
        .single();

      if (profileError) {
        logger.warn('사용자 프로필 조회 오류:', profileError);
        return NextResponse.json({ error: '사용자 정보를 불러오는 중 오류가 발생했습니다.' }, { status: 500 });
      }

      userId = user.id;
      userBranch = userProfile?.branch;
      isManagementSupport = userBranch === '경영지원본부';
    }
    
    logger.log('경영지원본부 여부:', isManagementSupport);

    const { id } = await params;
    
    // 계약서 조회
    const { data: contract, error } = await supabaseAdmin
      .from('contracts')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      logger.error('계약서 조회 오류:', error);
      return NextResponse.json({ error: '계약서를 찾을 수 없습니다.' }, { status: 404 });
    }

    // contract_assignments 테이블에서 할당 정보 확인
    const { data: assignment, error: assignmentError } = await supabaseAdmin
      .from('contract_assignments')
      .select('assigned_to, status')
      .eq('contract_id', id)
      .eq('assigned_to', userId)
      .single();

    // 할당 정보가 있으면 contract에 추가
    if (assignment && !assignmentError) {
      contract.assigned_to = assignment.assigned_to;
      contract.assignment_status = assignment.status;
    }

    // 사용자 객체 생성 (권한 체크용)
    const userForCheck = {
      id: userId || '',
      email: user?.email || '',
      name: user?.user_metadata?.name || '',
      branch: userBranch || '',
      role: user?.user_metadata?.role || '',
    };

    // 권한 확인: canViewContract 함수 사용
    // 할당 정보가 있거나 본인이 할당받은 경우 접근 허용
    if (!canViewContract(userForCheck, contract) && !assignment) {
      return NextResponse.json({ error: '이 계약서에 접근할 권한이 없습니다.' }, { status: 403 });
    }

    return NextResponse.json({ contract });
  } catch (error) {
    logger.error('계약서 조회 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

// PUT: 계약서 수정
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    let user: any = null;
    
    // Authorization 헤더에서 토큰 추출 시도
    const authorization = request.headers.get('authorization');
    if (authorization && authorization.startsWith('Bearer ')) {
      const token = authorization.split(' ')[1];
      const { data: { user: tokenUser }, error: authError } = await supabaseAdmin.auth.getUser(token);
      
      if (!authError && tokenUser) {
        user = tokenUser;
      }
    }
    
    // 토큰 인증이 실패하면 쿠키 기반 인증 시도
    if (!user) {
      const cookies = request.headers.get('cookie');
      let userId: string | null = null;
      
      if (cookies) {
        const cookieArray = cookies.split(';');
        for (const cookie of cookieArray) {
          const [name, value] = cookie.trim().split('=');
          if (name === 'userId') {
            userId = decodeURIComponent(value);
            break;
          }
        }
      }
      
      if (userId) {
        // 사용자 ID로 사용자 정보 조회
        const { data: userData, error: userError } = await supabaseAdmin
          .from('users')
          .select('*')
          .eq('id', userId)
          .single();
          
        if (!userError && userData) {
          user = userData;
        }
      }
    }
    
    if (!user) {
      return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 });
    }

    const { id } = await params;
    
    // 먼저 계약서 조회하여 권한 확인
    const { data: existingContract, error: fetchError } = await supabaseAdmin
      .from('contracts')
      .select('applicant_id')
      .eq('id', id)
      .single();

    if (fetchError) {
      logger.error('계약서 조회 오류:', fetchError);
      return NextResponse.json({ error: '계약서를 찾을 수 없습니다.' }, { status: 404 });
    }

    // 권한 확인: 본인이 생성한 계약서만 수정 가능
    if (existingContract.applicant_id !== user.id) {
      return NextResponse.json({ error: '이 계약서를 수정할 권한이 없습니다.' }, { status: 403 });
    }

    const body = await request.json();
    const { title, form_data, rendered_content, resident_certificate_full, resident_certificate_summary } = body;

    if (!title || !form_data || !rendered_content) {
      return NextResponse.json({ 
        error: '필수 필드가 누락되었습니다.',
        details: {
          title: !!title,
          form_data: !!form_data,
          rendered_content: !!rendered_content
        }
      }, { status: 400 });
    }

    const updateData: any = {
      title,
      form_data,
      rendered_content,
      updated_at: new Date().toISOString()
    };

    // 주민등록증 등본/초본 필드 추가
    if (resident_certificate_full !== undefined) {
      updateData.resident_certificate_full = resident_certificate_full;
    }
    if (resident_certificate_summary !== undefined) {
      updateData.resident_certificate_summary = resident_certificate_summary;
    }

    const { data: contract, error } = await supabaseAdmin
      .from('contracts')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      logger.error('계약서 수정 오류:', error);
      return NextResponse.json({ error: '계약서 수정에 실패했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ contract });
  } catch (error) {
    logger.error('계약서 수정 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

// DELETE: 계약서 삭제
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    let user: any = null;
    
    // Authorization 헤더에서 토큰 추출 시도
    const authorization = request.headers.get('authorization');
    if (authorization && authorization.startsWith('Bearer ')) {
      const token = authorization.split(' ')[1];
      const { data: { user: tokenUser }, error: authError } = await supabaseAdmin.auth.getUser(token);
      
      if (!authError && tokenUser) {
        user = tokenUser;
      }
    }
    
    // 토큰 인증이 실패하면 쿠키 기반 인증 시도
    if (!user) {
      const cookies = request.headers.get('cookie');
      let userId: string | null = null;
      
      if (cookies) {
        const cookieArray = cookies.split(';');
        for (const cookie of cookieArray) {
          const [name, value] = cookie.trim().split('=');
          if (name === 'userId') {
            userId = decodeURIComponent(value);
            break;
          }
        }
      }
      
      if (userId) {
        // 사용자 ID로 사용자 정보 조회
        const { data: userData, error: userError } = await supabaseAdmin
          .from('users')
          .select('*')
          .eq('id', userId)
          .single();
          
        if (!userError && userData) {
          user = userData;
        }
      }
    }
    
    if (!user) {
      return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 });
    }

    const { id } = await params;
    
    // 먼저 계약서 조회하여 권한 확인
    const { data: existingContract, error: fetchError } = await supabaseAdmin
      .from('contracts')
      .select('applicant_id')
      .eq('id', id)
      .single();

    if (fetchError) {
      logger.error('계약서 조회 오류:', fetchError);
      return NextResponse.json({ error: '계약서를 찾을 수 없습니다.' }, { status: 404 });
    }

    // 권한 확인: 본인이 생성한 계약서만 삭제 가능
    if (existingContract.applicant_id !== user.id) {
      return NextResponse.json({ error: '이 계약서를 삭제할 권한이 없습니다.' }, { status: 403 });
    }

    const { error } = await supabaseAdmin
      .from('contracts')
      .delete()
      .eq('id', id);

    if (error) {
      logger.error('계약서 삭제 오류:', error);
      return NextResponse.json({ error: '계약서 삭제에 실패했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ message: '계약서가 삭제되었습니다.' });
  } catch (error) {
    logger.error('계약서 삭제 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}