"use client";

import { useState, useEffect, use, useRef, useCallback } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { Download, Edit, ArrowLeft, FileText } from "lucide-react";
import { parseTemplate, type ParsedTemplate } from "@/lib/templateParser";
import { canWriteContract, canViewContract, canEditContract } from "@/lib/contractPermissions";
import styles from "./page.module.css";
import editorStyles from "../document-editor/page.module.css";
import documentEditorStyles from "../document-editor/page.module.css";
import nextDynamic from "next/dynamic";

// PDFViewer를 동적으로 로드
const DynamicPDFViewer = nextDynamic(() => import("@/components/PDFViewer"), {
  ssr: false,
  loading: () => <p>PDF 뷰어를 불러오는 중...</p>,
});

interface Contract {
  id: string;
  title: string;
  contract_number: string;
  contract_type: string;
  amount: number;
  status: string;
  applicant_id?: string;
  form_data: { [key: string]: any };
  rendered_content: string;
  template_content?: string;
  template_id?: string;
  pdf_data?: string;
  pdf_url?: string;
  resident_certificate_full?: string;
  resident_certificate_summary?: string;
  created_at: string;
  updated_at: string;
}

export default function ContractDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [contract, setContract] = useState<Contract | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [finalRenderedContent, setFinalRenderedContent] = useState<string>("");
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [zoom] = useState(1.5);
  const pdfContainerRef = useRef<HTMLDivElement>(null);
  const annotationsSetupRef = useRef<boolean>(false);
  
  const resolvedParams = use(params);


  const loadContract = useCallback(async () => {
    try {
      setLoading(true);
      
      // 사용자 정보가 없으면 로그인 페이지로 이동
      if (!user) {
        setError('사용자 정보가 없습니다.');
        router.push('/auth/login');
        return;
      }
      
      // 사용자 정보를 쿠키에 저장
      document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;
      document.cookie = `userBranch=${encodeURIComponent(user.branch)}; path=/; max-age=3600`;
      
      // Supabase 세션에서 토큰 가져오기
      const { data: { session } } = await supabase.auth.getSession();
      
      let response;
      if (session?.access_token) {
        // 세션이 있는 경우 토큰으로 요청
        response = await fetch(`/api/contracts/${resolvedParams.id}`, {
          headers: {
            'Authorization': `Bearer ${session.access_token}`,
            'Content-Type': 'application/json'
          }
        });
      } else {
        // 세션이 없는 경우 쿠키만으로 요청
        response = await fetch(`/api/contracts/${resolvedParams.id}`, {
          headers: {
            'Content-Type': 'application/json'
          }
        });
      }
      
      if (response.ok) {
        const data = await response.json();
        const contractData = data.contract;
        
        // form_data 파싱 (문자열일 수 있음)
        let formDataRaw = contractData.form_data;
        if (typeof formDataRaw === "string") {
          try {
            formDataRaw = JSON.parse(formDataRaw);
          } catch {
            formDataRaw = {};
          }
        }

        // rendered_content 먼저 확인 (JSON일 수 있음)
        let renderedContentParsed: any = null;
        if (contractData.rendered_content) {
          try {
            renderedContentParsed = JSON.parse(contractData.rendered_content);
          } catch {
            // JSON이 아니면 문자열로 처리
          }
        }

        // PDF/어노테이션 추출 우선순위:
        // 1. rendered_content (JSON인 경우)
        // 2. form_data
        // 3. contractData 직접 필드
        // 4. template_content
        let pdfUrl: string | null = null;
        let pdfData: string | null = null;
        let annotations: any[] | null = null;

        // 1. rendered_content에서 추출 (최우선)
        if (renderedContentParsed) {
          pdfUrl = renderedContentParsed.pdf_url || null;
          pdfData = renderedContentParsed.pdf_data || null;
          if (Array.isArray(renderedContentParsed.annotations)) {
            annotations = renderedContentParsed.annotations;
          }
        }

        // 2. form_data에서 추출
        if (!pdfUrl && !pdfData) {
          pdfUrl = formDataRaw?.pdf_url || null;
          pdfData = formDataRaw?.pdf_data || null;
        }
        if (!annotations && Array.isArray(formDataRaw?.annotations)) {
          annotations = formDataRaw.annotations;
        }

        // 3. contractData 직접 필드에서 추출
        if (!pdfUrl) pdfUrl = contractData.pdf_url || null;
        if (!pdfData) pdfData = contractData.pdf_data || null;

        // template_content 확인
        let templateContent = contractData.template_content;

        // template_content가 없거나 PDF 데이터가 없으면 템플릿에서 가져오기
        if ((!templateContent || !pdfData) && contractData.template_id) {
          try {
            const templateResponse = await fetch(`/api/contract-templates`);
            if (templateResponse.ok) {
              const templateData = await templateResponse.json();
              const foundTemplate = templateData.templates?.find((t: any) => t.id === contractData.template_id);
              if (foundTemplate) {
                if (!templateContent) {
                  templateContent = foundTemplate.content;
                }
                // 템플릿이 업로드된 템플릿인 경우
                if (foundTemplate.isUploadedTemplate) {
                  if (foundTemplate.pdf_data && !pdfData) {
                    pdfData = foundTemplate.pdf_data;
                  }
                  if (foundTemplate.form_data?.pdf_data && !pdfData) {
                    pdfData = foundTemplate.form_data.pdf_data;
                  }
                  if (foundTemplate.form_data?.pdf_url && !pdfUrl) {
                    pdfUrl = foundTemplate.form_data.pdf_url;
                  }
                  if (foundTemplate.form_data?.annotations && !annotations) {
                    annotations = foundTemplate.form_data.annotations;
                  }
                }
              }
            }
          } catch (error) {
            logger.error('템플릿 로드 오류:', error);
          }
        }

        // 4. template_content에 JSON이 들어있는 경우 추출
        if (!(pdfUrl || pdfData) && templateContent) {
          try {
            const parsedContent = JSON.parse(templateContent);
            if (parsedContent?.pdf_url) pdfUrl = parsedContent.pdf_url;
            if (parsedContent?.pdf_data) pdfData = parsedContent.pdf_data;
            if (Array.isArray(parsedContent?.annotations) && !annotations) {
              annotations = parsedContent.annotations;
            }
          } catch {
            // 문자열 템플릿이면 무시
          }
        }

        // contractData 업데이트
        contractData.form_data = formDataRaw;
        setContract(contractData);
        
        // 계약서 로드 시 어노테이션 재설정 허용
        annotationsSetupRef.current = false;
        
        // fileName과 fileType이 있으면 PDF 템플릿으로 간주
        const isPdfTemplate = pdfUrl || pdfData || (formDataRaw?.fileName && formDataRaw?.fileType === 'pdf');

        // 디버깅 로그
        logger.log('PDF 데이터 확인:', {
          hasPdfUrl: !!pdfUrl,
          hasPdfData: !!pdfData,
          hasFormDataPdfData: !!formDataRaw?.pdf_data,
          hasFormDataPdfUrl: !!formDataRaw?.pdf_url,
          hasTemplateContent: !!templateContent,
          hasRenderedContent: !!contractData.rendered_content,
          hasRenderedContentParsed: !!renderedContentParsed,
          hasAnnotations: !!annotations,
          isPdfTemplate,
          formDataKeys: Object.keys(formDataRaw || {}),
          renderedContentType: typeof contractData.rendered_content,
          renderedContentPreview: contractData.rendered_content?.substring(0, 100),
        });

        // PDF 파일 URL 설정
        if (pdfUrl) {
          setPdfPreviewUrl(pdfUrl);
          logger.log('PDF URL 사용:', pdfUrl);
        } else if (pdfData) {
          try {
            const byteChars = atob(pdfData);
            const byteNumbers = new Array(byteChars.length);
            for (let i = 0; i < byteChars.length; i++) {
              byteNumbers[i] = byteChars.charCodeAt(i);
            }
            const byteArray = new Uint8Array(byteNumbers);
            const blob = new Blob([byteArray], { type: "application/pdf" });
            const url = URL.createObjectURL(blob);
            setPdfPreviewUrl(url);
            logger.log('PDF URL 생성 완료 (base64에서 변환):', url);
          } catch (err) {
            logger.error("PDF 데이터 변환 오류:", err);
            // 변환 실패 시 fallback 사용
            const fallbackUrl = `/api/contracts/${resolvedParams.id}/pdf?ts=${Date.now()}`;
            setPdfPreviewUrl(fallbackUrl);
          }
        } else if (isPdfTemplate) {
          // PDF 템플릿이지만 URL/데이터가 없을 때 서버에서 렌더링한 PDF 엔드포인트로 fallback
          const fallbackUrl = `/api/contracts/${resolvedParams.id}/pdf?ts=${Date.now()}`;
          setPdfPreviewUrl(fallbackUrl);
          logger.log('PDF 템플릿 fallback URL 사용:', fallbackUrl);
        } else {
          logger.log('PDF 데이터 없음:', {
            hasPdfUrl: !!pdfUrl,
            hasPdfData: !!pdfData,
            hasFormDataPdfData: !!formDataRaw?.pdf_data,
            hasFormDataPdfUrl: !!formDataRaw?.pdf_url,
            hasTemplateContent: !!templateContent,
            hasRenderedContent: !!contractData.rendered_content,
            hasRenderedContentParsed: !!renderedContentParsed,
            hasAnnotations: !!annotations,
            isPdfTemplate,
            formDataKeys: Object.keys(formDataRaw || {}),
            renderedContentType: typeof contractData.rendered_content,
            renderedContentPreview: contractData.rendered_content?.substring(0, 100),
          });
        }
        
        // PDF 데이터가 있으면 템플릿 렌더링은 건너뛰고 PDF만 표시
        // rendered_content가 JSON 문자열이면 HTML 렌더링 건너뛰기
        const isRenderedContentJson = !!renderedContentParsed;
        
        if (contractData.form_data && !isPdfTemplate && !isRenderedContentJson) {
          // 템플릿 내용 가져오기 (템플릿이 있으면 사용, 없으면 rendered_content를 템플릿으로 사용)
          let templateContent = contractData.template_content || contractData.rendered_content || '';
          
          // 템플릿이 없으면 API에서 가져오기 (파일 업로드 계약서가 아닌 경우만)
          if (!contractData.template_content && contractData.template_id && contractData.template_id !== "00000000-0000-0000-0000-000000000000") {
            try {
              const templateResponse = await fetch(`/api/contract-templates/${contractData.template_id}`);
              if (templateResponse.ok) {
                const templateData = await templateResponse.json();
                templateContent = templateData.template?.template_content || templateData.template?.content || templateContent;
              }
            } catch (error) {
              logger.error('템플릿 로드 실패:', error);
            }
          }
          
          // 템플릿 파싱
          const parsedTemplate = parseTemplate(templateContent);
          
          // form_data를 사용하여 렌더링 (create 페이지와 동일한 로직)
          let rendered = parsedTemplate.content;
          
          // 서명 변수 처리
          const signatureMapping: { [key: string]: string } = {};
          if (contractData.form_data.signature) {
            signatureMapping.signature = contractData.form_data.signature;
            signatureMapping.worker_signature = contractData.form_data.signature;
            signatureMapping.ceo_name = contractData.form_data.signature;
          }
          
          const dataWithSignature = { ...contractData.form_data, ...signatureMapping };
          
          // 서명 변수 처리
          rendered = rendered.replace(/\{\{(signature|worker_signature|ceo_name|employee_signature|company_signature|employer_signature|user_signature)\}\}/g, (match, variableName) => {
            const value = dataWithSignature[variableName];
            if (value && value.trim()) {
              return `<img src="${value}" alt="서명" style="width: 100px !important; height: 50px !important; object-fit: contain !important;" />`;
            }
            return match;
          });
          
          // 일반 변수 치환
          Object.keys(dataWithSignature).forEach(key => {
            if (!['signature', 'worker_signature', 'ceo_name', 'employee_signature', 'company_signature', 'employer_signature', 'user_signature', 'annotations', 'fileName', 'fileType', 'pdf_data'].includes(key)) {
              const value = dataWithSignature[key];
              if (value !== undefined && value !== null && value !== '') {
                const regex = new RegExp(`\\{\\{${key}\\}\\}`, 'g');
                rendered = rendered.replace(regex, value);
              }
            }
          });
          
          // Markdown 스타일 처리
          rendered = rendered.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
          rendered = rendered.replace(/\*(.*?)\*/g, '<em>$1</em>');
          rendered = rendered.replace(/`(.*?)`/g, '<code>$1</code>');
          
          // 줄바꿈 처리
          rendered = rendered.replace(/\n/g, '<br>');
          
          // siginaure__wrapper에 flex row 스타일 적용하여 내부 요소들을 한 줄로 배치
          rendered = rendered.replace(/<div class="siginaure__wrapper[^"]*"[^>]*>(.*?)<\/div>/gi, (match, content) => {
            return `<div class="siginaure__wrapper" style="display: flex !important; flex-direction: row !important; align-items: center !important; justify-content: center !important; gap: 1rem !important; flex-wrap: nowrap !important; width: 100% !important;">${content}</div>`;
          });
          
          // 서명 그룹이 있는 경우 그 스타일을 확실하게 설정
          rendered = rendered.replace(/<div class="signature-group"[^>]*>(.*?)<\/div>/gi, (match, content) => {
            return `<div class="signature-group" style="display: flex !important; flex-direction: row !important; align-items: center !important; justify-content: center !important; gap: 1rem !important; margin: 0 !important; flex-wrap: nowrap !important;">${content}</div>`;
          });
          
          // 동의 섹션 가운데 정렬 처리 (동의 텍스트와 버튼이 함께 있는 경우)
          rendered = rendered.replace(/(동의[^<]*?)(<button[^>]*>.*?<\/button>|<span[^>]*>.*?<\/span>|[\d]+)/gi, (match, text, button) => {
            return `<div style="display: flex; align-items: center; flex-direction: row; justify-content: center; gap: 0.5rem; margin: 0; text-align: center;">${text}${button}</div>`;
          });
          
          // 동의가 포함된 줄 가운데 정렬
          rendered = rendered.replace(/(<p[^>]*>.*?동의.*?<\/p>)/gi, (match) => {
            if (!match.includes('text-align')) {
              return match.replace('<p', '<p style="text-align: center;"');
            }
            return match;
          });
          
          setFinalRenderedContent(rendered);
        } else if (isPdfTemplate || isRenderedContentJson) {
          // PDF 데이터가 있거나 rendered_content가 JSON 문자열이면 rendered_content는 빈 문자열로 설정 (PDF만 표시)
          setFinalRenderedContent('');
        } else {
          // rendered_content가 JSON 문자열이 아닌 경우에만 HTML로 렌더링
          const isJsonString = contractData.rendered_content && 
            typeof contractData.rendered_content === 'string' && 
            (contractData.rendered_content.trim().startsWith('{') || contractData.rendered_content.trim().startsWith('['));
          
          if (isJsonString) {
            // JSON 문자열이면 표시하지 않음
            setFinalRenderedContent('');
          } else {
            setFinalRenderedContent(contractData.rendered_content || '');
          }
        }
      } else if (response.status === 401) {
        setError('인증이 필요합니다.');
        router.push('/auth/login');
      } else if (response.status === 403) {
        setError('이 계약서에 접근할 권한이 없습니다. 작성한 사람이 아니거나 경영지원본부가 아닙니다.');
      } else {
        const errorData = await response.json();
        if (errorData.error && errorData.error.includes('권한')) {
          setError('이 계약서에 접근할 권한이 없습니다. 작성한 사람이 아니거나 경영지원본부가 아닙니다.');
        } else {
          setError(errorData.error || '계약서를 불러오는데 실패했습니다.');
        }
      }
    } catch (error) {
      logger.error('계약서 로드 오류:', error);
      // 네트워크 오류나 기타 예외 상황에 대한 더 구체적인 메시지
      if (error instanceof TypeError && error.message.includes('fetch')) {
        setError('네트워크 연결을 확인해주세요.');
      } else {
        setError('계약서를 불러오는 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
      }
    } finally {
      setLoading(false);
    }
  }, [resolvedParams.id, user, router]);

  useEffect(() => {
    if (resolvedParams.id) {
      loadContract();
    }
  }, [resolvedParams.id, loadContract]);

  // PDF 어노테이션 표시 (읽기 전용 - 값만 표시)
  useEffect(() => {
    if (!pdfPreviewUrl || !pdfContainerRef.current || !contract || !numPages || numPages === 0) {
      return;
    }

    const annotations = contract.form_data?.annotations;
    if (!annotations || !Array.isArray(annotations) || annotations.length === 0) {
      return;
    }

    if (annotationsSetupRef.current) {
      return;
    }
    
    // 어노테이션 설정 플래그 초기화
    annotationsSetupRef.current = false;

    const setupAnnotations = () => {
      const pdfPages = pdfContainerRef.current?.querySelector(`.${editorStyles.pdfPages}`);
      if (!pdfPages) {
        setTimeout(setupAnnotations, 200);
        return;
      }

      const pageElements = pdfPages.querySelectorAll(`.${editorStyles.pdfPage}`);
      if (pageElements.length === 0) {
        setTimeout(setupAnnotations, 200);
        return;
      }

      pageElements.forEach((pageEl) => {
        const pageDiv = pageEl as HTMLElement;
        const pageIndexAttr = pageDiv.getAttribute('data-page-index');
        const pageIndex = pageIndexAttr ? parseInt(pageIndexAttr) : 0;
        
        const canvasWrapper = pageDiv.querySelector('div');
        const canvas = canvasWrapper?.querySelector('canvas') || pageDiv.querySelector('canvas');
        if (!canvas) return;

        const canvasRect = canvas.getBoundingClientRect();
        const pageRect = pageDiv.getBoundingClientRect();
        
        if (canvasRect.width === 0 || canvasRect.height === 0) {
          setTimeout(setupAnnotations, 200);
          return;
        }

        const existingLayer = pageDiv.querySelector(`.${documentEditorStyles.annotationLayer}`);
        if (existingLayer) {
          existingLayer.remove();
        }

        const pageAnnotations = (annotations || []).filter(
          (ann: any) => {
            const annPage = ann.page ?? 0;
            return annPage === pageIndex && (ann.type === 'text' || ann.type === 'signature');
          }
        );

        if (pageAnnotations.length === 0) return;

        const annotationLayer = document.createElement('div');
        annotationLayer.className = documentEditorStyles.annotationLayer;
        annotationLayer.style.cssText = `
          position: absolute;
          top: ${canvasRect.top - pageRect.top}px;
          left: ${canvasRect.left - pageRect.left}px;
          width: ${canvasRect.width}px;
          height: ${canvasRect.height}px;
          pointer-events: none;
          z-index: 10;
        `;

        const scaleX = canvasRect.width / canvas.width;
        const scaleY = canvasRect.height / canvas.height;

        pageAnnotations.forEach((annotation: any) => {
          const scaledX = annotation.x * scaleX;
          const scaledY = annotation.y * scaleY;
          const scaledWidth = (annotation.width || 200) * scaleX;
          const scaledHeight = (annotation.height || (annotation.type === 'signature' ? 100 : 30)) * scaleY;

          const annotationDiv = document.createElement('div');
          annotationDiv.setAttribute('data-annotation-id', annotation.id);
          annotationDiv.style.cssText = `
            position: absolute;
            left: ${scaledX}px;
            top: ${scaledY}px;
            width: ${scaledWidth}px;
            height: ${scaledHeight}px;
            pointer-events: none;
            z-index: 11;
          `;

          if (annotation.type === 'signature') {
            const signatureData = annotation.data || contract.form_data[annotation.id];
            if (signatureData) {
              const img = document.createElement('img');
              img.src = signatureData;
              img.alt = "서명";
              img.style.cssText = `
                width: 100%;
                height: 100%;
                object-fit: contain;
                display: block;
                border: 1px solid #d1d5db;
                border-radius: 4px;
                background: white;
              `;
              annotationDiv.appendChild(img);
            }
          } else {
            // 텍스트 필드 - 읽기 전용으로 표시
            const value = contract.form_data[annotation.id] || annotation.content || '';
            if (value) {
              const textDiv = document.createElement('div');
              textDiv.textContent = value;
              textDiv.style.cssText = `
                width: 100%;
                height: 100%;
                border: 1px solid #d1d5db;
                border-radius: 4px;
                padding: 4px 8px;
                font-size: 14px;
                background-color: rgba(255, 255, 255, 0.9);
                display: flex;
                align-items: center;
                color: #374151;
              `;
              annotationDiv.appendChild(textDiv);
            }
          }

          annotationLayer.appendChild(annotationDiv);
        });

        if (canvasWrapper && !canvasWrapper.querySelector(`.${documentEditorStyles.annotationLayer}`)) {
          canvasWrapper.style.position = 'relative';
          canvasWrapper.appendChild(annotationLayer);
        } else if (!pageDiv.querySelector(`.${documentEditorStyles.annotationLayer}`)) {
          pageDiv.style.position = 'relative';
          pageDiv.appendChild(annotationLayer);
        }
      });
      
      annotationsSetupRef.current = true;
    };

    const timeoutId = setTimeout(() => {
      setupAnnotations();
    }, 800);
    
    return () => {
      clearTimeout(timeoutId);
      annotationsSetupRef.current = false;
    };
  }, [pdfPreviewUrl, numPages, contract]);


  const handleDownloadPDF = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    try {
      // 리렌더링 최소화: setLoading 호출 제거 또는 최소화
      // setLoading(true); // 잠재적 리렌더링 유발 - 주석 처리
      
      // 사용자 정보가 없으면 에러
      if (!user) {
        alert('사용자 정보가 없습니다.');
        return;
      }
      
      // 사용자 정보를 쿠키에 저장
      document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;
      document.cookie = `userBranch=${encodeURIComponent(user.branch)}; path=/; max-age=3600`;
      
      // Supabase 세션에서 토큰 가져오기
      const { data: { session } } = await supabase.auth.getSession();
      
      // PDF 템플릿인지 확인 (어노테이션이 있고 PDF URL/데이터가 있는지)
      // loadContract와 동일한 로직으로 PDF 데이터 찾기
      let pdfUrl: string | null = contract?.pdf_url || contract?.form_data?.pdf_url || null;
      let pdfData = contract?.pdf_data || contract?.form_data?.pdf_data;
      
      // template_content에서 PDF 데이터 추출
      if (!pdfData && contract?.template_content && typeof contract.template_content === 'string') {
        try {
          const parsedContent = JSON.parse(contract.template_content);
          if (parsedContent?.pdf_data) {
            pdfData = parsedContent.pdf_data;
          }
          if (parsedContent?.pdf_url) {
            pdfUrl = parsedContent.pdf_url;
          }
        } catch (e) {
          // JSON 파싱 실패 무시
        }
      }
      
      // 템플릿 API에서도 PDF 데이터 확인 (loadContract와 동일한 로직)
      if (!pdfUrl && !pdfData && contract?.form_data && typeof contract.form_data === 'object') {
        const hasFileName = contract.form_data.fileName;
        const hasFileType = contract.form_data.fileType;
        const hasAnnotations = contract.form_data.annotations && Array.isArray(contract.form_data.annotations);
        
        if (hasFileName && hasFileType && hasAnnotations && contract.template_id) {
          try {
            const templateResponse = await fetch(`/api/contract-templates/${contract.template_id}`);
            if (templateResponse.ok) {
              const templateData = await templateResponse.json();
              const template = templateData.template;
              
              // template.content가 JSON 문자열인 경우 파싱
              if (template?.content && typeof template.content === 'string') {
                const trimmedContent = template.content.trim();
                if (trimmedContent.startsWith('{')) {
                  try {
                    const parsedTemplateContent = JSON.parse(template.content);
                    if (parsedTemplateContent.pdf_url) {
                      pdfUrl = parsedTemplateContent.pdf_url;
                    } else if (parsedTemplateContent.pdf_data) {
                      pdfData = parsedTemplateContent.pdf_data;
                    }
                  } catch (e) {
                    // JSON 파싱 실패 무시
                  }
                }
              }
              
              // template에 직접 있는 경우
              if (!pdfUrl && !pdfData && (template as any).pdf_url) {
                pdfUrl = (template as any).pdf_url;
              } else if (!pdfUrl && !pdfData && (template as any).pdf_data) {
                pdfData = (template as any).pdf_data;
              }
            }
          } catch (error) {
            console.error('템플릿 조회 오류:', error);
          }
        }
      }
      
      // PDF 다운로드 API 사용 (어노테이션 포함)
      // /api/contracts/[id]/pdf는 저장된 form_data의 어노테이션을 자동으로 포함하고 PDF 데이터도 자체적으로 찾습니다
      let response;
      const headers: HeadersInit = {};
      
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }
      
      // 어노테이션이 있으면 무조건 /api/contracts/[id]/pdf 사용 (이 API가 PDF 데이터를 자체적으로 찾음)
      const hasAnnotations = contract?.form_data?.annotations && Array.isArray(contract.form_data.annotations) && contract.form_data.annotations.length > 0;
      
      if (hasAnnotations) {
        // 어노테이션이 있는 경우: /api/contracts/[id]/pdf 사용 (어노테이션 포함 PDF 생성)
        // 이 API는 PDF 데이터를 자체적으로 찾고 어노테이션을 포함합니다
        response = await fetch(`/api/contracts/${resolvedParams.id}/pdf`, {
          method: 'GET',
          headers
        });
      } else if (contract?.rendered_content) {
        // 일반 HTML 템플릿 (어노테이션 없음): 기존 API 사용
        response = await fetch('/api/contracts/generate-pdf', {
          method: 'POST',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ 
            content: contract.rendered_content,
            contractId: resolvedParams.id
          }),
        });
      } else {
        alert('다운로드할 내용이 없습니다.');
        return;
      }

      if (!response.ok) {
        if (response.status === 401) {
          alert('인증이 필요합니다.');
          router.push('/auth/login');
          return;
        } else if (response.status === 403) {
          alert('PDF 다운로드 권한이 없습니다. 계약서 작성자 또는 경영지원본부만 다운로드할 수 있습니다.');
          return;
        }
        const errorData = await response.json().catch(() => ({ error: 'PDF 생성에 실패했습니다.' }));
        throw new Error(errorData.error || `HTTP ${response.status}: PDF 생성에 실패했습니다.`);
      }

      // Content-Type 확인
      const contentType = response.headers.get('content-type');
      
      if (contentType && contentType.includes('application/pdf')) {
        // PDF 파일 다운로드 (크롬 하단 다운로드 바에 표시)
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${contract.title || '계약서'}.pdf`;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        
        // 다운로드 완료 알림
        const downloadContainer = document.createElement('div');
        downloadContainer.style.position = 'fixed';
        downloadContainer.style.top = '20px';
        downloadContainer.style.right = '20px';
        downloadContainer.style.backgroundColor = '#28a745';
        downloadContainer.style.color = 'white';
        downloadContainer.style.padding = '15px 25px';
        downloadContainer.style.borderRadius = '8px';
        downloadContainer.style.fontSize = '16px';
        downloadContainer.style.fontWeight = 'bold';
        downloadContainer.style.zIndex = '10000';
        downloadContainer.style.boxShadow = '0 4px 20px rgba(0,0,0,0.3)';
        downloadContainer.innerHTML = '✅ PDF 다운로드 완료!';
        document.body.appendChild(downloadContainer);
        
        setTimeout(() => {
          if (document.body.contains(downloadContainer)) {
            document.body.removeChild(downloadContainer);
          }
        }, 3000);
      } else if (contentType && contentType.includes('text/html')) {
        // HTML 파일인 경우 새 창에서 열고 인쇄
        const htmlContent = await response.text();
        
        // 먼저 새 창을 시도 (더 강력한 방법)
        const newWindow = window.open('', '_blank', 'width=800,height=600,scrollbars=yes,resizable=yes');
        
        // 새 창이 제대로 열렸는지 확인
        if (newWindow && !newWindow.closed && newWindow.document) {
          newWindow.document.write(htmlContent);
          newWindow.document.close();

          // 메인 창에 다운로드 상태 표시
          const downloadContainer = document.createElement('div');
          downloadContainer.style.position = 'fixed';
          downloadContainer.style.top = '20px';
          downloadContainer.style.right = '20px';
          downloadContainer.style.backgroundColor = '#007bff';
          downloadContainer.style.color = 'white';
          downloadContainer.style.padding = '15px 25px';
          downloadContainer.style.borderRadius = '8px';
          downloadContainer.style.fontSize = '16px';
          downloadContainer.style.fontWeight = 'bold';
          downloadContainer.style.zIndex = '10000';
          downloadContainer.style.boxShadow = '0 4px 20px rgba(0,0,0,0.3)';
          downloadContainer.style.display = 'flex';
          downloadContainer.style.alignItems = 'center';
          downloadContainer.style.gap = '10px';
          downloadContainer.innerHTML = '🖨️ 인쇄 대화상자가 열렸습니다';
          document.body.appendChild(downloadContainer);

          // 창이 로드된 후 인쇄 대화상자 열기
          newWindow.onload = () => {
            setTimeout(() => {
              newWindow.print();
              // 인쇄 대화상자 열림 알림
              downloadContainer.innerHTML = '✅ 인쇄 대화상자 열림 - PDF로 저장하세요';
              downloadContainer.style.backgroundColor = '#28a745';
            }, 1000);
          };

          // 5초 후 알림 제거
          setTimeout(() => {
            if (document.body.contains(downloadContainer)) {
              document.body.removeChild(downloadContainer);
            }
          }, 5000);
        } else {
          // 팝업이 차단되거나 창을 열 수 없는 경우 파일 다운로드
          console.log('팝업이 차단되었거나 새 창을 열 수 없습니다. 파일 다운로드를 시작합니다.');
          
          const blob = new Blob([htmlContent], { type: 'text/html' });
          const url = window.URL.createObjectURL(blob);
          
          // 다운로드 상태 표시 컨테이너 생성
          const downloadContainer = document.createElement('div');
          downloadContainer.style.position = 'fixed';
          downloadContainer.style.top = '20px';
          downloadContainer.style.right = '20px';
          downloadContainer.style.backgroundColor = '#dc3545';
          downloadContainer.style.color = 'white';
          downloadContainer.style.padding = '15px 25px';
          downloadContainer.style.borderRadius = '8px';
          downloadContainer.style.fontSize = '16px';
          downloadContainer.style.fontWeight = 'bold';
          downloadContainer.style.zIndex = '10000';
          downloadContainer.style.boxShadow = '0 4px 20px rgba(0,0,0,0.3)';
          downloadContainer.style.display = 'flex';
          downloadContainer.style.alignItems = 'center';
          downloadContainer.style.gap = '10px';
          downloadContainer.innerHTML = '⚠️ 팝업 차단됨 - 파일 다운로드 중...';
          document.body.appendChild(downloadContainer);

          // 다운로드 실행 (여러 방법 시도)
          const a = document.createElement('a');
          a.href = url;
          a.download = `${contract.title || '계약서'}.html`;
          a.style.display = 'none';
          document.body.appendChild(a);
          
          // 즉시 다운로드 시도
          a.click();
          
          // 0.5초 후 다시 시도
          setTimeout(() => {
            a.click();
          }, 500);
          
          // 1초 후 다시 시도
          setTimeout(() => {
            a.click();
          }, 1000);

          // 다운로드 완료 상태로 변경
          setTimeout(() => {
            downloadContainer.innerHTML = '✅ HTML 파일 다운로드 완료!';
            downloadContainer.style.backgroundColor = '#28a745';
          }, 1500);

          // 3초 후 상태 메시지 제거
          setTimeout(() => {
            downloadContainer.innerHTML = '📁 다운로드 폴더를 확인하세요';
            downloadContainer.style.backgroundColor = '#17a2b8';
          }, 3000);

          // 5초 후 완전 제거
          setTimeout(() => {
            if (document.body.contains(downloadContainer)) {
              document.body.removeChild(downloadContainer);
            }
            if (document.body.contains(a)) {
              document.body.removeChild(a);
            }
            window.URL.revokeObjectURL(url);
          }, 5000);
        }
      } else {
        // 기타 파일 타입
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${contract.title || '계약서'}.pdf`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      }
    } catch (error) {
      logger.error('PDF 다운로드 오류:', error);
      const errorMessage = error instanceof Error ? error.message : 'PDF 다운로드 중 오류가 발생했습니다.';
      alert(`PDF 다운로드 실패: ${errorMessage}`);
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = () => {
    router.push(`/contracts/${resolvedParams.id}/edit`);
  };

  if (isLoading || loading) {
    return (
      <div className={styles.loading}>
        <div className={styles.loadingSpinner}></div>
        <p>로딩 중...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.content}>
          <div className={styles.errorAlert}>
            <p>{error}</p>
            <button onClick={() => router.push('/contracts')}>목록으로 돌아가기</button>
          </div>
        </div>
      </div>
    );
  }

  // 로딩이 완료된 후에만 계약서가 없으면 에러 표시
  if (!loading && !contract) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.content}>
          <div className={styles.errorAlert}>
            <p>계약서를 찾을 수 없습니다.</p>
            <button onClick={() => router.push('/contracts')}>목록으로 돌아가기</button>
          </div>
        </div>
      </div>
    );
  }

  // contract가 없으면 렌더링하지 않음
  if (!contract) {
    return null;
  }

  return (
    <div className={styles.container}>
      <Header />
      
      <div className={styles.content}>
        <div className={styles.header}>
          <div className={styles.headerTop}>
            <button 
              className={styles.backBtn}
              onClick={() => {
                // pending 상태면 pending 페이지로, 아니면 contracts 페이지로
                if (contract?.status === 'pending' || contract?.status === 'in_progress') {
                  router.push('/contracts/pending');
                } else {
                  router.push('/contracts');
                }
              }}
            >
              <ArrowLeft size={16} />
              목록으로
            </button>
            <div className={styles.headerActions}>
              {contract && (canWriteContract(user, contract) || canEditContract(user, contract)) && (
                <button
                  className={styles.editBtn}
                  onClick={() => router.push(`/contracts/${contract.id}/write`)}
                  disabled={loading}
                >
                  <Edit size={16} />
                  수정하기
                </button>
              )}
              {contract && canViewContract(user, contract) && !canEditContract(user, contract) && (
                <button
                  className={styles.viewBtn}
                  onClick={() => router.push(`/contracts/${contract.id}`)}
                  disabled={loading}
                >
                  <FileText size={16} />
                  상세보기
                </button>
              )}
              <button
                type="button"
                className={styles.downloadBtn}
                onClick={async (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.nativeEvent) {
                    e.nativeEvent.stopImmediatePropagation();
                  }
                  
                  // 다운로드 전에 모든 입력값을 로컬 스토리지에만 저장 (상태 업데이트는 하지 않음)
                  if (contract?.form_data?.annotations && Array.isArray(contract.form_data.annotations)) {
                    contract.form_data.annotations.forEach((annotation: any) => {
                      const annotationId = String(annotation.id);
                      const inputElement = document.querySelector(
                        `input[data-annotation-id="${annotationId}"]`
                      ) as HTMLInputElement;
                      
                      if (inputElement) {
                        const value = inputElement.value || '';
                        const storageKey = `contract_${resolvedParams.id}_annotation_${annotationId}`;
                        localStorage.setItem(storageKey, value);
                      }
                    });
                  }
                  
                  try {
                    await handleDownloadPDF(e);
                  } catch (error) {
                    console.error('PDF 다운로드 오류:', error);
                    setLoading(false);
                  }
                }}
                disabled={loading}
              >
                <Download size={16} />
                {loading ? '생성 중...' : 'PDF 다운로드'}
              </button>
            </div>
          </div>
          
          <div className={styles.contractInfo}>
            <h1 className={styles.title}>{contract.title}</h1>
            <div className={styles.metaInfo}>
              <span className={styles.contractNumber}>계약서 번호: {contract.contract_number}</span>
              <span className={styles.contractType}>{contract.contract_type}</span>
              <span className={styles.status}>{contract.status}</span>
            </div>
            <div className={styles.dateInfo}>
              <span>생성일: {new Date(contract.created_at).toLocaleString()}</span>
              {contract.updated_at !== contract.created_at && (
                <span>수정일: {new Date(contract.updated_at).toLocaleString()}</span>
              )}
            </div>
          </div>
        </div>

        <div className={styles.contractContent}>
          <div className={styles.renderedSection}>
            <h3 className={styles.sectionTitle}>계약서 내용</h3>
            {pdfPreviewUrl ? (
              <div 
                ref={pdfContainerRef}
                key={pdfPreviewUrl} // PDF URL이 변경될 때마다 컨테이너 재생성
                style={{ 
                  position: 'relative',
                  minHeight: '400px',
                  background: '#f3f4f6',
                  borderRadius: '0.5rem',
                  overflow: 'auto',
                  padding: '1rem'
                }}
              >
                <DynamicPDFViewer
                  file={pdfPreviewUrl}
                  onLoadSuccess={({ numPages }: { numPages: number }) => {
                    setNumPages(numPages);
                    // PDF 로드 후 어노테이션 재설정
                    setTimeout(() => {
                      annotationsSetupRef.current = false;
                    }, 500);
                  }}
                  numPages={numPages}
                  zoom={zoom}
                />
              </div>
            ) : finalRenderedContent ? (
              <div 
                className={styles.renderedContent}
                dangerouslySetInnerHTML={{ __html: finalRenderedContent }}
              />
            ) : (
              <div className={styles.emptyState}>
                <p>계약서 내용을 불러올 수 없습니다.</p>
                {contract?.rendered_content && (
                  <details style={{ marginTop: '1rem', padding: '1rem', background: '#f3f4f6', borderRadius: '0.5rem' }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>원본 데이터 보기</summary>
                    <pre style={{ marginTop: '0.5rem', whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontSize: '0.875rem' }}>
                      {typeof contract.rendered_content === 'string' 
                        ? contract.rendered_content.substring(0, 500) + (contract.rendered_content.length > 500 ? '...' : '')
                        : JSON.stringify(contract.rendered_content, null, 2).substring(0, 500)}
                    </pre>
                  </details>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

    </div>
  );
}