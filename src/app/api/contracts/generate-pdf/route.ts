import { NextRequest, NextResponse } from 'next/server';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';

export async function POST(request: NextRequest) {
  let browser: any;
  
  // JSON body를 먼저 파싱
  const body = await request.json();
  const content = body?.content;
  
  if (!content) {
    return NextResponse.json({ error: '생성할 내용이 없습니다.' }, { status: 400 });
  }
  
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    // Authorization 헤더에서 토큰 추출 (선택적)
    const authorization = request.headers.get('authorization');
    let token: string | null = null;
    let user: any = null;
    let authError: any = null;
    
    if (authorization && authorization.startsWith('Bearer ')) {
      token = authorization.split(' ')[1];
      // 토큰으로 사용자 정보 확인
      const result = await supabaseAdmin.auth.getUser(token);
      user = result.data.user;
      authError = result.error;
    }
    
    let userId: string | null = null;
    let userBranch: string | null = null;
    let isManagementSupport = false;
    
    if (authError || !user) {
      logger.warn('토큰 인증 실패, 쿠키 인증 시도');
      
      // 쿠키에서 사용자 정보 확인
      const cookies = request.headers.get('cookie');
      
      if (cookies) {
        const cookieArray = cookies.split(';');
        for (const cookie of cookieArray) {
          const [name, value] = cookie.trim().split('=');
          if (name === 'userId') {
            userId = decodeURIComponent(value);
          } else if (name === 'userBranch') {
            userBranch = decodeURIComponent(value);
          }
        }
      }
      
      logger.log('쿠키에서 사용자 정보 확인:', { userId, userBranch });
      
      if (!userId) {
        return NextResponse.json({ error: '사용자 정보가 없습니다.' }, { status: 401 });
      }
    } else {
      // 토큰 인증 성공
      userId = user.id;
    }
    
    // 어드민/마스터 권한 확인 (쿠키와 토큰 모두에서)
    let isAdmin = false;
    let isSuperAdmin = false;
    
    if (userId) {
      const { data: userProfile } = await supabaseAdmin
        .from('users')
        .select('branch, is_admin, is_super_admin')
        .eq('id', userId)
        .single();
      
      if (userProfile) {
        userBranch = userProfile.branch || userBranch;
        isManagementSupport = userBranch === '경영지원본부';
        isAdmin = userProfile.is_admin === true || false;
        isSuperAdmin = userProfile.is_super_admin === true || false;
        
        // user_permissions 테이블에서도 마스터 권한 확인
        if (!isSuperAdmin && !isAdmin) {
          try {
            const { data: permissionData } = await supabaseAdmin
              .from('user_permissions')
              .select('permission_type')
              .eq('user_id', userId)
              .single();
            
            if (permissionData) {
              isSuperAdmin = permissionData.permission_type === 'master_admin';
              isAdmin = permissionData.permission_type === 'branch_manager' || isSuperAdmin;
            }
          } catch (error) {
            // user_permissions에 데이터가 없어도 기존 로직 사용
          }
        }
      }
    }
    
    logger.log('경영지원본부 여부:', isManagementSupport);

    // 계약서 작성자 및 할당 확인을 위한 추가 로직
    let isContractAuthor = false;
    let isAssignedContract = false;
    
    // 계약서 ID가 있는 경우 작성자 및 할당 확인
    const contractId = body?.contractId;
    logger.log('계약서 작성자 및 할당 확인:', { contractId, userId });
    
    if (contractId && userId) {
      try {
        // 계약서 조회
        const { data: contract, error: contractError } = await supabaseAdmin
          .from('contracts')
          .select('applicant_id')
          .eq('id', contractId)
          .single();
          
        logger.log('계약서 조회 결과:', { contract, contractError });
        
        // 작성자 확인
        if (!contractError && contract?.applicant_id === userId) {
          isContractAuthor = true;
          logger.log('계약서 작성자 확인됨:', { isContractAuthor });
        }
        
        // 할당 확인 (전자계약 시스템)
        const { data: assignment } = await supabaseAdmin
          .from('contract_assignments')
          .select('*')
          .eq('contract_id', contractId)
          .eq('assigned_to', userId)
          .maybeSingle();
          
        if (assignment) {
          isAssignedContract = true;
          logger.log('계약서 할당 확인됨:', { isAssignedContract });
        }
      } catch (error) {
        logger.warn('계약서 작성자/할당 확인 오류:', error);
      }
    }
    
    const hasAdminAccess = isAdmin || isSuperAdmin;
    
    logger.log('최종 권한 확인:', { 
      isManagementSupport, 
      isContractAuthor, 
      isAssignedContract,
      hasAdminAccess, 
      isAdmin, 
      isSuperAdmin 
    });
    
    // 경영지원본부, 계약서 작성자, 할당된 계약서, 또는 관리자가 아닌 경우 PDF 생성 권한 없음
    if (!hasAdminAccess && !isManagementSupport && !isContractAuthor && !isAssignedContract) {
      return NextResponse.json({ error: 'PDF 다운로드 권한이 없습니다. 계약서 작성자, 할당된 계약서, 경영지원본부, 또는 관리자만 다운로드할 수 있습니다.' }, { status: 403 });
    }
  } catch (error) {
    logger.error('PDF 생성 권한 확인 오류:', error);
    return NextResponse.json({ error: '권한 확인 중 오류가 발생했습니다.' }, { status: 500 });
  }
  
  // 배포환경에서 타임아웃 설정 (더 길게 설정하여 안정성 확보)
  const timeout = process.env.NODE_ENV === 'production' ? 35000 : 30000;
  const isProduction = process.env.NODE_ENV === 'production';

  // 디버깅: 전달받은 content 확인 (로컬 환경에서)
  console.log('=== PDF 생성 요청 Content 디버깅 ===');
  console.log('Content 길이:', content.length);
  console.log('Content 타입:', typeof content);
  console.log('Content 처음 500자:', content.substring(0, 500));
  console.log('Content 마지막 500자:', content.substring(Math.max(0, content.length - 500)));
  console.log('한글 포함 여부:', /[가-힣]/.test(content));
  console.log('근로계약서 포함 여부:', content.includes('근로계약서'));
  console.log('제1조 포함 여부:', content.includes('제1조'));
  
  // 인코딩 문제 확인
  const hasInvalidChars = /[^\x00-\x7F\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(content);
  console.log('잘못된 문자 포함 여부:', hasInvalidChars);
  
  // content가 올바른 HTML인지 확인
  const isHTML = content.includes('<') && content.includes('>');
  console.log('HTML 형태 여부:', isHTML);
  console.log('=====================================');

  // content 안전성 검사 및 정리
  let safeContent = content;
  
  // content가 깨진 경우를 대비한 안전 처리
  if (typeof content === 'string') {
    // 잘못된 인코딩 문자 제거
    safeContent = content.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    
    // PDF 다운로드를 위한 하이라이트 제거
    // 모든 인라인 스타일 완전 제거
    safeContent = safeContent.replace(/\s*style="[^"]*"/g, '');
    
    // 모든 클래스 속성 제거 (하이라이트 관련 클래스들)
    safeContent = safeContent.replace(/\s*class="[^"]*"/g, '');
    
    // 특정 하이라이트 관련 태그나 속성들 제거
    safeContent = safeContent.replace(/<span[^>]*>/g, '<span>');
    safeContent = safeContent.replace(/<div[^>]*>/g, '<div>');
    safeContent = safeContent.replace(/<p[^>]*>/g, '<p>');
    // 색상 속성 및 font 태그 제거하여 전역 스타일 강제 적용
    safeContent = safeContent.replace(/\s*color\s*=\s*["'][^"']*["']/gi, '');
    safeContent = safeContent.replace(/<font[^>]*>/gi, '<span>');
    safeContent = safeContent.replace(/<\/font>/gi, '</span>');
    
    // 빈 태그 정리
    safeContent = safeContent.replace(/\s+/g, ' ');
    safeContent = safeContent.trim();
    
    // HTML 태그가 없는 경우 기본 구조 추가
    if (!safeContent.includes('<') || !safeContent.includes('>')) {
      console.log('Content가 HTML 형태가 아님, 기본 구조로 감싸기');
      safeContent = `<div>${safeContent}</div>`;
    }
  }

  console.log('=== 환경 확인 ===');
  console.log('NODE_ENV:', process.env.NODE_ENV);
  console.log('===============');

  // PDF 생성 로직
  try {
    const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>계약서</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@300;400;500;700&display=swap" rel="stylesheet">
  <style>
    @page { 
      margin: 0.5cm; 
      size: A4; 
    }
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
      font-family: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', 'Helvetica Neue', 'Helvetica', 'Arial', sans-serif !important;
      background: transparent !important;
      background-color: transparent !important;
      outline: none !important;
      box-shadow: none !important;
      color: #000000 !important;
    }
    body { 
      font-family: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', 'Helvetica Neue', 'Helvetica', 'Arial', sans-serif !important; 
      line-height: 1.2; 
      color: #000000 !important; 
      font-size: 13px; 
      margin: 0; 
      padding: 0; 
      max-width: 100%;
      width: 100%;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
      font-display: swap;
      background: white !important;
    }
    
    /* 한글 텍스트 강제 폰트 적용 및 색상 강제 설정 */
    p, div, span, h1, h2, h3, h4, h5, h6, strong, em, li, td, th {
      font-family: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', 'Helvetica Neue', 'Helvetica', 'Arial', sans-serif !important;
      color: #000000 !important;
      background: transparent !important;
      line-height: 1.2 !important;
      margin: 0 0 2px 0 !important;
      padding: 0 !important;
    }
    
    strong {
      font-weight: bold;
      font-size: 23px;
    }
    h1, h2, h3 { color: #000000 !important; margin-top: 1em; margin-bottom: 0.3em; font-weight: bold; }
    h1 { font-size: 26px; border-bottom: 2px solid #000; padding-bottom: 6px; }
    h2 { font-size: 20px; }
    h3 { font-size: 18px; }
    p { margin-bottom: 0.35em; font-size: 14px; }
    .contract-content { 
      max-width: 100%; 
      width: 100%; 
      padding: 0;
      margin: 0;
      font-family: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', 'Helvetica Neue', 'Helvetica', 'Arial', sans-serif !important;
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
    th, td { border: 1px solid #000; padding: 12px; text-align: left; background: transparent !important; color: #000000 !important; }
    th { background: transparent !important; background-color: transparent !important; font-weight: bold; color: #000000 !important; }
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
  <script>
    // 폰트 로딩 확인 및 강제 적용
    document.addEventListener('DOMContentLoaded', function() {
      console.log('DOM 로드 완료');
      
      // 폰트 로딩 확인
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(function() {
          console.log('폰트 로딩 완료');
          // 모든 요소에 폰트 강제 적용
          document.querySelectorAll('*').forEach(function(element) {
            element.style.fontFamily = 'Noto Sans KR, Malgun Gothic, Apple SD Gothic Neo, Helvetica Neue, Helvetica, Arial, sans-serif';
          });
        }).catch(function(error) {
          console.log('폰트 로딩 실패:', error);
        });
      }
      
      // 2초 후에도 폰트 강제 적용
      setTimeout(function() {
        document.querySelectorAll('*').forEach(function(element) {
          element.style.fontFamily = 'Noto Sans KR, Malgun Gothic, Apple SD Gothic Neo, Helvetica Neue, Helvetica, Arial, sans-serif';
        });
      }, 2000);
    });
  </script>
</head>
<body>
  <div class="contract-content">${safeContent}</div>
</body>
</html>`;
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
      background: transparent !important;
      background-color: transparent !important;
      
      outline: none !important;
      box-shadow: none !important;
      color:rgb(253, 0, 0) !important;
    }
    body { 
      font-family: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', 'Helvetica Neue', 'Helvetica', 'Arial', sans-serif; 
      line-height: 1.05; 
      color:rgb(239, 4, 4) !important; 
      font-size: 13px; 
      margin: 0; 
      padding: 0; 
      max-width: 100%;
      width: 100%;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
      font-display: swap;
      background: white !important;
    }
    h1, h2, h3 { color: #ff0000 !important; margin-top: 1.5em; margin-bottom: 0.5em; font-weight: bold; }
    h1 { font-size: 28px; border-bottom: 2px solid #000; padding-bottom: 10px; }
    h2 { font-size: 22px; }
    h3 { font-size: 20px; }
    p { margin: 0 !important; font-size: 16px; }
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
    th, td { border: 1px solid #000; padding: 12px; text-align: left; background: transparent !important; color: #ff0000 !important; }
    th { background: transparent !important; background-color: transparent !important; font-weight: bold; color: #ff0000 !important; }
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
  <div class="contract-content">${safeContent}</div>
</body>
</html>`;

    await page.setContent(htmlContent, { waitUntil: 'networkidle0' });
    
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
      background: transparent !important;
      background-color: transparent !important;
      outline: none !important;
      box-shadow: none !important;
      color:rgb(255, 0, 0) !important;
    }
    body { 
      font-family: 'Noto Sans KR', 'Malgun Gothic', sans-serif; 
      line-height: 1.2; 
      color:rgb(255, 0, 0) !important; 
      font-size: 13px; 
      margin: 0; 
      padding: 0; 
      max-width: 100%;
      width: 100%;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
      background: white !important;
    }
    h1, h2, h3 { color: #ff0000 !important; margin-top: 1.5em; margin-bottom: 0.5em; font-weight: bold; }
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
    th, td { border: 1px solid #000; padding: 12px; text-align: left; background: transparent !important; color: #ff0000 !important; }
    th { background: transparent !important; background-color: transparent !important; font-weight: bold; color: #ff0000 !important; }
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