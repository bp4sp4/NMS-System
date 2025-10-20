import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';

// 템플릿 필드 수정
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; fieldId: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    const { id: templateId, fieldId } = await params;
    const body = await request.json();

    // 기존 템플릿과 필드 조회
    const { data: template, error: fetchError } = await supabaseAdmin
      .from('contract_templates')
      .select('template_fields')
      .eq('id', templateId)
      .single();

    if (fetchError) {
      logger.error('Failed to fetch template:', fetchError);
      return NextResponse.json({ error: 'Failed to fetch template' }, { status: 500 });
    }

    const existingFields = template.template_fields || [];
    const fieldIndex = existingFields.findIndex((field: any) => field.id === fieldId);

    if (fieldIndex === -1) {
      return NextResponse.json({ error: 'Field not found' }, { status: 404 });
    }

    // 필드 업데이트
    const updatedFields = [...existingFields];
    updatedFields[fieldIndex] = {
      ...updatedFields[fieldIndex],
      field_name: body.field_name,
      field_label: body.field_label,
      field_type: body.field_type,
      position_x: body.position_x,
      position_y: body.position_y,
      width: body.width,
      height: body.height,
      font_size: body.font_size,
      page_number: body.page_number,
      is_required: body.is_required,
      default_value: body.default_value,
      updated_at: new Date().toISOString(),
    };

    // 템플릿 업데이트
    const { data: updatedTemplate, error: updateError } = await supabaseAdmin
      .from('contract_templates')
      .update({ template_fields: updatedFields })
      .eq('id', templateId)
      .select('template_fields')
      .single();

    if (updateError) {
      logger.error('Failed to update template fields:', updateError);
      return NextResponse.json({ error: 'Failed to update template fields' }, { status: 500 });
    }

    return NextResponse.json({ field: updatedFields[fieldIndex] });
  } catch (error) {
    logger.error('Template field update error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// 템플릿 필드 삭제
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; fieldId: string }> }
) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    const { id: templateId, fieldId } = await params;

    // 기존 템플릿과 필드 조회
    const { data: template, error: fetchError } = await supabaseAdmin
      .from('contract_templates')
      .select('template_fields')
      .eq('id', templateId)
      .single();

    if (fetchError) {
      logger.error('Failed to fetch template:', fetchError);
      return NextResponse.json({ error: 'Failed to fetch template' }, { status: 500 });
    }

    const existingFields = template.template_fields || [];
    const updatedFields = existingFields.filter((field: any) => field.id !== fieldId);

    // 템플릿 업데이트
    const { error: updateError } = await supabaseAdmin
      .from('contract_templates')
      .update({ template_fields: updatedFields })
      .eq('id', templateId);

    if (updateError) {
      logger.error('Failed to update template fields:', updateError);
      return NextResponse.json({ error: 'Failed to update template fields' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('Template field deletion error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
