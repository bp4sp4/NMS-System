import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { readFile } from 'fs/promises';
import { join } from 'path';

export async function POST(request: NextRequest) {
  try {
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase admin client not available' }, { status: 500 });
    }

    // 인증 확인
    const authorization = request.headers.get('authorization');
    let userId: string | null = null;
    
    if (authorization && authorization.startsWith('Bearer ')) {
      const token = authorization.split(' ')[1];
      const { data: { user: tokenUser }, error: authError } = await supabaseAdmin.auth.getUser(token);
      if (!authError && tokenUser) {
        userId = tokenUser.id;
      }
    }
    
    if (!userId) {
      // 쿠키에서 사용자 정보 확인
      const cookies = request.headers.get('cookie');
      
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
      
      if (!userId) {
        return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 });
      }
    }

    const body = await request.json();
    const { contractId, pdfUrl: clientPdfUrl, pdfData: clientPdfData, templateId: clientTemplateId, formData: clientFormData } = body;

    if (!contractId) {
      return NextResponse.json({ error: '계약서 ID가 필요합니다.' }, { status: 400 });
    }
    
    // 디버깅: 서버에서 받은 데이터 상세 확인
    logger.log('=== 서버 API 요청 데이터 수신 ===');
    logger.log('API 요청 데이터:', {
      contractId,
      hasClientPdfUrl: !!clientPdfUrl,
      hasClientPdfData: !!clientPdfData,
      clientTemplateId,
      hasClientFormData: !!clientFormData,
      clientFormDataKeys: clientFormData ? Object.keys(clientFormData) : [],
      clientFormDataSample: clientFormData ? JSON.stringify(clientFormData).substring(0, 500) : null
    });
    
    if (clientFormData) {
      logger.log('클라이언트에서 전달받은 formData 상세:');
      Object.keys(clientFormData).forEach(key => {
        logger.log(`  ${key}: "${clientFormData[key]}"`);
      });
    }
    logger.log('=== 서버 API 요청 데이터 수신 완료 ===');

    // 계약서 데이터 조회
    const { data: contract, error: contractError } = await supabaseAdmin
      .from('contracts')
      .select('*')
      .eq('id', contractId)
      .single();

    if (contractError || !contract) {
      logger.error('계약서 조회 오류:', contractError);
      return NextResponse.json({ error: '계약서를 찾을 수 없습니다.' }, { status: 404 });
    }

    // 권한 확인 (계약서 작성자, 경영지원본부, 마스터/어드민 계정)
    const isContractAuthor = contract.applicant_id === userId;
    
    // 사용자 정보 확인
    let userBranch: string | null = null;
    let isAdmin = false;
    let isSuperAdmin = false;
    
    if (userId) {
      const { data: userProfile, error: userProfileError } = await supabaseAdmin
        .from('users')
        .select('branch, is_admin, is_super_admin')
        .eq('id', userId)
        .single();
      
      if (userProfileError) {
        logger.error('사용자 프로필 조회 오류:', userProfileError);
        // 에러가 발생해도 계속 진행 (권한 없음으로 처리)
      }
      
      if (userProfile) {
        userBranch = userProfile.branch || null;
        isAdmin = userProfile.is_admin === true || false;
        isSuperAdmin = userProfile.is_super_admin === true || false;
        
        logger.log('사용자 프로필 확인:', {
          userId,
          userBranch,
          isAdmin,
          isSuperAdmin,
          isAdminFlag: userProfile.is_admin,
          isSuperAdminFlag: userProfile.is_super_admin,
          userProfileRaw: userProfile
        });
      } else {
        logger.warn('사용자 프로필을 찾을 수 없습니다:', { userId });
      }
      
      // user_permissions 테이블에서도 마스터 권한 확인 (isAdmin이나 isSuperAdmin이 false일 때만)
      if (!isSuperAdmin && !isAdmin) {
        try {
          const { data: permissionData, error: permError } = await supabaseAdmin
            .from('user_permissions')
            .select('permission_type')
            .eq('user_id', userId)
            .single();
          
          if (permError) {
            logger.log('user_permissions 조회 결과 (에러 무시):', permError);
          }
          
          if (permissionData) {
            isSuperAdmin = permissionData.permission_type === 'master_admin';
            isAdmin = permissionData.permission_type === 'branch_manager' || isSuperAdmin;
            logger.log('user_permissions에서 권한 확인:', {
              permissionType: permissionData.permission_type,
              isSuperAdmin,
              isAdmin
            });
          } else {
            logger.log('user_permissions에 데이터가 없습니다.');
          }
        } catch (error) {
          logger.log('user_permissions 조회 오류 (무시):', error);
          // user_permissions에 데이터가 없어도 기존 로직 사용
        }
      } else {
        logger.log('users 테이블에서 이미 권한 확인됨:', { isAdmin, isSuperAdmin });
      }
    } else {
      logger.warn('userId가 없어 권한 확인을 할 수 없습니다.');
    }
    
    const isManagementSupport = userBranch === '경영지원본부';
    const hasAdminAccess = isAdmin || isSuperAdmin;
    
    logger.log('PDF 다운로드 권한 확인:', {
      userId,
      isContractAuthor,
      isManagementSupport,
      hasAdminAccess,
      isAdmin,
      isSuperAdmin,
      userBranch,
      contractApplicantId: contract.applicant_id
    });
    
    if (!hasAdminAccess && !isManagementSupport && !isContractAuthor) {
      logger.error('PDF 다운로드 권한 없음:', {
        userId,
        hasAdminAccess,
        isManagementSupport,
        isContractAuthor,
        contractApplicantId: contract.applicant_id
      });
      return NextResponse.json({ 
        error: 'PDF 다운로드 권한이 없습니다. 계약서 작성자, 경영지원본부, 또는 관리자만 다운로드할 수 있습니다.' 
      }, { status: 403 });
    }
    
    logger.log('PDF 다운로드 권한 확인 완료 - 허용됨');

    // PDF URL 또는 데이터 찾기 (클라이언트에서 전달받은 데이터 우선 사용)
    let pdfUrl: string | null = clientPdfUrl || contract.pdf_url || contract.form_data?.pdf_url || null;
    let pdfData = clientPdfData || contract.pdf_data || contract.form_data?.pdf_data;

    // template_content에서 PDF 데이터 추출 시도
    if (!pdfData && contract.template_content && typeof contract.template_content === 'string') {
      try {
        const parsedContent = JSON.parse(contract.template_content);
        if (parsedContent?.pdf_data) {
          pdfData = parsedContent.pdf_data;
        }
        if (parsedContent?.pdf_url) {
          pdfUrl = parsedContent.pdf_url;
        }
      } catch {
        // JSON 파싱 실패 무시
      }
    }
    
    // rendered_content에서도 PDF 데이터 추출 시도
    if (!pdfData && contract.rendered_content && typeof contract.rendered_content === 'string') {
      const trimmedContent = contract.rendered_content.trim();
      if (trimmedContent.startsWith('{') || trimmedContent.startsWith('[')) {
        try {
          const parsedContent = JSON.parse(contract.rendered_content);
          if (parsedContent?.pdf_data) {
            pdfData = parsedContent.pdf_data;
          }
          if (parsedContent?.pdf_url) {
            pdfUrl = parsedContent.pdf_url;
          }
        } catch {
          // JSON 파싱 실패 무시
        }
      }
    }

    // 템플릿 API에서도 PDF 데이터 확인 (클라이언트와 동일한 로직)
    // 조건 완화: template_id만 있으면 템플릿에서 PDF 찾기 시도
    const templateIdToCheck = clientTemplateId || contract.template_id;
    if (!pdfUrl && !pdfData && templateIdToCheck) {
      try {
        logger.log('템플릿에서 PDF 정보 가져오기 시도:', templateIdToCheck);
        const { data: template, error: templateError } = await supabaseAdmin
          .from('contract_templates')
          .select('content, pdf_url, pdf_data')
          .eq('id', templateIdToCheck)
          .single();
        
        if (templateError) {
          logger.error('템플릿 조회 오류:', templateError);
        }
        
        if (!templateError && template) {
          logger.log('템플릿 조회 성공:', {
            hasContent: !!template.content,
            hasPdfUrl: !!template.pdf_url,
            hasPdfData: !!template.pdf_data,
            contentType: typeof template.content
          });
          
          // template.content가 JSON 문자열인 경우 파싱
          if (template.content && typeof template.content === 'string') {
            const trimmedContent = template.content.trim();
            if (trimmedContent.startsWith('{')) {
              try {
                const parsedTemplateContent = JSON.parse(template.content);
                logger.log('템플릿 content 파싱 성공:', {
                  hasPdfUrl: !!parsedTemplateContent.pdf_url,
                  hasPdfData: !!parsedTemplateContent.pdf_data,
                  type: parsedTemplateContent.type
                });
                
                if (parsedTemplateContent.pdf_url) {
                  pdfUrl = parsedTemplateContent.pdf_url;
                  logger.log('템플릿에서 pdf_url 추출 성공');
                } else if (parsedTemplateContent.pdf_data) {
                  pdfData = parsedTemplateContent.pdf_data;
                  logger.log('템플릿에서 pdf_data 추출 성공:', { length: pdfData.length });
                }
              } catch (e) {
                logger.error('템플릿 content JSON 파싱 오류:', e);
              }
            }
          }
          
          // template에 직접 있는 경우
          if (!pdfUrl && !pdfData && template.pdf_url) {
            pdfUrl = template.pdf_url;
            logger.log('템플릿에서 pdf_url 직접 추출 성공');
          } else if (!pdfUrl && !pdfData && template.pdf_data) {
            pdfData = template.pdf_data;
            logger.log('템플릿에서 pdf_data 직접 추출 성공:', { length: pdfData.length });
          }
        }
      } catch (error) {
        logger.error('템플릿 조회 오류:', error);
      }
    }

    logger.log('PDF 데이터 확인:', { 
      hasPdfUrl: !!pdfUrl, 
      hasPdfData: !!pdfData,
      pdfUrl: pdfUrl ? pdfUrl.substring(0, 100) : null,
      pdfDataLength: pdfData ? pdfData.length : 0,
      templateId: contract.template_id
    });

    // PDF 파일이 없으면 에러
    if (!pdfUrl && !pdfData) {
      logger.error('PDF 파일을 찾을 수 없습니다:', {
        hasPdfUrl: !!contract.pdf_url,
        hasFormDataPdfUrl: !!contract.form_data?.pdf_url,
        hasPdfData: !!contract.pdf_data,
        hasFormDataPdfData: !!contract.form_data?.pdf_data,
        hasTemplateContent: !!contract.template_content,
        hasTemplateId: !!contract.template_id,
        formDataKeys: contract.form_data ? Object.keys(contract.form_data) : []
      });
      return NextResponse.json({ error: 'PDF 파일을 찾을 수 없습니다.' }, { status: 404 });
    }

    // 어노테이션 데이터 가져오기
    // form_data가 JSON 문자열인 경우 파싱
    let parsedFormData: any = contract.form_data;
    if (typeof parsedFormData === 'string') {
      try {
        parsedFormData = JSON.parse(parsedFormData);
      } catch (e) {
        logger.error('form_data JSON 파싱 오류:', e);
        parsedFormData = {};
      }
    }
    
    const annotations = parsedFormData?.annotations || [];
    // 클라이언트에서 전달한 현재 입력값을 우선 사용, 없으면 저장된 값 사용
    // clientFormData의 모든 키를 문자열과 숫자 형태로 모두 추가
    const mergedFormData = { ...parsedFormData };
    if (clientFormData) {
      logger.log('클라이언트에서 전달받은 formData:', {
        clientFormDataKeys: Object.keys(clientFormData),
        clientFormDataSample: JSON.stringify(clientFormData).substring(0, 200)
      });
      
      // clientFormData의 모든 키-값을 mergedFormData에 추가
      // 빈 문자열('')도 포함 (사용자가 입력한 빈 값도 유지)
      Object.keys(clientFormData).forEach(key => {
        const value = clientFormData[key];
        // null과 undefined만 제외, 빈 문자열('')은 포함
        if (value !== null && value !== undefined) {
          mergedFormData[key] = value;
          // 숫자 키도 추가 (문자열 키가 숫자인 경우)
          if (!isNaN(Number(key))) {
            mergedFormData[Number(key)] = value;
          }
          // 원본 키도 유지
          mergedFormData[String(key)] = value;
        }
      });
    }
    const formData = mergedFormData;
    
    // 디버깅: 최종 formData 상세 확인
    logger.log('=== 최종 formData 확인 ===');
    logger.log('최종 formData:', {
      formDataKeys: Object.keys(formData),
      annotationsCount: annotations.length,
      annotationIds: annotations.map((a: any) => a.id),
      formDataHasAnnotationIds: annotations.map((a: any) => ({
        id: a.id,
        idType: typeof a.id,
        hasValueById: !!(formData[a.id]),
        hasValueByIdStr: !!(formData[String(a.id)]),
        hasValueByIdNum: !!(formData[Number(a.id)]),
        value: formData[a.id] || formData[String(a.id)] || formData[Number(a.id)] || '(없음)'
      }))
    });
    
    // 각 어노테이션별로 실제 사용될 값 확인
    annotations.forEach((annotation: any) => {
      const annotationId = annotation.id;
      const annotationIdStr = String(annotationId);
      const annotationIdNum = typeof annotationId === 'string' && !isNaN(Number(annotationId)) ? Number(annotationId) : null;
      
      const value = formData[annotationId] || formData[annotationIdStr] || (annotationIdNum !== null ? formData[annotationIdNum] : null) || '';
      logger.log(`어노테이션 ${annotationId} 최종 매핑:`, {
        annotationId,
        annotationIdStr,
        annotationIdNum,
        formDataKeys: Object.keys(formData).filter(k => k.includes(String(annotationId).substring(0, 5))),
        최종값: value || '(없음)',
        값길이: value ? value.length : 0
      });
    });
    logger.log('=== 최종 formData 확인 완료 ===');

    logger.log('어노테이션 데이터:', { 
      annotationCount: annotations.length,
      annotations: annotations.map((a: any) => ({ id: a.id, type: a.type, page: a.page })),
      formDataKeys: Object.keys(formData),
      formDataSample: JSON.stringify(formData).substring(0, 500)
    });
    
    // 각 어노테이션의 입력값 확인
    annotations.forEach((annotation: any) => {
      const annotationId = annotation.id;
      const annotationIdStr = String(annotationId);
      // 숫자 키와 문자열 키 모두 확인
      const value = formData[annotationId] || formData[annotationIdStr] || formData[Number(annotationId)];
      logger.log(`어노테이션 ${annotationId} 입력값:`, { 
        annotationId,
        annotationIdType: typeof annotationId,
        annotationIdStr,
        hasValue: !!value, 
        value: value ? String(value).substring(0, 50) : null,
        formDataHasKey: annotationId in formData,
        formDataHasKeyStr: annotationIdStr in formData,
        formDataHasKeyNum: Number(annotationId) in formData,
        formDataKeysSample: Object.keys(formData).filter(k => k.includes(String(annotationId).substring(0, 5)))
      });
    });

    // pdf-lib 동적 import
    let PDFDocument: any;
    let pdfLib: any;
    try {
      pdfLib = await import('pdf-lib');
      PDFDocument = pdfLib.PDFDocument;
      // rgb 함수도 사용 가능하도록 확인
      if (!pdfLib.rgb) {
        logger.warn('pdf-lib에서 rgb 함수를 찾을 수 없습니다. 대체 방법 사용');
      }
    } catch (error) {
      logger.error('pdf-lib import 오류:', error);
      return NextResponse.json({ 
        error: 'PDF 라이브러리를 불러올 수 없습니다.' 
      }, { status: 500 });
    }

    // PDF 파일 가져오기
    let pdfBytes: Uint8Array;

    if (pdfUrl) {
      // Supabase Storage URL인지 확인
      if (pdfUrl.includes('/storage/v1/object/public/')) {
        // Public URL이면 직접 fetch
        try {
          const response = await fetch(pdfUrl);
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
          }
          const arrayBuffer = await response.arrayBuffer();
          pdfBytes = new Uint8Array(arrayBuffer);
          logger.log('PDF 다운로드 성공 (public URL):', { size: pdfBytes.length });
        } catch (error) {
          logger.error('Public URL에서 PDF 다운로드 실패:', error);
          // Storage 클라이언트로 재시도
          try {
            const pathMatch = pdfUrl.match(/\/storage\/v1\/object\/public\/post-attachments\/(.+)/);
            if (pathMatch) {
              const filePath = pathMatch[1];
              const { data, error: downloadError } = await supabaseAdmin.storage
                .from('post-attachments')
                .download(filePath);
              
              if (downloadError) {
                throw downloadError;
              }
              
              const arrayBuffer = await data.arrayBuffer();
              pdfBytes = new Uint8Array(arrayBuffer);
              logger.log('PDF 다운로드 성공 (Storage client):', { size: pdfBytes.length });
            } else {
              throw new Error('파일 경로를 추출할 수 없습니다.');
            }
          } catch (storageError) {
            logger.error('Storage client로 PDF 다운로드 실패:', storageError);
            return NextResponse.json({ error: 'PDF 파일을 다운로드할 수 없습니다.' }, { status: 500 });
          }
        }
      } else {
        // 일반 URL이면 직접 fetch
        const response = await fetch(pdfUrl);
        if (!response.ok) {
          return NextResponse.json({ error: 'PDF 파일을 다운로드할 수 없습니다.' }, { status: 500 });
        }
        const arrayBuffer = await response.arrayBuffer();
        pdfBytes = new Uint8Array(arrayBuffer);
        logger.log('PDF 다운로드 성공 (일반 URL):', { size: pdfBytes.length });
      }
    } else if (pdfData) {
      // base64 데이터를 Uint8Array로 변환
      try {
        const binaryString = atob(pdfData);
        pdfBytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          pdfBytes[i] = binaryString.charCodeAt(i);
        }
        logger.log('PDF 데이터 변환 성공 (base64):', { size: pdfBytes.length });
      } catch (error) {
        logger.error('Base64 디코딩 오류:', error);
        return NextResponse.json({ error: 'PDF 데이터를 디코딩할 수 없습니다.' }, { status: 500 });
      }
    } else {
      return NextResponse.json({ error: 'PDF 데이터를 찾을 수 없습니다.' }, { status: 404 });
    }

    if (!pdfBytes || pdfBytes.length === 0) {
      return NextResponse.json({ error: 'PDF 파일이 비어있습니다.' }, { status: 500 });
    }

    // PDF 문서 로드 (원본 PDF의 모든 내용 보존)
    let pdfDoc: any;
    let fontkitReady = false;
    try {
      pdfDoc = await PDFDocument.load(pdfBytes);

      // 커스텀 폰트 임베드를 위해 fontkit 등록 (한글 깨짐/WinAnsi 오류 방지)
      try {
        const fontkitModule: any =
          (await import('@pdf-lib/fontkit')).default ??
          (await import('@pdf-lib/fontkit'));
        pdfDoc.registerFontkit(fontkitModule);
        fontkitReady = true;
        logger.log('fontkit 등록 완료 (한글 폰트 임베드 가능)');
      } catch (e) {
        logger.warn('fontkit 로드 실패: 커스텀 폰트 임베드가 제한될 수 있습니다.', e);
      }

      logger.log('PDF 문서 로드 성공:', { 
        pageCount: pdfDoc.getPageCount(),
        pdfSize: pdfBytes.length 
      });
    } catch (error) {
      logger.error('PDF 문서 로드 실패:', error);
      return NextResponse.json({ error: 'PDF 파일을 로드할 수 없습니다.' }, { status: 500 });
    }

    // 한글 폰트 로드 (Noto Sans KR 사용)
    let font: any;
    
    // 먼저 로컬 파일에서 시도 (개발 환경 또는 로컬 파일이 있는 경우)
    let fontLoaded = false;
    
    // 로컬 폰트 파일 경로들
    const localFontPaths = [
      join(process.cwd(), 'public', 'fonts', 'NotoSansKR-Regular.ttf'),
      join(process.cwd(), 'fonts', 'NotoSansKR-Regular.ttf'),
    ];
    
    // 로컬 파일에서 폰트 로드 시도
    if (fontkitReady) {
      for (const fontPath of localFontPaths) {
        try {
          const fontBytes = await readFile(fontPath);
          font = await pdfDoc.embedFont(fontBytes);
          logger.log('✅ 한글 폰트(Noto Sans KR) 로드 성공 (로컬 파일)');
          fontLoaded = true;
          break;
        } catch (_error: any) {
          // 로컬 파일이 없으면 무시하고 계속 진행
          logger.log(`로컬 폰트 파일 없음: ${fontPath}`);
        }
      }
    } else {
      logger.warn('fontkit이 없어 커스텀 폰트 임베드를 건너뜁니다.');
    }
    
    // 로컬 파일이 없으면 CDN에서 다운로드
    if (!fontLoaded && fontkitReady) {
      const fontSources = [
        // GitHub Raw (가장 안정적)
        'https://raw.githubusercontent.com/google/fonts/main/ofl/notosanskr/NotoSansKR-Regular.ttf',
        // jsDelivr CDN (다른 버전)
        'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/notosanskr/NotoSansKR-Regular.ttf',
        // Google Fonts API (TTF 직접 다운로드)
        'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400&display=swap',
      ];
      
      for (const fontUrl of fontSources) {
      try {
        logger.log(`폰트 다운로드 시도: ${fontUrl}`);
        
        // Google Fonts CSS인 경우, CSS를 파싱하여 실제 TTF URL 추출
        if (fontUrl.includes('fonts.googleapis.com/css2')) {
          try {
            const cssResponse = await fetch(fontUrl, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
              },
            });
            
            if (!cssResponse.ok) {
              logger.warn(`CSS 다운로드 실패 (${cssResponse.status}): ${fontUrl}`);
              continue;
            }
            
            const cssText = await cssResponse.text();
            // CSS에서 TTF URL 추출
            const ttfMatch = cssText.match(/url\(['"]?([^'"]+\.ttf[^'"]*)['"]?\)/);
            if (!ttfMatch || !ttfMatch[1]) {
              logger.warn('CSS에서 TTF URL을 찾을 수 없습니다.');
              continue;
            }
            
            const ttfUrl = ttfMatch[1];
            logger.log(`TTF URL 추출: ${ttfUrl}`);
            
            const fontResponse = await fetch(ttfUrl, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
              },
            });
            
            if (!fontResponse.ok) {
              logger.warn(`TTF 다운로드 실패 (${fontResponse.status}): ${ttfUrl}`);
              continue;
            }
            
            const fontBytes = await fontResponse.arrayBuffer();
            font = await pdfDoc.embedFont(fontBytes);
            logger.log('✅ 한글 폰트(Noto Sans KR) 로드 성공 (Google Fonts API)');
            fontLoaded = true;
            break;
          } catch (cssError: any) {
            logger.warn(`CSS 파싱 실패:`, cssError?.message || cssError);
            continue;
          }
        } else {
          // 직접 TTF URL인 경우
          const fontResponse = await fetch(fontUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            },
          });
          
          if (!fontResponse.ok) {
            logger.warn(`폰트 다운로드 실패 (${fontResponse.status}): ${fontUrl}`);
            continue;
          }
          
          const contentType = fontResponse.headers.get('content-type');
          if (contentType && !contentType.includes('font') && !contentType.includes('octet-stream') && !fontUrl.includes('.ttf')) {
            logger.warn(`예상치 못한 Content-Type: ${contentType}`);
            // 계속 진행 (일부 서버가 잘못된 Content-Type을 반환할 수 있음)
          }
          
          const fontBytes = await fontResponse.arrayBuffer();
          
          // woff2 파일인 경우 스킵 (pdf-lib은 TTF/OTF만 지원)
          if (fontUrl.includes('.woff2') || contentType?.includes('woff2')) {
            logger.warn('woff2 파일은 pdf-lib에서 지원하지 않습니다. 다음 소스로 시도합니다.');
            continue;
          }
          
          // TTF 파일인지 확인 (파일 크기와 매직 넘버 체크)
          if (fontBytes.byteLength < 1000) {
            logger.warn('폰트 파일이 너무 작습니다. 다음 소스로 시도합니다.');
            continue;
          }
          
          font = await pdfDoc.embedFont(fontBytes);
          logger.log('✅ 한글 폰트(Noto Sans KR) 로드 성공');
          fontLoaded = true;
          break;
        }
      } catch (_error: any) {
        logger.warn(`폰트 로드 실패 (${fontUrl}):`, _error?.message || _error);
        continue;
      }
    }
    }
    
    // 모든 소스 실패 시 폴백
    if (!fontLoaded) {
      logger.error('모든 한글 폰트 소스 로드 실패. 한글 지원 폰트 없이 진행합니다.');
      logger.error('⚠️ 한글이 제대로 표시되지 않을 수 있습니다.');
      logger.error('💡 해결 방법: 프로젝트에 NotoSansKR-Regular.ttf 파일을 public/fonts/에 추가하고 로컬에서 로드하세요.');
      
      // Helvetica는 한글을 지원하지 않으므로, 폰트 없이 진행하는 것보다는 에러를 반환하는 것이 나을 수 있음
      // 하지만 사용자 경험을 위해 일단 진행하고 경고만 남김
      try {
        font = await pdfDoc.embedStandardFont(pdfLib.StandardFonts.Helvetica);
        logger.warn('⚠️ Helvetica 폰트로 대체되었습니다. 한글이 사각형(□)으로 표시될 수 있습니다.');
      } catch (fallbackError) {
        logger.error('폰트 로드 완전 실패:', fallbackError);
        return NextResponse.json({ 
          error: '한글 폰트를 로드할 수 없습니다. PDF 생성이 실패했습니다.',
          details: 'Noto Sans KR 폰트를 다운로드할 수 없습니다. 네트워크 연결을 확인하거나 로컬 폰트 파일을 사용하세요.'
        }, { status: 500 });
      }
    }

    const pages = pdfDoc.getPages();
    logger.log('PDF 페이지 수:', pages.length);

    // 각 어노테이션에 입력된 텍스트 및 서명 추가
    let textAddedCount = 0;
    let signatureAddedCount = 0;
    
    // 서명 필드 먼저 처리 (async/await 사용)
    for (const annotation of annotations) {
      // 서명 필드 처리
      if (annotation.type === 'signature') {
        const pageIndex = annotation.page || 0;
        if (pageIndex >= pages.length) {
          logger.warn(`서명 필드 페이지 인덱스 ${pageIndex}가 범위를 벗어났습니다. (총 페이지: ${pages.length})`);
          return;
        }

        const page = pages[pageIndex];
        const { height: pageHeight, width: pageWidth } = page.getSize();

        // 서명 데이터 가져오기
        const annotationId = annotation.id;
        const annotationIdStr = String(annotationId);
        const annotationIdNum = typeof annotationId === 'string' && !isNaN(Number(annotationId)) ? Number(annotationId) : null;
        
        // 여러 방법으로 서명 데이터 찾기
        const signatureData = annotation.data || 
                      formData[annotationId] || 
                      formData[annotationIdStr] || 
                      (annotationIdNum !== null ? formData[annotationIdNum] : null) ||
                      '';
        
        // base64 데이터인지 확인
        if (!signatureData || typeof signatureData !== 'string' || !signatureData.startsWith('data:image')) {
          logger.warn(`서명 필드 ${annotationId}에 유효한 서명 데이터가 없습니다.`);
          return;
        }

        logger.log(`=== 서명 필드 ${annotationId} 처리 시작 ===`);
        logger.log(`서명 데이터 확인:`, {
          annotationId,
          hasAnnotationData: !!annotation.data,
          hasFormData: !!(formData[annotationId] || formData[annotationIdStr]),
          signatureDataLength: signatureData.length,
          signatureDataPrefix: signatureData.substring(0, 50)
        });

        try {
          // base64 이미지를 PDF 이미지로 변환
          // data:image/png;base64,xxxx 또는 data:image/jpeg;base64,xxxx 형식에서 base64 부분만 추출
          const base64Data = signatureData.split(',')[1] || signatureData;
          const imageBytes = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
          
          // pdf-lib로 이미지 임베드 (PNG 또는 JPEG 지원)
          let image: any;
          let imageDims: any;
          
          if (signatureData.includes('data:image/png') || signatureData.includes('image/png')) {
            image = await pdfDoc.embedPng(imageBytes);
            imageDims = image.scale(0.5);
          } else if (signatureData.includes('data:image/jpeg') || signatureData.includes('image/jpeg') || signatureData.includes('data:image/jpg') || signatureData.includes('image/jpg')) {
            image = await pdfDoc.embedJpg(imageBytes);
            imageDims = image.scale(0.5);
          } else {
            // 형식이 명시되지 않은 경우 PNG로 시도
            try {
              image = await pdfDoc.embedPng(imageBytes);
              imageDims = image.scale(0.5);
            } catch (pngError) {
              // PNG 실패 시 JPEG로 시도
              image = await pdfDoc.embedJpg(imageBytes);
              imageDims = image.scale(0.5);
            }
          }

          // 좌표 변환 (텍스트 필드와 동일한 로직)
          const zoom = 1.5;
          const xPt = annotation.x / zoom;
          const widthPt = (annotation.width || 200) / zoom;
          const heightPt = (annotation.height || 100) / zoom;
          const yFromTop = annotation.y / zoom;
          const yPt = pageHeight - yFromTop - heightPt; // 서명은 하단 기준

          // 이미지 크기 조정 (어노테이션 영역에 맞춤)
          const imageWidth = Math.min(widthPt, imageDims.width);
          const imageHeight = (imageWidth / imageDims.width) * imageDims.height;
          const finalImageHeight = Math.min(imageHeight, heightPt);

          // 좌표 유효성 검사
          if (xPt < 0 || xPt > pageWidth || yPt < 0 || yPt > pageHeight) {
            logger.warn(`서명 필드 ${annotation.id}의 좌표가 페이지 범위를 벗어났습니다:`, {
              xPt, yPt, pageWidth, pageHeight
            });
            return;
          }

          // PDF에 이미지 그리기
          page.drawImage(image, {
            x: xPt,
            y: yPt,
            width: imageWidth,
            height: finalImageHeight,
          });

          signatureAddedCount++;
          logger.log(`✅ 서명 추가 성공: ${annotation.id}`, {
            xPt, yPt, imageWidth, finalImageHeight, pageIndex
          });
        } catch (error) {
          logger.error(`❌ 서명 추가 오류 (어노테이션 ${annotation.id}):`, error);
          logger.error('오류 상세:', {
            errorMessage: error instanceof Error ? error.message : String(error),
            annotation: { id: annotation.id, x: annotation.x, y: annotation.y, page: pageIndex }
          });
        }
        continue;
      }
    }
    
    // 텍스트 필드 처리
    for (const annotation of annotations) {
      if (annotation.type !== 'text') continue;

      const pageIndex = annotation.page || 0;
      if (pageIndex >= pages.length) {
        logger.warn(`페이지 인덱스 ${pageIndex}가 범위를 벗어났습니다. (총 페이지: ${pages.length})`);
        return;
      }

      const page = pages[pageIndex];
      const { height: pageHeight, width: pageWidth } = page.getSize();

      // 입력된 텍스트 가져오기
      // annotation.id가 문자열이거나 숫자일 수 있으므로 둘 다 확인
      const annotationId = annotation.id;
      const annotationIdStr = String(annotationId);
      const annotationIdNum = typeof annotationId === 'string' && !isNaN(Number(annotationId)) ? Number(annotationId) : null;
      
      // 여러 방법으로 값 찾기
      const rawTextValue = formData[annotationId] || 
                     formData[annotationIdStr] || 
                     (annotationIdNum !== null ? formData[annotationIdNum] : null) ||
                     '';
      const textValue = rawTextValue === null || rawTextValue === undefined ? '' : String(rawTextValue);
      
      logger.log(`=== 어노테이션 ${annotationId} 입력값 확인 ===`);
      logger.log(`어노테이션 ${annotationId} 입력값 확인:`, {
        annotationId,
        annotationIdType: typeof annotationId,
        annotationIdStr,
        annotationIdNum,
        hasValueById: annotationId in formData,
        hasValueByIdStr: annotationIdStr in formData,
        hasValueByIdNum: annotationIdNum !== null && annotationIdNum in formData,
        textValue: textValue ? String(textValue).substring(0, 50) : null,
        textValueLength: textValue ? String(textValue).length : 0,
        formDataKeys: Object.keys(formData).filter(k => 
          k === String(annotationId) || 
          k === String(annotationIdNum) ||
          (typeof annotationId === 'string' && k.includes(annotationId.substring(0, 5)))
        ),
        formDataValues: Object.keys(formData)
          .filter(k => k === String(annotationId) || k === String(annotationIdNum) || (typeof annotationId === 'string' && k.includes(annotationId.substring(0, 5))))
          .map(k => ({ key: k, value: formData[k] }))
      });
      
      // 빈 값도 허용 (사용자가 의도적으로 빈 값으로 입력한 경우도 표시)
      // 다만 null이나 undefined만 제외
      if (rawTextValue === null || rawTextValue === undefined) {
        logger.warn(`어노테이션 ${annotationId}에 값이 없습니다 (null/undefined). 스킵합니다.`, {
          formDataSample: JSON.stringify(formData).substring(0, 500),
          allFormDataKeys: Object.keys(formData),
          annotationIdVariations: {
            original: annotationId,
            string: annotationIdStr,
            number: annotationIdNum
          }
        });
        return;
      }
      
      // 빈 문자열인 경우에도 로그만 남기고 계속 진행 (빈 값도 그릴 수 있도록)
      if (textValue === '') {
        logger.log(`어노테이션 ${annotationId}에 빈 값이 있습니다. 빈 값으로 표시합니다.`);
      } else {
        logger.log(`✅ 어노테이션 ${annotationId}에 값이 있습니다: "${textValue}"`);
      }

      // 한글 포함인데 폰트가 없으면 실패가 확실하므로 사전에 스킵
      const containsNonAscii = /[^\x00-\x7F]/.test(textValue);
      if (!fontLoaded && containsNonAscii) {
        logger.error('유니코드 폰트가 없어 텍스트를 추가할 수 없습니다. 한글 폰트를 준비하세요.');
        return;
      }

      // 좌표 변환
      // PDFViewer에서: canvas.width = viewport.width = pageWidth * zoom
      // 프론트엔드에서 저장된 annotation.x, annotation.y는 canvas의 실제 크기 기준
      // 따라서: canvas.width = pageWidth * zoom, canvas.height = pageHeight * zoom
      const zoom = 1.5; // 프론트엔드에서 사용하는 zoom 레벨
      
      // canvas 픽셀을 PDF 포인트로 변환
      // annotation.x는 canvas.width 기준이므로: xPt = annotation.x / zoom
      const xPt = annotation.x / zoom;
      const widthPt = (annotation.width || 200) / zoom;
      const heightPt = (annotation.height || 30) / zoom;
      
      // Y 좌표 변환 (PDF 좌표계는 왼쪽 하단이 원점)
      // 프론트엔드에서 annotation.y는 canvas 상단 기준
      // canvas.height = pageHeight * zoom
      // yFromTop = annotation.y / zoom (PDF 포인트 기준 상단에서의 거리)
      const yFromTop = annotation.y / zoom;
      // PDF 좌표계는 하단이 원점이므로: yPt = pageHeight - yFromTop
      // 텍스트는 yPt 위치에서 시작하므로, 높이를 빼지 않음 (텍스트의 baseline 기준)
      const yPt = pageHeight - yFromTop;

      // 텍스트 크기 조정
      const fontSize = Math.min(heightPt * 0.7, 12);

      // 좌표 유효성 검사
      if (xPt < 0 || xPt > pageWidth || yPt < 0 || yPt > pageHeight) {
        logger.warn(`어노테이션 ${annotation.id}의 좌표가 페이지 범위를 벗어났습니다:`, {
          xPt, yPt, pageWidth, pageHeight
        });
        return;
      }

      try {
        // PDF에 텍스트 직접 그리기 (원본 PDF 위에 오버레이)
        // 원본 PDF의 모든 내용은 그대로 유지되고, 텍스트만 추가됨
        logger.log(`=== PDF에 텍스트 그리기 시작 ===`);
      logger.log(`어노테이션 ${annotation.id} 텍스트 그리기:`, {
        textValue: `"${textValue}"`,
        textValueLength: textValue.length,
        zoom,
        canvasWidth: pageWidth * zoom,
        canvasHeight: pageHeight * zoom,
        annotationX: annotation.x,
        annotationY: annotation.y,
        annotationWidth: annotation.width,
        annotationHeight: annotation.height,
        xPt,
        yPt,
        widthPt,
        heightPt,
        fontSize,
        pageIndex,
        pageWidth,
        pageHeight,
        yFromTop: annotation.y / zoom,
        calculation: {
          xPtFormula: `${annotation.x} / ${zoom} = ${xPt}`,
          yPtFormula: `${pageHeight} - (${annotation.y} / ${zoom}) = ${yPt}`
        }
      });
        
        // pdf-lib의 rgb 함수 사용 (color 형식 수정)
        // pdf-lib는 {r, g, b} 객체 형식을 지원하지 않으므로 rgb() 함수 사용
        const { rgb } = pdfLib;
        // 스타일 적용 확인을 위해 강제 붉은색으로 설정
        const textColor = rgb(0, 0, 0);
        
        
        // 텍스트 위치 조정
        // pdf-lib drawText는 baseline 기준 → 약간 아래로 내려 중앙에 가깝게 보정
        const textBaselineY = yPt - (fontSize * 1.2); // 텍스트를 조금 아래로 이동
        
        const drawOptions: any = {
          x: xPt, // 좌우 패딩 제거
          y: textBaselineY,
          size: fontSize,
          font: font,
          color: textColor,
          maxWidth: Math.max(widthPt, 10), // 패딩 제거에 맞춰 전체 폭 사용
          opacity: 1.0,
        };
        
        logger.log(`drawText 옵션:`, drawOptions);
        
        page.drawText(textValue, drawOptions);
        textAddedCount++;
        
        logger.log(`✅ 텍스트 추가 성공: ${annotation.id} = "${textValue}"`, {
          xPt, yPt, fontSize, pageIndex, pageWidth, pageHeight,
          textLength: textValue.length,
          drawOptions
        });
        logger.log(`=== PDF에 텍스트 그리기 완료 ===`);
      } catch (error) {
        logger.error(`❌ 텍스트 추가 오류 (어노테이션 ${annotation.id}):`, error);
        logger.error('오류 상세:', {
          errorMessage: error instanceof Error ? error.message : String(error),
          errorStack: error instanceof Error ? error.stack : undefined,
          annotation: { id: annotation.id, x: annotation.x, y: annotation.y, page: pageIndex },
          coordinates: { xPt, yPt, widthPt, heightPt },
          pageSize: { pageWidth, pageHeight },
          textValue: textValue,
          textValueType: typeof textValue
        });
      }
    }

    logger.log(`총 ${textAddedCount}개의 텍스트와 ${signatureAddedCount}개의 서명이 추가되었습니다.`);

    // 수정된 PDF 저장
    // pdf-lib는 원본 PDF의 모든 내용을 자동으로 보존합니다
    let modifiedPdfBytes: Uint8Array;
    try {
      modifiedPdfBytes = await pdfDoc.save();
      logger.log('PDF 저장 성공:', { 
        originalSize: pdfBytes.length, 
        modifiedSize: modifiedPdfBytes.length,
        textFieldsAdded: textAddedCount,
        pageCount: pages.length
      });
      
      // 원본 PDF 크기와 비교하여 크기가 비정상적으로 작으면 경고
      if (modifiedPdfBytes.length < pdfBytes.length * 0.5) {
        logger.warn('PDF 크기가 원본보다 크게 줄어들었습니다. 일부 내용이 손실되었을 수 있습니다.');
      }
    } catch (error) {
      logger.error('PDF 저장 실패:', error);
      return NextResponse.json({ error: 'PDF 저장 중 오류가 발생했습니다.' }, { status: 500 });
    }

    // PDF 응답 반환
    // modifiedPdfBytes가 Uint8Array인지 보장하고 파일명을 안전하게 인코딩
    const pdfResultBytes =
      modifiedPdfBytes instanceof Uint8Array
        ? modifiedPdfBytes
        : new TextEncoder().encode(String(modifiedPdfBytes));

    const rawTitle = `${contract.title || '계약서'}_${contract.contract_number || contractId}` || 'contract';
    const safeTitle = rawTitle
      .toString()
      .normalize('NFKD')
      .replace(/[^\w.-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '') || 'contract';
    const encodedFilename = encodeURIComponent(`${safeTitle}.pdf`);

    return new NextResponse(Buffer.from(pdfResultBytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${encodedFilename}"`,
        'Cache-Control': 'no-cache'
      }
    });

  } catch (error) {
    logger.error('PDF 생성 오류:', error);
    return NextResponse.json({ 
      error: 'PDF 생성 중 오류가 발생했습니다.',
      details: error instanceof Error ? error.message : '알 수 없는 오류'
    }, { status: 500 });
  }
}

