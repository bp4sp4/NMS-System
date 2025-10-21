import { NextRequest, NextResponse } from 'next/server';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';

// Noto Sans KR 웹 폰트 URL (Vercel 환경에서 안정적 로딩을 위해 사용)
const NotoSansKRFontUrl = 'https://fonts.gstatic.com/s/notosanskr/v36/PbykFmXiEBPT4ITbgNA5Cgm20xz64px_1hVWr0wuPNGmlQSt5NMEfD4.woff2';

export async function POST(request: NextRequest) {
  let browser;
  
  // 배포환경에서 타임아웃 설정 (Vercel의 60초 제한에 맞춰 45초로 여유 있게 설정)
  const timeout = process.env.NODE_ENV === 'production' ? 45000 : 30000;
  const isProduction = process.env.NODE_ENV === 'production';
  
  try {
    const { content } = await request.json();

    if (!content) {
      return NextResponse.json({ error: '생성할 내용이 없습니다.' }, { status: 400 });
    }

    // 디버깅: 전달받은 content 로깅 (개발환경에서만)
    if (process.env.NODE_ENV === 'development') {
      console.log('=== PDF 생성 요청 Content 디버깅 ===');
      console.log('Content 길이:', content.length);
      console.log('Content 미리보기 (처음 500자):', content.substring(0, 500));
      console.log('Content 미리보기 (마지막 500자):', content.substring(Math.max(0, content.length - 500)));
      
      // 제목과 조항 검색
      const hasTitle = content.includes('근로계약서') || content.includes('계약서');
      const hasArticle1 = content.includes('제1조') || content.includes('계약기간');
      const hasArticle2 = content.includes('제2조') || content.includes('수습기간');
      
      console.log('제목 포함 여부:', hasTitle);
      console.log('제1조 포함 여부:', hasArticle1);
      console.log('제2조 포함 여부:', hasArticle2);
      console.log('=====================================');
    }

    // PDF 렌더링에 사용될 CSS와 HTML 콘텐츠를 정의합니다.
    // 개발환경과 프로덕션 환경 모두에서 한글 폰트 지원을 위한 @font-face를 포함했습니다.
    const cssStyles = `
      @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@300;400;500;700&display=swap');
      @font-face {
        font-family: 'Noto Sans KR';
        font-style: normal;
        font-weight: 300 700;
        font-display: swap;
        src: url('${NotoSansKRFontUrl}') format('woff2');
        unicode-range: U+AC00-D7AF, U+1100-11FF, U+3130-318F, U+A960-A97F, U+D7B0-D7FF;
      }
      @font-face {
        font-family: 'Noto Sans KR Fallback';
        font-style: normal;
        font-weight: 300 700;
        src: local('Malgun Gothic'), local('Apple SD Gothic Neo'), local('Helvetica Neue'), local('Arial'), sans-serif;
        unicode-range: U+AC00-D7AF, U+1100-11FF, U+3130-318F, U+A960-A97F, U+D7B0-D7FF;
      }
      @page { 
        margin: 0.5cm; 
        size: A4; 
      }
      * {
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }
      body { 
        /* 한글 폰트 지원을 위한 강화된 폰트 패밀리 설정 */
        font-family: 'Noto Sans KR', 'Noto Sans KR Fallback', 'Malgun Gothic', 'Apple SD Gothic Neo', 'Helvetica Neue', 'Helvetica', 'Arial', sans-serif; 
        line-height: 1.8; 
        color: #000; 
        font-size: 16px; 
        margin: 0; 
        padding: 0; 
        max-width: 100%;
        width: 100%;
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
        font-display: swap;
        /* 한글 렌더링 최적화 */
        text-rendering: optimizeLegibility;
        font-feature-settings: "kern" 1;
      }
      strong {
        font-weight: bold;
        font-size: 23px;
      }
      h1, h2, h3 { color: #000; margin-top: 1.5em; margin-bottom: 0.5em; font-weight: bold; }
      h1 { font-size: 28px; border-bottom: 2px solid #000; padding-bottom: 10px; }
      h2 { font-size: 22px; }
      h3 { font-size: 20px; }
      p { margin-bottom: 1em; font-size: 16px; }
      .contract-content { 
        max-width: 100%; 
        width: 100%; 
        padding: 0;
        margin: 0;
      }
      .signature-section { margin-top: 3em; display: flex; justify-content: space-between; }
      .signature-box { width: 200px; text-align: center; }
      .signature-line { border-bottom: 1px solid #333; height: 50px; margin-bottom: 10px; }
      
      .siginaure__wrapper {
        display: flex !important;
        justify-content: center !important;
        align-items: center !important;
        gap: 1rem !important;
        margin: 2rem 0 !important;
        padding: 1rem 0 !important;
        width: 100% !important;
      }

      /* 서명 그룹 내 변수들이 각각 다른 각도로 회전 */
      .signature-group .signature-variable:nth-child(1) {
        transform: rotate(1deg) !important;
      }

      .signature-group .signature-variable:nth-child(2) {
        transform: rotate(-1deg) !important;
      }

      .signature-group .signature-variable:nth-child(3) {
        transform: rotate(0.5deg) !important;
      }
      
      table { width: 100%; border-collapse: collapse; margin: 1em 0; font-size: 14px; }
      th, td { border: 1px solid #000; padding: 12px; text-align: left; }
      th { background-color: #f5f5f5; font-weight: bold; }
      img { max-width: 100%; height: auto; }
      .page-break { page-break-before: always; }
      
      /* 숨겨진 요소 강제 표시 */
      .hidden, [style*="display: none"], [style*="visibility: hidden"] {
        display: block !important;
        visibility: visible !important;
      }
      
      /* 제목 스타일 강화 */
      h1, .title, .contract-title {
        font-size: 28px !important;
        font-weight: bold !important;
        text-align: center !important;
        margin: 20px 0 !important;
        padding: 10px 0 !important;
        border-bottom: 2px solid #000 !important;
        display: block !important;
        visibility: visible !important;
      }
      
      @media print { 
        body { 
          -webkit-print-color-adjust: exact; 
          print-color-adjust: exact; 
        }
        .contract-content {
          margin: 0;
          padding: 0;
        }
        
        /* 인쇄 시에도 모든 요소 표시 */
        * {
          display: block !important;
          visibility: visible !important;
        }
      }
    `;

    const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>계약서</title>
  <style>${cssStyles}</style>
  <script>
    // 개발환경에서 폰트 로딩 보장
    if (typeof document !== 'undefined') {
      document.addEventListener('DOMContentLoaded', function() {
        // 폰트 로딩 상태 확인
        if (document.fonts && document.fonts.ready) {
          document.fonts.ready.then(function() {
            console.log('Fonts loaded successfully');
          }).catch(function(error) {
            console.log('Font loading failed:', error);
          });
        }
      });
    }
  </script>
</head>
<body>
  <div class="contract-content">${content}</div>
</body>
</html>`;

    // 개발 환경과 로컬 환경에서는 HTML 반환 (PDF 변환 과정을 건너뛰고 디버깅을 쉽게 함)
    if (process.env.NODE_ENV === 'development' || process.env.NODE_ENV !== 'production') {
      return new NextResponse(htmlContent, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': 'attachment; filename="contract.html"',
          'Cache-Control': 'no-cache'
        }
      });
    }

    // --- 프로덕션 환경: Puppeteer PDF 생성 로직 ---
    
    // Puppeteer 브라우저 실행 (Vercel 최적화)
    browser = await puppeteer.launch({
      headless: true,
      args: [
        ...chromium.args,
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--disable-gpu',
        '--disable-web-security',
        '--disable-features=TranslateUI',
        '--disable-ipc-flooding-protection',
        '--memory-pressure-off',
        '--max_old_space_size=4096',
        '--font-render-hinting=none', // 폰트 렌더링 안정화
        '--disable-font-subpixel-positioning'
      ],
      executablePath: await chromium.executablePath() 
    });
    
    const page = await browser.newPage();
    
    // HTML 콘텐츠 설정 및 폰트 로딩 대기
    await page.setContent(htmlContent, { 
      waitUntil: 'networkidle0' // 모든 네트워크 활동이 멈출 때까지 대기 (폰트 로딩 포함)
    });
    
    // 폰트 로딩 대기 (배포환경에서 안정적인 방식)
    try {
      await page.evaluate(() => {
        return document.fonts ? document.fonts.ready : Promise.resolve();
      });
    } catch (fontError) {
      console.log('Font loading check failed, continuing...');
    }
    
    // 추가적인 안정화를 위해 짧게 대기 (웹 폰트 렌더링 보장)
    await new Promise(resolve => setTimeout(resolve, 1000)); 

    // 페이지 뷰포트 설정 (고해상도 A4 크기)
    await page.setViewport({
      width: 794,  // A4 너비 (픽셀)
      height: 1123, // A4 높이 (픽셀)
      deviceScaleFactor: 2 // 고해상도 설정
    });

    // PDF 생성 (고품질 설정, 타임아웃 적용)
    const pdfBuffer = await Promise.race([
      page.pdf({
        format: 'A4',
        margin: {
          top: '0.5cm',
          right: '0.5cm',
          bottom: '0.5cm',
          left: '0.5cm'
        },
        printBackground: true,
        preferCSSPageSize: false,
        scale: 1.0,
        displayHeaderFooter: false,
        timeout: timeout - 5000 // PDF 생성 자체 타임아웃 설정
      }),
      new Promise<Buffer>((_, reject) => 
        setTimeout(() => reject(new Error('PDF generation timeout')), timeout)
      )
    ]);

    return new NextResponse(pdfBuffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="contract.pdf"',
        'Cache-Control': 'no-cache'
      }
    });

  } catch (error) {
    console.error('PDF 생성 또는 Puppeteer 실행 오류:', error);
    
    // 오류 발생 시 content 다시 파싱
    let errorContent = '';
    try {
      const requestClone = request.clone();
      const errorData = await requestClone.json();
      errorContent = errorData.content || '';
    } catch (parseError) {
      errorContent = 'Content parsing failed';
    }
    
    // 오류 발생 시 HTML fallback 제공 (문제 진단용)
    const fallbackHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>계약서 - 오류 대체</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@300;400;500;700&display=swap');
    /* 오류 발생 시 대체용으로 최소한의 스타일만 적용하되 한글 폰트 지원 */
    body { 
      font-family: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', 'Helvetica Neue', 'Arial', sans-serif; 
      line-height: 1.6; 
      padding: 20px;
      white-space: pre-wrap;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
    }
    .error-message { color: red; margin-bottom: 20px; border: 1px solid red; padding: 10px; }
  </style>
</head>
<body>
  <div class="error-message">PDF 생성에 실패했습니다. 다음은 원본 HTML 내용입니다. (오류: ${error instanceof Error ? error.message : String(error)})</div>
  <div class="contract-content">${errorContent}</div>
</body>
</html>`;

    return new NextResponse(fallbackHtml, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': 'attachment; filename="contract_fallback.html"',
        'Cache-Control': 'no-cache'
      }
    });
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch (closeError) {
        console.error('Browser close error:', closeError);
      }
    }
  }
}