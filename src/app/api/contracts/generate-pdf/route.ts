import { NextRequest, NextResponse } from 'next/server';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';

export async function POST(request: NextRequest) {
  let browser: any;
  
  // 배포환경에서 타임아웃 설정 (더 길게 설정하여 안정성 확보)
  const timeout = process.env.NODE_ENV === 'production' ? 35000 : 30000;
  const isProduction = process.env.NODE_ENV === 'production';
  
  // JSON body를 한 번만 파싱하도록 변경
  const body = await request.json();
  const content = body?.content;

  if (!content) {
    return NextResponse.json({ error: '생성할 내용이 없습니다.' }, { status: 400 });
  }

  // 개발 환경에서는 HTML 반환 (기존 로직 유지)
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

  // 이제부터 PDF 생성 로직 (배포 환경)
  
  try {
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
        '--font-render-hinting=none',
        '--disable-font-subpixel-positioning',
        '--disable-features=TranslateUI',
        '--disable-ipc-flooding-protection',
        '--memory-pressure-off',
        '--max_old_space_size=4096'
      ],
      executablePath: await chromium.executablePath()
    });

    const page = await browser.newPage();

    // HTML 콘텐츠 설정
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>계약서</title>
  <style>
    @font-face {
      font-family: 'Noto Sans KR';
      font-style: normal;
      font-weight: 300 700;
      font-display: swap;
      src: url('https://fonts.gstatic.com/s/notosanskr/v36/PbykFmXiEBPT4ITbgNA5Cgm20xz64px_1hVWr0wuPNGmlQNMEfD4.woff2') format('woff2');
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
    
    // 폰트 로딩 대기
    try {
      await page.waitForSelector('.contract-content', { timeout: 10000 });
      await new Promise(resolve => setTimeout(resolve, 2000));
    } catch (error) {
      console.warn('페이지 로드 또는 추가 대기 시간 초과:', error);
    }
    
    // 페이지 뷰포트 설정
    await page.setViewport({
      width: 794,
      height: 1123,
      deviceScaleFactor: 2
    });

    // PDF 생성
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
    console.error('PDF 생성 오류:', error);
    
    // 에러 발생 시 HTML fallback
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
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}