import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { logger } from "@/lib/logger";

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

// 개별 템플릿 조회
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    const { id } = await params;
    
    // 템플릿 조회
    const { data: template, error } = await supabaseAdmin
      .from('contract_templates')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      logger.error('템플릿 조회 오류:', error);
      return NextResponse.json({ error: '템플릿을 찾을 수 없습니다.' }, { status: 404 });
    }

    // 템플릿 데이터 변환
    let decodedContent = '';
    let extractedVariables: string[] = [];
    
    if (template.file_data) {
      try {
        decodedContent = Buffer.from(template.file_data, 'base64').toString('utf8');
        extractedVariables = extractVariablesFromContent(decodedContent);
      } catch (error) {
        console.error('템플릿 디코딩 오류:', error);
        decodedContent = '';
        extractedVariables = [];
      }
    }
    
    const transformedTemplate = {
      ...template,
      content: decodedContent,
      template_content: decodedContent,
      variables: extractedVariables
    };

    return NextResponse.json({ template: transformedTemplate });
  } catch (error) {
    logger.error('템플릿 조회 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

// 개별 템플릿 수정
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    const { id } = await params;
    const body = await request.json();
    const { name, description, content: templateContent, variables: templateVariables } = body;

    if (!name || !templateContent) {
      return NextResponse.json({ error: '필수 필드가 누락되었습니다.' }, { status: 400 });
    }

    // UTF-8을 지원하는 base64 인코딩
    const encodedContent = Buffer.from(templateContent, 'utf8').toString('base64');
    
    const { data: template, error } = await supabaseAdmin
      .from('contract_templates')
      .update({
        name,
        description: description || '',
        file_data: encodedContent,
        file_type: 'text/markdown',
        file_name: `${name}.md`,
        updated_at: new Date().toISOString()
      })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      logger.error('템플릿 수정 오류:', error);
      return NextResponse.json({ error: '템플릿 수정에 실패했습니다.' }, { status: 500 });
    }

    // 템플릿 데이터 변환
    let decodedContent = '';
    let extractedVariables: string[] = [];
    
    if (template.file_data) {
      try {
        decodedContent = Buffer.from(template.file_data, 'base64').toString('utf8');
        extractedVariables = extractVariablesFromContent(decodedContent);
      } catch (error) {
        console.error('템플릿 디코딩 오류:', error);
        decodedContent = '';
        extractedVariables = [];
      }
    }
    
    const transformedTemplate = {
      ...template,
      content: decodedContent,
      variables: extractedVariables
    };

    return NextResponse.json({ template: transformedTemplate });
  } catch (error) {
    logger.error('템플릿 수정 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

// 개별 템플릿 삭제
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    const { id } = await params;

    // 참조 검사: contracts에 template_id로 사용 중이면 삭제 차단
    const { count: refCount, error: refError } = await supabaseAdmin
      .from('contracts')
      .select('id', { count: 'exact', head: true })
      .eq('template_id', id);

    if (refError) {
      logger.error('템플릿 참조 검사 오류:', refError);
      return NextResponse.json({ error: '템플릿 참조 상태를 확인하지 못했습니다.' }, { status: 500 });
    }

    if ((refCount ?? 0) > 0) {
      return NextResponse.json(
        {
          error: '해당 템플릿을 사용하는 계약서가 있어 삭제할 수 없습니다.',
          referencedContracts: refCount,
        },
        { status: 400 }
      );
    }

    const { error } = await supabaseAdmin
      .from('contract_templates')
      .delete()
      .eq('id', id);

    if (error) {
      logger.error('템플릿 삭제 오류:', error);
      return NextResponse.json({ error: '템플릿 삭제에 실패했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('템플릿 삭제 오류:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}