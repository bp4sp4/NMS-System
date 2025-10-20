import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const { content } = await request.json();

    if (!content) {
      return NextResponse.json({ error: '생성할 내용이 없습니다.' }, { status: 400 });
    }

    // HTML 템플릿 생성 (인쇄 최적화)
    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>계약서</title>
          <style>
            @page {
              margin: 2cm;
              size: A4;
            }
            body {
              font-family: 'Noto Sans KR', 'Malgun Gothic', sans-serif;
              line-height: 1.6;
              color: #333;
              font-size: 14px;
              margin: 0;
              padding: 0;
            }
            h1, h2, h3 {
              color: #1f2937;
              margin-top: 1.5em;
              margin-bottom: 0.5em;
            }
            h1 {
              font-size: 24px;
              border-bottom: 2px solid #1f2937;
              padding-bottom: 10px;
            }
            h2 {
              font-size: 20px;
            }
            h3 {
              font-size: 18px;
            }
            p {
              margin-bottom: 1em;
            }
            .contract-content {
              max-width: 100%;
            }
            .signature-section {
              margin-top: 3em;
              display: flex;
              justify-content: space-between;
            }
            .signature-box {
              width: 200px;
              text-align: center;
            }
            .signature-line {
              border-bottom: 1px solid #333;
              height: 50px;
              margin-bottom: 10px;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin: 1em 0;
            }
            th, td {
              border: 1px solid #ddd;
              padding: 8px;
              text-align: left;
            }
            th {
              background-color: #f5f5f5;
            }
            img {
              max-width: 100%;
              height: auto;
            }
            .page-break {
              page-break-before: always;
            }
            @media print {
              body {
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
              }
            }
          </style>
        </head>
        <body>
          <div class="contract-content">
            ${content}
          </div>
        </body>
      </html>
    `;

    // HTML 파일로 응답 (브라우저에서 인쇄하여 PDF 생성)
    return new NextResponse(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': 'attachment; filename="contract.html"',
        'Cache-Control': 'no-cache'
      }
    });

  } catch (error) {
    console.error('PDF 생성 오류:', error);
    
    return NextResponse.json({ 
      error: 'PDF 생성 중 오류가 발생했습니다.',
      details: error instanceof Error ? error.message : '알 수 없는 오류'
    }, { status: 500 });
  }
}

