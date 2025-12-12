import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { canAssignContract } from '@/lib/contractPermissions';

/**
 * POST /api/contracts/assign
 * 계약서 생성 및 사용자 할당
 * 권한: 어드민만
 */
export async function POST(request: NextRequest) {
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
        { error: '계약서 할당 권한이 없습니다.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { template_id, user_ids, title } = body;

    // 필수 필드 검증
    if (!template_id || !user_ids || !Array.isArray(user_ids) || user_ids.length === 0 || !title) {
      return NextResponse.json(
        { error: '템플릿 ID, 사용자 ID 목록, 제목이 필요합니다.' },
        { status: 400 }
      );
    }

    // 템플릿에서 PDF 데이터 추출
    let templatePdfData: string | null = null;
    let templatePdfUrl: string | null = null;
    let templateAnnotations: any[] | null = null;
    let templateFileName: string | null = null;
    let templateFileType: string | null = null;
    let templateContent: string = '';

    // 1. contract_templates 테이블에서 조회
    const { data: template, error: templateError } = await supabaseAdmin
      .from('contract_templates')
      .select('*')
      .eq('id', template_id)
      .single();

    if (!templateError && template) {
      templateContent = template.content || '';
      
      // template.content가 JSON인 경우 (업로드된 템플릿)
      if (template.content) {
        try {
          const parsedContent = JSON.parse(template.content);
          if (parsedContent?.type === 'uploaded_template') {
            templatePdfData = parsedContent.pdf_data || null;
            templatePdfUrl = parsedContent.pdf_url || null;
            templateAnnotations = Array.isArray(parsedContent.annotations) ? parsedContent.annotations : null;
            templateFileName = parsedContent.fileName || null;
            templateFileType = parsedContent.fileType || null;
          }
        } catch {
          // JSON이 아니면 일반 템플릿
        }
      }
    }

    // 2. contract_templates에 없으면 contracts 테이블에서 업로드된 템플릿 조회
    if (!templatePdfData && !templatePdfUrl) {
      const { data: uploadedTemplate } = await supabaseAdmin
        .from('contracts')
        .select('form_data, pdf_data, pdf_url, title')
        .eq('id', template_id)
        .eq('template_id', '00000000-0000-0000-0000-000000000000') // 업로드된 템플릿만
        .single();

      if (uploadedTemplate) {
        const uploadedFormData = typeof uploadedTemplate.form_data === 'string' 
          ? JSON.parse(uploadedTemplate.form_data) 
          : uploadedTemplate.form_data;
        
        templatePdfData = uploadedFormData?.pdf_data || uploadedTemplate.pdf_data || null;
        templatePdfUrl = uploadedFormData?.pdf_url || uploadedTemplate.pdf_url || null;
        templateAnnotations = Array.isArray(uploadedFormData?.annotations) 
          ? uploadedFormData.annotations 
          : null;
        templateFileName = uploadedFormData?.fileName || null;
        templateFileType = uploadedFormData?.fileType || null;

        // template_content 생성
        if (templatePdfData || templatePdfUrl) {
          templateContent = JSON.stringify({
            type: 'uploaded_template',
            fileName: templateFileName,
            fileType: templateFileType,
            pdf_data: templatePdfData,
            pdf_url: templatePdfUrl,
            annotations: templateAnnotations || [],
          });
        }
      }
    }

    // 템플릿을 찾을 수 없는 경우
    if (!template && !templatePdfData && !templatePdfUrl) {
      return NextResponse.json(
        { error: '템플릿을 찾을 수 없습니다.' },
        { status: 404 }
      );
    }

    // 사용자 확인
    const { data: users, error: usersError } = await supabaseAdmin
      .from('users')
      .select('id, name, email')
      .in('id', user_ids);

    if (usersError || !users || users.length !== user_ids.length) {
      return NextResponse.json(
        { error: '일부 사용자를 찾을 수 없습니다.' },
        { status: 400 }
      );
    }

    // 각 사용자에게 계약서 생성 및 할당
    const contracts = [];
    const assignments = [];

    for (const userId of user_ids) {
      // 계약번호 생성
      const dateStr = new Date().toISOString().split('T')[0].replace(/-/g, '');
      const randomNum = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
      const contractNumber = `${dateStr}-${randomNum}`;

      // form_data 준비 (템플릿의 PDF 데이터 포함)
      const initialFormData: any = {};
      if (templatePdfData) {
        initialFormData.pdf_data = templatePdfData;
      }
      if (templatePdfUrl) {
        initialFormData.pdf_url = templatePdfUrl;
      }
      if (templateAnnotations) {
        initialFormData.annotations = templateAnnotations;
      }
      if (templateFileName) {
        initialFormData.fileName = templateFileName;
      }
      if (templateFileType) {
        initialFormData.fileType = templateFileType;
      }

      // template_content 설정 (이미 위에서 설정됨)
      // PDF 템플릿인데 template_content가 없으면 생성
      if (!templateContent && (templatePdfData || templatePdfUrl)) {
        templateContent = JSON.stringify({
          type: 'uploaded_template',
          fileName: templateFileName,
          fileType: templateFileType,
          pdf_data: templatePdfData,
          pdf_url: templatePdfUrl,
          annotations: templateAnnotations || [],
        });
      }

      // 계약서 생성
      const { data: contract, error: contractError } = await supabaseAdmin
        .from('contracts')
        .insert({
          template_id,
          title,
          contract_number: contractNumber,
          contract_type: 'general',
          amount: 0,
          status: 'pending',
          assigned_to: userId,
          assigned_by: user.id,
          applicant_id: user.id,
          form_data: initialFormData,
          template_content: templateContent,
          rendered_content: '',
        })
        .select()
        .single();

      if (contractError || !contract) {
        logger.error('계약서 생성 오류:', contractError);
        continue;
      }

      contracts.push(contract);

      // 할당 정보 생성
      const { data: assignment, error: assignmentError } = await supabaseAdmin
        .from('contract_assignments')
        .insert({
          contract_id: contract.id,
          assigned_to: userId,
          assigned_by: user.id,
          status: 'pending',
          assigned_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (assignmentError) {
        logger.error('할당 정보 생성 오류:', assignmentError);
      } else if (assignment) {
        assignments.push(assignment);
      }
    }

    if (contracts.length === 0) {
      return NextResponse.json(
        { error: '계약서 생성에 실패했습니다.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `${contracts.length}개의 계약서가 생성되어 할당되었습니다.`,
      contracts,
      assignments,
    });

  } catch (error) {
    logger.error('계약서 할당 오류:', error);
    return NextResponse.json(
      { error: '계약서 할당 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
