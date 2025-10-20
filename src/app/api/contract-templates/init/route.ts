import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import fs from 'fs';
import path from 'path';

// public 폴더의 DOCX 파일들을 템플릿으로 등록
export async function POST() {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }
    
    // public 폴더 경로
    const publicPath = path.join(process.cwd(), 'public');
    
    // 등록할 템플릿 파일들
    const templateFiles = [
      {
        name: '근로계약서',
        fileName: '근로계약서.docx',
        description: '표준 근로계약서 템플릿'
      },
      {
        name: '입사시 작성서류',
        fileName: '입사시 작성서류(근로계약서 외).docx',
        description: '입사시 작성서류 템플릿 (근로계약서 외)'
      }
    ];

    const results: Array<{ name: string; action: string; data: any }> = [];

    for (const template of templateFiles) {
      const filePath = path.join(publicPath, template.fileName);
      
      // 파일이 존재하는지 확인
      if (!fs.existsSync(filePath)) {
        logger.warn(`파일을 찾을 수 없습니다: ${template.fileName}`);
        continue;
      }

      // 파일을 base64로 인코딩
      const fileBuffer = fs.readFileSync(filePath);
      const fileData = fileBuffer.toString('base64');

      // 기존 템플릿이 있는지 확인
      const { data: existingTemplate } = await supabaseAdmin
        .from('contract_templates')
        .select('id')
        .eq('name', template.name)
        .single();

      if (existingTemplate) {
        // 기존 템플릿 업데이트
        const { data, error } = await supabaseAdmin
          .from('contract_templates')
          .update({
            file_data: fileData,
            file_name: template.fileName,
            description: template.description,
            updated_at: new Date().toISOString()
          })
          .eq('id', existingTemplate.id)
          .select()
          .single();

        if (error) {
          logger.error(`템플릿 업데이트 오류 (${template.name}):`, error);
        } else {
          results.push({ name: template.name, action: 'updated', data });
        }
      } else {
        // 새 템플릿 생성
        const { data, error } = await supabaseAdmin
          .from('contract_templates')
          .insert({
            name: template.name,
            description: template.description,
            file_data: fileData,
            file_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            file_name: template.fileName,
            created_at: new Date().toISOString()
          })
          .select()
          .single();

        if (error) {
          logger.error(`템플릿 생성 오류 (${template.name}):`, error);
        } else {
          results.push({ name: template.name, action: 'created', data });
        }
      }
    }

    return NextResponse.json({ 
      message: '템플릿 초기화 완료',
      results 
    });
  } catch (error) {
    logger.error('템플릿 초기화 오류:', error);
    return NextResponse.json({ error: '템플릿 초기화에 실패했습니다.' }, { status: 500 });
  }
}
