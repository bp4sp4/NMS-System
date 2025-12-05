import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';

// 프론트엔드에서 전송받은 Field 타입
interface FieldData {
  id: number | string;
  type: 'text' | 'signature';
  x: number; 
  y: number; 
  width: number;
  height: number;
  page?: number;
}

// PDF 뷰어의 픽셀 좌표를 PDF의 내부 단위(포인트)로 변환하는 함수
// 이 변환은 PDF 페이지 크기와 뷰어 캔버스의 크기에 따라 다릅니다.
// 예시: 뷰어 너비 800px이 실제 PDF의 너비 612pt(A4)와 매핑된다고 가정
const VIEWER_WIDTH = 800; 
const PDF_A4_WIDTH_PT = 612; // A4 가로 612, 세로 792

const convertPixelToPoint = (pixel: number, viewerWidth: number = VIEWER_WIDTH) => {
  // 픽셀 비율: viewerWidth / 612pt
  const point = pixel * (PDF_A4_WIDTH_PT / viewerWidth);
  return point;
};

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { fields, pdfBase64, viewerWidth = VIEWER_WIDTH } = body;

    if (!fields || !Array.isArray(fields) || fields.length === 0) {
      return NextResponse.json({ 
        error: '필드 데이터가 필요합니다.' 
      }, { status: 400 });
    }

    if (!pdfBase64) {
      return NextResponse.json({ 
        error: 'PDF 데이터가 필요합니다.' 
      }, { status: 400 });
    }

    // pdf-lib 동적 import (필요시 설치: npm install pdf-lib)
    let PDFDocument: any;
    try {
      const pdfLib = await import('pdf-lib');
      PDFDocument = pdfLib.PDFDocument;
    } catch (error) {
      logger.error('pdf-lib import 오류:', error);
      return NextResponse.json({ 
        error: 'PDF 라이브러리를 불러올 수 없습니다. pdf-lib 패키지가 설치되어 있는지 확인해주세요.' 
      }, { status: 500 });
    }

    // base64를 Uint8Array로 변환
    const binaryString = atob(pdfBase64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    // PDF 문서 로드
    const pdfDoc = await PDFDocument.load(bytes);

    // 필드 데이터 처리
    const fieldData: FieldData[] = fields;
    
    // 각 페이지에 필드 추가
    const pages = pdfDoc.getPages();
    
    fieldData.forEach((field, index) => {
      const pageIndex = field.page || 0;
      if (pageIndex >= pages.length) {
        logger.warn(`페이지 인덱스 ${pageIndex}가 범위를 벗어났습니다.`);
        return;
      }

      const page = pages[pageIndex];
      const { height: pageHeight } = page.getSize();
      const form = pdfDoc.getForm();

      // 1. 픽셀 좌표를 PDF 포인트 좌표로 변환
      const xPt = convertPixelToPoint(field.x, viewerWidth);
      const widthPt = convertPixelToPoint(field.width, viewerWidth);
      const heightPt = convertPixelToPoint(field.height, viewerWidth);

      // 2. Y 좌표 변환 (PDF 좌표 시스템은 왼쪽 하단이 (0,0))
      // 프론트엔드의 (왼쪽 상단 기준) Y 좌표를 (왼쪽 하단 기준) Y 좌표로 변환
      const yPt = pageHeight - (convertPixelToPoint(field.y, viewerWidth) + heightPt);

      if (field.type === 'text') {
        try {
          const textField = form.createTextField(`Field_${field.id}`);
          textField.setText(`입력 필드 ${index + 1}`);
          textField.addToPage(page, {
            x: xPt,
            y: yPt,
            width: widthPt,
            height: heightPt,
            borderWidth: 1,
            borderColor: { r: 0.2, g: 0.4, b: 0.8 }, // 파란색 테두리
            backgroundColor: { r: 0.95, g: 0.95, b: 0.95 }, // 회색 배경
          });
          textField.setFontSize(12);
        } catch (error) {
          logger.error(`필드 ${field.id} 생성 오류:`, error);
        }
      } else if (field.type === 'signature') {
        // 서명 필드는 텍스트 필드로 대체 (pdf-lib에서 서명 필드는 복잡)
        try {
          const textField = form.createTextField(`Signature_${field.id}`);
          textField.setText('서명');
          textField.addToPage(page, {
            x: xPt,
            y: yPt,
            width: widthPt,
            height: heightPt,
            borderWidth: 1,
            borderColor: { r: 0.8, g: 0.2, b: 0.2 }, // 빨간색 테두리
            backgroundColor: { r: 1, g: 1, b: 0.9 }, // 연한 노란색 배경
          });
          textField.setFontSize(12);
        } catch (error) {
          logger.error(`서명 필드 ${field.id} 생성 오류:`, error);
        }
      }
    });

    // 수정된 PDF 저장
    const pdfBytes = await pdfDoc.save();
    
    // base64로 변환하여 반환
    const base64 = btoa(
      Array.from(new Uint8Array(pdfBytes))
        .map(byte => String.fromCharCode(byte))
        .join('')
    );

    logger.log(`PDF에 ${fieldData.length}개의 필드가 성공적으로 추가되었습니다.`);

    return NextResponse.json({ 
      success: true,
      pdfBase64: base64,
      message: `${fieldData.length}개의 필드가 추가되었습니다.`
    });
  } catch (error) {
    logger.error('PDF 필드 추가 오류:', error);
    return NextResponse.json({ 
      error: 'PDF에 필드를 추가하는 중 오류가 발생했습니다.',
      details: error instanceof Error ? error.message : '알 수 없는 오류'
    }, { status: 500 });
  }
}


