import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';

export async function GET(request: NextRequest) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    // 쿠키에서 사용자 정보 확인
    const cookies = request.headers.get('cookie');
    let userId: string | null = null;
    let userBranch: string | null = null;
    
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
    
    if (!userId || !userBranch) {
      return NextResponse.json({ error: '사용자 정보가 없습니다.' }, { status: 401 });
    }
    
    // 권한 체크: 경영지원본부만 모든 계약서 조회 가능
    const isManagementSupport = userBranch === '경영지원본부';
    logger.log('경영지원본부 여부:', isManagementSupport);
    
    let query = supabaseAdmin
      .from('contracts')
      .select('*')
      .order('created_at', { ascending: false });

    if (!isManagementSupport) {
      // created_by 컬럼이 있는지 확인하고 필터링
      try {
        query = query.eq('created_by', userId);
        logger.log('일반 사용자 - 본인 계약서만 조회');
      } catch (error) {
        logger.warn('created_by 컬럼이 없음 - 모든 계약서 조회');
        // created_by 컬럼이 없으면 모든 계약서 조회 (임시 해결책)
      }
    } else {
      logger.log('경영지원본부 - 모든 계약서 조회');
    }

    const { data: contracts, error } = await query;
    
    logger.log('=== 계약서 조회 결과 ===');
    logger.log('계약서 개수:', contracts?.length || 0);
    logger.log('오류:', error?.message);
    logger.log('경영지원본부 여부:', isManagementSupport);
    logger.log('사용자 ID:', userId);
    if (contracts && contracts.length > 0) {
      logger.log('계약서 목록:', contracts.map(c => ({ 
        id: c.id, 
        title: c.title || c.template_name, 
        created_by: c.created_by,
        created_at: c.created_at
      })));
    } else {
      logger.log('계약서가 없습니다.');
    }
    logger.log('=======================');

    if (error) {
      logger.error('계약서 조회 오류:', error);
      logger.error('오류 세부사항:', {
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint
      });
      
      // created_by 컬럼이 없는 경우 빈 배열 반환
      if (error.message && error.message.includes('created_by does not exist')) {
        logger.log('created_by 컬럼이 없음 - 빈 배열 반환');
        return NextResponse.json({ contracts: [] });
      }
      
      return NextResponse.json({ 
        error: '계약서를 불러오는 중 오류가 발생했습니다.',
        details: error.message 
      }, { status: 500 });
    }

    return NextResponse.json({ contracts: contracts || [] });
  } catch (error) {
    logger.error('계약서 조회 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    // Authorization 헤더에서 토큰 추출
    const authorization = request.headers.get('authorization');
    if (!authorization || !authorization.startsWith('Bearer ')) {
      return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 });
    }

    const token = authorization.split(' ')[1];
    
    // 토큰으로 사용자 정보 확인
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
    
    if (authError || !user) {
      return NextResponse.json({ error: '유효하지 않은 토큰입니다.' }, { status: 401 });
    }
    
    const body = await request.json();
    const { template_id, template_name, title, form_data, rendered_content } = body;

    // template_name 또는 title 중 하나는 있어야 함
    const contractTitle = title || template_name;
    
    if (!template_id || !contractTitle || !form_data || !rendered_content) {
      return NextResponse.json({ 
        error: '필수 필드가 누락되었습니다.',
        details: {
          template_id: !!template_id,
          title: !!contractTitle,
          form_data: !!form_data,
          rendered_content: !!rendered_content
        }
      }, { status: 400 });
    }
    
    // 계약서 번호 생성 (YYYYMMDD-XXXX 형식)
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
    const randomNum = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    const contractNumber = `${dateStr}-${randomNum}`;

    // contracts 테이블에 맞는 필드만 사용
    const insertData = {
      template_id,
      title: contractTitle,
      contract_number: contractNumber,
      contract_type: 'general', // 기본 계약서 타입
      amount: 0, // 기본 금액
      form_data,
      rendered_content,
      status: 'draft',
      created_by: user.id // 생성자 ID 추가
    };

    const { data: contract, error } = await supabaseAdmin
      .from('contracts')
      .insert(insertData)
      .select()
      .single();

    if (error) {
      logger.error('계약서 생성 오류:', error);
      return NextResponse.json({ error: '계약서 생성에 실패했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ contract });
  } catch (error) {
    logger.error('계약서 생성 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
