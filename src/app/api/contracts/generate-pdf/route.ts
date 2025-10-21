import { NextRequest, NextResponse } from 'next/server';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';

export async function POST(request: NextRequest) {
  let browser;
  
  // 배포환경에서 타임아웃 설정
  const timeout = process.env.NODE_ENV === 'production' ? 25000 : 30000;
  
  try {
    const { content } = await request.json();

    if (!content) {
      return NextResponse.json({ error: '생성할 내용이 없습니다.' }, { status: 400 });
    }

  // 개발 환경에서는 HTML 반환, 프로덕션에서는 Puppeteer 사용
  if (process.env.NODE_ENV === 'development') {
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>계약서</title>
  <style>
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
      font-family: 'Noto Sans KR', 'Malgun Gothic', sans-serif; 
      line-height: 1.8; 
      color: #000; 
      font-size: 16px; 
      margin: 0; 
      padding: 0; 
      max-width: 100%;
      width: 100%;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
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

    /* 일반 변수 스타일 */
    .siginaure__wrapper{
      display: flex !important;
      justify-content: center !important;
      align-items: center !important;
      gap: 1rem !important;
      margin: 2rem 0 !important;
      padding: 1rem 0 !important;
      width: 100% !important;
    }
    table { width: 100%; border-collapse: collapse; margin: 1em 0; font-size: 14px; }
    th, td { border: 1px solid #000; padding: 12px; text-align: left; }
    th { background-color: #f5f5f5; font-weight: bold; }
    img { max-width: 100%; height: auto; }
    .page-break { page-break-before: always; }
    @media print { 
      body { 
        -webkit-print-color-adjust: exact; 
        print-color-adjust: exact; 
      }
      .contract-content {
        margin: 0;
        padding: 0;
      }
    }
  </style>
</head>
<body>
  <div class="contract-content">${content}</div>
</body>
</html>`;

    return new NextResponse(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': 'attachment; filename="contract.html"',
        'Cache-Control': 'no-cache'
      }
    });
  }

  // 환경 설정
  const isProduction = process.env.NODE_ENV === 'production';
  
  // Puppeteer 브라우저 실행 (Vercel 최적화)
  try {
    
    browser = await puppeteer.launch({
      headless: true,
      args: isProduction 
        ? [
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
            '--max_old_space_size=4096'
          ]
        : [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--no-first-run',
            '--no-zygote',
            '--disable-gpu',
            '--font-render-hinting=none',
            '--disable-font-subpixel-positioning',
            '--disable-features=TranslateUI',
            '--disable-ipc-flooding-protection'
          ],
      executablePath: isProduction 
        ? await chromium.executablePath() 
        : undefined
    });
  } catch (puppeteerError) {
    console.error('Puppeteer 실행 실패:', puppeteerError);
    // Puppeteer 실행 실패 시 즉시 HTML fallback
    const { content: fallbackContent } = await request.json();
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>계약서</title>
  <style>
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
      font-family: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; 
      line-height: 1.6; 
      color: #000; 
      font-size: 14px; 
      margin: 0; 
      padding: 20px; 
      max-width: 100%;
      width: 100%;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
      word-wrap: break-word;
      white-space: pre-wrap;
    }
    h1, h2, h3 { color: #000; margin-top: 1.5em; margin-bottom: 0.5em; font-weight: bold; }
    h1 { font-size: 24px; border-bottom: 2px solid #000; padding-bottom: 10px; }
    h2 { font-size: 20px; }
    h3 { font-size: 18px; }
    p { margin-bottom: 1em; font-size: 14px; }
    .contract-content { 
      max-width: 100%; 
      width: 100%; 
      padding: 0;
      margin: 0;
    }
    .signature-section { margin-top: 3em; display: flex; justify-content: space-between; }
    .signature-box { width: 200px; text-align: center; }
    .signature-line { border-bottom: 1px solid #333; height: 50px; margin-bottom: 10px; }
    table { width: 100%; border-collapse: collapse; margin: 1em 0; font-size: 14px; }
    th, td { border: 1px solid #000; padding: 12px; text-align: left; }
    th { background-color: #f5f5f5; font-weight: bold; }
    img { max-width: 100%; height: auto; }
    .page-break { page-break-before: always; }
    @media print { 
      body { 
        -webkit-print-color-adjust: exact; 
        print-color-adjust: exact; 
      }
      .contract-content {
        margin: 0;
        padding: 0;
      }
    }
  </style>
</head>
<body>
  <div class="contract-content">${fallbackContent}</div>
</body>
</html>`;

    return new NextResponse(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': 'attachment; filename="contract.html"',
        'Cache-Control': 'no-cache'
      }
    });
  }

  const page = await browser.newPage();

  // 한글 폰트 지원을 위한 설정 (배포환경 최적화)
  if (!isProduction) {
    await page.evaluateOnNewDocument(() => {
      // 로컬 환경에서만 웹폰트 로딩
      const fontFace = new FontFace('Noto Sans KR', 'url(https://fonts.gstatic.com/s/notosanskr/v36/PbykFmXiEBPT4ITbgNA5Cgm20xz64px_1hVWr0wuPNGmlQNMEfD4.woff2)');
      fontFace.load().then(() => {
        document.fonts.add(fontFace);
      }).catch(() => {
        console.log('Font loading failed, using system fonts');
      });
    });
  }

    // HTML 콘텐츠 설정
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>계약서</title>
  <style>
    ${!isProduction ? `
    @font-face {
      font-family: 'Noto Sans KR';
      font-style: normal;
      font-weight: 300 700;
      font-display: swap;
      src: url('https://fonts.gstatic.com/s/notosanskr/v36/PbykFmXiEBPT4ITbgNA5Cgm20xz64px_1hVWr0wuPNGmlQNMEfD4.woff2') format('woff2');
      unicode-range: U+AC00-D7AF, U+1100-11FF, U+3130-318F, U+A960-A97F, U+D7B0-D7FF;
    }
    ` : ''}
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
      font-family: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', 'Helvetica Neue', 'Helvetica', 'Arial', sans-serif; 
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
    @media print { 
      body { 
        -webkit-print-color-adjust: exact; 
        print-color-adjust: exact; 
      }
      .contract-content {
        margin: 0;
        padding: 0;
      }
    }
  </style>
</head>
<body>
  <div class="contract-content">${content}</div>
</body>
</html>`;

    await page.setContent(html, { waitUntil: 'networkidle0' });
    
    // 한글 폰트 로딩 대기 (배포환경 최적화)
    if (!isProduction) {
      try {
        await page.evaluateHandle('document.fonts.ready');
        await page.waitForTimeout(1000);
      } catch (error) {
        console.log('Font loading timeout, continuing with system fonts');
      }
    } else {
      // 배포환경에서는 짧은 대기 시간만 적용
      await page.waitForTimeout(500);
    }
    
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
        headerTemplate: '',
        footerTemplate: ''
      }),
      new Promise((_, reject) => 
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
    console.error('PDF 생성 오류:', error);
    
    // Puppeteer 실패 시 HTML fallback
    console.log('Puppeteer 실패, HTML fallback 제공');
    
    // 에러 로깅을 위한 추가 정보
    const isProd = process.env.NODE_ENV === 'production';
    if (isProd) {
      console.error('Production error details:', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        timestamp: new Date().toISOString()
      });
    }
    
    // content 변수를 다시 받아서 사용
    const { content: fallbackContent } = await request.json();
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>계약서</title>
  <style>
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
      font-family: 'Noto Sans KR', 'Malgun Gothic', sans-serif; 
      line-height: 1.8; 
      color: #000; 
      font-size: 16px; 
      margin: 0; 
      padding: 0; 
      max-width: 100%;
      width: 100%;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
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
    table { width: 100%; border-collapse: collapse; margin: 1em 0; font-size: 14px; }
    th, td { border: 1px solid #000; padding: 12px; text-align: left; }
    th { background-color: #f5f5f5; font-weight: bold; }
    img { max-width: 100%; height: auto; }
    .page-break { page-break-before: always; }
    @media print { 
      body { 
        -webkit-print-color-adjust: exact; 
        print-color-adjust: exact; 
      }
      .contract-content {
        margin: 0;
        padding: 0;
      }
    }
  </style>
</head>
<body>
  <div class="contract-content">${fallbackContent}</div>
</body>
</html>`;

    return new NextResponse(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': 'attachment; filename="contract.html"',
        'Cache-Control': 'no-cache'
      }
    });
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}