import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import puppeteer from 'puppeteer';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

    const { id } = await params;
    
    // 계약서 조회
    const { data: contract, error } = await supabaseAdmin
      .from('contracts')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      logger.error('계약서 조회 오류:', error);
      return NextResponse.json({ error: '계약서를 찾을 수 없습니다.' }, { status: 404 });
    }

    // 권한 확인: 경영지원본부가 아니고 본인이 생성한 계약서가 아닌 경우 접근 거부
    const isManagementSupport = user.branch === '경영지원본부';
    if (!isManagementSupport && contract.applicant_id !== user.id) {
      return NextResponse.json({ error: '이 계약서에 접근할 권한이 없습니다.' }, { status: 403 });
    }

    // HTML을 PDF로 변환 (하이라이트 제거)
    let cleanContent = contract.rendered_content || '';
    
    // 모든 인라인 스타일 완전 제거
    cleanContent = cleanContent.replace(/\s*style="[^"]*"/g, '');
    
    // 모든 클래스 속성 제거 (하이라이트 관련 클래스들)
    cleanContent = cleanContent.replace(/\s*class="[^"]*"/g, '');
    
    // 특정 하이라이트 관련 태그나 속성들 제거
    cleanContent = cleanContent.replace(/<span[^>]*>/g, '<span>');
    cleanContent = cleanContent.replace(/<div[^>]*>/g, '<div>');
    cleanContent = cleanContent.replace(/<p[^>]*>/g, '<p>');
    
    // 빈 태그 정리
    cleanContent = cleanContent.replace(/\s+/g, ' ');
    cleanContent = cleanContent.trim();
    
    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>${contract.title || '계약서'}</title>
        <style>
          /* 전체 리셋 */
          * {
            background: transparent !important;
            background-color: transparent !important;
            
            outline: none !important;
            box-shadow: none !important;
            color: #000000 !important;
          }
          
          body {
            font-family: 'Noto Sans KR', sans-serif;
            line-height: 1.6;
            margin: 20px;
            color: #000000 !important;
            background: white !important;
          }
          
          .contract-header {
            text-align: center;
            margin-bottom: 30px;
            border-bottom: 2px solid #000000 !important;
            padding-bottom: 20px;
            background: transparent !important;
          }
          
          .contract-content {
            margin: 20px 0;
            background: transparent !important;
          }
          
          .signature-section {
            margin-top: 50px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            background: transparent !important;
          }
          
          .signature-box {
            text-align: center;
            border: 1px solid #000000 !important;
            padding: 20px;
            min-width: 150px;
            background: transparent !important;
          }
          
          .signature-line {
            border-bottom: 1px solid #000000 !important;
            margin: 20px 0 10px 0;
            height: 30px;
            background: transparent !important;
          }
          
          img {
            max-width: 100px;
            max-height: 50px;
            object-fit: contain;
          }
          
          /* 모든 텍스트 요소를 검정색으로 강제 설정 */
          h1, h2, h3, h4, h5, h6, p, span, div, td, th, li, a {
            color: #000000 !important;
            background: transparent !important;
          }
          
          /* 테이블 스타일 - 테두리 강제 적용 */
          table {
            border-collapse: collapse !important;
            border: 1px solid #000000 !important;
            width: 100% !important;
          }
          
          td, th {
            border: 1px solid #000000 !important;
            padding: 8px !important;
            background: transparent !important;
            color: #000000 !important;
          }
          
          /* 테이블 헤더 배경색 제거 */
          th {
            background: transparent !important;
            background-color: transparent !important;
            font-weight: bold !important;
          }
        </style>
      </head>
      <body>
        <div class="contract-header">
          <h1>${contract.title || '계약서'}</h1>
          <p>계약번호: ${contract.contract_number}</p>
        </div>
        <div class="contract-content">
          ${cleanContent}
        </div>
      </body>
      </html>
    `;

    // Puppeteer를 사용하여 PDF 생성
    const browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    
    const page = await browser.newPage();
    await page.setContent(htmlContent, { waitUntil: 'networkidle0' });
    
    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: {
        top: '20mm',
        right: '20mm',
        bottom: '20mm',
        left: '20mm'
      }
    });
    
    await browser.close();

    // PDF 응답 반환
    // 파일명에 비ASCII 문자가 있으면 헤더 생성 시 ByteString 오류가 발생하므로 안전하게 인코딩
    const rawTitle = contract.title || 'contract';
    const rawNumber = contract.contract_number || 'pdf';
    const safeTitle = rawTitle
      .normalize('NFKD')
      .replace(/[^\w.-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '') || 'contract';
    const safeNumber = rawNumber
      .normalize('NFKD')
      .replace(/[^\w.-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '') || 'pdf';
    const safeFileName = `${safeTitle}_${safeNumber}.pdf`;
    const encodedFileName = encodeURIComponent(safeFileName);

    const pdfBytes = pdfBuffer instanceof Uint8Array ? pdfBuffer : new Uint8Array(pdfBuffer);

    // Uint8Array를 ArrayBuffer로 변환하여 Blob 생성
    const arrayBuffer = pdfBytes.buffer.slice(
      pdfBytes.byteOffset,
      pdfBytes.byteOffset + pdfBytes.byteLength
    ) as ArrayBuffer;
    const pdfBlob = new Blob([arrayBuffer], { type: 'application/pdf' });

    return new Response(pdfBlob, {
      headers: {
        'Content-Type': 'application/pdf',
        // 미리보기 용도이므로 inline 지정 (파일명은 fallback로 제공)
        'Content-Disposition': `inline; filename="${safeFileName}"; filename*=UTF-8''${encodedFileName}`,
        'Content-Length': pdfBytes.length.toString(),
      },
    });

  } catch (error) {
    logger.error('PDF 생성 오류:', error);
    return NextResponse.json({ error: 'PDF 생성 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
