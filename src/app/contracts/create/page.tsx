"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { parseTemplate, renderTemplate, type ParsedTemplate } from "@/lib/templateParser";
import { FileText, Download, Save, Upload, X, Users } from "lucide-react";
import SignaturePad from "@/components/SignaturePad";
import { supabase } from "@/lib/supabase";
import nextDynamic from "next/dynamic";
import styles from "./page.module.css";
import documentEditorStyles from "../document-editor/page.module.css";
import UserSelector from "@/components/UserSelector";
import { isAdmin } from "@/lib/contractPermissions";

// PDFViewer를 동적으로 로드 (SSR 완전 비활성화)
const DynamicPDFViewer = nextDynamic(() => import("@/components/PDFViewer"), {
  ssr: false,
  loading: () => <p>PDF 뷰어를 불러오는 중...</p>,
});

interface Annotation {
  id: string;
  type: "signature" | "text" | "checkbox" | "select" | null;
  x: number;
  y: number;
  width?: number;
  height?: number;
  page?: number;
  content?: string;
  data?: string;
}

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
  const [assignmentMode, setAssignmentMode] = useState(false); // 할당 모드
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]); // 할당할 사용자 목록
  const [parsedTemplate, setParsedTemplate] = useState<ParsedTemplate | null>(null);
  const [formData, setFormData] = useState<{ [key: string]: string }>({});
  const [renderedContent, setRenderedContent] = useState<string>("");
  const [signatureData, setSignatureData] = useState<string>("");
  const [hasSignatureVariables, setHasSignatureVariables] = useState<boolean>(false);
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [selectedSignatureAnnotationId, setSelectedSignatureAnnotationId] = useState<string | null>(null);
  const selectedSignatureAnnotationIdRef = useRef<string | null>(null);
  const signatureCompleteRef = useRef<string | null>(null);
  const signatureTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const hasSignatureInPadRef = useRef<boolean>(false);
  const domUpdateTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const signatureAnnotationDivRef = useRef<HTMLElement | null>(null);
  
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
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfFileUrl, setPdfFileUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [zoom, setZoom] = useState(1.5);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const pdfContainerRef = useRef<HTMLDivElement>(null);
  const formDataRef = useRef<{ [key: string]: string }>({});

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

  // 어노테이션 ID 목록을 추적하여 변경 감지
  const annotationsIdsRef = useRef<string>('');
  const isSettingUpRef = useRef<boolean>(false);

  // PDF 페이지가 렌더링된 후 어노테이션 입력 필드 추가 (한 번만 생성)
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
    
    // 어노테이션이 변경되지 않았고 레이어가 이미 있으면 스킵 (절대 재생성하지 않음)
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
        // PDF가 아직 로드되지 않았으면 재시도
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
            // 입력 중이면 절대 제거하지 않음
            logger.log('입력 필드가 포커스되어 있어 레이어를 유지합니다.');
            return;
          }
          // 포커스가 없을 때만 제거
          existingLayer.remove();
        }

        // 해당 페이지의 어노테이션만 필터링 (텍스트와 서명 필드)
        const pageAnnotations = annotations.filter(
          (ann) => (ann.page || 0) === pageIndex && (ann.type === 'text' || ann.type === 'signature')
        );

        if (pageAnnotations.length === 0) return;

        // 새 어노테이션 레이어 생성 (canvas 위치에 맞춤)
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

        // canvas의 실제 크기와 렌더링된 크기 비교
        const scaleX = canvasRect.width / canvas.width;
        const scaleY = canvasRect.height / canvas.height;

        pageAnnotations.forEach((annotation) => {
          // 저장된 좌표가 canvas의 실제 크기 기준이면 렌더링된 크기로 변환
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
            // 서명 데이터가 있으면 이미지 표시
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
              
              // 클릭 시 서명 패드 열기 (수정 가능)
              annotationDiv.addEventListener('click', (e) => {
                e.stopPropagation();
                // annotationDiv를 ref에 저장 (실시간 업데이트를 위해)
                signatureAnnotationDivRef.current = annotationDiv;
                setSelectedSignatureAnnotationId(annotation.id);
                // 기존 서명 데이터를 ref에 저장 (서명 패드에 로드하기 위해)
                if (annotation.data) {
                  signatureCompleteRef.current = annotation.data;
                  hasSignatureInPadRef.current = true;
                } else {
                  signatureCompleteRef.current = null;
                  hasSignatureInPadRef.current = false;
                }
                setShowSignaturePad(true);
              });
            } else {
              // 서명이 없으면 빈 필드 표시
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
              
              // 클릭 시 서명 패드 열기
              placeholder.addEventListener('click', (e) => {
                e.stopPropagation();
                // annotationDiv를 ref에 저장 (실시간 업데이트를 위해)
                signatureAnnotationDivRef.current = annotationDiv;
                setSelectedSignatureAnnotationId(annotation.id);
                // 기존 서명 데이터 초기화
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
          input.value = formDataRef.current[annotation.id] || '';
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

          // 입력 이벤트 핸들러 - ref만 업데이트하고 상태는 절대 업데이트하지 않음
          input.addEventListener('input', (e) => {
            const target = e.target as HTMLInputElement;
            // ref만 즉시 업데이트 (입력 중 값 유지, 상태는 업데이트하지 않음)
            formDataRef.current[annotation.id] = target.value;
            // 상태는 절대 업데이트하지 않아서 useEffect가 트리거되지 않도록 함
          });
          
          input.addEventListener('blur', () => {
            const target = input;
            // ref만 업데이트 (상태는 절대 업데이트하지 않음)
            formDataRef.current[annotation.id] = target.value;
            // 상태 업데이트를 완전히 제거하여 재생성 방지
            // 저장 시에 formDataRef에서 값을 가져와서 사용
          });

          annotationDiv.appendChild(input);
          }

          annotationLayer.appendChild(annotationDiv);
        });

        pageDiv.style.position = 'relative';
        pageDiv.appendChild(annotationLayer);
      });
      
      // 설정 완료
      isSettingUpRef.current = false;
    };

    // PDF가 로드될 때까지 대기
    const timeoutId = setTimeout(() => {
      setupAnnotations();
      isSettingUpRef.current = false;
    }, 500);
    
    return () => {
      clearTimeout(timeoutId);
      isSettingUpRef.current = false;
    };
  }, [pdfFileUrl, numPages, showSignaturePad]); // showSignaturePad 추가

  // annotations가 변경될 때만 ID 목록 업데이트 (입력 필드는 절대 재생성하지 않음)
  useEffect(() => {
    if (annotations.length === 0) {
      annotationsIdsRef.current = '';
      return;
    }
    
    // 서명 패드 모달이 열려 있으면 재생성하지 않음
    if (showSignaturePad) {
      return;
    }
    
    const currentIds = annotations.map(a => a.id).sort().join(',');
    
    // ID가 변경되지 않았으면 아무것도 하지 않음
    if (annotationsIdsRef.current === currentIds) {
      return;
    }
    
    // ID가 변경되었지만, 입력 필드가 포커스되어 있으면 재생성하지 않음
    const hasFocusedInput = document.activeElement?.tagName === 'INPUT' && 
                            document.activeElement?.closest(`.${documentEditorStyles.annotationLayer}`);
    
    if (hasFocusedInput) {
      // 입력 중이면 ID만 업데이트하고 재생성하지 않음
      annotationsIdsRef.current = currentIds;
      logger.log('입력 필드가 포커스되어 있어 재생성을 건너뜁니다.');
      return;
    }
    
    // 기존 레이어가 없을 때만 재생성
    if (pdfFileUrl && pdfContainerRef.current) {
      const hasExistingLayer = pdfContainerRef.current.querySelector(`.${documentEditorStyles.annotationLayer}`);
      if (!hasExistingLayer) {
        // 레이어가 없으면 ID를 초기화하여 재생성 트리거
        annotationsIdsRef.current = '';
        // 하지만 useEffect는 annotations 의존성이 없으므로 수동으로 트리거하지 않음
        // 대신 ID만 업데이트
        annotationsIdsRef.current = currentIds;
      } else {
        // 레이어가 있으면 ID만 업데이트 (재생성하지 않음)
        annotationsIdsRef.current = currentIds;
      }
    } else {
      annotationsIdsRef.current = currentIds;
    }
  }, [annotations, pdfFileUrl, showSignaturePad]);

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
    let parsedContentFromCheck: any = null;
    
    if (template.content && typeof template.content === 'string') {
      try {
        const trimmedContent = template.content.trim();
        // JSON 문자열인지 확인
        if (trimmedContent.startsWith('{') || trimmedContent.startsWith('[')) {
          parsedContentFromCheck = JSON.parse(template.content);
          if (parsedContentFromCheck && parsedContentFromCheck.type === 'uploaded_template') {
            isUploadedTemplateFromContent = true;
            // template 객체에 pdf_data와 form_data 설정
            if (parsedContentFromCheck.pdf_data) {
              (template as any).pdf_data = parsedContentFromCheck.pdf_data;
            }
            if (parsedContentFromCheck.annotations) {
              template.form_data = { 
                ...(template.form_data || {}),
                annotations: parsedContentFromCheck.annotations 
              };
            }
            if (parsedContentFromCheck.fileName) {
              template.form_data = { 
                ...(template.form_data || {}), 
                fileName: parsedContentFromCheck.fileName,
                fileType: parsedContentFromCheck.fileType 
              };
            }
          }
        }
      } catch (e) {
        // JSON이 아니면 무시
        logger.log('템플릿 content JSON 파싱 실패 (일반 템플릿일 수 있음):', e);
      }
    }
    
    // 파일 업로드로 만든 템플릿인 경우 처리
    const isUploadedTemplate = (template as any).isUploadedTemplate || isUploadedTemplateFromContent;
    
    // PDF 데이터가 있는지 확인 (isUploadedTemplate이 아니어도 PDF 데이터가 있으면 처리)
    const hasPdfData = (template as any).pdf_data || parsedContentFromCheck?.pdf_data;
    
    if (isUploadedTemplate || hasPdfData) {
      // isUploadedTemplate 플래그 설정
      (template as any).isUploadedTemplate = true;
      setPdfPreviewUrl("uploaded"); // PDF 미리보기 URL 대신 플래그만 설정
      setParsedTemplate(null);
      setRenderedContent(""); // 명시적으로 빈 문자열로 설정
      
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
      
      // content에서 annotations 파싱 (템플릿 저장 시 content에 JSON으로 저장됨)
      // 이미 위에서 파싱했으면 재사용
      let parsedContent: any = parsedContentFromCheck;
      
      // 아직 파싱하지 않았으면 다시 시도
      if (!parsedContent && template.content && typeof template.content === 'string') {
        try {
          const trimmedContent = template.content.trim();
          if (trimmedContent.startsWith('{') || trimmedContent.startsWith('[')) {
            parsedContent = JSON.parse(template.content);
            logger.log('템플릿 content JSON 파싱 성공:', { 
              hasPdfData: !!parsedContent?.pdf_data,
              pdfDataLength: parsedContent?.pdf_data?.length || 0 
            });
          }
        } catch (e) {
          logger.log('템플릿 content가 JSON이 아닙니다:', e);
        }
      }
      
      // PDF 데이터 추출 (여러 소스에서 시도)
      let pdfBase64: string | null = null;
      let pdfSource = '';
      
      // 1. parsedContent에서 pdf_data 추출 (document-editor에서 contract_templates에 저장한 경우)
      if (parsedContent?.pdf_data) {
        if (typeof parsedContent.pdf_data === 'string' && parsedContent.pdf_data.length > 0) {
          pdfBase64 = parsedContent.pdf_data;
          pdfSource = 'parsedContent.pdf_data';
          logger.log('PDF 데이터를 parsedContent에서 찾음, 길이:', parsedContent.pdf_data.length);
        } else {
          logger.warn('parsedContent.pdf_data가 존재하지만 비어있거나 유효하지 않습니다:', {
            type: typeof parsedContent.pdf_data,
            length: typeof parsedContent.pdf_data === 'string' ? parsedContent.pdf_data.length : 'N/A'
          });
        }
      }
      // 2. template 객체에서 직접 추출 (API에서 contracts 테이블에서 직접 반환한 경우)
      else if ((template as any).pdf_data && typeof (template as any).pdf_data === 'string' && (template as any).pdf_data.length > 0) {
        pdfBase64 = (template as any).pdf_data;
        pdfSource = 'template.pdf_data';
        logger.log('PDF 데이터를 template에서 직접 찾음, 길이:', (template as any).pdf_data.length);
      }
      // 3. form_data에서 추출 (혹시 모를 경우)
      else if (formDataParsed?.pdf_data && typeof formDataParsed.pdf_data === 'string' && formDataParsed.pdf_data.length > 0) {
        pdfBase64 = formDataParsed.pdf_data;
        pdfSource = 'formDataParsed.pdf_data';
        logger.log('PDF 데이터를 formDataParsed에서 찾음, 길이:', formDataParsed.pdf_data.length);
      }
      
      // 디버깅: 템플릿 데이터 구조 확인
      logger.log('템플릿 데이터 구조:', {
        templateId: template.id,
        templateName: template.name,
        isUploadedTemplate: isUploadedTemplate,
        isUploadedTemplateFromContent: isUploadedTemplateFromContent,
        hasContent: !!template.content,
        contentLength: template.content?.length || 0,
        contentPreview: template.content?.substring(0, 100),
        hasPdfData: !!(template as any).pdf_data,
        pdfDataLength: (template as any).pdf_data?.length || 0,
        hasFormData: !!template.form_data,
        hasParsedContent: !!parsedContent,
        parsedContentType: parsedContent?.type,
        parsedContentKeys: parsedContent ? Object.keys(parsedContent) : [],
        pdfSource,
        pdfBase64Length: pdfBase64 ? pdfBase64.length : 0
      });
      
      // PDF 데이터를 blob URL로 변환
      if (pdfBase64 && pdfBase64.length > 0) {
        try {
          const binaryString = atob(pdfBase64);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          const blob = new Blob([bytes], { type: 'application/pdf' });
          const url = URL.createObjectURL(blob);
          setPdfFileUrl(url);
          logger.log('PDF 데이터 변환 성공, URL 생성:', url, '소스:', pdfSource);
        } catch (error) {
          logger.error('PDF 데이터 변환 오류:', error);
          alert('PDF 데이터를 불러오는 중 오류가 발생했습니다.');
          return;
        }
      } else {
        // PDF 데이터가 없는 경우 상세한 디버깅 정보
        const debugInfo = {
          templateId: template.id,
          templateName: template.name,
          isUploadedTemplate: isUploadedTemplate,
          isUploadedTemplateFromContent: isUploadedTemplateFromContent,
          hasContent: !!template.content,
          contentLength: template.content?.length || 0,
          contentIsJson: template.content?.trim().startsWith('{') || template.content?.trim().startsWith('['),
          hasPdfDataInTemplate: !!(template as any).pdf_data,
          pdfDataLengthInTemplate: (template as any).pdf_data?.length || 0,
          hasParsedContent: !!parsedContent,
          parsedContentType: parsedContent?.type,
          parsedContentHasPdfData: !!parsedContent?.pdf_data,
          parsedContentPdfDataLength: parsedContent?.pdf_data?.length || 0,
          hasFormData: !!template.form_data,
          formDataHasPdfData: !!formDataParsed?.pdf_data
        };
        
        logger.error('PDF 데이터가 없거나 비어있습니다.', debugInfo);
        console.error('템플릿 디버깅 정보:', debugInfo);
        
        // 사용자에게 더 자세한 메시지 표시
        const errorMsg = `이 템플릿에는 PDF 데이터가 저장되어 있지 않습니다.\n\n템플릿: "${template.name}"\n\n이 템플릿은 PDF 파일 기반 템플릿이지만, PDF 데이터가 저장되지 않았습니다.\n\n해결 방법:\n1. 어드민 > 템플릿 관리 페이지로 이동하세요.\n2. 문서 편집기에서 원본 PDF 파일을 다시 업로드하세요.\n3. 어노테이션을 다시 그린 후 템플릿으로 저장하세요.\n\n또는 다른 템플릿을 선택해주세요.`;
        
        alert(errorMsg);
        
        // 템플릿 선택 취소
        setSelectedTemplate(null);
        setPdfPreviewUrl(null);
        setPdfFileUrl(null);
        setAnnotations([]);
        return;
      }
      
      // annotations 추출 및 설정
      let annotationsList: Annotation[] = [];
      if (parsedContent?.annotations && Array.isArray(parsedContent.annotations)) {
        annotationsList = parsedContent.annotations.map((ann: any) => ({
          id: ann.id || String(Date.now() + Math.random()),
          type: ann.type || 'text',
          x: ann.x || 0,
          y: ann.y || 0,
          width: ann.width || 200,
          height: ann.height || 30,
          page: ann.page || 0,
          content: ann.content || '',
          data: ann.data || undefined,
        }));
      } else if (formDataParsed?.annotations && Array.isArray(formDataParsed.annotations)) {
        annotationsList = formDataParsed.annotations.map((ann: any) => ({
          id: ann.id || String(Date.now() + Math.random()),
          type: ann.type || 'text',
          x: ann.x || 0,
          y: ann.y || 0,
          width: ann.width || 200,
          height: ann.height || 30,
          page: ann.page || 0,
          content: ann.content || '',
          data: ann.data || undefined,
        }));
      }
      
      setAnnotations(annotationsList);
      
      // annotations에서 text 타입만 formData 초기화
      annotationsList
        .filter((ann) => ann.type === 'text')
        .forEach((annotation) => {
          initialData[annotation.id] = annotation.content || '';
        });
      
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

  // formData 변경 시 ref도 업데이트
  useEffect(() => {
    formDataRef.current = formData;
  }, [formData]);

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
  const handleSignatureChange = useCallback((signature: string) => {
    // 서명 필드용: 그리는 중에는 ref에 저장하고 DOM 직접 업데이트
    const currentAnnotationId = selectedSignatureAnnotationIdRef.current;
    if (currentAnnotationId) {
      // ref에 저장
      signatureCompleteRef.current = signature;
      hasSignatureInPadRef.current = Boolean(signature && signature.length > 0);
      
      // 즉시 DOM 업데이트 (ref에 저장된 요소 사용, 없으면 찾기)
      let annotationDiv = signatureAnnotationDivRef.current;
      
      // ref에 없으면 다시 찾기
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
          // 기존 이미지가 있으면 src만 업데이트 (더 빠름)
          const existingImg = annotationDiv.querySelector('img') as HTMLImageElement;
          if (existingImg) {
            // src가 다를 때만 업데이트 (불필요한 리렌더링 방지)
            if (existingImg.src !== signature) {
              existingImg.src = signature;
            }
          } else {
            // 이미지가 없으면 새로 추가
            // 기존 모든 자식 요소 제거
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
          // 서명이 비어있으면 placeholder 표시
          const existingImg = annotationDiv.querySelector('img');
          if (existingImg) {
            // 이미지가 있으면 제거하고 placeholder 추가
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
    
    // 일반 서명 변수인 경우 (템플릿 기반)
    setSignatureData(signature);
    updateRenderedContent(formData, parsedTemplate);
  }, [formData, parsedTemplate]);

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

    // formDataRef에서 최신 값을 가져와서 검증
    const latestFormData = { ...formData, ...formDataRef.current };
    
    // 필수 필드 검증 (일반 템플릿인 경우만)
    if (parsedTemplate) {
      const requiredFields = parsedTemplate.variables.filter(v => v.required);
      const missingFields = requiredFields.filter(v => !latestFormData[v.name]?.trim());
      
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
      
      // formDataRef에서 최신 값을 가져와서 formData와 병합
      const latestFormData = { ...formData, ...formDataRef.current };
      
      // 파일 업로드 템플릿인 경우 form_data에 annotations 정보 포함
      let formDataToSave: any = { ...latestFormData, ...signatureMapping };
      const isUploadedTemplate = (selectedTemplate as any).isUploadedTemplate;
      if (isUploadedTemplate && selectedTemplate.form_data?.annotations) {
        // annotations state를 사용하여 최신 서명 데이터 포함
        // annotations state가 있으면 사용하고, 없으면 selectedTemplate의 annotations 사용
        const baseAnnotations = annotations.length > 0 ? annotations : selectedTemplate.form_data.annotations;
        
        // annotations를 업데이트하여 입력된 값 반영 (formDataRef에서 가져옴)
        const updatedAnnotations = baseAnnotations.map((ann: any) => {
          if (ann.type === 'text' && latestFormData[ann.id]) {
            return { ...ann, content: latestFormData[ann.id] };
          }
          // 서명 필드의 경우 annotations state의 data 사용
          if (ann.type === 'signature') {
            // annotations state에서 해당 서명 찾기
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
      
      // 파일 업로드 템플릿인 경우 PDF를 Storage에 업로드하고 URL만 저장
      if (isUploadedTemplate && (selectedTemplate as any).pdf_data) {
        try {
          // Base64를 Blob으로 변환
          const base64Data = (selectedTemplate as any).pdf_data;
          const byteCharacters = atob(base64Data);
          const byteNumbers = new Array(byteCharacters.length);
          for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
          }
          const byteArray = new Uint8Array(byteNumbers);
          const blob = new Blob([byteArray], { type: 'application/pdf' });

          // 파일명 생성
          const timestamp = Date.now();
          // 파일명 sanitize (공백/한글 등 제거 -> Storage key 오류 방지)
          const safeTemplateName = (selectedTemplate.name || 'contract')
            .toString()
            .normalize('NFKD')
            .replace(/[^\w.-]+/g, '_')
            .replace(/_+/g, '_')
            .replace(/^_+|_+$/g, '') || 'contract';
          const fileName = `contracts/${timestamp}_${safeTemplateName}.pdf`;

          // Supabase Storage에 업로드
          const { data: uploadData, error: uploadError } = await supabase.storage
            .from('post-attachments')
            .upload(fileName, blob, {
              contentType: 'application/pdf',
              upsert: false,
            });

          if (uploadError) {
            logger.error('PDF 업로드 오류:', uploadError);
            throw new Error(`PDF 업로드 실패: ${uploadError.message}`);
          }

          // 공개 URL 가져오기
          const { data: urlData } = supabase.storage
            .from('post-attachments')
            .getPublicUrl(fileName);

          // URL만 저장 (base64 데이터는 저장하지 않음)
          contractData.pdf_url = urlData.publicUrl;
          logger.log('PDF 업로드 완료:', urlData.publicUrl);
        } catch (error) {
          logger.error('PDF 업로드 중 오류:', error);
          alert(`PDF 업로드 중 오류가 발생했습니다: ${error instanceof Error ? error.message : '알 수 없는 오류'}`);
          return;
        }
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
                  {pdfPreviewUrl && pdfFileUrl ? (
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
                      {/* PDF 뷰어 */}
                      <DynamicPDFViewer
                        file={pdfFileUrl}
                        onLoadSuccess={(info) => setNumPages(info.numPages)}
                        numPages={numPages}
                        zoom={zoom}
                      />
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
                      key={selectedSignatureAnnotationId || 'new'} // key를 추가하여 서명 필드 변경 시 재생성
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
                          // timeout 취소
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
                            
                            // timeout 취소
                            if (signatureTimeoutRef.current) {
                              clearTimeout(signatureTimeoutRef.current);
                            }
                            
                            // DOM을 먼저 업데이트해서 서명이 바로 보이도록 함
                            const annotationDiv = signatureAnnotationDivRef.current;
                            if (annotationDiv && signature && signature.length > 0) {
                              // 기존 모든 자식 요소 제거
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
                            
                            // 어노테이션 상태 업데이트 (DOM 업데이트 후)
                            setAnnotations((prev) =>
                              prev.map((ann) =>
                                ann.id === annotationId
                                  ? { ...ann, data: signature }
                                  : ann
                              )
                            );
                            
                            // ref 초기화
                            signatureCompleteRef.current = null;
                            hasSignatureInPadRef.current = false;
                            
                            // 모달 닫기 (상태 업데이트 후, 약간의 지연을 두어 상태 업데이트가 완료되도록)
                            requestAnimationFrame(() => {
                              setShowSignaturePad(false);
                              setSelectedSignatureAnnotationId(null);
                              // annotationDiv ref는 유지 (setupAnnotations가 재생성할 때까지)
                              // setupAnnotations가 재생성하면 자동으로 새로운 요소가 생성됨
                            });
                          } else {
                            // 서명이 없으면 그냥 닫기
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

            <div className={styles.formFooter}>
              <button
                className={styles.backBtn}
                onClick={() => {
                  setSelectedTemplate(null);
                  setParsedTemplate(null);
                  setFormData({});
                  setRenderedContent("");
                  setPdfPreviewUrl(null);
                  setPdfFileUrl(null);
                  setAnnotations([]);
                  if (pdfFileUrl) {
                    URL.revokeObjectURL(pdfFileUrl);
                  }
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
