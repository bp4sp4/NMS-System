import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';

// 템플릿에서 변수 추출
function extractVariablesFromContent(content: string): string[] {
  const regex = /\{\{([^}]+)\}\}/g;
  const variables: string[] = [];
  let match;
  
  while ((match = regex.exec(content)) !== null) {
    const variableName = match[1].trim();
    if (!variables.includes(variableName)) {
      variables.push(variableName);
    }
  }
  
  return variables;
}

// 계약서 템플릿 목록 조회
export async function GET() {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }
    
    // 일반 템플릿 조회
    const { data: templates, error: templatesError } = await supabaseAdmin
      .from('contract_templates')
      .select('*')
      .order('created_at', { ascending: false });

    if (templatesError) {
      logger.error('템플릿 조회 오류:', templatesError);
      return NextResponse.json({ error: '템플릿을 불러오는데 실패했습니다.' }, { status: 500 });
    }

    // 파일 업로드로 만든 계약서(양식) 조회 (template_id가 "00000000-0000-0000-0000-000000000000"인 것들)
    const { data: uploadedContracts, error: contractsError } = await supabaseAdmin
      .from('contracts')
      .select('id, title, form_data, pdf_url, created_at')
      .eq('template_id', '00000000-0000-0000-0000-000000000000')
      .order('created_at', { ascending: false });

    if (contractsError) {
      logger.error('파일 업로드 계약서 조회 오류:', contractsError);
    }

    // 일반 템플릿 데이터 변환
    const transformedTemplates = templates?.map(template => {
      let content = '';
      let variables: string[] = [];
      
      if (template.file_data) {
        try {
          content = Buffer.from(template.file_data, 'base64').toString('utf8');
          variables = extractVariablesFromContent(content);
        } catch (error) {
          console.error('템플릿 디코딩 오류:', error);
          content = '';
          variables = [];
        }
      }
      
      return {
        ...template,
        content,
        variables,
        isUploadedTemplate: false
      };
    }) || [];

    // 파일 업로드로 만든 계약서를 템플릿 형식으로 변환
    const uploadedTemplates = (uploadedContracts || []).map(contract => {
      // form_data에서 어노테이션 개수 계산
      const annotationCount = contract.form_data?.annotations 
        ? (Array.isArray(contract.form_data.annotations) ? contract.form_data.annotations.length : 0)
        : 0;

      // form_data에서 pdf_data 추출 (pdf_data는 form_data JSONB 안에 저장됨)
      const pdfData = contract.form_data?.pdf_data || null;
      const pdfUrl = contract.form_data?.pdf_url || contract.pdf_url || null;

      return {
        id: contract.id,
        name: contract.title || '업로드된 양식',
        description: `파일 업로드로 생성된 양식 (${annotationCount}개 입력 필드)`,
        content: '', // 파일 업로드 템플릿은 content가 없음
        variables: [],
        created_at: contract.created_at,
        isUploadedTemplate: true,
        pdf_data: pdfData, // form_data에서 추출
        pdf_url: pdfUrl, // pdf_url도 포함
        form_data: contract.form_data
      };
    });

    // 두 목록 합치기 (일반 템플릿 먼저, 그 다음 업로드된 템플릿)
    const allTemplates = [...transformedTemplates, ...uploadedTemplates];

    return NextResponse.json({ templates: allTemplates });
  } catch (error) {
    logger.error('템플릿 조회 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

// 계약서 템플릿 저장
export async function POST(request: NextRequest) {
  try {
    console.log('템플릿 저장 API 호출됨');
    
    if (!supabaseAdmin) {
      console.error('Supabase admin client not available');
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }
    
    const body = await request.json();
    console.log('받은 데이터:', { name: body.name, description: body.description, contentLength: body.content?.length });
    const { name, description, content, variables } = body;

    if (!name || !content) {
      return NextResponse.json({ error: '필수 필드가 누락되었습니다.' }, { status: 400 });
    }

    console.log('Supabase insert 시작');
    
    // UTF-8을 지원하는 base64 인코딩
    const encodedContent = Buffer.from(content, 'utf8').toString('base64');
    
    const insertData = {
      name,
      description: description || '',
      file_data: encodedContent,
      file_type: 'text/markdown',
      file_name: `${name}.md`,
      created_at: new Date().toISOString()
    };
    console.log('삽입할 데이터:', { ...insertData, file_data: '[base64 encoded]' });
    
    const { data: template, error } = await supabaseAdmin
      .from('contract_templates')
      .insert(insertData)
      .select()
      .single();
      
    console.log('Supabase insert 결과:', { template, error });

    if (error) {
      logger.error('템플릿 저장 오류:', error);
      console.error('Supabase 오류 상세:', error);
      return NextResponse.json({ 
        error: '템플릿 저장에 실패했습니다.', 
        details: error.message 
      }, { status: 500 });
    }

    return NextResponse.json({ template });
  } catch (error) {
    logger.error('템플릿 저장 오류:', error);
    console.error('템플릿 저장 catch 오류:', error);
    return NextResponse.json({ 
      error: '서버 오류가 발생했습니다.', 
      details: error instanceof Error ? error.message : '알 수 없는 오류'
    }, { status: 500 });
  }
}
