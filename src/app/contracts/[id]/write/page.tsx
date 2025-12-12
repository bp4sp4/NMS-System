"use client";

import { useState, useEffect, use, useRef, useCallback } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { parseTemplate, renderTemplate, type ParsedTemplate } from "@/lib/templateParser";
import { Save, ArrowLeft, FileText, CheckCircle } from "lucide-react";
import SignaturePad from "@/components/SignaturePad";
import { supabase } from "@/lib/supabase";
import styles from "./page.module.css";
import nextDynamic from "next/dynamic";
import documentEditorStyles from "../../document-editor/page.module.css";
import { canWriteContract, canEditContract } from "@/lib/contractPermissions";

const DynamicPDFViewer = nextDynamic(() => import("@/components/PDFViewer"), {
  ssr: false,
  loading: () => <p>PDF 뷰어를 불러오는 중...</p>,
});

interface Contract {
  id: string;
  title: string;
  template_id: string;
  form_data: { [key: string]: any };
  rendered_content: string;
  status: string;
  assigned_to?: string;
  template_content?: string;
  pdf_data?: string;
  pdf_url?: string;
}

export default function WriteContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const resolvedParams = use(params);

  const [contract, setContract] = useState<Contract | null>(null);
  const [parsedTemplate, setParsedTemplate] = useState<ParsedTemplate | null>(null);
  const [formData, setFormData] = useState<{ [key: string]: string }>({});
  const [renderedContent, setRenderedContent] = useState<string>("");
  const [signatureData, setSignatureData] = useState<string>("");
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfFileUrl, setPdfFileUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [zoom] = useState(1.5);
  const [annotations, setAnnotations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [selectedSignatureAnnotationId, setSelectedSignatureAnnotationId] = useState<string | null>(null);
  const pdfContainerRef = useRef<HTMLDivElement>(null);
  const formDataRef = useRef<{ [key: string]: string }>({});
  const isSettingUpRef = useRef<boolean>(false);
  const signatureAnnotationDivRef = useRef<HTMLElement | null>(null);
  const signatureCompleteRef = useRef<string | null>(null);
  const hasSignatureInPadRef = useRef<boolean>(false);
  const scrollPositionRef = useRef<number>(0);
  const isUpdatingRef = useRef<boolean>(false);
  const updateTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const signatureDataRef = useRef<string>('');
  const signatureUpdateTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (resolvedParams.id && user && !isLoading) {
      loadContract();
    }
  }, [resolvedParams.id, user, isLoading]);

  // PDF 어노테이션 레이어 설정 (edit 페이지와 동일)
  useEffect(() => {
    if (!pdfFileUrl || !pdfContainerRef.current || annotations.length === 0 || !numPages) {
      return;
    }

    if (showSignaturePad || isSettingUpRef.current) {
      return;
    }
    
    // 포커스된 입력 필드가 있으면 어노테이션 재설정 방지
    const activeElement = document.activeElement;
    if (activeElement && activeElement.tagName === 'INPUT' && activeElement.getAttribute('data-annotation-id')) {
      return;
    }
    
    // 서명 패드가 열려있으면 어노테이션 재설정 방지
    if (showSignaturePad) {
      return;
    }

    isSettingUpRef.current = true;

    const setupAnnotations = () => {
      // PDFViewer가 사용하는 클래스명 사용
      const pdfPages = pdfContainerRef.current?.querySelector(`.${documentEditorStyles.pdfPages}`);
      if (!pdfPages) {
        logger.log('PDF 페이지 컨테이너를 찾을 수 없음, 재시도 중...');
        setTimeout(setupAnnotations, 200);
        return;
      }

      const pageElements = pdfPages.querySelectorAll(`.${documentEditorStyles.pdfPage}`);
      if (pageElements.length === 0) {
        logger.log('PDF 페이지 요소를 찾을 수 없음, 재시도 중...', {
          pdfPagesExists: !!pdfPages,
          containerExists: !!pdfContainerRef.current,
        });
        setTimeout(setupAnnotations, 200);
        return;
      }
      
      logger.log('PDF 페이지 찾음:', {
        pageCount: pageElements.length,
        annotationsCount: annotations.length,
      });

      pageElements.forEach((pageEl) => {
        const pageDiv = pageEl as HTMLElement;
        const pageIndexAttr = pageDiv.getAttribute('data-page-index');
        const pageIndex = pageIndexAttr ? parseInt(pageIndexAttr) : 0;
        
        // canvas를 찾기 (canvasWrapper 내부에 있을 수 있음)
        const canvasWrapper = pageDiv.querySelector('div');
        const canvas = canvasWrapper?.querySelector('canvas') || pageDiv.querySelector('canvas');
        if (!canvas) {
          // canvas가 아직 로드되지 않았으면 재시도
          setTimeout(setupAnnotations, 200);
          return;
        }

        const canvasRect = canvas.getBoundingClientRect();
        const pageRect = pageDiv.getBoundingClientRect();
        
        // canvas가 아직 렌더링되지 않았으면 재시도
        if (canvasRect.width === 0 || canvasRect.height === 0) {
          setTimeout(setupAnnotations, 200);
          return;
        }

        const existingLayer = pageDiv.querySelector(`.${documentEditorStyles.annotationLayer}`);
        if (showSignaturePad) {
          return;
        }

        if (existingLayer) {
          const hasFocusedInput = existingLayer.querySelector('input:focus');
          if (hasFocusedInput) {
            return;
          }
          existingLayer.remove();
        }

        // pageIndex는 0부터 시작하지만, 어노테이션의 page는 0부터 시작
        const pageAnnotations = annotations.filter(
          (ann) => {
            const annPage = ann.page ?? 0;
            return annPage === pageIndex && (ann.type === 'text' || ann.type === 'signature');
          }
        );

        if (pageAnnotations.length === 0) {
          logger.log(`페이지 ${pageIndex}에 어노테이션 없음`);
          return;
        }
        
        logger.log(`페이지 ${pageIndex} 어노테이션 설정:`, {
          count: pageAnnotations.length,
          types: pageAnnotations.map(a => a.type),
        });

        const annotationLayer = document.createElement('div');
        annotationLayer.className = documentEditorStyles.annotationLayer;
        
        // canvasWrapper의 위치를 기준으로 계산
        const canvasWrapperRect = canvasWrapper?.getBoundingClientRect() || canvasRect;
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

        pageAnnotations.forEach((annotation) => {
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
            pointer-events: auto;
            z-index: 11;
            border: none;
            background: transparent;
            padding: 0;
            margin: 0;
          `;

          if (annotation.type === 'signature') {
            if (annotation.data || formDataRef.current[annotation.id]) {
              const img = document.createElement('img');
              img.src = annotation.data || formDataRef.current[annotation.id];
              img.alt = "서명";
              img.style.cssText = `
                width: 100%;
                height: 100%;
                object-fit: contain;
                display: block;
                border: 2px solid #3b82f6;
                border-radius: 4px;
                background: white;
              `;
              annotationDiv.appendChild(img);
              
              annotationDiv.addEventListener('click', (e) => {
                e.stopPropagation();
                e.preventDefault();
                // 스크롤 위치 저장
                scrollPositionRef.current = window.scrollY || document.documentElement.scrollTop;
                signatureAnnotationDivRef.current = annotationDiv;
                setSelectedSignatureAnnotationId(annotation.id);
                // 각 서명 필드의 개별 값 가져오기
                const signatureValue = annotation.data || formDataRef.current[annotation.id] || '';
                signatureCompleteRef.current = signatureValue;
                signatureDataRef.current = signatureValue;
                hasSignatureInPadRef.current = !!signatureValue;
                setShowSignaturePad(true);
              });
            } else {
              const placeholder = document.createElement('div');
              placeholder.style.cssText = `
                width: 100%;
                height: 100%;
                display: flex;
                align-items: center;
                justify-content: center;
                border: 2px dashed #9ca3af;
                border-radius: 4px;
                background: rgba(243, 244, 246, 0.5);
                color: #6b7280;
                font-size: 0.875rem;
                cursor: pointer;
                user-select: none;
              `;
              placeholder.textContent = '클릭하여 서명하기';
              annotationDiv.appendChild(placeholder);
              
              placeholder.addEventListener('click', (e) => {
                e.stopPropagation();
                e.preventDefault();
                // 스크롤 위치 저장
                scrollPositionRef.current = window.scrollY || document.documentElement.scrollTop;
                signatureAnnotationDivRef.current = annotationDiv;
                setSelectedSignatureAnnotationId(annotation.id);
                // 각 서명 필드의 개별 값 가져오기 (없으면 빈 값)
                const signatureValue = annotation.data || formDataRef.current[annotation.id] || '';
                signatureCompleteRef.current = signatureValue;
                signatureDataRef.current = signatureValue;
                hasSignatureInPadRef.current = !!signatureValue;
                setShowSignaturePad(true);
              });
            }
          } else {
            const input = document.createElement('input');
            input.type = 'text';
            input.setAttribute('data-annotation-id', annotation.id);
            input.value = formDataRef.current[annotation.id] || annotation.content || '';
            input.placeholder = '입력하세요';
            input.style.cssText = `
              width: 100%;
              height: 100%;
              border: 2px solid #3b82f6;
              border-radius: 4px;
              padding: 4px 8px;
              font-size: 14px;
              background-color: rgba(255, 255, 255, 0.95);
              box-sizing: border-box;
              outline: none;
              position: absolute;
              left: 0;
              top: 0;
            `;
            
            // 입력 필드 이벤트 처리
            input.addEventListener('input', (e) => {
              const target = e.target as HTMLInputElement;
              formDataRef.current[annotation.id] = target.value;
            });
            
            // 포커스 시 스크롤 위치 저장 및 자동 스크롤 방지
            input.addEventListener('focus', (e) => {
              e.preventDefault();
              e.stopPropagation();
              // 현재 스크롤 위치 저장
              scrollPositionRef.current = window.scrollY || document.documentElement.scrollTop;
              // 자동 스크롤 방지
              input.scrollIntoView = () => {};
            }, { passive: false });
            
            // blur 시 스크롤 위치 보존
            input.addEventListener('blur', (e) => {
              const target = input;
              const value = target.value;
              formDataRef.current[annotation.id] = value;
              
              // 스크롤 위치 저장
              const savedScrollPosition = window.scrollY || document.documentElement.scrollTop;
              scrollPositionRef.current = savedScrollPosition;
              
              // 상태 업데이트를 하지 않음 - formDataRef만 업데이트하여 깜빡임 방지
              // 제출 시에만 상태를 업데이트
              
              // 스크롤 위치 즉시 복원 (여러 프레임에 걸쳐 확실하게 복원)
              requestAnimationFrame(() => {
                window.scrollTo({
                  top: savedScrollPosition,
                  left: 0,
                  behavior: 'instant'
                });
                requestAnimationFrame(() => {
                  window.scrollTo({
                    top: savedScrollPosition,
                    left: 0,
                    behavior: 'instant'
                  });
                });
              });
            }, { passive: true });

            annotationDiv.appendChild(input);
          }

          annotationLayer.appendChild(annotationDiv);
        });

        // annotationLayer를 canvasWrapper에 추가 (canvas와 같은 위치)
        if (canvasWrapper && !canvasWrapper.querySelector(`.${documentEditorStyles.annotationLayer}`)) {
          canvasWrapper.style.position = 'relative';
          canvasWrapper.appendChild(annotationLayer);
        } else if (!pageDiv.querySelector(`.${documentEditorStyles.annotationLayer}`)) {
          pageDiv.style.position = 'relative';
          pageDiv.appendChild(annotationLayer);
        }
      });
      
      // 어노테이션 설정 완료 후 스크롤 위치 복원
      const savedScroll = scrollPositionRef.current;
      if (savedScroll > 0) {
        // 여러 프레임에 걸쳐 확실하게 복원
        requestAnimationFrame(() => {
          window.scrollTo({
            top: savedScroll,
            left: 0,
            behavior: 'instant'
          });
          requestAnimationFrame(() => {
            window.scrollTo({
              top: savedScroll,
              left: 0,
              behavior: 'instant'
            });
          });
        });
      }
      
      isSettingUpRef.current = false;
    };

    const timeoutId = setTimeout(() => {
      logger.log('어노테이션 설정 시작:', {
        hasPdfFileUrl: !!pdfFileUrl,
        numPages,
        annotationsCount: annotations.length,
        hasContainer: !!pdfContainerRef.current,
      });
      setupAnnotations();
    }, 800);
    
    return () => {
      clearTimeout(timeoutId);
      if (updateTimeoutRef.current) {
        clearTimeout(updateTimeoutRef.current);
      }
      if (signatureUpdateTimeoutRef.current) {
        clearTimeout(signatureUpdateTimeoutRef.current);
      }
      isSettingUpRef.current = false;
    };
  }, [pdfFileUrl, numPages, annotations, showSignaturePad]);

  const loadContract = async () => {
    try {
      setLoading(true);
      setError(null);

      if (!user) {
        setError("사용자 정보가 없습니다.");
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      const headers: { [key: string]: string } = {
        "Content-Type": "application/json",
      };

      if (session?.access_token) {
        headers["Authorization"] = `Bearer ${session.access_token}`;
      }

      const response = await fetch(`/api/contracts/${resolvedParams.id}`, {
        headers,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "계약서를 불러올 수 없습니다.");
      }

      const data = await response.json();
      const contractData = data.contract;

      // 권한 체크 (작성 또는 수정 권한)
      if (!canWriteContract(user, contractData) && !canEditContract(user, contractData)) {
        setError("이 계약서를 작성하거나 수정할 권한이 없습니다.");
        return;
      }

      setContract(contractData);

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
      let foundPdfUrl: string | null = null;
      let foundPdfData: string | null = null;
      let foundAnnotations: any[] | null = null;

      // 1. rendered_content에서 추출 (최우선)
      if (renderedContentParsed) {
        foundPdfUrl = renderedContentParsed.pdf_url || null;
        foundPdfData = renderedContentParsed.pdf_data || null;
        if (Array.isArray(renderedContentParsed.annotations)) {
          foundAnnotations = renderedContentParsed.annotations;
        }
      }

      // 2. form_data에서 추출
      if (!foundPdfUrl && !foundPdfData) {
        foundPdfUrl = formDataRaw?.pdf_url || null;
        foundPdfData = formDataRaw?.pdf_data || null;
      }
      if (!foundAnnotations && Array.isArray(formDataRaw?.annotations)) {
        foundAnnotations = formDataRaw.annotations;
      }

      // 3. contractData 직접 필드에서 추출
      if (!foundPdfUrl) foundPdfUrl = contractData.pdf_url || null;
      if (!foundPdfData) foundPdfData = contractData.pdf_data || null;

      // template_content 확인
      let templateContent = contractData.template_content;

      // template_content가 없거나 PDF 데이터가 없으면 템플릿에서 가져오기
      if ((!templateContent || !foundPdfData) && contractData.template_id) {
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
                if (foundTemplate.pdf_data && !foundPdfData) {
                  foundPdfData = foundTemplate.pdf_data;
                }
                if (foundTemplate.form_data?.pdf_data && !foundPdfData) {
                  foundPdfData = foundTemplate.form_data.pdf_data;
                }
                if (foundTemplate.form_data?.pdf_url && !foundPdfUrl) {
                  foundPdfUrl = foundTemplate.form_data.pdf_url;
                }
                if (foundTemplate.form_data?.annotations && !foundAnnotations) {
                  foundAnnotations = foundTemplate.form_data.annotations;
                }
                if (foundTemplate.form_data?.fileName && !formDataRaw?.fileName) {
                  formDataRaw = { ...formDataRaw, fileName: foundTemplate.form_data.fileName };
                }
                if (foundTemplate.form_data?.fileType && !formDataRaw?.fileType) {
                  formDataRaw = { ...formDataRaw, fileType: foundTemplate.form_data.fileType };
                }
              }
            }
          }
        } catch (error) {
          logger.error('템플릿 로드 오류:', error);
        }
      }

      // 4. template_content에 JSON이 들어있는 경우 추출
      if (!(foundPdfUrl || foundPdfData) && templateContent) {
        try {
          const parsedContent = JSON.parse(templateContent);
          if (parsedContent?.pdf_url) foundPdfUrl = parsedContent.pdf_url;
          if (parsedContent?.pdf_data) foundPdfData = parsedContent.pdf_data;
          if (Array.isArray(parsedContent?.annotations) && !foundAnnotations) {
            foundAnnotations = parsedContent.annotations;
          }
        } catch {
          // 문자열 템플릿이면 무시
        }
      }

      if (foundAnnotations) {
        setAnnotations(foundAnnotations);
      }

      // fileName과 fileType이 있으면 PDF 템플릿으로 간주
      const isPdfTemplate = foundPdfUrl || foundPdfData || (formDataRaw?.fileName && formDataRaw?.fileType === 'pdf');

      // 디버깅 로그
      logger.log('PDF 데이터 확인:', {
        hasPdfUrl: !!foundPdfUrl,
        hasPdfData: !!foundPdfData,
        hasFormDataPdfData: !!formDataRaw?.pdf_data,
        hasFormDataPdfUrl: !!formDataRaw?.pdf_url,
        hasTemplateContent: !!templateContent,
        hasRenderedContent: !!contractData.rendered_content,
        hasRenderedContentParsed: !!renderedContentParsed,
        hasAnnotations: !!foundAnnotations,
        isPdfTemplate,
        formDataKeys: Object.keys(formDataRaw || {}),
        renderedContentType: typeof contractData.rendered_content,
        renderedContentPreview: contractData.rendered_content?.substring(0, 100),
      });

      // PDF 파일 URL 설정
      if (foundPdfUrl) {
        setPdfPreviewUrl("uploaded");
        setPdfFileUrl(foundPdfUrl);
      } else if (foundPdfData) {
        try {
          const byteChars = atob(foundPdfData);
          const byteNumbers = new Array(byteChars.length);
          for (let i = 0; i < byteChars.length; i++) {
            byteNumbers[i] = byteChars.charCodeAt(i);
          }
          const byteArray = new Uint8Array(byteNumbers);
          const blob = new Blob([byteArray], { type: "application/pdf" });
          const url = URL.createObjectURL(blob);
          setPdfPreviewUrl("uploaded");
          setPdfFileUrl(url);
        } catch (err) {
          logger.error("PDF 데이터 변환 오류:", err);
          // 변환 실패 시 fallback 사용
          const fallbackUrl = `/api/contracts/${resolvedParams.id}/pdf?ts=${Date.now()}`;
          setPdfPreviewUrl("uploaded");
          setPdfFileUrl(fallbackUrl);
        }
      } else if (isPdfTemplate) {
        // PDF 템플릿이지만 URL/데이터가 없을 때 서버에서 렌더링한 PDF 엔드포인트로 fallback
        const fallbackUrl = `/api/contracts/${resolvedParams.id}/pdf?ts=${Date.now()}`;
        setPdfPreviewUrl("uploaded");
        setPdfFileUrl(fallbackUrl);
      } else if (templateContent) {
        // 일반 템플릿인 경우
        const parsed = parseTemplate(templateContent);
        setParsedTemplate(parsed);
        setRenderedContent(renderTemplate(parsed.content, formDataRaw || {}));
      } else {
        // PDF 데이터가 없고 템플릿도 없는 경우
        logger.log('PDF 데이터 없음:', {
          hasPdfUrl: !!foundPdfUrl,
          hasPdfData: !!foundPdfData,
          hasFormDataPdfData: !!formDataRaw?.pdf_data,
          hasFormDataPdfUrl: !!formDataRaw?.pdf_url,
          hasTemplateContent: !!templateContent,
          hasRenderedContent: !!contractData.rendered_content,
          hasRenderedContentParsed: !!renderedContentParsed,
          contractData: {
            template_id: contractData.template_id,
            has_form_data: !!contractData.form_data,
            has_template_content: !!contractData.template_content,
            has_rendered_content: !!contractData.rendered_content,
            rendered_content_type: typeof contractData.rendered_content,
            rendered_content_preview: contractData.rendered_content?.substring(0, 200),
          },
          formDataRaw: formDataRaw,
        });
      }

      // form_data 초기화
      setFormData(formDataRaw || {});
      formDataRef.current = formDataRaw || {};
    } catch (err) {
      logger.error("계약서 로드 오류:", err);
      setError(err instanceof Error ? err.message : "계약서를 불러오는 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (isSubmit: boolean = false) => {
    if (!contract || !user) return;

    try {
      setSaving(true);
      setError(null);

      // PDF 템플릿인 경우
      if (pdfPreviewUrl) {
        // formDataRef에서 최신 데이터 가져오기
        const currentFormData = { ...formDataRef.current };
        const finalFormData = {
          ...currentFormData,
          annotations: annotations.map((ann) => ({
            ...ann,
            content: currentFormData[ann.id] || ann.content || '',
            data: ann.type === 'signature' ? (currentFormData[ann.id] || ann.data) : undefined,
          })),
        };

        const response = await fetch(`/api/contracts/${contract.id}/submit`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            form_data: finalFormData,
            rendered_content: `<div>${contract.title}</div>`,
          }),
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || "계약서 저장에 실패했습니다.");
        }

        if (isSubmit) {
          alert("계약서가 제출되었습니다.");
          router.push("/contracts/pending");
        } else {
          alert("임시 저장되었습니다.");
        }
      } else {
        // HTML 템플릿인 경우
        if (!parsedTemplate) {
          setError("템플릿 정보가 없습니다.");
          return;
        }

        const rendered = renderTemplate(
          typeof parsedTemplate === "string" ? parsedTemplate : parsedTemplate?.content || "",
          formData
        );

        const response = await fetch(`/api/contracts/${contract.id}/submit`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            form_data: formData,
            rendered_content: rendered,
          }),
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || "계약서 저장에 실패했습니다.");
        }

        if (isSubmit) {
          alert("계약서가 제출되었습니다.");
          router.push("/contracts/pending");
        } else {
          alert("임시 저장되었습니다.");
        }
      }
    } catch (err) {
      logger.error("계약서 저장 오류:", err);
      setError(err instanceof Error ? err.message : "계약서 저장 중 오류가 발생했습니다.");
    } finally {
      setSaving(false);
    }
  };

  const handleSignatureChange = useCallback((signature: string, annotationId?: string) => {
    const targetAnnotationId = annotationId || selectedSignatureAnnotationId;
    if (!targetAnnotationId) return;

    // 서명 데이터 저장 (각 서명 필드별로 개별 저장)
    signatureDataRef.current = signature;
    formDataRef.current[targetAnnotationId] = signature;
    setSignatureData(signature);
    
    // annotations 업데이트 (특정 annotation만 업데이트)
    setAnnotations((prev) =>
      prev.map((ann) =>
        ann.id === targetAnnotationId
          ? { ...ann, data: signature }
          : ann
      )
    );

    // DOM 업데이트 - 해당 annotation의 div만 업데이트
    const annotationDiv = document.querySelector(`[data-annotation-id="${targetAnnotationId}"]`) as HTMLElement;
    if (annotationDiv && signature) {
      annotationDiv.innerHTML = "";
      const img = document.createElement("img");
      img.src = signature;
      img.alt = "서명";
      img.style.cssText = `
        width: 100%;
        height: 100%;
        object-fit: contain;
        display: block;
        border: 2px solid #3b82f6;
        border-radius: 4px;
        background: white;
      `;
      annotationDiv.appendChild(img);
      
      // 클릭 이벤트 다시 추가
      annotationDiv.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        scrollPositionRef.current = window.scrollY || document.documentElement.scrollTop;
        signatureAnnotationDivRef.current = annotationDiv;
        setSelectedSignatureAnnotationId(targetAnnotationId);
        const signatureValue = formDataRef.current[targetAnnotationId] || '';
        signatureCompleteRef.current = signatureValue;
        signatureDataRef.current = signatureValue;
        hasSignatureInPadRef.current = !!signatureValue;
        setShowSignaturePad(true);
      });
    }
  }, [selectedSignatureAnnotationId]);

  if (isLoading || !user) {
    return (
      <div className={styles.loading}>
        <div className={styles.spinner}></div>
        <p>로딩 중...</p>
      </div>
    );
  }

  if (error && !contract) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.content}>
          <div className={styles.errorAlert}>
            <p>{error}</p>
            <button onClick={() => router.push("/contracts/pending")}>
              목록으로 돌아가기
            </button>
          </div>
        </div>
      </div>
    );
  }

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
              onClick={() => router.push("/contracts/pending")}
            >
              <ArrowLeft size={16} />
              목록으로
            </button>
            <div>
              <h1 className={styles.title}>{contract.title}</h1>
              <p className={styles.subtitle}>계약서를 작성하고 제출하세요</p>
            </div>
          </div>
        </div>

        {error && (
          <div className={styles.errorAlert}>
            <p>{error}</p>
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        <div className={styles.contractForm}>
          <div className={styles.formHeader}>
            <div className={styles.formActions}>
              <button
                className={styles.saveBtn}
                onClick={() => handleSave(false)}
                disabled={saving}
              >
                <Save size={16} />
                {saving ? "저장 중..." : "임시 저장"}
              </button>
              <button
                className={styles.submitBtn}
                onClick={() => handleSave(true)}
                disabled={saving}
              >
                <CheckCircle size={16} />
                {saving ? "제출 중..." : "제출하기"}
              </button>
            </div>
          </div>

          <div className={styles.formContent}>
            {pdfPreviewUrl && pdfFileUrl ? (
              <div
                ref={pdfContainerRef}
                style={{
                  position: "relative",
                  minHeight: "400px",
                  background: "#f3f4f6",
                  borderRadius: "0.5rem",
                  overflow: "auto",
                  padding: "1rem",
                }}
              >
                <DynamicPDFViewer
                  file={pdfFileUrl}
                  onLoadSuccess={({ numPages }: { numPages: number }) => {
                    setNumPages(numPages);
                    // PDF 로드 후 어노테이션 재설정
                    setTimeout(() => {
                      isSettingUpRef.current = false;
                    }, 500);
                  }}
                  numPages={numPages}
                  zoom={zoom}
                />
              </div>
            ) : parsedTemplate ? (
              <div className={styles.splitLayout}>
                <div className={styles.inputSection}>
                  <h3 className={styles.formSectionTitle}>계약 정보 입력</h3>
                  <div className={styles.formFields}>
                    {parsedTemplate.variables.map((variable) => (
                      <div key={variable.name} className={styles.formField}>
                        <label className={styles.fieldLabel}>
                          {variable.label}
                          {variable.required && (
                            <span className={styles.required}>*</span>
                          )}
                        </label>
                        {variable.name.includes("signature") ||
                        variable.name.includes("worker_signature") ? (
                          <div>
                            <button
                              type="button"
                              className={styles.signatureBtn}
                              onClick={() => {
                                setSelectedSignatureAnnotationId(variable.name);
                                setShowSignaturePad(true);
                              }}
                            >
                              {formData[variable.name] ? "서명 수정" : "서명하기"}
                            </button>
                            {formData[variable.name] && (
                              <img
                                src={formData[variable.name]}
                                alt="서명"
                                className={styles.signaturePreview}
                              />
                            )}
                          </div>
                        ) : (
                          <input
                            type="text"
                            value={formData[variable.name] || ""}
                            onChange={(e) => {
                              const newFormData = {
                                ...formData,
                                [variable.name]: e.target.value,
                              };
                              setFormData(newFormData);
                              formDataRef.current = newFormData;
                              setRenderedContent(
                                renderTemplate(
                                  typeof parsedTemplate === "string"
                                    ? parsedTemplate
                                    : parsedTemplate?.content || "",
                                  newFormData
                                )
                              );
                            }}
                            className={styles.fieldInput}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
                <div className={styles.previewSection}>
                  <h3 className={styles.formSectionTitle}>미리보기</h3>
                  <div
                    className={styles.renderedContent}
                    dangerouslySetInnerHTML={{ __html: renderedContent }}
                  />
                </div>
              </div>
            ) : (
              <div className={styles.emptyState}>
                <FileText size={48} />
                <p>템플릿 정보를 불러올 수 없습니다.</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 서명 패드 모달 */}
      {showSignaturePad && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <h2>서명하기</h2>
              <button
                className={styles.closeBtn}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  // 스크롤 위치 저장
                  const savedScrollPosition = scrollPositionRef.current;
                  setShowSignaturePad(false);
                  setSelectedSignatureAnnotationId(null);
                  
                  // 스크롤 위치 복원
                  requestAnimationFrame(() => {
                    window.scrollTo({
                      top: savedScrollPosition,
                      left: 0,
                      behavior: 'instant'
                    });
                  });
                }}
              >
                ×
              </button>
            </div>
            <SignaturePad
              onSignatureChange={(signature) => {
                // 서명 중에는 ref에만 저장 (상태 업데이트 없이 리렌더링 방지)
                if (selectedSignatureAnnotationId) {
                  signatureDataRef.current = signature;
                  formDataRef.current[selectedSignatureAnnotationId] = signature;
                  // 상태 업데이트는 완료 버튼을 눌렀을 때만 수행
                }
              }}
              initialSignature={signatureCompleteRef.current || ''}
            />
            <div style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  // 스크롤 위치 저장
                  const savedScrollPosition = scrollPositionRef.current;
                  // 완료 버튼을 눌렀을 때만 상태 업데이트
                  const finalSignature = signatureDataRef.current;
                  const currentAnnotationId = selectedSignatureAnnotationId;
                  if (finalSignature && currentAnnotationId) {
                    handleSignatureChange(finalSignature, currentAnnotationId);
                  }
                  setShowSignaturePad(false);
                  setSelectedSignatureAnnotationId(null);
                  
                  // 스크롤 위치 복원
                  requestAnimationFrame(() => {
                    window.scrollTo({
                      top: savedScrollPosition,
                      left: 0,
                      behavior: 'instant'
                    });
                    requestAnimationFrame(() => {
                      window.scrollTo({
                        top: savedScrollPosition,
                        left: 0,
                        behavior: 'instant'
                      });
                    });
                  });
                }}
                style={{
                  padding: '0.5rem 1rem',
                  backgroundColor: '#3b82f6',
                  color: 'white',
                  border: 'none',
                  borderRadius: '0.375rem',
                  cursor: 'pointer',
                  fontWeight: 500,
                }}
              >
                완료
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


