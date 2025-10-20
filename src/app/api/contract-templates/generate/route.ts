import { NextRequest, NextResponse } from 'next/server';
import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';

export async function POST(request: NextRequest) {
  try {
    const { templateId, fieldData } = await request.json();

    if (!templateId || !fieldData) {
      return NextResponse.json(
        { error: '템플릿 ID와 필드 데이터가 필요합니다.' },
        { status: 400 }
      );
    }

    // 템플릿 데이터 가져오기
    const templateResponse = await fetch(`${process.env.NEXT_PUBLIC_SITE_URL}/api/contract-templates/${templateId}`);
    if (!templateResponse.ok) {
      throw new Error('템플릿을 찾을 수 없습니다.');
    }
    
    const templateData = await templateResponse.json();
    const template = templateData.template;

    if (!template || !template.file_data) {
      throw new Error('템플릿 파일 데이터가 없습니다.');
    }

    // Base64 데이터를 Buffer로 변환
    const templateBuffer = Buffer.from(template.file_data, 'base64');

    // Docxtemplater로 템플릿 처리
    const zip = new PizZip(templateBuffer);
    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
    });

    // 필드 데이터 설정
    doc.setData(fieldData);

    try {
      // 템플릿 렌더링
      doc.render();
    } catch (error) {
      console.error('Docxtemplater 렌더링 오류:', error);
      return NextResponse.json(
        { error: '템플릿 렌더링 중 오류가 발생했습니다.', details: error instanceof Error ? error.message : '알 수 없는 오류' },
        { status: 500 }
      );
    }

    // 결과 문서 생성
    const buf = doc.getZip().generate({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: {
        level: 4,
      },
    });

    // Base64로 인코딩하여 반환
    const base64Result = buf.toString('base64');

    return NextResponse.json({
      success: true,
      document: base64Result,
      filename: `generated_${template.name}_${new Date().getTime()}.docx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    });

  } catch (error) {
    console.error('문서 생성 오류:', error);
    return NextResponse.json(
      { 
        error: '문서 생성 중 오류가 발생했습니다.', 
        details: error instanceof Error ? error.message : '알 수 없는 오류'
      },
      { status: 500 }
    );
  }
}

