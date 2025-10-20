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
    
    const { data: templates, error } = await supabaseAdmin
      .from('contract_templates')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('템플릿 조회 오류:', error);
      return NextResponse.json({ error: '템플릿을 불러오는데 실패했습니다.' }, { status: 500 });
    }

    // 템플릿 데이터 변환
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
        variables
      };
    }) || [];

    return NextResponse.json({ templates: transformedTemplates });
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
