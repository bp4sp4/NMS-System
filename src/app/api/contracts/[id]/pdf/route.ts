import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { readFile } from 'fs/promises';
import { join } from 'path';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

    const { id: contractId } = await params;
    
    if (!contractId) {
      return NextResponse.json({ error: '계약서 ID가 필요합니다.' }, { status: 400 });
    }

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

    // 권한 확인 (계약서 작성자, 할당된 계약서, 경영지원본부, 마스터/어드민 계정)
    const isContractAuthor = contract.applicant_id === userId;
    
    // 할당 확인
    let isAssignedContract = false;
    if (userId) {
      const { data: assignment } = await supabaseAdmin
        .from('contract_assignments')
        .select('*')
        .eq('contract_id', contractId)
        .eq('assigned_to', userId)
        .maybeSingle();
      
      if (assignment) {
        isAssignedContract = true;
      }
    }
    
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
      }
      
      if (userProfile) {
        userBranch = userProfile.branch || null;
        isAdmin = userProfile.is_admin === true || false;
        isSuperAdmin = userProfile.is_super_admin === true || false;
      }
      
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
    
    const isManagementSupport = userBranch === '경영지원본부';
    const hasAdminAccess = isAdmin || isSuperAdmin;
    
    logger.log('PDF 다운로드 권한 확인:', {
      userId,
      isContractAuthor,
      isAssignedContract,
      isManagementSupport,
      hasAdminAccess,
      isAdmin,
      isSuperAdmin,
      userBranch,
      contractApplicantId: contract.applicant_id
    });
    
    if (!hasAdminAccess && !isManagementSupport && !isContractAuthor && !isAssignedContract) {
      logger.error('PDF 다운로드 권한 없음:', {
        userId,
        hasAdminAccess,
        isManagementSupport,
        isContractAuthor,
        isAssignedContract,
        contractApplicantId: contract.applicant_id
      });
      return NextResponse.json({ 
        error: 'PDF 다운로드 권한이 없습니다. 계약서 작성자, 할당된 계약서, 경영지원본부, 또는 관리자만 다운로드할 수 있습니다.' 
      }, { status: 403 });
    }
    
    logger.log('PDF 다운로드 권한 확인 완료 - 허용됨');

    // form_data 파싱 (JSON 문자열인 경우)
    let parsedFormData: any = contract.form_data;
    if (typeof parsedFormData === 'string') {
      try {
        parsedFormData = JSON.parse(parsedFormData);
      } catch (e) {
        logger.error('form_data JSON 파싱 오류:', e);
        parsedFormData = {};
      }
    }

    // PDF URL 또는 데이터 찾기 (여러 소스에서 확인)
    let pdfUrl: string | null = contract.pdf_url || parsedFormData?.pdf_url || null;
    let pdfData = contract.pdf_data || parsedFormData?.pdf_data;

    // form_data에서 추가로 PDF 정보 찾기 (다양한 키 이름 시도)
    if (!pdfUrl && !pdfData && parsedFormData) {
      // form_data의 모든 키를 확인
      Object.keys(parsedFormData).forEach(key => {
        if (key.toLowerCase().includes('pdf_url') || key.toLowerCase().includes('pdfurl')) {
          pdfUrl = parsedFormData[key] || null;
        }
        if (key.toLowerCase().includes('pdf_data') || key.toLowerCase().includes('pdfdata')) {
          pdfData = parsedFormData[key] || null;
        }
      });
    }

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

    // 템플릿 API에서도 PDF 데이터 확인 (조건 완화: template_id만 있으면 시도)
    const templateIdToCheck = contract.template_id;
    if (!pdfUrl && !pdfData && templateIdToCheck) {
      try {
        logger.log('템플릿에서 PDF 정보 가져오기 시도:', templateIdToCheck);
        const { data: template, error: templateError } = await supabaseAdmin
          .from('contract_templates')
          .select('file_data, pdf_url')
          .eq('id', templateIdToCheck)
          .single();
        
        if (templateError) {
          logger.error('템플릿 조회 오류:', templateError);
        }
        
        if (!templateError && template) {
          logger.log('템플릿 조회 성공:', {
            hasFileData: !!template.file_data,
            hasPdfUrl: !!template.pdf_url,
            fileDataType: typeof template.file_data
          });
          
          // template.file_data가 base64로 인코딩된 경우 디코딩 후 JSON 파싱
          if (template.file_data && typeof template.file_data === 'string') {
            try {
              // base64 디코딩
              const decodedContent = Buffer.from(template.file_data, 'base64').toString('utf8');
              const trimmedContent = decodedContent.trim();
              
              // JSON 문자열인 경우 파싱
              if (trimmedContent.startsWith('{')) {
                try {
                  const parsedTemplateContent = JSON.parse(decodedContent);
                  logger.log('템플릿 file_data 파싱 성공:', {
                    hasPdfUrl: !!parsedTemplateContent.pdf_url,
                    hasPdfData: !!parsedTemplateContent.pdf_data,
                    type: parsedTemplateContent.type
                  });
                  
                  if (parsedTemplateContent.pdf_url) {
                    pdfUrl = parsedTemplateContent.pdf_url;
                    logger.log('템플릿에서 pdf_url 추출 성공 (file_data에서)');
                  } else if (parsedTemplateContent.pdf_data) {
                    pdfData = parsedTemplateContent.pdf_data;
                    logger.log('템플릿에서 pdf_data 추출 성공 (file_data에서):', { length: pdfData.length });
                  }
                } catch (e) {
                  logger.error('템플릿 file_data JSON 파싱 오류:', e);
                }
              }
            } catch (decodeError) {
              logger.error('템플릿 file_data 디코딩 오류:', decodeError);
            }
          }
          
          // template에 직접 있는 경우
          if (!pdfUrl && !pdfData && template.pdf_url) {
            pdfUrl = template.pdf_url;
            logger.log('템플릿에서 pdf_url 직접 추출 성공');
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

    // PDF 파일이 없으면 에러 (상세한 디버깅 정보 포함)
    if (!pdfUrl && !pdfData) {
      logger.error('PDF 파일을 찾을 수 없습니다:', {
        hasPdfUrl: !!contract.pdf_url,
        hasFormDataPdfUrl: !!contract.form_data?.pdf_url,
        hasPdfData: !!contract.pdf_data,
        hasFormDataPdfData: !!contract.form_data?.pdf_data,
        hasTemplateContent: !!contract.template_content,
        hasRenderedContent: !!contract.rendered_content,
        hasTemplateId: !!contract.template_id,
        formDataKeys: contract.form_data ? Object.keys(contract.form_data) : [],
        contractId: contractId
      });
      return NextResponse.json({ 
        error: 'PDF 파일을 찾을 수 없습니다. 계약서에 PDF 템플릿이 연결되어 있지 않거나 PDF 데이터가 저장되지 않았습니다.' 
      }, { status: 404 });
    }

    // 어노테이션 데이터 가져오기 (이미 위에서 파싱됨)
    const annotations = parsedFormData?.annotations || [];
    const formData = parsedFormData || {};
    
    logger.log('어노테이션 데이터:', { 
      annotationCount: annotations.length,
      annotations: annotations.map((a: any) => ({ id: a.id, type: a.type, page: a.page })),
      formDataKeys: Object.keys(formData)
    });

    // pdf-lib 동적 import
    let PDFDocument: any;
    let pdfLib: any;
    try {
      pdfLib = await import('pdf-lib');
      PDFDocument = pdfLib.PDFDocument;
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

    // PDF 문서 로드
    let pdfDoc: any;
    let fontkitReady = false;
    try {
      pdfDoc = await PDFDocument.load(pdfBytes);

      // 커스텀 폰트 임베드를 위해 fontkit 등록
      try {
        const fontkitModule: any =
          (await import('@pdf-lib/fontkit')).default ??
          (await import('@pdf-lib/fontkit'));
        pdfDoc.registerFontkit(fontkitModule);
        fontkitReady = true;
        logger.log('fontkit 등록 완료');
      } catch (e) {
        logger.warn('fontkit 로드 실패:', e);
      }

      logger.log('PDF 문서 로드 성공:', { 
        pageCount: pdfDoc.getPageCount(),
        pdfSize: pdfBytes.length 
      });
    } catch (error) {
      logger.error('PDF 문서 로드 실패:', error);
      return NextResponse.json({ error: 'PDF 파일을 로드할 수 없습니다.' }, { status: 500 });
    }

    // 한글 폰트 로드
    let font: any;
    let fontLoaded = false;
    
    const localFontPaths = [
      join(process.cwd(), 'public', 'fonts', 'NotoSansKR-Regular.ttf'),
      join(process.cwd(), 'fonts', 'NotoSansKR-Regular.ttf'),
    ];
    
    if (fontkitReady) {
      for (const fontPath of localFontPaths) {
        try {
          const fontBytes = await readFile(fontPath);
          font = await pdfDoc.embedFont(fontBytes);
          logger.log('✅ 한글 폰트(Noto Sans KR) 로드 성공 (로컬 파일)');
          fontLoaded = true;
          break;
        } catch (_error: any) {
          logger.log(`로컬 폰트 파일 없음: ${fontPath}`);
        }
      }
    }
    
    // 로컬 파일이 없으면 CDN에서 다운로드
    if (!fontLoaded && fontkitReady) {
      const fontSources = [
        'https://raw.githubusercontent.com/google/fonts/main/ofl/notosanskr/NotoSansKR-Regular.ttf',
        'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/notosanskr/NotoSansKR-Regular.ttf',
      ];
      
      for (const fontUrl of fontSources) {
        try {
          logger.log(`폰트 다운로드 시도: ${fontUrl}`);
          const fontResponse = await fetch(fontUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            },
          });
          
          if (!fontResponse.ok) {
            logger.warn(`폰트 다운로드 실패 (${fontResponse.status}): ${fontUrl}`);
            continue;
          }
          
          const fontBytes = await fontResponse.arrayBuffer();
          
          if (fontBytes.byteLength < 1000) {
            logger.warn('폰트 파일이 너무 작습니다. 다음 소스로 시도합니다.');
            continue;
          }
          
          font = await pdfDoc.embedFont(fontBytes);
          logger.log('✅ 한글 폰트(Noto Sans KR) 로드 성공');
          fontLoaded = true;
          break;
        } catch (_error: any) {
          logger.warn(`폰트 로드 실패 (${fontUrl}):`, _error?.message || _error);
          continue;
        }
      }
    }
    
    // 모든 소스 실패 시 폴백
    if (!fontLoaded) {
      logger.warn('모든 한글 폰트 소스 로드 실패. Helvetica로 대체합니다.');
      try {
        font = await pdfDoc.embedStandardFont(pdfLib.StandardFonts.Helvetica);
        logger.warn('⚠️ Helvetica 폰트로 대체되었습니다. 한글이 사각형(□)으로 표시될 수 있습니다.');
      } catch (fallbackError) {
        logger.error('폰트 로드 완전 실패:', fallbackError);
        return NextResponse.json({ 
          error: '한글 폰트를 로드할 수 없습니다. PDF 생성이 실패했습니다.'
        }, { status: 500 });
      }
    }

    const pages = pdfDoc.getPages();
    logger.log('PDF 페이지 수:', pages.length);

    // 각 어노테이션에 입력된 텍스트 및 서명 추가
    let textAddedCount = 0;
    let signatureAddedCount = 0;
    
    // 서명 필드 먼저 처리
    for (const annotation of annotations) {
      if (annotation.type === 'signature') {
        const pageIndex = annotation.page || 0;
        if (pageIndex >= pages.length) {
          logger.warn(`서명 필드 페이지 인덱스 ${pageIndex}가 범위를 벗어났습니다.`);
          continue;
        }

        const page = pages[pageIndex];
        const { height: pageHeight, width: pageWidth } = page.getSize();

        const annotationId = annotation.id;
        const annotationIdStr = String(annotationId);
        const annotationIdNum = typeof annotationId === 'string' && !isNaN(Number(annotationId)) ? Number(annotationId) : null;
        
        const signatureData = annotation.data || 
                      formData[annotationId] || 
                      formData[annotationIdStr] || 
                      (annotationIdNum !== null ? formData[annotationIdNum] : null) ||
                      '';
        
        if (!signatureData || typeof signatureData !== 'string' || !signatureData.startsWith('data:image')) {
          logger.warn(`서명 필드 ${annotationId}에 유효한 서명 데이터가 없습니다.`);
          continue;
        }

        try {
          const base64Data = signatureData.split(',')[1] || signatureData;
          const imageBytes = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
          
          let image: any;
          let imageDims: any;
          
          if (signatureData.includes('data:image/png') || signatureData.includes('image/png')) {
            image = await pdfDoc.embedPng(imageBytes);
            imageDims = image.scale(0.5);
          } else if (signatureData.includes('data:image/jpeg') || signatureData.includes('image/jpeg') || signatureData.includes('data:image/jpg') || signatureData.includes('image/jpg')) {
            image = await pdfDoc.embedJpg(imageBytes);
            imageDims = image.scale(0.5);
          } else {
            try {
              image = await pdfDoc.embedPng(imageBytes);
              imageDims = image.scale(0.5);
            } catch (pngError) {
              image = await pdfDoc.embedJpg(imageBytes);
              imageDims = image.scale(0.5);
            }
          }

          const zoom = 1.5;
          const xPt = annotation.x / zoom;
          const widthPt = (annotation.width || 200) / zoom;
          const heightPt = (annotation.height || 100) / zoom;
          const yFromTop = annotation.y / zoom;
          const yPt = pageHeight - yFromTop - heightPt;

          const imageWidth = Math.min(widthPt, imageDims.width);
          const imageHeight = (imageWidth / imageDims.width) * imageDims.height;
          const finalImageHeight = Math.min(imageHeight, heightPt);

          if (xPt < 0 || xPt > pageWidth || yPt < 0 || yPt > pageHeight) {
            logger.warn(`서명 필드 ${annotation.id}의 좌표가 페이지 범위를 벗어났습니다.`);
            continue;
          }

          page.drawImage(image, {
            x: xPt,
            y: yPt,
            width: imageWidth,
            height: finalImageHeight,
          });

          signatureAddedCount++;
          logger.log(`✅ 서명 추가 성공: ${annotation.id}`);
        } catch (error) {
          logger.error(`❌ 서명 추가 오류 (어노테이션 ${annotation.id}):`, error);
        }
        continue;
      }
    }
    
    // 텍스트 필드 처리
    for (const annotation of annotations) {
      if (annotation.type !== 'text') continue;

      const pageIndex = annotation.page || 0;
      if (pageIndex >= pages.length) {
        logger.warn(`페이지 인덱스 ${pageIndex}가 범위를 벗어났습니다.`);
        continue;
      }

      const page = pages[pageIndex];
      const { height: pageHeight, width: pageWidth } = page.getSize();

      const annotationId = annotation.id;
      const annotationIdStr = String(annotationId);
      const annotationIdNum = typeof annotationId === 'string' && !isNaN(Number(annotationId)) ? Number(annotationId) : null;
      
      const rawTextValue = formData[annotationId] || 
                     formData[annotationIdStr] || 
                     (annotationIdNum !== null ? formData[annotationIdNum] : null) ||
                     '';
      const textValue = rawTextValue === null || rawTextValue === undefined ? '' : String(rawTextValue);
      
      if (rawTextValue === null || rawTextValue === undefined) {
        logger.warn(`어노테이션 ${annotationId}에 값이 없습니다. 스킵합니다.`);
        continue;
      }
      
      if (textValue === '') {
        logger.log(`어노테이션 ${annotationId}에 빈 값이 있습니다.`);
      }

      const containsNonAscii = /[^\x00-\x7F]/.test(textValue);
      if (!fontLoaded && containsNonAscii) {
        logger.error('유니코드 폰트가 없어 텍스트를 추가할 수 없습니다.');
        continue;
      }

      const zoom = 1.5;
      const xPt = annotation.x / zoom;
      const widthPt = (annotation.width || 200) / zoom;
      const heightPt = (annotation.height || 30) / zoom;
      const yFromTop = annotation.y / zoom;
      const yPt = pageHeight - yFromTop;

      const fontSize = Math.min(heightPt * 0.7, 12);

      if (xPt < 0 || xPt > pageWidth || yPt < 0 || yPt > pageHeight) {
        logger.warn(`어노테이션 ${annotation.id}의 좌표가 페이지 범위를 벗어났습니다.`);
        continue;
      }

      try {
        const { rgb } = pdfLib;
        const textColor = rgb(0, 0, 0);
        const textBaselineY = yPt - (fontSize * 1.2);
        
        const drawOptions: any = {
          x: xPt,
          y: textBaselineY,
          size: fontSize,
          font: font,
          color: textColor,
          maxWidth: Math.max(widthPt, 10),
          opacity: 1.0,
        };
        
        page.drawText(textValue, drawOptions);
        textAddedCount++;
        
        logger.log(`✅ 텍스트 추가 성공: ${annotation.id} = "${textValue}"`);
      } catch (error) {
        logger.error(`❌ 텍스트 추가 오류 (어노테이션 ${annotation.id}):`, error);
      }
    }

    logger.log(`총 ${textAddedCount}개의 텍스트와 ${signatureAddedCount}개의 서명이 추가되었습니다.`);

    // 수정된 PDF 저장
    let modifiedPdfBytes: Uint8Array;
    try {
      modifiedPdfBytes = await pdfDoc.save();
      logger.log('PDF 저장 성공:', { 
        originalSize: pdfBytes.length, 
        modifiedSize: modifiedPdfBytes.length,
        textFieldsAdded: textAddedCount,
        signatureFieldsAdded: signatureAddedCount,
        pageCount: pages.length
      });
    } catch (error) {
      logger.error('PDF 저장 실패:', error);
      return NextResponse.json({ error: 'PDF 저장 중 오류가 발생했습니다.' }, { status: 500 });
    }

    // PDF 응답 반환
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
