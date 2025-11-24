"use client";

import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { parseTemplate, renderTemplate, type ParsedTemplate } from "@/lib/templateParser";
import { FileText, Download, Save, Upload } from "lucide-react";
import SignaturePad from "@/components/SignaturePad";
import { supabase } from "@/lib/supabase";
import styles from "./page.module.css";
import editorStyles from "../document-editor/page.module.css";
import ComingSoon from "@/components/ComingSoon";
import nextDynamic from "next/dynamic";

// PDFViewer를 동적으로 로드
const DynamicPDFViewer = nextDynamic(() => import("@/components/PDFViewer"), {
  ssr: false,
  loading: () => <p>PDF 뷰어를 불러오는 중...</p>,
});

interface Template {
  id: string;
  name: string;
  description: string;
  content: string;
  variables: string[];
  created_at: string;
  isUploadedTemplate?: boolean;
  pdf_data?: string;
  form_data?: any;
}

export default function CreateContractNewPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  // 상태 관리
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [parsedTemplate, setParsedTemplate] = useState<ParsedTemplate | null>(null);
  const [formData, setFormData] = useState<{ [key: string]: string }>({});
  const [renderedContent, setRenderedContent] = useState<string>("");
  const [signatureData, setSignatureData] = useState<string>("");
  const [hasSignatureVariables, setHasSignatureVariables] = useState<boolean>(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [zoom] = useState(1.5); // document-editor와 동일한 줌 레벨 사용
  const pdfContainerRef = useRef<HTMLDivElement>(null);
  
  // 어노테이션을 각 PDF 페이지에 배치
  useEffect(() => {
    if (!pdfPreviewUrl || !selectedTemplate || !pdfContainerRef.current) return;
    
    // form_data 파싱
    let formDataParsed = selectedTemplate?.form_data;
    if (selectedTemplate?.form_data && typeof selectedTemplate.form_data === 'string') {
      try {
        formDataParsed = JSON.parse(selectedTemplate.form_data);
      } catch (e) {
        console.error('form_data 파싱 오류:', e);
        return;
      }
    }
    
    const annotations = formDataParsed?.annotations || selectedTemplate?.form_data?.annotations;
    if (!annotations || !Array.isArray(annotations)) {
      console.log('어노테이션 없음:', { formDataParsed, selectedTemplate });
      return;
    }
    
    console.log('어노테이션 로드:', { count: annotations.length, annotations });
    console.log('어노테이션 상세 정보:', annotations.map((ann: any) => ({
      id: ann.id,
      type: ann.type,
      x: ann.x,
      y: ann.y,
      width: ann.width,
      height: ann.height,
      page: ann.page,
      content: ann.content
    })));
    
    // PDF 페이지들이 렌더링될 때까지 대기 (더 긴 대기 시간)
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
      
      // 모든 canvas가 렌더링되었는지 확인
      let allCanvasesReady = true;
      pageElements.forEach((pageEl) => {
        const canvas = pageEl.querySelector('canvas');
        if (!canvas || canvas.width === 0 || canvas.height === 0) {
          allCanvasesReady = false;
        }
      });
      
      if (!allCanvasesReady) {
        setTimeout(setupAnnotations, 200);
        return;
      }
      
      // 기존 어노테이션 레이어 제거 (중복 방지)
      pageElements.forEach((pageEl) => {
        const existingLayer = (pageEl as HTMLElement).querySelector(`.${editorStyles.annotationLayer}`);
        if (existingLayer) {
          existingLayer.remove();
        }
        // 기존 어노테이션 div도 모두 제거
        const existingAnnotations = (pageEl as HTMLElement).querySelectorAll('[data-annotation-id]');
        existingAnnotations.forEach((ann) => ann.remove());
      });
      
      // 각 페이지에 어노테이션 레이어 추가
      pageElements.forEach((pageEl, pageIndex) => {
        const pageDiv = pageEl as HTMLElement;
        const canvas = pageDiv.querySelector('canvas');
        if (!canvas) return;
        
        const canvasRect = canvas.getBoundingClientRect();
        const pageRect = pageDiv.getBoundingClientRect();
        
        // canvas의 실제 크기와 렌더링된 크기 비교
        const scaleX = canvasRect.width / canvas.width;
        const scaleY = canvasRect.height / canvas.height;
        
        console.log(`페이지 ${pageIndex} 크기 정보:`, {
          canvasWidth: canvas.width,
          canvasHeight: canvas.height,
          canvasRectWidth: canvasRect.width,
          canvasRectHeight: canvasRect.height,
          scaleX,
          scaleY,
          zoom
        });
        
        // 어노테이션 레이어 생성 (렌더링된 크기 사용 - document-editor와 동일)
        const annotationLayer = document.createElement('div');
        annotationLayer.className = editorStyles.annotationLayer;
        annotationLayer.style.cssText = `
          position: absolute;
          top: ${canvasRect.top - pageRect.top}px;
          left: ${canvasRect.left - pageRect.left}px;
          width: ${canvasRect.width}px;
          height: ${canvasRect.height}px;
          pointer-events: none;
          z-index: 10;
        `;
        
        // 텍스트 필드만 필터링하여 추가
        // 페이지별로 필터링만 수행 (불필요한 필터링 제거)
        const pageAnnotations = annotations.filter((ann: any) => {
          if (!ann || typeof ann !== 'object') return false;
          if (ann.type !== 'text') return false;
          
          // page 속성이 없거나 null이면 첫 번째 페이지(0)에만 표시
          if (ann.page === undefined || ann.page === null) {
            if (pageIndex !== 0) return false;
          } else {
            // page 속성이 있으면 해당 페이지에만 표시
            if (ann.page !== pageIndex) return false;
          }
          
          // 좌표 유효성 검사
          if (typeof ann.x !== 'number' || typeof ann.y !== 'number') return false;
          if (isNaN(ann.x) || isNaN(ann.y)) return false;
          
          // 너무 작은 크기나 잘못된 크기 필터링
          const width = ann.width || 200;
          const height = ann.height || 30;
          if (width < 10 || height < 10) return false;
          if (width > canvasRect.width * 2 || height > canvasRect.height * 2) return false;
          
          // 좌표가 캔버스 범위를 벗어나는 경우 필터링 (약간의 여유 공간 허용)
          if (ann.x < -100 || ann.y < -100) return false;
          if (ann.x > canvas.width + 100 || ann.y > canvas.height + 100) return false;
          
          return true;
        });
        
        console.log(`페이지 ${pageIndex} 어노테이션:`, { 
          total: annotations.length, 
          filtered: pageAnnotations.length,
          annotations: pageAnnotations 
        });
        
        // canvas의 실제 크기와 렌더링된 크기 비교 (한 번만 계산)
        const scaleXForRender = canvasRect.width / canvas.width;
        const scaleYForRender = canvasRect.height / canvas.height;
        
        pageAnnotations.forEach((annotation: any) => {
            // 좌표 유효성 검사
            if (typeof annotation.x !== 'number' || typeof annotation.y !== 'number') {
              console.warn('Invalid annotation coordinates:', annotation);
              return;
            }
            
            // 중복 체크: 이미 같은 ID의 어노테이션이 있는지 확인
            const existingAnnotation = annotationLayer.querySelector(`[data-annotation-id="${annotation.id}"]`);
            if (existingAnnotation) {
              console.warn('중복 어노테이션 제거:', annotation.id);
              return;
            }
            
            // 저장된 좌표가 canvas의 실제 크기 기준이면 렌더링된 크기로 변환
            const scaledX = annotation.x * scaleXForRender;
            const scaledY = annotation.y * scaleYForRender;
            const scaledWidth = (annotation.width || 200) * scaleXForRender;
            const scaledHeight = (annotation.height || 30) * scaleYForRender;
            
            const annotationDiv = document.createElement('div');
            annotationDiv.style.cssText = `
              position: absolute;
              left: ${scaledX}px;
              top: ${scaledY}px;
              width: ${scaledWidth}px;
              height: ${scaledHeight}px;
              pointer-events: auto;
              z-index: 20;
              border: none;
              background: transparent;
              box-shadow: none;
            `;
            
            const input = document.createElement('input');
            input.type = 'text';
            input.value = formData[annotation.id] || '';
            input.className = editorStyles.textInput;
            input.style.cssText = `
              width: 100%;
              height: 100%;
              position: absolute;
              left: 0;
              top: 0;
              border: none !important;
              border-radius: 0;
              background: transparent !important;
              padding: 2px 4px;
              box-sizing: border-box;
              outline: none;
              font-size: 0.875rem;
              color: #1f2937;
            `;
            input.placeholder = '입력하세요';
            
            // 포커스 시에만 미세한 테두리 표시
            input.addEventListener('focus', () => {
              input.style.outline = '1.5px solid #2563eb';
              input.style.outlineOffset = '-1.5px';
              input.style.borderRadius = '2px';
            });
            
            input.addEventListener('blur', () => {
              input.style.outline = 'none';
              input.style.borderRadius = '0';
            });
            input.setAttribute('data-annotation-id', annotation.id);
            input.addEventListener('change', (e) => {
              const target = e.target as HTMLInputElement;
              setFormData(prev => ({ ...prev, [annotation.id]: target.value }));
            });
            
            annotationDiv.appendChild(input);
            annotationLayer.appendChild(annotationDiv);
            
            console.log(`어노테이션 추가됨:`, {
              id: annotation.id,
              originalX: annotation.x,
              originalY: annotation.y,
              scaledX: scaledX,
              scaledY: scaledY,
              width: annotation.width,
              height: annotation.height,
              page: annotation.page,
              pageIndex,
              canvasWidth: canvasRect.width,
              canvasHeight: canvasRect.height,
              scaleX: scaleXForRender,
              scaleY: scaleYForRender,
              finalPositionLeft: scaledX,
              finalPositionTop: scaledY,
              filterCheck: {
                xLessThan180: scaledX < 180,
                yLessThan165: scaledY <= 165,
                shouldFilter: pageIndex === 0 && (scaledX >= 180 || scaledY > 165),
                passedFilter: pageIndex === 0 ? (scaledX < 180 && scaledY <= 165) : true
              }
            });
          });
        
        console.log(`페이지 ${pageIndex} annotationLayer 생성:`, {
          top: canvasRect.top - pageRect.top,
          left: canvasRect.left - pageRect.left,
          width: canvasRect.width,
          height: canvasRect.height,
          annotationCount: pageAnnotations.length
        });
        
        pageDiv.appendChild(annotationLayer);
      });
    };
    
    // PDF 렌더링 후 어노테이션 배치 (한 번만 실행)
    let timeoutId: NodeJS.Timeout;
    const runSetup = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(setupAnnotations, 500);
    };
    runSetup();
    
    return () => {
      clearTimeout(timeoutId);
    };
  }, [pdfPreviewUrl, selectedTemplate, numPages]);
  
  // formData 변경 시 input 값만 업데이트 (어노테이션 재생성하지 않음)
  useEffect(() => {
    if (!pdfContainerRef.current) return;
    
    const updateInputValues = () => {
      const pdfPages = pdfContainerRef.current?.querySelector(`.${editorStyles.pdfPages}`);
      if (!pdfPages) return;
      
      const pageElements = pdfPages.querySelectorAll(`.${editorStyles.pdfPage}`);
      pageElements.forEach((pageEl) => {
        const annotationLayer = (pageEl as HTMLElement).querySelector(`.${editorStyles.annotationLayer}`);
        if (!annotationLayer) return;
        
        const inputs = annotationLayer.querySelectorAll('input');
        inputs.forEach((input) => {
          const annotationId = input.getAttribute('data-annotation-id');
          if (annotationId && formData[annotationId] !== undefined) {
            input.value = formData[annotationId];
          }
        });
      });
    };
    
    const timeoutId = setTimeout(updateInputValues, 100);
    return () => clearTimeout(timeoutId);
  }, [formData]);
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [residentCertFull, setResidentCertFull] = useState<File | null>(null);
  const [residentCertFullUrl, setResidentCertFullUrl] = useState<string | null>(null);
  const [residentCertSummary, setResidentCertSummary] = useState<File | null>(null);
  const [residentCertSummaryUrl, setResidentCertSummaryUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);


  useEffect(() => {
    loadTemplates();
  }, []);

  // 템플릿 목록 로드
  const loadTemplates = async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/contract-templates');
      if (response.ok) {
        const data = await response.json();
        setTemplates(data.templates || []);
      }
    } catch (error) {
      logger.error('템플릿 로드 오류:', error);
      setError('템플릿을 불러오는 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  // 템플릿 선택
  const handleTemplateSelect = (template: Template) => {
    setSelectedTemplate(template);
    
    // template.content가 JSON 문자열인지 확인 (uploaded_template 타입)
    let isUploadedTemplateFromContent = false;
    if (template.content && typeof template.content === 'string') {
      try {
        const parsedContent = JSON.parse(template.content);
        if (parsedContent && parsedContent.type === 'uploaded_template') {
          isUploadedTemplateFromContent = true;
          // template 객체에 pdf_data와 form_data 설정
          if (parsedContent.pdf_data) {
            (template as any).pdf_data = parsedContent.pdf_data;
          }
          if (parsedContent.annotations) {
            template.form_data = { 
              ...(template.form_data || {}),
              annotations: parsedContent.annotations 
            };
          }
          if (parsedContent.fileName) {
            template.form_data = { 
              ...(template.form_data || {}), 
              fileName: parsedContent.fileName,
              fileType: parsedContent.fileType 
            };
          }
        }
      } catch (e) {
        // JSON이 아니면 무시
      }
    }
    
    // 파일 업로드로 만든 템플릿인 경우 PDF 미리보기 설정
    const isUploadedTemplate = (template as any).isUploadedTemplate || isUploadedTemplateFromContent;
    if (isUploadedTemplate && (template as any).pdf_data) {
      // isUploadedTemplate 플래그 설정
      (template as any).isUploadedTemplate = true;
      const pdfData = (template as any).pdf_data;
      const pdfBlob = new Blob([Uint8Array.from(atob(pdfData), c => c.charCodeAt(0))], { type: 'application/pdf' });
      const pdfUrl = URL.createObjectURL(pdfBlob);
      setPdfPreviewUrl(pdfUrl);
      setParsedTemplate(null);
      setRenderedContent(""); // 명시적으로 빈 문자열로 설정
      setNumPages(0); // 페이지 수 초기화
      
      // 입력 필드 초기화 (annotations에서 text 타입만)
      const initialData: { [key: string]: string } = {};
      
      // form_data가 JSON 문자열인 경우 파싱
      let formDataParsed = template.form_data;
      if (typeof template.form_data === 'string') {
        try {
          formDataParsed = JSON.parse(template.form_data);
        } catch (e) {
          console.error('form_data 파싱 오류:', e);
        }
      }
      
      // annotations가 form_data 안에 있는 경우
      if (formDataParsed?.annotations && Array.isArray(formDataParsed.annotations)) {
        formDataParsed.annotations
          .filter((ann: any) => ann.type === 'text')
          .forEach((annotation: any) => {
            initialData[annotation.id] = '';
          });
      }
      
      setFormData(initialData);
      return;
    }

    const parsed = parseTemplate(template.content);
    setParsedTemplate(parsed);
    setPdfPreviewUrl(null);
    
    // 서명 변수 확인
    const signatureVariables = ['signature', 'worker_signature'];
    const hasSignature = parsed.variables.some(variable => 
      signatureVariables.includes(variable.name)
    ) || template.content.includes('{{worker_signature}}');
    setHasSignatureVariables(hasSignature);
    
    // 폼 데이터 초기화
    const initialData: { [key: string]: string } = {};
    parsed.variables.forEach(variable => {
      initialData[variable.name] = '';
      
      // 날짜 필드인 경우 년/월/일 필드도 초기화
      if (variable.type === 'date') {
        initialData[`${variable.name}_year`] = '';
        initialData[`${variable.name}_month`] = '';
        initialData[`${variable.name}_day`] = '';
      }
    });
    setFormData(initialData);
    
    // 초기 렌더링
    updateRenderedContent(initialData, parsed);
  };

  // 폼 데이터 변경
  const handleFormDataChange = (variableName: string, value: string) => {
    const newFormData = { ...formData, [variableName]: value };
    
    // 날짜 필드인 경우 년/월/일을 합쳐서 원본 변수명에 저장
    if (variableName.includes('_year') || variableName.includes('_month') || variableName.includes('_day')) {
      const baseVariableName = variableName.replace(/_(year|month|day)$/, '');
      const year = newFormData[`${baseVariableName}_year`] || '';
      const month = newFormData[`${baseVariableName}_month`] || '';
      const day = newFormData[`${baseVariableName}_day`] || '';
      
      // 모든 필드가 입력되었을 때만 날짜 형식으로 합치기
      if (year && month && day) {
        const formattedDate = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
        newFormData[baseVariableName] = formattedDate;
      } else {
        newFormData[baseVariableName] = '';
      }
    }
    
    setFormData(newFormData);
    updateRenderedContent(newFormData, parsedTemplate);
  };

  // 입력 필드 포커스 시 해당 변수로 스크롤
  const handleInputFocus = (variableName: string) => {
    // 약간의 지연을 두고 스크롤 (렌더링 완료 후)
    setTimeout(() => {
      const variableElement = document.querySelector(`[data-variable="${variableName}"]`);
      if (variableElement) {
        variableElement.scrollIntoView({ 
          behavior: 'smooth', 
          block: 'center' 
        });
        
        // 하이라이트 효과 추가
        variableElement.classList.add('clicked');
        setTimeout(() => {
          variableElement.classList.remove('clicked');
        }, 2000);
      }
    }, 100);
  };

  // 렌더링된 내용 업데이트
  const updateRenderedContent = (data: { [key: string]: string }, template: ParsedTemplate | null) => {
    if (!template) return;
    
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
        `<img src="${value}" alt="${signatureLabels[variableName] || '서명'}" style="width: 100px !important; height: 50px !important; object-fit: contain !important;" />` : 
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
    
    setRenderedContent(rendered);
  };

  // 서명 변경 핸들러
  const handleSignatureChange = (signature: string) => {
    setSignatureData(signature);
    // 서명이 변경되면 미리보기 업데이트
    updateRenderedContent(formData, parsedTemplate);
  };

  // 서명 변수 매핑 (admin 템플릿의 서명 변수들을 실제 서명 데이터로 매핑)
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

  // 변수 클릭 핸들러 - 오른쪽 미리보기에서 변수 하이라이트
  const handleVariableClick = (variableName: string) => {
    // 클릭된 변수 요소 찾기
    const variableElement = document.querySelector(`[data-variable="${variableName}"]`) as HTMLElement;
    if (variableElement) {
      // 기존 클릭 효과 제거 (일반 변수와 서명 변수 모두)
      document.querySelectorAll('.variable.clicked, .signature-variable.clicked').forEach(el => {
        el.classList.remove('clicked');
      });
      
      // 새로운 클릭 효과 추가
      variableElement.classList.add('clicked');
      
      // 2초 후 클릭 효과 제거
      setTimeout(() => {
        variableElement.classList.remove('clicked');
      }, 2000);
    }

    // 해당 입력 필드로 포커스
    const inputElement = document.querySelector(`input[name="${variableName}"]`) as HTMLInputElement;
    if (inputElement) {
      inputElement.focus();
      inputElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
      
      // 입력 필드에 하이라이트 효과 추가
      inputElement.style.borderColor = '#3b82f6';
      inputElement.style.boxShadow = '0 0 0 3px rgba(59, 130, 246, 0.1)';
      
      // 2초 후 하이라이트 효과 제거
      setTimeout(() => {
        inputElement.style.borderColor = '';
        inputElement.style.boxShadow = '';
      }, 2000);
    }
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
    if (!selectedTemplate) {
      alert('템플릿을 선택해주세요.');
      return;
    }

      // 파일 업로드 템플릿이 아닌 경우에만 parsedTemplate 검증
      const isUploadedTemplate = (selectedTemplate as any).isUploadedTemplate;
      if (!isUploadedTemplate && !parsedTemplate) {
        alert('템플릿을 선택해주세요.');
        return;
      }

    // 필수 필드 검증 (일반 템플릿인 경우만)
    if (parsedTemplate) {
      const requiredFields = parsedTemplate.variables.filter(v => v.required);
      const missingFields = requiredFields.filter(v => !formData[v.name]?.trim());
      
      if (missingFields.length > 0) {
        alert(`다음 필수 필드를 입력해주세요:\n${missingFields.map(f => f.label).join(', ')}`);
        return;
      }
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
      
      // 파일 업로드 템플릿인 경우 form_data에 annotations 정보 포함
      let formDataToSave: any = { ...formData, ...signatureMapping };
      const isUploadedTemplate = (selectedTemplate as any).isUploadedTemplate;
      if (isUploadedTemplate && selectedTemplate.form_data?.annotations) {
        // annotations를 업데이트하여 입력된 값 반영
        const updatedAnnotations = selectedTemplate.form_data.annotations.map((ann: any) => {
          if (ann.type === 'text' && formData[ann.id]) {
            return { ...ann, content: formData[ann.id] };
          }
          return ann;
        });
        formDataToSave = {
          ...formDataToSave,
          annotations: updatedAnnotations,
          fileName: selectedTemplate.form_data?.fileName,
          fileType: selectedTemplate.form_data?.fileType,
        };
      }
      
      // 파일 업로드 템플릿의 경우 최소한의 rendered_content 생성
      let finalRenderedContent = renderedContent;
      if (isUploadedTemplate) {
        // PDF 기반 템플릿의 경우 간단한 HTML 생성
        const annotationsHtml = formDataToSave.annotations 
          ? formDataToSave.annotations
              .filter((ann: any) => ann.type === 'text' && ann.content)
              .map((ann: any) => `<div style="margin: 0.5rem 0;">${ann.content || ''}</div>`)
              .join('')
          : '';
        
        finalRenderedContent = `
          <div class="contract-document" style="font-family: 'Pretendard', 'Noto Sans KR', sans-serif;">
            <h1>${selectedTemplate.name}</h1>
            <p>파일 업로드로 생성된 계약서</p>
            ${annotationsHtml}
          </div>
        `;
      }
      
      const contractData: any = {
        template_id: selectedTemplate.id,
        template_name: selectedTemplate.name,
        title: selectedTemplate.name, // title 필드 추가
        form_data: formDataToSave,
        rendered_content: finalRenderedContent,
        resident_certificate_full: fullCertUrl,
        resident_certificate_summary: summaryCertUrl
      };
      
      // 파일 업로드 템플릿인 경우 pdf_data도 저장
      if (isUploadedTemplate && (selectedTemplate as any).pdf_data) {
        contractData.pdf_data = (selectedTemplate as any).pdf_data;
      }

      // Supabase 클라이언트에서 토큰 가져오기
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      
      if (sessionError) {
        throw new Error('세션을 가져오는 중 오류가 발생했습니다.');
      }
      
      if (!session?.access_token) {
        // AuthContext의 user 정보가 있다면 사용
        if (!user) {
          throw new Error('로그인이 필요합니다.');
        }
        // user 정보가 있으면 토큰 없이도 진행 (쿠키 기반 인증 사용)
      }

      // 헤더 구성
      const headers: { [key: string]: string } = {
        'Content-Type': 'application/json'
      };
      
      // 토큰이 있으면 Authorization 헤더 추가
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }

      const response = await fetch('/api/contracts', {
        method: 'POST',
        headers,
        body: JSON.stringify(contractData)
      });

      if (response.ok) {
        alert('계약서가 성공적으로 저장되었습니다!');
        router.push('/contracts');
      } else {
        const errorData = await response.json();
        throw new Error(errorData.details || errorData.error || '계약서 저장에 실패했습니다.');
      }
    } catch (error) {
      logger.error('계약서 저장 오류:', error);
      alert(`계약서 저장 중 오류가 발생했습니다: ${error instanceof Error ? error.message : '알 수 없는 오류'}`);
    } finally {
      setLoading(false);
    }
  };

  // PDF 다운로드 (서버 사이드 생성)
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
          content: renderedContent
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
      a.download = `${selectedTemplate?.name || '계약서'}_${new Date().toISOString().split('T')[0]}.pdf`;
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

  if (!user || (!user.is_admin && !user.is_super_admin)) {
    return (
      <div className={styles.container}>
        <Header />
        <ComingSoon message="전자계약 서비스 준비중입니다" />
      </div>
    );
  }

  if (isLoading && (!templates || templates.length === 0)) {
    return (
      <div className={styles.loading}>
        <div className={styles.loadingSpinner}></div>
        <p>로딩 중...</p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Header />
      
      <div className={styles.content}>
        <div className={styles.header}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
            <div>
              <h1 className={styles.title}> 전자계약 생성</h1>
              <p className={styles.subtitle}>
                템플릿을 선택하고 정보를 입력하여 계약서를 생성하세요
              </p>
            </div>
          </div>
        </div>

        {error && (
          <div className={styles.errorAlert}>
            <p>{error}</p>
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        {!selectedTemplate ? (
          /* 템플릿 선택 화면 */
          <div className={styles.templateSelection}>
            <h2 className={styles.sectionTitle}>템플릿 선택</h2>
            
            {templates.length === 0 ? (
              <div className={styles.emptyState}>
                <FileText size={48} className={styles.emptyIcon} />
                <h3>사용 가능한 템플릿이 없습니다</h3>
                <p>관리자에게 문의하여 템플릿을 생성해주세요.</p>
              </div>
            ) : (
              <div className={styles.templatesGrid}>
                {templates.map((template) => (
                  <div key={template.id} className={styles.templateCard}>
                    <div className={styles.templateIcon}>
                      {template.isUploadedTemplate ? <Upload size={32} /> : <FileText size={32} />}
                    </div>
                    <h3 className={styles.templateName}>{template.name}</h3>
                    <p className={styles.templateDescription}>
                      {template.description || '설명이 없습니다.'}
                    </p>
                    <div className={styles.templateInfo}>
                      <span className={styles.templateVariables}>
                        {template.isUploadedTemplate 
                          ? `${template.form_data?.annotations?.length || 0}개 입력 필드`
                          : `${template.variables?.length || 0}개 필드`}
                      </span>
                      <span className={styles.templateDate}>
                        {new Date(template.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <button
                      className={styles.selectBtn}
                      onClick={() => handleTemplateSelect(template)}
                    >
                      {template.isUploadedTemplate ? '이 양식 사용' : '이 템플릿 사용'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* 계약서 작성 화면 */
          <div className={styles.contractForm}>
            <div className={styles.formHeader}>
              <div className={styles.formTitle}>
                <h2>{selectedTemplate.name}</h2>
                <p>{selectedTemplate.description}</p>
              </div>
              {pdfPreviewUrl && (
                <div style={{ marginTop: '1rem', padding: '1rem', backgroundColor: '#f3f4f6', borderRadius: '0.5rem' }}>
                  <p style={{ fontSize: '0.875rem', color: '#6b7280', margin: 0 }}>
                    파일 템플릿입니다. 미리보기에서 PDF를 확인하고 입력 필드를 작성하세요.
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
                  {loading ? '저장 중...' : '계약서 저장'}
                </button>
              </div>
            </div>

            <div className={styles.formContent}>
              <div className={styles.splitLayout} style={{ gridTemplateColumns: pdfPreviewUrl ? '1fr' : '1fr 1fr' }}>
                {/* 왼쪽: 입력 폼 - 파일 업로드 템플릿일 때는 숨김 (PDF에 직접 입력) */}
                {!pdfPreviewUrl && (
                  <div className={styles.inputSection}>
                    <h3 className={styles.formSectionTitle}>계약 정보 입력</h3>
                    <div className={styles.formFields}>
                    {parsedTemplate?.variables.map((variable) => (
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
                                
                                // 4자리 초과 방지
                                if (value.length > 4) {
                                  value = value.slice(0, 4);
                                }
                                
                                // 실시간 유효성 검사
                                if (value.length > 0) {
                                  const year = parseInt(value);
                                  
                                  // 1자리: 1-2만 허용
                                  if (value.length === 1 && (year < 1 || year > 2)) {
                                    return; // 상태 업데이트 차단
                                  }
                                  
                                  // 2자리: 19-21만 허용
                                  if (value.length === 2 && (year < 19 || year > 21)) {
                                    return; // 상태 업데이트 차단
                                  }
                                  
                                  // 3자리: 190-210만 허용
                                  if (value.length === 3 && (year < 190 || year > 210)) {
                                    return; // 상태 업데이트 차단
                                  }
                                  
                                  // 4자리: 1900-2100만 허용
                                  if (value.length === 4 && (year < 1900 || year > 2100)) {
                                    return; // 상태 업데이트 차단
                                  }
                                }
                                
                                // 값이 변경된 경우에만 업데이트
                                if (formData[`${variable.name}_year`] !== value) {
                                  handleFormDataChange(`${variable.name}_year`, value);
                                }
                                
                                // 년도가 4자리 입력되면 자동으로 월 필드로 포커스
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
                                
                                // 2자리 초과 방지
                                if (value.length > 2) {
                                  value = value.slice(0, 2);
                                }
                                
                                // 실시간 유효성 검사
                                if (value.length > 0) {
                                  const month = parseInt(value);
                                  
                                  // 1자리: 0-1만 허용 (01-12를 위해)
                                  if (value.length === 1 && (month < 0 || month > 1)) {
                                    return; // 상태 업데이트 차단
                                  }
                                  
                                  // 2자리: 01-12만 허용
                                  if (value.length === 2 && (month < 1 || month > 12)) {
                                    return; // 상태 업데이트 차단
                                  }
                                }
                                
                                // 값이 변경된 경우에만 업데이트
                                if (formData[`${variable.name}_month`] !== value) {
                                  handleFormDataChange(`${variable.name}_month`, value);
                                }
                                
                                // 월이 2자리 입력되면 자동으로 일 필드로 포커스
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
                                
                                // 2자리 초과 방지
                                if (value.length > 2) {
                                  value = value.slice(0, 2);
                                }
                                
                                // 실시간 유효성 검사
                                if (value.length > 0) {
                                  const day = parseInt(value);
                                  
                                  // 1자리: 0-3만 허용 (01-31을 위해)
                                  if (value.length === 1 && (day < 0 || day > 3)) {
                                    return; // 상태 업데이트 차단
                                  }
                                  
                                  // 2자리: 01-31만 허용
                                  if (value.length === 2 && (day < 1 || day > 31)) {
                                    return; // 상태 업데이트 차단
                                  }
                                }
                                
                                // 값이 변경된 경우에만 업데이트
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
                        ) : variable.name === 'year' ? (
                          <input
                            type="text"
                            name={variable.name}
                            value={formData[variable.name] || ''}
                            onChange={(e) => {
                              let value = e.target.value.replace(/\D/g, '');
                              
                              // 4자리 초과 방지
                              if (value.length > 4) {
                                value = value.slice(0, 4);
                              }
                              
                              // 실시간 유효성 검사
                              if (value.length > 0) {
                                const year = parseInt(value);
                                
                                // 1자리: 1-2만 허용
                                if (value.length === 1 && (year < 1 || year > 2)) {
                                  return; // 상태 업데이트 차단
                                }
                                
                                // 2자리: 19-21만 허용
                                if (value.length === 2 && (year < 19 || year > 21)) {
                                  return; // 상태 업데이트 차단
                                }
                                
                                // 3자리: 190-210만 허용
                                if (value.length === 3 && (year < 190 || year > 210)) {
                                  return; // 상태 업데이트 차단
                                }
                                
                                // 4자리: 1900-2100만 허용
                                if (value.length === 4 && (year < 1900 || year > 2100)) {
                                  return; // 상태 업데이트 차단
                                }
                              }
                              
                              handleFormDataChange(variable.name, value);
                            }}
                            onFocus={() => handleInputFocus(variable.name)}
                            className={styles.fieldInput}
                            placeholder="2024"
                            required={variable.required}
                            maxLength={4}
                          />
                        ) : variable.name === 'month' ? (
                          <input
                            type="text"
                            name={variable.name}
                            value={formData[variable.name] || ''}
                            onChange={(e) => {
                              let value = e.target.value.replace(/\D/g, '');
                              
                              // 2자리 초과 방지
                              if (value.length > 2) {
                                value = value.slice(0, 2);
                              }
                              
                              // 실시간 유효성 검사
                              if (value.length > 0) {
                                const month = parseInt(value);
                                
                                // 1자리: 0-1만 허용 (01-12를 위해)
                                if (value.length === 1 && (month < 0 || month > 1)) {
                                  return; // 상태 업데이트 차단
                                }
                                
                                // 2자리: 01-12만 허용
                                if (value.length === 2 && (month < 1 || month > 12)) {
                                  return; // 상태 업데이트 차단
                                }
                              }
                              
                              handleFormDataChange(variable.name, value);
                            }}
                            onFocus={() => handleInputFocus(variable.name)}
                            className={styles.fieldInput}
                            placeholder="01"
                            required={variable.required}
                            maxLength={2}
                          />
                        ) : variable.name === 'day' ? (
                          <input
                            type="text"
                            name={variable.name}
                            value={formData[variable.name] || ''}
                            onChange={(e) => {
                              let value = e.target.value.replace(/\D/g, '');
                              
                              // 2자리 초과 방지
                              if (value.length > 2) {
                                value = value.slice(0, 2);
                              }
                              
                              // 실시간 유효성 검사
                              if (value.length > 0) {
                                const day = parseInt(value);
                                
                                // 1자리: 0-3만 허용 (01-31을 위해)
                                if (value.length === 1 && (day < 0 || day > 3)) {
                                  return; // 상태 업데이트 차단
                                }
                                
                                // 2자리: 01-31만 허용
                                if (value.length === 2 && (day < 1 || day > 31)) {
                                  return; // 상태 업데이트 차단
                                }
                              }
                              
                              handleFormDataChange(variable.name, value);
                            }}
                            onFocus={() => handleInputFocus(variable.name)}
                            className={styles.fieldInput}
                            placeholder="01"
                            required={variable.required}
                            maxLength={2}
                          />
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
                        ) : variable.type === 'email' ? (
                          <input
                            type="email"
                            name={variable.name}
                            value={formData[variable.name] || ''}
                            onChange={(e) => handleFormDataChange(variable.name, e.target.value)}
                            onFocus={() => handleInputFocus(variable.name)}
                            className={styles.fieldInput}
                            placeholder={variable.placeholder}
                            required={variable.required}
                          />
                        ) : variable.type === 'phone' ? (
                          <input
                            type="tel"
                            name={variable.name}
                            value={formData[variable.name] || ''}
                            onChange={(e) => handleFormDataChange(variable.name, e.target.value)}
                            onFocus={() => handleInputFocus(variable.name)}
                            className={styles.fieldInput}
                            placeholder={variable.placeholder}
                            required={variable.required}
                          />
                        ) : variable.type === 'number' ? (
                          <input
                            type="number"
                            name={variable.name}
                            value={formData[variable.name] || ''}
                            onChange={(e) => handleFormDataChange(variable.name, e.target.value)}
                            onFocus={() => handleInputFocus(variable.name)}
                            className={styles.fieldInput}
                            placeholder={variable.placeholder}
                            required={variable.required}
                          />
                        ) : (
                          <input
                            type="text"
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
                  
                  {/* 주민등록증 등본/초본 업로드 (파일 템플릿이 아닐 때만) */}
                  {!pdfPreviewUrl && (
                  <div className={styles.fileUploadSection}>
                    <h4 className={styles.sectionTitle}>주민등록증 첨부</h4>
                    <div className={styles.fileUploadGrid}>
                      <div className={styles.fileUploadItem}>
                        <label className={styles.fileUploadLabel}>
                          주민등록증 등본
                        </label>
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              setResidentCertFull(file);
                              setResidentCertFullUrl(null);
                            }
                          }}
                          className={styles.fileInput}
                          disabled={uploading}
                        />
                        {residentCertFull && (
                          <div className={styles.fileInfo}>
                            <span className={styles.fileName}>{residentCertFull.name}</span>
                            {residentCertFullUrl && (
                              <a
                                href={residentCertFullUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={styles.fileLink}
                              >
                                보기
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                      <div className={styles.fileUploadItem}>
                        <label className={styles.fileUploadLabel}>
                          통장사본
                        </label>
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              setResidentCertSummary(file);
                              setResidentCertSummaryUrl(null);
                            }
                          }}
                          className={styles.fileInput}
                          disabled={uploading}
                        />
                        {residentCertSummary && (
                          <div className={styles.fileInfo}>
                            <span className={styles.fileName}>{residentCertSummary.name}</span>
                            {residentCertSummaryUrl && (
                              <a
                                href={residentCertSummaryUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={styles.fileLink}
                              >
                                보기
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    {uploading && (
                      <div className={styles.uploadingMessage}>파일 업로드 중...</div>
                    )}
                  </div>
                  )}

                  {/* 서명 패드 - 서명 변수가 있을 때만 표시 (파일 템플릿이 아닐 때만) */}
                  {!pdfPreviewUrl && hasSignatureVariables && (
                    <div className={styles.signatureSection}>
                      <h4 className={styles.signatureTitle}>서명</h4>
                      <SignaturePad 
                        onSignatureChange={handleSignatureChange}
                        width={400}
                        height={300}
                        className={styles.signaturePad}
                      />
                    </div>
                  )}
                </div>
                )}

                {/* 오른쪽: 실시간 미리보기 (파일 업로드 템플릿일 때는 전체 너비) */}
                <div className={styles.previewSection}>
                  <h3 className={styles.previewTitle}>실시간 미리보기</h3>
                  {pdfPreviewUrl ? (
                    <div className={styles.previewContent} style={{ padding: 0, height: '600px', overflow: 'auto', position: 'relative', background: '#e5e7eb' }}>
                      <div
                        ref={pdfContainerRef}
                        className={editorStyles.documentContainer}
                        style={{ transform: "scale(1)", transformOrigin: "top center" }}
                      >
                        <div className={editorStyles.pdfPages} style={{ position: "relative" }}>
                          <DynamicPDFViewer
                            file={pdfPreviewUrl}
                            onLoadSuccess={({ numPages }: { numPages: number }) => {
                              setNumPages(numPages);
                            }}
                            numPages={numPages}
                            zoom={zoom}
                          />
                          {/* 어노테이션은 useEffect로 각 PDF 페이지에 배치 */}
                        </div>
                      </div>
                    </div>
                  ) : renderedContent ? (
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

            <div className={styles.formFooter}>
              <button
                className={styles.backBtn}
                onClick={() => {
                  setSelectedTemplate(null);
                  setParsedTemplate(null);
                  setFormData({});
                  setRenderedContent("");
                }}
              >
                다른 템플릿 선택
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
