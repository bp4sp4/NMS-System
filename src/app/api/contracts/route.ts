import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';

export async function GET(request: NextRequest) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    // URL 파라미터에서 페이징 정보 추출
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page') || '1');
    const pageSize = parseInt(searchParams.get('pageSize') || '6');
    const offset = (page - 1) * pageSize;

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
    logger.log('페이징 정보:', { page, pageSize, offset });
    
    if (!userId || !userBranch) {
      return NextResponse.json({ error: '사용자 정보가 없습니다.' }, { status: 401 });
    }
    
    // 권한 체크: 경영지원본부만 모든 계약서 조회 가능
    const isManagementSupport = userBranch === '경영지원본부';
    logger.log('경영지원본부 여부:', isManagementSupport);
    
    // 일반 사용자의 경우: 할당된 계약서만 조회
    if (!isManagementSupport) {
      // 1. 할당된 계약서 ID 목록 가져오기
      const { data: assignments, error: assignmentsError } = await supabaseAdmin
        .from('contract_assignments')
        .select('contract_id')
        .eq('assigned_to', userId);

      if (assignmentsError) {
        logger.error('할당 조회 오류:', assignmentsError);
        return NextResponse.json({ 
          error: '계약서 조회에 실패했습니다.',
          details: assignmentsError.message 
        }, { status: 500 });
      }

      const assignedContractIds = (assignments || []).map((a: any) => a.contract_id).filter(Boolean);

      // 할당된 계약서가 없으면 빈 배열 반환
      if (assignedContractIds.length === 0) {
        return NextResponse.json({ 
          contracts: [], 
          totalCount: 0 
        });
      }

      // 2. 할당된 계약서만 조회
      const { data: contracts, error: contractsError } = await supabaseAdmin
        .from('contracts')
        .select('*')
        .in('id', assignedContractIds)
        .neq('template_id', '00000000-0000-0000-0000-000000000000')
        .order('created_at', { ascending: false })
        .range(offset, offset + pageSize - 1);

      if (contractsError) {
        logger.error('계약서 조회 오류:', contractsError);
        return NextResponse.json({ 
          error: '계약서 조회에 실패했습니다.',
          details: contractsError.message 
        }, { status: 500 });
      }

      return NextResponse.json({ 
        contracts: contracts || [], 
        totalCount: assignedContractIds.length 
      });
    }

    // 경영지원본부: 모든 계약서 조회
    // 총 개수 조회 (파일 업로드로 만든 계약서 제외)
    const countQuery = supabaseAdmin
      .from('contracts')
      .select('*', { count: 'exact', head: true })
      .neq('template_id', '00000000-0000-0000-0000-000000000000'); // 파일 업로드 계약서 제외

    const { count: totalCount, error: countError } = await countQuery;
    
    if (countError) {
      logger.error('총 개수 조회 오류:', countError);
      return NextResponse.json({ 
        error: '총 개수 조회에 실패했습니다.',
        details: countError.message 
      }, { status: 500 });
    }

    // 페이징된 데이터 조회 (파일 업로드로 만든 계약서 제외)
    const query = supabaseAdmin
      .from('contracts')
      .select('*')
      .neq('template_id', '00000000-0000-0000-0000-000000000000') // 파일 업로드 계약서 제외
      .order('created_at', { ascending: false })
      .range(offset, offset + pageSize - 1);

    logger.log('경영지원본부 - 모든 계약서 조회');

    const { data: contracts, error } = await query;
    
    logger.log('=== 계약서 조회 결과 ===');
    logger.log('계약서 개수:', contracts?.length || 0);
    logger.log('총 개수:', totalCount);
    logger.log('페이지:', page, '페이지 크기:', pageSize);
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
        return NextResponse.json({ contracts: [], totalCount: 0 });
      }
      
      return NextResponse.json({ 
        error: '계약서를 불러오는 중 오류가 발생했습니다.',
        details: error.message 
      }, { status: 500 });
    }

    return NextResponse.json({ 
      contracts: contracts || [], 
      totalCount: totalCount || 0 
    });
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
    
    const body = await request.json();
    const { template_id, template_name, title, form_data, rendered_content, pdf_data } = body;

    // template_name 또는 title 중 하나는 있어야 함
    const contractTitle = title || template_name;
    
    // template_id는 파일 업로드 방식의 경우 없을 수 있으므로 optional로 처리
    // 하지만 title과 rendered_content는 필수
    if (!contractTitle || !rendered_content) {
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

    // PDF 데이터가 있으면 Storage에 업로드하고 URL만 저장
    let pdfUrl: string | null = null;
    if (pdf_data && typeof pdf_data === 'string' && pdf_data.length > 0) {
      try {
        // Base64를 Buffer로 변환
        const pdfBuffer = Buffer.from(pdf_data, 'base64');
        
        // 파일명 생성
        const timestamp = Date.now();
        const fileName = `contracts/${timestamp}_contract.pdf`;

        // Supabase Storage에 업로드
        const { data: uploadData, error: uploadError } = await supabaseAdmin.storage
          .from('post-attachments')
          .upload(fileName, pdfBuffer, {
            contentType: 'application/pdf',
            upsert: false,
          });

        if (uploadError) {
          logger.error('PDF 업로드 오류:', uploadError);
          // 업로드 실패해도 계약서 저장은 계속 진행 (pdf_data를 form_data에 포함)
        } else {
          // 공개 URL 가져오기
          const { data: urlData } = supabaseAdmin.storage
            .from('post-attachments')
            .getPublicUrl(fileName);
          
          pdfUrl = urlData.publicUrl;
          logger.log('PDF 업로드 완료:', pdfUrl);
        }
      } catch (error) {
        logger.error('PDF 업로드 중 오류:', error);
        // 업로드 실패해도 계약서 저장은 계속 진행
      }
    }

    // form_data에 pdf_url만 포함 (base64 데이터는 저장하지 않음)
    const finalFormData = { ...(form_data || {}) };
    if (pdfUrl) {
      finalFormData.pdf_url = pdfUrl;
    }

    // contracts 테이블에 맞는 필드만 사용
    const insertData: any = {
      title: contractTitle,
      contract_number: contractNumber,
      contract_type: 'general', // 기본 계약서 타입
      amount: 0, // 기본 금액
      form_data: finalFormData,
      rendered_content,
      status: 'draft',
      applicant_id: user.id // 생성자 ID 추가 (created_by 대신 applicant_id 사용)
    };

    // template_id가 있으면 추가 (파일 업로드 방식의 경우 null)
    if (template_id && template_id !== "00000000-0000-0000-0000-000000000000") {
      insertData.template_id = template_id;
    }

    // 주민등록증 등본/초본 필드 추가
    if (body.resident_certificate_full) {
      insertData.resident_certificate_full = body.resident_certificate_full;
    }
    if (body.resident_certificate_summary) {
      insertData.resident_certificate_summary = body.resident_certificate_summary;
    }

    const { data: contract, error } = await supabaseAdmin
      .from('contracts')
      .insert(insertData)
      .select()
      .single();

    if (error) {
      logger.error('계약서 생성 오류:', error);
      logger.error('삽입 데이터:', insertData);
      return NextResponse.json({ 
        error: '계약서 생성에 실패했습니다.',
        details: error.message,
        code: error.code,
        hint: error.hint
      }, { status: 500 });
    }

    return NextResponse.json({ contract });
  } catch (error) {
    logger.error('계약서 생성 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
