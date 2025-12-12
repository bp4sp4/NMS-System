"use client";

import { useState, useEffect, use, useRef, useCallback } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { parseTemplate, renderTemplate, type ParsedTemplate } from "@/lib/templateParser";
import { Download, Save, ArrowLeft, FileText, X } from "lucide-react";
import SignaturePad from "@/components/SignaturePad";
import { supabase } from "@/lib/supabase";
import styles from "./page.module.css";
import nextDynamic from "next/dynamic";
import documentEditorStyles from "../../document-editor/page.module.css";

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
  form_data: { [key: string]: string };
  rendered_content: string;
  resident_certificate_full?: string;
  resident_certificate_summary?: string;
  created_at: string;
  updated_at: string;
}

export default function ContractEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  
  const [contract, setContract] = useState<Contract | null>(null);
  const [parsedTemplate, setParsedTemplate] = useState<ParsedTemplate | null>(null);
  const [formData, setFormData] = useState<{ [key: string]: string }>({});
  const [renderedContent, setRenderedContent] = useState<string>("");
  const [signatureData, setSignatureData] = useState<string>("");
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfFileUrl, setPdfFileUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [zoom, setZoom] = useState(1.5);
  const [annotations, setAnnotations] = useState<any[]>([]);
  const pdfContainerRef = useRef<HTMLDivElement>(null);
  const annotationsSetupRef = useRef<boolean>(false);
  const formDataRef = useRef<{ [key: string]: string }>({});
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [residentCertFull, setResidentCertFull] = useState<File | null>(null);
  const [residentCertFullUrl, setResidentCertFullUrl] = useState<string | null>(null);
  const [residentCertSummary, setResidentCertSummary] = useState<File | null>(null);
  const [residentCertSummaryUrl, setResidentCertSummaryUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  
  // 서명 관련 상태
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [selectedSignatureAnnotationId, setSelectedSignatureAnnotationId] = useState<string | null>(null);
  const selectedSignatureAnnotationIdRef = useRef<string | null>(null);
  const signatureCompleteRef = useRef<string | null>(null);
  const signatureTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const hasSignatureInPadRef = useRef<boolean>(false);
  const signatureAnnotationDivRef = useRef<HTMLElement | null>(null);
  
  // 서명 변수 확인
  const hasSignatureVariables = parsedTemplate?.variables.some(v => v.name === 'signature' || v.name === 'worker_signature' || v.name === 'company_signature' || v.name === 'employee_signature' || v.name === 'employer_signature' || v.name === 'user_signature') || 
    (parsedTemplate?.content && (parsedTemplate.content.includes('{{signature}}') || parsedTemplate.content.includes('{{worker_signature}}')));
  
  // selectedSignatureAnnotationId를 ref와 동기화
  useEffect(() => {
    selectedSignatureAnnotationIdRef.current = selectedSignatureAnnotationId;
    
    // 서명 필드 요소를 ref에 저장
    if (selectedSignatureAnnotationId && pdfContainerRef.current) {
      const annotationLayers = pdfContainerRef.current.querySelectorAll(
        `.${documentEditorStyles.annotationLayer}`
      );
      
      for (const layer of Array.from(annotationLayers)) {
        const div = layer.querySelector(
          `[data-annotation-id="${selectedSignatureAnnotationId}"]`
        ) as HTMLElement;
        if (div) {
          signatureAnnotationDivRef.current = div;
          break;
        }
      }
    } else {
      signatureAnnotationDivRef.current = null;
    }
  }, [selectedSignatureAnnotationId]);
  
  // formData 변경 시 ref도 업데이트
  useEffect(() => {
    formDataRef.current = formData;
  }, [formData]);
  
  
  const resolvedParams = use(params);


  useEffect(() => {
    if (resolvedParams.id) {
      loadContract();
    }
  }, [resolvedParams.id]);

  // parsedTemplate이 설정된 후 초기 렌더링
  useEffect(() => {
    if (parsedTemplate && Object.keys(formData).length > 0) {
      updateRenderedContent(formData, parsedTemplate);
    }
  }, [parsedTemplate, formData]);

  // 어노테이션 ID 목록을 추적하여 변경 감지
  const annotationsIdsRef = useRef<string>('');
  const isSettingUpRef = useRef<boolean>(false);

  // PDF 페이지가 렌더링된 후 어노테이션 입력 필드 추가 (create 페이지와 동일)
  useEffect(() => {
    if (!pdfFileUrl || !pdfContainerRef.current || annotations.length === 0) {
      annotationsIdsRef.current = '';
      return;
    }

    // 서명 패드 모달이 열려 있으면 재생성하지 않음
    if (showSignaturePad) {
      return;
    }

    // 이미 설정 중이면 스킵
    if (isSettingUpRef.current) {
      return;
    }

    // 어노테이션 ID 목록 생성
    const currentIds = annotations.map(a => a.id).sort().join(',');
    
    // 어노테이션이 변경되지 않았고 레이어가 이미 있으면 스킵
    if (annotationsIdsRef.current === currentIds) {
      const existingLayer = pdfContainerRef.current.querySelector(`.${documentEditorStyles.annotationLayer}`);
      if (existingLayer) {
        // 서명 패드 모달이 열려 있으면 재생성하지 않음
        if (showSignaturePad) {
          return;
        }
        
        // 입력 필드가 포커스되어 있는지 확인
        const hasFocusedInput = document.activeElement?.tagName === 'INPUT' && 
                                document.activeElement?.closest(`.${documentEditorStyles.annotationLayer}`);
        
        // 포커스가 없을 때만 값 업데이트
        if (!hasFocusedInput) {
          const inputs = existingLayer.querySelectorAll('input[data-annotation-id]');
          inputs.forEach((inputEl) => {
            const input = inputEl as HTMLInputElement;
            const annotationId = input.getAttribute('data-annotation-id');
            if (annotationId) {
              const currentValue = formDataRef.current[annotationId] || '';
              // 값이 다를 때만 업데이트 (입력 중이 아닐 때)
              if (input.value !== currentValue) {
                input.value = currentValue;
              }
            }
          });
        }
        return;
      }
    }
    
    annotationsIdsRef.current = currentIds;
    isSettingUpRef.current = true;

    const setupAnnotations = () => {
      const pdfPages = pdfContainerRef.current?.querySelector(`.${documentEditorStyles.pdfPages}`);
      if (!pdfPages) {
        setTimeout(setupAnnotations, 200);
        return;
      }

      const pageElements = pdfPages.querySelectorAll(`.${documentEditorStyles.pdfPage}`);
      if (pageElements.length === 0) {
        setTimeout(setupAnnotations, 200);
        return;
      }

      // 각 페이지에 어노테이션 레이어 추가
      pageElements.forEach((pageEl, pageIndex) => {
        const pageDiv = pageEl as HTMLElement;
        const canvas = pageDiv.querySelector('canvas');
        if (!canvas) return;

        const canvasRect = canvas.getBoundingClientRect();
        const pageRect = pageDiv.getBoundingClientRect();

        // 기존 어노테이션 레이어 확인
        const existingLayer = pageDiv.querySelector(`.${documentEditorStyles.annotationLayer}`);
        
        // 서명 패드 모달이 열려 있으면 절대 제거하지 않음
        if (showSignaturePad) {
          return;
        }
        
        // 기존 레이어가 있고, 입력 필드가 포커스되어 있으면 절대 제거하지 않음
        if (existingLayer) {
          const hasFocusedInput = existingLayer.querySelector('input:focus');
          if (hasFocusedInput) {
            return;
          }
          existingLayer.remove();
        }

        // 해당 페이지의 어노테이션만 필터링
        const pageAnnotations = annotations.filter(
          (ann) => (ann.page || 0) === pageIndex && (ann.type === 'text' || ann.type === 'signature')
        );

        if (pageAnnotations.length === 0) return;

        // 새 어노테이션 레이어 생성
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

          // 서명 필드 처리
          if (annotation.type === 'signature') {
            if (annotation.data) {
              const img = document.createElement('img');
              img.src = annotation.data;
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
                signatureAnnotationDivRef.current = annotationDiv;
                setSelectedSignatureAnnotationId(annotation.id);
                if (annotation.data) {
                  signatureCompleteRef.current = annotation.data;
                  hasSignatureInPadRef.current = true;
                }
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
                signatureAnnotationDivRef.current = annotationDiv;
                setSelectedSignatureAnnotationId(annotation.id);
                signatureCompleteRef.current = null;
                hasSignatureInPadRef.current = false;
                setShowSignaturePad(true);
              });
            }
          } else {
            // 텍스트 필드 처리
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

            input.addEventListener('input', (e) => {
              const target = e.target as HTMLInputElement;
              formDataRef.current[annotation.id] = target.value;
            });
            
            input.addEventListener('blur', () => {
              const target = input;
              formDataRef.current[annotation.id] = target.value;
              setFormData((prev) => ({ ...prev, [annotation.id]: target.value }));
              setAnnotations((prev) =>
                prev.map((ann) => (ann.id === annotation.id ? { ...ann, content: target.value } : ann))
              );
            });

            annotationDiv.appendChild(input);
          }

          annotationLayer.appendChild(annotationDiv);
        });

        pageDiv.style.position = 'relative';
        pageDiv.appendChild(annotationLayer);
      });
      
      isSettingUpRef.current = false;
    };

    const timeoutId = setTimeout(() => {
      setupAnnotations();
      isSettingUpRef.current = false;
    }, 500);
    
    return () => {
      clearTimeout(timeoutId);
      isSettingUpRef.current = false;
    };
  }, [pdfFileUrl, numPages, showSignaturePad]);

  const loadContract = async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/contracts/${resolvedParams.id}`);
      
      if (response.ok) {
        const data = await response.json();
        const contractData = data.contract;
        setContract(contractData);
        
        // 기존 데이터로 폼 초기화
        console.log('로드된 form_data:', contractData.form_data);
        console.log('ceo_name 값:', contractData.form_data?.ceo_name);
        console.log('worker_signature 값:', contractData.form_data?.worker_signature);
        console.log('signature 값:', contractData.form_data?.signature);
        
        // form_data 문자열일 수 있으므로 파싱
        let formDataRaw = contractData.form_data;
        if (typeof formDataRaw === "string") {
          try {
            formDataRaw = JSON.parse(formDataRaw);
          } catch {
            formDataRaw = {};
          }
        }
        
        // 날짜 필드 파싱 (YYYY-MM-DD 형식을 년/월/일로 분리)
        const parsedFormData: { [key: string]: string } = { ...formDataRaw };
        if (parsedTemplate) {
          parsedTemplate.variables.forEach((variable) => {
            if (variable.type === 'date' && parsedFormData[variable.name]) {
              const dateValue = parsedFormData[variable.name];
              // YYYY-MM-DD 형식인 경우 분리
              if (typeof dateValue === 'string' && dateValue.match(/^\d{4}-\d{2}-\d{2}$/)) {
                const [year, month, day] = dateValue.split('-');
                parsedFormData[`${variable.name}_year`] = year;
                parsedFormData[`${variable.name}_month`] = month;
                parsedFormData[`${variable.name}_day`] = day;
              }
            }
          });
        }
        
        setFormData(parsedFormData || {});
        setSignatureData(parsedFormData?.signature || "");
        if (Array.isArray(formDataRaw?.annotations)) {
          setAnnotations(formDataRaw.annotations);
        }

        // PDF/어노테이션 추출 (form_data 우선, 없으면 template_content 파싱)
        let foundPdfUrl: string | null = formDataRaw?.pdf_url || contractData.pdf_url || null;
        let foundPdfData: string | null = formDataRaw?.pdf_data || contractData.pdf_data || null;
        let foundAnnotations: any[] | null = Array.isArray(formDataRaw?.annotations) ? formDataRaw.annotations : null;

        // 템플릿 파싱 - 최신 양식을 가져오기 위해 템플릿 API 호출 (PDF 데이터 찾기 전에)
        let templateContent = contractData.template_content;
        
        // template_content가 없는 경우, 최신 템플릿을 가져옴
        if (!templateContent) {
          try {
            const templateResponse = await fetch('/api/contract-templates');
            if (templateResponse.ok) {
              const templateData = await templateResponse.json();
              // 계약서 타입에 맞는 템플릿 찾기 (또는 첫 번째 템플릿 사용)
              const latestTemplate = templateData.templates?.[0];
              if (latestTemplate) {
                templateContent = latestTemplate.content;
                console.log('최신 템플릿 사용:', latestTemplate.name);
              }
            }
          } catch (error) {
            console.error('템플릿 로드 실패:', error);
          }
        }

        // template_content에 JSON이 들어있는 경우 추출 (먼저 확인)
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

        // 여전히 PDF 정보가 없으면 rendered_content가 JSON일 수 있으니 한 번 더 시도
        if (!(foundPdfUrl || foundPdfData) && contractData.rendered_content) {
          try {
            const parsedRendered = JSON.parse(contractData.rendered_content);
            if (parsedRendered?.pdf_url) foundPdfUrl = parsedRendered.pdf_url;
            if (parsedRendered?.pdf_data) foundPdfData = parsedRendered.pdf_data;
            if (Array.isArray(parsedRendered?.annotations) && !foundAnnotations) {
              foundAnnotations = parsedRendered.annotations;
            }
          } catch {
            // rendered_content가 순수 HTML/텍스트일 경우 그대로 둠
          }
        }

        if (foundAnnotations) setAnnotations(foundAnnotations);

        // fileName과 fileType이 있으면 PDF 템플릿으로 간주
        const isPdfTemplate = foundPdfUrl || foundPdfData || (formDataRaw?.fileName && formDataRaw?.fileType === 'pdf');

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
            console.error("PDF 데이터 변환 오류:", err);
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
        } else {
          // 일반 템플릿인 경우
          setPdfPreviewUrl(null);
          setPdfFileUrl(null);
        }
        
        // 기존 주민등록증 파일 URL 로드
        if (contractData.resident_certificate_full) {
          setResidentCertFullUrl(contractData.resident_certificate_full);
        }
        if (contractData.resident_certificate_summary) {
          setResidentCertSummaryUrl(contractData.resident_certificate_summary);
        }
        
        // PDF 파일 템플릿인 경우 parsedTemplate을 null로 설정하고 renderedContent 초기화
        if (isPdfTemplate) {
          setParsedTemplate(null);
          setRenderedContent(""); // PDF 파일 템플릿인 경우 빈 문자열
        } else {
          // 여전히 템플릿이 없는 경우, form_data에서 변수 추출
          if (!templateContent && contractData.form_data) {
            const variables = Object.keys(contractData.form_data);
            const mockTemplate = variables.map(variable => `{{${variable}}}`).join(' ');
            templateContent = mockTemplate;
          }
          
          const parsed = parseTemplate(templateContent);
          console.log('파싱된 템플릿:', parsed);
          console.log('서명 변수 확인:', parsed?.variables.filter(v => v.name.includes('signature')));
          setParsedTemplate(parsed);
          // 초기 렌더링은 useEffect에서 처리
        }
        
        // 서명 데이터 설정
        if (contractData.form_data?.signature) {
          setSignatureData(contractData.form_data.signature);
        }
      } else {
        const errorData = await response.json();
        setError(errorData.error || '계약서를 불러오는데 실패했습니다.');
      }
    } catch (error) {
      logger.error('계약서 로드 오류:', error);
      setError('계약서를 불러오는 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  // 폼 데이터 변경
  const handleFormDataChange = (variableName: string, value: string) => {
    console.log('폼 데이터 변경:', variableName, value);
    const newFormData = { ...formData, [variableName]: value };
    setFormData(newFormData);
    updateRenderedContent(newFormData, parsedTemplate);
  };

  // 입력 포커스 핸들러
  const handleInputFocus = (variableName: string) => {
    // 포커스 시 해당 변수 하이라이트 (선택사항)
    console.log(`포커스된 변수: ${variableName}`);
  };

  // 변수 클릭 핸들러 (미리보기에서 변수 클릭 시)
  const handleVariableClick = (variableName: string) => {
    const inputElement = document.querySelector(`input[name="${variableName}"]`) as HTMLInputElement;
    if (inputElement) {
      inputElement.focus();
      inputElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  // 렌더링된 내용 업데이트 (create 페이지와 동일)
  const updateRenderedContent = (data: { [key: string]: string }, template: ParsedTemplate | null) => {
    console.log('updateRenderedContent 호출됨:', { data, template });
    if (!template) {
      console.log('template이 없어서 리턴');
      return;
    }
    
    // 서명 데이터를 포함한 데이터로 렌더링
    const signatureMapping = getSignatureMapping();
    const dataWithSignature = { ...data, ...signatureMapping };
    
    // 변수를 하이라이트된 형태로 렌더링
    let rendered = template.content;
    
    // 서명 변수는 특별한 스타일 적용
    rendered = rendered.replace(/\{\{(signature|worker_signature|ceo_name|employee_signature|company_signature|employer_signature|user_signature)\}\}/g, (match, variableName) => {
      const value = dataWithSignature[variableName];
      const isEmpty = !value || value.trim() === '';
      const className = isEmpty ? 'signature-variable empty' : 'signature-variable';
      
      // 한글 라벨 매핑
      const signatureLabels: { [key: string]: string } = {
        'signature': '서명',
        'ceo_name': '사용자이름'
      };
      
           const displayValue = value ? 
             `<img src="${value}" alt="${signatureLabels[variableName] || '서명'}" style="width: 80px !important; height: 25px !important; object-fit: contain !important; border: 1px solid #ddd !important;" />` : 
             signatureLabels[variableName] || '서명';
      
      return `<span class="${className}" data-variable="${variableName}">${displayValue}</span>`;
    });
    
    // 기존 siginaure__wrapper가 있는 경우 처리
    rendered = rendered.replace(/<div class="siginaure__wrapper">(.*?)<\/div>/g, (match, content) => {
      return `<div class="siginaure__wrapper ${styles.siginaureWrapper}">${content}</div>`;
    });
    
    // 서명 변수들과 관련 변수들을 div로 감싸기
    rendered = rendered.replace(/(<span class="(?:signature-variable|variable)[^>]*>.*?<\/span>\s*)+/g, (match) => {
      return `<div class="signature-group" style="display: flex !important; justify-content: center !important; align-items: center !important; gap: 1rem !important; margin: 1rem 0 !important; flex-direction: row !important; flex-wrap: nowrap !important;">${match}</div>`;
    });
    
    // 일반 변수에 하이라이트 스타일 적용 (서명 변수 제외)
    rendered = rendered.replace(/\{\{([^}]+)\}\}/g, (match, variableName) => {
      // 서명 변수는 이미 위에서 처리되었으므로 건너뛰기
      if (['signature', 'worker_signature', 'ceo_name', 'employee_signature', 'company_signature', 'employer_signature', 'user_signature'].includes(variableName)) {
        return match; // 원래 텍스트 그대로 반환
      }
      
      const value = dataWithSignature[variableName];
      const isEmpty = !value || value.trim() === '';
      
      if (isEmpty) {
        // 입력되지 않은 변수는 회색 점선으로 표시
        return `<span class="variable empty" data-variable="${variableName}">${variableName}</span>`;
      } else {
        // 입력된 변수는 파란색 하이라이트로 표시
        return `<span class="highlighted-variable" data-variable="${variableName}" style="background-color: #3b82f6; color: white; padding: 2px 6px; border-radius: 4px; font-weight: bold; cursor: pointer; transition: all 0.2s ease; display: inline-block; margin: 0 2px;">${value}</span>`;
      }
    });
    
    // Markdown 스타일 처리
    rendered = rendered.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    rendered = rendered.replace(/\*(.*?)\*/g, '<em>$1</em>');
    rendered = rendered.replace(/`(.*?)`/g, '<code>$1</code>');
    
    // 줄바꿈 처리
    rendered = rendered.replace(/\n/g, '<br>');
    
    console.log('최종 렌더링 결과:', rendered.substring(0, 200) + '...');
    setRenderedContent(rendered);
  };

  // 서명 변경 핸들러 (create 페이지와 동일)
  const handleSignatureChange = useCallback((signature: string) => {
    const currentAnnotationId = selectedSignatureAnnotationIdRef.current;
    if (currentAnnotationId) {
      signatureCompleteRef.current = signature;
      hasSignatureInPadRef.current = Boolean(signature && signature.length > 0);
      
      let annotationDiv = signatureAnnotationDivRef.current;
      
      if (!annotationDiv && pdfContainerRef.current) {
        const annotationLayers = pdfContainerRef.current.querySelectorAll(
          `.${documentEditorStyles.annotationLayer}`
        );
        
        for (const layer of Array.from(annotationLayers)) {
          const div = layer.querySelector(
            `[data-annotation-id="${currentAnnotationId}"]`
          ) as HTMLElement;
          if (div) {
            annotationDiv = div;
            signatureAnnotationDivRef.current = div;
            break;
          }
        }
      }
      
      if (annotationDiv) {
        if (signature && signature.length > 0) {
          const existingImg = annotationDiv.querySelector('img') as HTMLImageElement;
          if (existingImg) {
            if (existingImg.src !== signature) {
              existingImg.src = signature;
            }
          } else {
            while (annotationDiv.firstChild) {
              annotationDiv.removeChild(annotationDiv.firstChild);
            }
            
            const img = document.createElement('img');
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
          }
        } else {
          const existingImg = annotationDiv.querySelector('img');
          if (existingImg) {
            while (annotationDiv.firstChild) {
              annotationDiv.removeChild(annotationDiv.firstChild);
            }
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
          }
        }
      }
      
      return;
    }
    
    // 일반 서명 변수인 경우
    setSignatureData(signature);
    updateRenderedContent(formData, parsedTemplate);
  }, [formData, parsedTemplate]);

  // 서명 변수 매핑 (create 페이지와 동일)
  const getSignatureMapping = () => {
    // 서명 데이터가 있을 때만 모든 서명 변수에 적용
    if (signatureData && signatureData.trim() !== '') {
      return {
        signature: signatureData,
        worker_signature: signatureData,
        ceo_name: signatureData
      };
    }
    // 서명 데이터가 없으면 빈 문자열
    return {
      signature: '',
      worker_signature: '',
      ceo_name: ''
    };
  };

  // 파일 업로드 핸들러
  const handleFileUpload = async (file: File, type: 'full' | 'summary'): Promise<string | null> => {
    if (!user) return null;
    
    try {
      setUploading(true);
      const fileExt = file.name.split('.').pop();
      const fileName = `${Math.random()}.${fileExt}`;
      const filePath = `contracts/resident-certificates/${fileName}`;

      const { data, error: uploadError } = await supabase.storage
        .from('post-attachments')
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: false
        });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('post-attachments')
        .getPublicUrl(filePath);

      return publicUrl;
    } catch (error) {
      logger.error('파일 업로드 오류:', error);
      alert('파일 업로드 중 오류가 발생했습니다.');
      return null;
    } finally {
      setUploading(false);
    }
  };

  // 계약서 저장
  const handleSaveContract = async () => {
    if (!contract) {
      alert('계약서 정보가 없습니다.');
      return;
    }

    try {
      setLoading(true);
      
      // 파일 업로드
      let fullCertUrl = residentCertFullUrl;
      let summaryCertUrl = residentCertSummaryUrl;
      
      if (residentCertFull && !residentCertFullUrl) {
        fullCertUrl = await handleFileUpload(residentCertFull, 'full');
        if (fullCertUrl) setResidentCertFullUrl(fullCertUrl);
      }
      
      if (residentCertSummary && !residentCertSummaryUrl) {
        summaryCertUrl = await handleFileUpload(residentCertSummary, 'summary');
        if (summaryCertUrl) setResidentCertSummaryUrl(summaryCertUrl);
      }
      
      const signatureMapping = getSignatureMapping();
      
      // formDataRef에서 최신 값을 가져와서 병합
      const latestFormData = { ...formData, ...formDataRef.current };
      
      // PDF 파일 템플릿인 경우 form_data에 annotations 정보 포함
      let formDataToSave: any = { ...latestFormData, ...signatureMapping };
      const isPdfTemplate = pdfPreviewUrl === "uploaded";
      
      if (isPdfTemplate && annotations.length > 0) {
        // annotations를 업데이트하여 입력된 값 반영
        const updatedAnnotations = annotations.map((ann: any) => {
          if (ann.type === 'text' && latestFormData[ann.id]) {
            return { ...ann, content: latestFormData[ann.id] };
          }
          // 서명 필드의 경우 annotations state의 data 사용
          if (ann.type === 'signature') {
            const signatureAnnotation = annotations.find((a: any) => a.id === ann.id);
            if (signatureAnnotation && signatureAnnotation.data) {
              return { ...ann, data: signatureAnnotation.data };
            }
          }
          return ann;
        });
        formDataToSave = {
          ...formDataToSave,
          annotations: updatedAnnotations,
        };
      }
      
      // PDF 파일 템플릿인 경우 최소한의 rendered_content 생성
      let finalRenderedContent = renderedContent;
      if (isPdfTemplate) {
        // PDF 기반 템플릿의 경우 간단한 HTML 생성
        const annotationsHtml = formDataToSave.annotations 
          ? formDataToSave.annotations
              .filter((ann: any) => ann.type === 'text' && ann.content)
              .map((ann: any) => `<div style="margin: 0.5rem 0;">${ann.content || ''}</div>`)
              .join('')
          : '';
        
        finalRenderedContent = `
          <div class="contract-document" style="font-family: 'Pretendard', 'Noto Sans KR', sans-serif;">
            <h1>${contract.title}</h1>
            <p>파일 업로드로 생성된 계약서</p>
            ${annotationsHtml}
          </div>
        `;
      }
      
      const contractData: any = {
        title: contract.title,
        form_data: formDataToSave,
        rendered_content: finalRenderedContent || renderedContent || '<div>계약서</div>' // 최소한의 내용 보장
      };

      // 주민등록증 등본/초본 필드 추가
      if (fullCertUrl) {
        contractData.resident_certificate_full = fullCertUrl;
      }
      if (summaryCertUrl) {
        contractData.resident_certificate_summary = summaryCertUrl;
      }

      const response = await fetch(`/api/contracts/${resolvedParams.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contractData)
      });

      if (response.ok) {
        alert('계약서가 성공적으로 수정되었습니다!');
        router.push(`/contracts/${resolvedParams.id}`);
      } else {
        const errorData = await response.json();
        console.error('API 오류 응답:', errorData);
        throw new Error(errorData.details ? JSON.stringify(errorData.details) : errorData.error || '계약서 수정에 실패했습니다.');
      }
    } catch (error) {
      logger.error('계약서 수정 오류:', error);
      alert(`계약서 수정 중 오류가 발생했습니다: ${error instanceof Error ? error.message : '알 수 없는 오류'}`);
    } finally {
      setLoading(false);
    }
  };

  // PDF 다운로드
  const handleDownloadPDF = async () => {
    if (!renderedContent) {
      alert('다운로드할 내용이 없습니다.');
      return;
    }

    try {
      setLoading(true);
      
      // 서버에서 PDF 생성
      const response = await fetch('/api/contracts/generate-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          content: renderedContent,
          title: contract?.title || '계약서'
        })
      });

      if (!response.ok) {
        throw new Error('PDF 생성에 실패했습니다.');
      }

      // PDF 파일 다운로드
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = `${contract?.title || '계약서'}_${new Date().toISOString().split('T')[0]}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

    } catch (error) {
      logger.error('PDF 다운로드 오류:', error);
      alert('PDF 다운로드 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  if (isLoading && !contract) {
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

  if (!contract) {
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

  return (
    <div className={styles.container}>
      <Header />
      
      <div className={styles.content}>
        <div className={styles.header}>
          <div className={styles.headerTop}>
            <button 
              className={styles.backBtn}
              onClick={() => router.push(`/contracts/${resolvedParams.id}`)}
            >
              <ArrowLeft size={16} />
              상세보기로
            </button>
            <div className={styles.headerActions}>
              <button
                className={styles.saveBtn}
                onClick={handleSaveContract}
                disabled={loading}
              >
                <Save size={16} />
                {loading ? '저장 중...' : '수정 저장'}
              </button>
            </div>
          </div>
          
          <div className={styles.contractInfo}>
            <h1 className={styles.title}>계약서 수정</h1>
            <p className={styles.subtitle}>{contract.title}</p>
            <div className={styles.metaInfo}>
              <span className={styles.contractNumber}>계약서 번호: {contract.contract_number}</span>
              <span className={styles.status}>{contract.status}</span>
            </div>
          </div>
        </div>

        {/* 생성 화면과 동일한 구조 */}
        <div className={styles.contractForm}>
          <div className={styles.formHeader}>
            <div className={styles.formTitle}>
              <h2>{contract.title}</h2>
              <p>계약서 수정</p>
            </div>
            {pdfPreviewUrl && (
              <div style={{ marginTop: '1rem', padding: '1rem', backgroundColor: '#f3f4f6', borderRadius: '0.5rem' }}>
                <p style={{ fontSize: '0.875rem', color: '#6b7280', margin: 0 }}>
                  파일 템플릿입니다. 미리보기에서 PDF를 확인하고 입력 필드를 수정하세요.
                </p>
              </div>
            )}
            <div className={styles.formActions}>
              <button
                className={styles.saveBtn}
                onClick={handleSaveContract}
                disabled={loading}
              >
                <Save size={16} />
                {loading ? '저장 중...' : '수정 저장'}
              </button>
            </div>
          </div>

          <div className={styles.formContent}>
            <div className={styles.splitLayout} style={{ gridTemplateColumns: pdfPreviewUrl ? '1fr' : '1fr 1fr' }}>
              {/* 왼쪽: 입력 폼 - PDF 파일 템플릿일 때는 완전히 제거 */}
              {!pdfPreviewUrl && parsedTemplate && (
                <div className={styles.inputSection}>
                  <h3 className={styles.formSectionTitle}>계약 정보 수정</h3>
                  <div className={styles.formFields}>
                    {parsedTemplate.variables.map((variable) => (
                      <div key={variable.name} className={styles.formField}>
                        <label className={styles.fieldLabel}>
                          {variable.label}
                          {variable.required && <span className={styles.required}>*</span>}
                        </label>
                        {variable.type === 'date' && variable.name !== 'year' && variable.name !== 'month' && variable.name !== 'day' ? (
                          <div className={styles.dateInputGroup}>
                            <input
                              type="text"
                              name={`${variable.name}_year`}
                              placeholder="2024"
                              value={formData[`${variable.name}_year`] || ''}
                              onChange={(e) => {
                                let value = e.target.value.replace(/\D/g, '');
                                if (value.length > 4) value = value.slice(0, 4);
                                if (value.length > 0) {
                                  const year = parseInt(value);
                                  if (value.length === 1 && (year < 1 || year > 2)) return;
                                  if (value.length === 2 && (year < 19 || year > 21)) return;
                                  if (value.length === 3 && (year < 190 || year > 210)) return;
                                  if (value.length === 4 && (year < 1900 || year > 2100)) return;
                                }
                                if (formData[`${variable.name}_year`] !== value) {
                                  handleFormDataChange(`${variable.name}_year`, value);
                                }
                                if (value.length === 4) {
                                  const monthInput = document.querySelector(`input[name="${variable.name}_month"]`) as HTMLInputElement;
                                  monthInput?.focus();
                                }
                              }}
                              onFocus={() => handleInputFocus(variable.name)}
                              className={styles.dateInput}
                              required={variable.required}
                              maxLength={4}
                            />
                            <span className={styles.dateSeparator}>년</span>
                            <input
                              type="text"
                              name={`${variable.name}_month`}
                              placeholder="01"
                              value={formData[`${variable.name}_month`] || ''}
                              onChange={(e) => {
                                let value = e.target.value.replace(/\D/g, '');
                                if (value.length > 2) value = value.slice(0, 2);
                                if (value.length > 0) {
                                  const month = parseInt(value);
                                  if (value.length === 1 && (month < 0 || month > 1)) return;
                                  if (value.length === 2 && (month < 1 || month > 12)) return;
                                }
                                if (formData[`${variable.name}_month`] !== value) {
                                  handleFormDataChange(`${variable.name}_month`, value);
                                }
                                if (value.length === 2) {
                                  const dayInput = document.querySelector(`input[name="${variable.name}_day"]`) as HTMLInputElement;
                                  dayInput?.focus();
                                }
                              }}
                              onFocus={() => handleInputFocus(variable.name)}
                              className={styles.dateInput}
                              required={variable.required}
                              maxLength={2}
                            />
                            <span className={styles.dateSeparator}>월</span>
                            <input
                              type="text"
                              name={`${variable.name}_day`}
                              placeholder="01"
                              value={formData[`${variable.name}_day`] || ''}
                              onChange={(e) => {
                                let value = e.target.value.replace(/\D/g, '');
                                if (value.length > 2) value = value.slice(0, 2);
                                if (value.length > 0) {
                                  const day = parseInt(value);
                                  if (value.length === 1 && (day < 0 || day > 3)) return;
                                  if (value.length === 2 && (day < 1 || day > 31)) return;
                                }
                                if (formData[`${variable.name}_day`] !== value) {
                                  handleFormDataChange(`${variable.name}_day`, value);
                                }
                              }}
                              onFocus={() => handleInputFocus(variable.name)}
                              className={styles.dateInput}
                              required={variable.required}
                              maxLength={2}
                            />
                            <span className={styles.dateSeparator}>일</span>
                          </div>
                        ) : variable.type === 'select' ? (
                          <select
                            name={variable.name}
                            value={formData[variable.name] || ''}
                            onChange={(e) => handleFormDataChange(variable.name, e.target.value)}
                            onFocus={() => handleInputFocus(variable.name)}
                            className={styles.fieldInput}
                            required={variable.required}
                          >
                            <option value="">선택하세요</option>
                            {variable.options?.map((option) => (
                              <option key={option} value={option}>
                                {option}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type={variable.type === 'email' ? 'email' : variable.type === 'phone' ? 'tel' : variable.type === 'number' ? 'number' : 'text'}
                            name={variable.name}
                            value={formData[variable.name] || ''}
                            onChange={(e) => handleFormDataChange(variable.name, e.target.value)}
                            onFocus={() => handleInputFocus(variable.name)}
                            className={styles.fieldInput}
                            placeholder={variable.placeholder}
                            required={variable.required}
                          />
                        )}
                        <div className={styles.fieldInfo}>
                          <span className={styles.fieldType}>{variable.type}</span>
                          {variable.required && <span className={styles.requiredText}>필수</span>}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* 서명 패드 */}
                  {hasSignatureVariables && (
                    <div className={styles.signatureSection}>
                      <h4 className={styles.signatureTitle}>서명</h4>
                      <SignaturePad 
                        onSignatureChange={handleSignatureChange}
                        width={400}
                        height={300}
                        className={styles.signaturePad}
                        initialSignature={signatureData || undefined}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* 오른쪽: 실시간 미리보기 (PDF 파일 템플릿일 때는 전체 너비) */}
              <div className={styles.previewSection}>
                <h3 className={styles.previewTitle}>실시간 미리보기</h3>
                {/* PDF 파일 템플릿인 경우 PDF만 표시 */}
                {pdfPreviewUrl === "uploaded" && pdfFileUrl ? (
                  <div 
                    ref={pdfContainerRef}
                    className={styles.previewContent}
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
                      key={pdfFileUrl}
                      file={pdfFileUrl}
                      onLoadSuccess={(info) => {
                        console.log('PDF 로드 성공, 페이지 수:', info.numPages);
                        setNumPages(info.numPages);
                      }}
                      numPages={numPages}
                      zoom={zoom}
                    />
                  </div>
                ) : !pdfPreviewUrl && renderedContent ? (
                  // 일반 템플릿인 경우 HTML 미리보기
                  <div 
                    className={styles.previewContent}
                    dangerouslySetInnerHTML={{ __html: renderedContent }}
                    onClick={(e) => {
                      const target = e.target as HTMLElement;
                      if (target.classList.contains('variable')) {
                        const variableName = target.getAttribute('data-variable');
                        if (variableName) {
                          handleVariableClick(variableName);
                        }
                      }
                    }}
                  />
                ) : (
                  <div className={styles.previewContent} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '400px', color: '#6b7280' }}>
                    <p>미리보기를 불러오는 중...</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 서명 패드 모달 */}
          {showSignaturePad && (
            <div className={styles.modal} onClick={(e) => {
              if (e.target === e.currentTarget) {
                if (signatureTimeoutRef.current) {
                  clearTimeout(signatureTimeoutRef.current);
                }
                signatureCompleteRef.current = null;
                hasSignatureInPadRef.current = false;
                setShowSignaturePad(false);
                setSelectedSignatureAnnotationId(null);
              }
            }}>
              <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
                <div className={styles.modalHeader}>
                  <h2>서명 입력</h2>
                  <button
                    className={styles.modalClose}
                    onClick={() => {
                      if (signatureTimeoutRef.current) {
                        clearTimeout(signatureTimeoutRef.current);
                      }
                      signatureCompleteRef.current = null;
                      hasSignatureInPadRef.current = false;
                      setShowSignaturePad(false);
                      setSelectedSignatureAnnotationId(null);
                    }}
                  >
                    <X size={24} />
                  </button>
                </div>
                <div className={styles.modalBody}>
                  <SignaturePad
                    key={selectedSignatureAnnotationId || 'new'}
                    onSignatureChange={handleSignatureChange}
                    width={400}
                    height={300}
                    initialSignature={
                      selectedSignatureAnnotationId
                        ? annotations.find(ann => ann.id === selectedSignatureAnnotationId)?.data
                        : undefined
                    }
                  />
                  <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                    <button
                      onClick={() => {
                        if (signatureTimeoutRef.current) {
                          clearTimeout(signatureTimeoutRef.current);
                        }
                        signatureCompleteRef.current = null;
                        hasSignatureInPadRef.current = false;
                        setShowSignaturePad(false);
                        setSelectedSignatureAnnotationId(null);
                      }}
                      style={{
                        padding: '0.5rem 1rem',
                        background: '#f3f4f6',
                        border: '1px solid #d1d5db',
                        borderRadius: '6px',
                        cursor: 'pointer'
                      }}
                    >
                      취소
                    </button>
                    <button
                      onClick={() => {
                        if (signatureCompleteRef.current && selectedSignatureAnnotationId) {
                          const signature = signatureCompleteRef.current;
                          const annotationId = selectedSignatureAnnotationId;
                          
                          if (signatureTimeoutRef.current) {
                            clearTimeout(signatureTimeoutRef.current);
                          }
                          
                          const annotationDiv = signatureAnnotationDivRef.current;
                          if (annotationDiv && signature && signature.length > 0) {
                            while (annotationDiv.firstChild) {
                              annotationDiv.removeChild(annotationDiv.firstChild);
                            }
                            
                            const img = document.createElement('img');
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
                          }
                          
                          setAnnotations((prev) =>
                            prev.map((ann) =>
                              ann.id === annotationId
                                ? { ...ann, data: signature }
                                : ann
                            )
                          );
                          
                          signatureCompleteRef.current = null;
                          hasSignatureInPadRef.current = false;
                          
                          requestAnimationFrame(() => {
                            setShowSignaturePad(false);
                            setSelectedSignatureAnnotationId(null);
                          });
                        } else {
                          if (signatureTimeoutRef.current) {
                            clearTimeout(signatureTimeoutRef.current);
                          }
                          signatureCompleteRef.current = null;
                          hasSignatureInPadRef.current = false;
                          setShowSignaturePad(false);
                          setSelectedSignatureAnnotationId(null);
                          signatureAnnotationDivRef.current = null;
                        }
                      }}
                      style={{
                        padding: '0.5rem 1rem',
                        background: '#2563eb',
                        color: 'white',
                        border: 'none',
                        borderRadius: '6px',
                        cursor: 'pointer'
                      }}
                    >
                      완료
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}