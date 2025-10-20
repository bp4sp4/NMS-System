import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';

// 템플릿 필드 목록 조회
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    const { id } = await params;

    const { data: template, error } = await supabaseAdmin
      .from('contract_templates')
      .select('template_fields')
      .eq('id', id)
      .single();

    if (error) {
      logger.error('Failed to fetch template:', error);
      return NextResponse.json({ error: 'Failed to fetch template' }, { status: 500 });
    }

    const fields = template.template_fields || [];
    return NextResponse.json({ fields });
  } catch (error) {
    logger.error('Template fields fetch error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// 새 템플릿 필드 생성
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!supabaseAdmin) {
      logger.error('Supabase admin client not available');
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    const { id } = await params;
    const body = await request.json();
    
    logger.info('Creating template field:', { templateId: id, body });

    // 기존 템플릿과 필드 조회
    const { data: template, error: fetchError } = await supabaseAdmin
      .from('contract_templates')
      .select('template_fields')
      .eq('id', id)
      .single();

    if (fetchError) {
      logger.error('Failed to fetch template:', fetchError);
      return NextResponse.json({ error: 'Failed to fetch template' }, { status: 500 });
    }

    // 새 필드 생성
    const newField = {
      id: crypto.randomUUID(),
      field_name: body.field_name,
      field_label: body.field_label,
      field_type: body.field_type || 'text',
      position_x: body.position_x || 0,
      position_y: body.position_y || 0,
      width: body.width || 100,
      height: body.height || 30,
      font_size: body.font_size || 12,
      page_number: body.page_number || 1,
      is_required: body.is_required || false,
      default_value: body.default_value || null,
      created_at: new Date().toISOString(),
    };

    // 기존 필드 배열에 새 필드 추가
    const existingFields = template.template_fields || [];
    const updatedFields = [...existingFields, newField];

    logger.info('Updated fields:', updatedFields);

    // 템플릿 업데이트
    const { data: updatedTemplate, error: updateError } = await supabaseAdmin
      .from('contract_templates')
      .update({ template_fields: updatedFields })
      .eq('id', id)
      .select('template_fields')
      .single();

    if (updateError) {
      logger.error('Failed to update template fields:', updateError);
      return NextResponse.json({ 
        error: 'Failed to update template fields', 
        details: updateError.message,
        code: updateError.code 
      }, { status: 500 });
    }

    logger.info('Template field created successfully:', newField);
    return NextResponse.json({ field: newField });
  } catch (error) {
    logger.error('Template field creation error:', error);
    return NextResponse.json({ 
      error: 'Internal server error',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 });
  }
}
