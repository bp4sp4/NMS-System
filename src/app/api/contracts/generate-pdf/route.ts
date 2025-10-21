import { NextRequest, NextResponse } from 'next/server';
import puppeteer from 'puppeteer';

export async function POST(request: NextRequest) {
  let browser;
  
  try {
    const { content } = await request.json();

    if (!content) {
      return NextResponse.json({ error: '생성할 내용이 없습니다.' }, { status: 400 });
    }

  // 개발 환경에서는 Puppeteer 대신 HTML 반환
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
    
    /* 서명 그룹 스타일 - 웹페이지와 동일하게 */
    .signature-group {
      display: flex !important;
      flex-direction: row !important;
      align-items: center !important;
      justify-content: center !important;
      gap: 1rem !important;
      margin: 1rem 0 !important;
      width: 100% !important;
      flex-wrap: nowrap !important;
    }

    /* 서명 변수 스타일 */
    .signature-variable {
      display: inline-block !important;
      width: 100px !important;
      height: 30px !important;
      min-width: 100px !important;
      min-height: 30px !important;
      max-width: 100px !important;
      max-height: 30px !important;
      border: 2px dashed #d1d5db !important;
      border-radius: 0.375rem !important;
      background: #f9fafb !important;
      color: #6b7280 !important;
      font-size: 0.6rem !important;
      text-align: center !important;
      line-height: 26px !important;
      margin: 0 !important;
      transform: rotate(-2deg) !important;
      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1) !important;
      overflow: hidden !important;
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

    /* 일반 변수 스타일 */
    .variable {
      display: inline-block !important;
      background: linear-gradient(120deg, #fef3c7 0%, #fbbf24 50%, #fef3c7 100%) !important;
      color: #92400e !important;
      border: 2px solid #fbbf24 !important;
      border-radius: 0.375rem !important;
      padding: 0.125rem 0.375rem !important;
      margin: 0 0.125rem !important;
      font-size: 0.75rem !important;
      font-weight: 600 !important;
      transition: all 0.2s ease !important;
      cursor: pointer !important;
      position: relative !important;
      z-index: 1 !important;
      transform: rotate(-1deg) !important;
      box-shadow: 0 2px 4px rgba(245, 158, 11, 0.3) !important;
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

  // Puppeteer 브라우저 실행 (프로덕션 환경)
  browser = await puppeteer.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--no-first-run',
      '--no-zygote',
      '--disable-gpu'
    ]
  });

  const page = await browser.newPage();

    // HTML 콘텐츠 설정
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
    
    /* 서명 그룹 스타일 - 웹페이지와 동일하게 */
    .signature-group {
      display: flex !important;
      flex-direction: row !important;
      align-items: center !important;
      justify-content: center !important;
      gap: 1rem !important;
      margin: 1rem 0 !important;
      width: 100% !important;
      flex-wrap: nowrap !important;
    }

    /* 서명 변수 스타일 */
    .signature-variable {
      display: inline-block !important;
      width: 100px !important;
      height: 30px !important;
      min-width: 100px !important;
      min-height: 30px !important;
      max-width: 100px !important;
      max-height: 30px !important;
      border: 2px dashed #d1d5db !important;
      border-radius: 0.375rem !important;
      background: #f9fafb !important;
      color: #6b7280 !important;
      font-size: 0.6rem !important;
      text-align: center !important;
      line-height: 26px !important;
      margin: 0 !important;
      transform: rotate(-2deg) !important;
      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1) !important;
      overflow: hidden !important;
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

    /* 일반 변수 스타일 */
    .variable {
      display: inline-block !important;
      background: linear-gradient(120deg, #fef3c7 0%, #fbbf24 50%, #fef3c7 100%) !important;
      color: #92400e !important;
      border: 2px solid #fbbf24 !important;
      border-radius: 0.375rem !important;
      padding: 0.125rem 0.375rem !important;
      margin: 0 0.125rem !important;
      font-size: 0.75rem !important;
      font-weight: 600 !important;
      transition: all 0.2s ease !important;
      cursor: pointer !important;
      position: relative !important;
      z-index: 1 !important;
      transform: rotate(-1deg) !important;
      box-shadow: 0 2px 4px rgba(245, 158, 11, 0.3) !important;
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
    
    // 페이지 뷰포트 설정 (고해상도 A4 크기)
    await page.setViewport({
      width: 794,  // A4 너비 (픽셀)
      height: 1123, // A4 높이 (픽셀)
      deviceScaleFactor: 2 // 고해상도 설정
    });

    // PDF 생성 (고품질 설정)
    const pdfBuffer = await page.pdf({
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
    });

    return new NextResponse(pdfBuffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="contract.pdf"',
        'Cache-Control': 'no-cache'
      }
    });

  } catch (error) {
    console.error('PDF 생성 오류:', error);
    return NextResponse.json({
      error: 'PDF 생성 중 오류가 발생했습니다.',
      details: error instanceof Error ? error.message : '알 수 없는 오류'
    }, { status: 500 });
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}