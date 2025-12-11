"use client";

import { useState, useEffect, use, useRef } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { Download, Edit, Trash2, ArrowLeft } from "lucide-react";
import { parseTemplate, type ParsedTemplate } from "@/lib/templateParser";
import styles from "./page.module.css";
import editorStyles from "../document-editor/page.module.css";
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
  const annotationsSetupRef = useRef<boolean>(false); // 어노테이션 설정 여부 추적
  
  const resolvedParams = use(params);


  useEffect(() => {
    if (resolvedParams.id) {
      loadContract();
    }
  }, [resolvedParams.id]);

  const loadContract = async () => {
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
        
        // PDF URL 또는 데이터 찾기 (여러 위치에서 확인)
        // 먼저 pdf_url 확인 (Storage에 업로드된 경우)
        let pdfUrl: string | null = contractData.pdf_url || contractData.form_data?.pdf_url || null;
        let pdfData = contractData.pdf_data || contractData.form_data?.pdf_data;
        
        // template.content가 JSON 문자열인 경우 파싱
        if (!pdfData && contractData.template_content && typeof contractData.template_content === 'string') {
          try {
            const parsedContent = JSON.parse(contractData.template_content);
            if (parsedContent && parsedContent.type === 'uploaded_template' && parsedContent.pdf_data) {
              pdfData = parsedContent.pdf_data;
              // form_data에도 annotations 설정
              if (parsedContent.annotations) {
                contractData.form_data = {
                  ...(contractData.form_data || {}),
                  annotations: parsedContent.annotations,
                  fileName: parsedContent.fileName,
                  fileType: parsedContent.fileType
                };
              }
            }
          } catch (e) {
            // JSON이 아니면 무시
          }
        }
        
        // rendered_content가 JSON 문자열인 경우도 확인
        if (!pdfData && contractData.rendered_content && typeof contractData.rendered_content === 'string') {
          // JSON 문자열인지 확인 (첫 문자가 '{'인지 확인)
          const trimmedContent = contractData.rendered_content.trim();
          if (trimmedContent.startsWith('{') || trimmedContent.startsWith('[')) {
            try {
              const parsedContent = JSON.parse(contractData.rendered_content);
              console.log('rendered_content 파싱 성공:', {
                type: parsedContent?.type,
                hasPdfData: !!parsedContent?.pdf_data,
                hasAnnotations: !!parsedContent?.annotations
              });
              
              if (parsedContent && parsedContent.type === 'uploaded_template' && parsedContent.pdf_data) {
                pdfData = parsedContent.pdf_data;
                console.log('rendered_content에서 pdf_data 추출 성공');
                // form_data에도 annotations 설정
                if (parsedContent.annotations) {
                  contractData.form_data = {
                    ...(contractData.form_data || {}),
                    annotations: parsedContent.annotations,
                    fileName: parsedContent.fileName,
                    fileType: parsedContent.fileType
                  };
                }
              } else if (parsedContent && parsedContent.pdf_data) {
                // type이 없어도 pdf_data가 있으면 사용
                pdfData = parsedContent.pdf_data;
                console.log('rendered_content에서 pdf_data 추출 성공 (type 없음)');
              }
            } catch (e) {
              console.error('rendered_content JSON 파싱 오류:', e);
            }
          }
        }
        
        // form_data 자체가 JSON 문자열인 경우도 확인
        if (!pdfData && contractData.form_data && typeof contractData.form_data === 'string') {
          try {
            const parsedFormData = JSON.parse(contractData.form_data);
            if (parsedFormData.pdf_data) {
              pdfData = parsedFormData.pdf_data;
            }
            // parsedFormData를 form_data로 설정
            contractData.form_data = parsedFormData;
          } catch (e) {
            // JSON이 아니면 무시
          }
        }
        
        // form_data가 객체인 경우 내부에서 pdf_data 확인
        if (!pdfData && contractData.form_data && typeof contractData.form_data === 'object') {
          // form_data 내부의 pdf_data 확인
          if (contractData.form_data.pdf_data) {
            pdfData = contractData.form_data.pdf_data;
          }
          // form_data 내부의 type이 'uploaded_template'인 경우도 확인
          if (contractData.form_data.type === 'uploaded_template' && contractData.form_data.pdf_data) {
            pdfData = contractData.form_data.pdf_data;
          }
        }
        
        // contractData 업데이트
        setContract(contractData);
        // 계약서 로드 시 어노테이션 재설정 허용
        annotationsSetupRef.current = false;
        
        // PDF URL이 있으면 직접 사용 (Storage에 업로드된 경우)
        if (pdfUrl) {
          setPdfPreviewUrl(pdfUrl);
          console.log('PDF URL 사용:', pdfUrl);
        } else if (pdfData) {
          // PDF URL이 없고 base64 데이터가 있으면 Blob으로 변환
          try {
            const pdfBlob = new Blob([Uint8Array.from(atob(pdfData), c => c.charCodeAt(0))], { type: 'application/pdf' });
            const blobUrl = URL.createObjectURL(pdfBlob);
            setPdfPreviewUrl(blobUrl);
            console.log('PDF URL 생성 완료 (base64에서 변환):', blobUrl);
          } catch (e) {
            console.error('PDF 데이터 변환 오류:', e);
          }
        } else {
          console.log('PDF 데이터 없음:', { 
            hasPdfUrl: !!pdfUrl,
            hasPdfData: !!contractData.pdf_data, 
            hasFormDataPdfData: !!contractData.form_data?.pdf_data,
            hasFormDataPdfUrl: !!contractData.form_data?.pdf_url,
            hasTemplateContent: !!contractData.template_content,
            hasRenderedContent: !!contractData.rendered_content,
            formDataKeys: contractData.form_data ? Object.keys(contractData.form_data) : [],
            formDataType: typeof contractData.form_data,
            formDataSample: contractData.form_data ? JSON.stringify(contractData.form_data).substring(0, 200) : null,
            renderedContentSample: contractData.rendered_content && typeof contractData.rendered_content === 'string' 
              ? contractData.rendered_content.substring(0, 200) 
              : null
          });
        }
        
        // PDF URL 또는 데이터가 있으면 템플릿 렌더링 건너뛰기 (파일 업로드로 만든 계약서)
        let hasPdfData = !!pdfData || !!pdfUrl;
        
        // pdf_url과 pdf_data가 없고 form_data에 fileName과 fileType이 있으면 템플릿에서 가져오기 시도
        if (!pdfUrl && !pdfData && contractData.form_data && typeof contractData.form_data === 'object') {
          const hasFileName = contractData.form_data.fileName;
          const hasFileType = contractData.form_data.fileType;
          const hasAnnotations = contractData.form_data.annotations && Array.isArray(contractData.form_data.annotations);
          
          // 파일 업로드 템플릿의 특징: fileName, fileType, annotations가 있음
          if (hasFileName && hasFileType && hasAnnotations && contractData.template_id) {
            console.log('템플릿에서 PDF 정보 가져오기 시도:', contractData.template_id);
            try {
              const templateResponse = await fetch(`/api/contract-templates/${contractData.template_id}`);
              if (templateResponse.ok) {
                const templateData = await templateResponse.json();
                const template = templateData.template;
                
                // template.content가 JSON 문자열인 경우 파싱
                if (template?.content && typeof template.content === 'string') {
                  const trimmedContent = template.content.trim();
                  if (trimmedContent.startsWith('{')) {
                    try {
                      const parsedTemplateContent = JSON.parse(template.content);
                      // pdf_url 우선 확인
                      if (parsedTemplateContent.pdf_url) {
                        pdfUrl = parsedTemplateContent.pdf_url;
                        console.log('템플릿에서 pdf_url 추출 성공');
                        hasPdfData = true;
                        setPdfPreviewUrl(pdfUrl);
                      } else if (parsedTemplateContent.pdf_data) {
                        pdfData = parsedTemplateContent.pdf_data;
                        console.log('템플릿에서 pdf_data 추출 성공');
                        hasPdfData = true;
                      }
                    } catch (e) {
                      console.error('템플릿 content JSON 파싱 오류:', e);
                    }
                  }
                }
                
                // template에 pdf_url이 직접 있는 경우 (우선)
                if (!pdfUrl && !pdfData && (template as any).pdf_url) {
                  pdfUrl = (template as any).pdf_url;
                  console.log('템플릿에서 pdf_url 직접 추출 성공');
                  hasPdfData = true;
                  setPdfPreviewUrl(pdfUrl);
                } else if (!pdfUrl && !pdfData && (template as any).pdf_data) {
                  // pdf_data가 직접 있는 경우
                  pdfData = (template as any).pdf_data;
                  console.log('템플릿에서 pdf_data 직접 추출 성공');
                  hasPdfData = true;
                }
              }
            } catch (error) {
              console.error('템플릿 조회 오류:', error);
            }
          }
        }
        
        // PDF URL 다시 생성 (템플릿에서 base64 데이터를 가져온 경우만)
        if (pdfData && !pdfUrl && !pdfPreviewUrl) {
          try {
            const pdfBlob = new Blob([Uint8Array.from(atob(pdfData), c => c.charCodeAt(0))], { type: 'application/pdf' });
            const blobUrl = URL.createObjectURL(pdfBlob);
            setPdfPreviewUrl(blobUrl);
            console.log('템플릿에서 가져온 PDF URL 생성 완료 (base64에서 변환):', blobUrl);
          } catch (e) {
            console.error('PDF 데이터 변환 오류:', e);
          }
        }
        
        // rendered_content가 JSON 문자열인 경우, 이미 파싱했으므로 HTML 렌더링 건너뛰기
        const isRenderedContentJson = contractData.rendered_content && 
          typeof contractData.rendered_content === 'string' && 
          contractData.rendered_content.trim().startsWith('{');
        
        // rendered_content를 form_data로 다시 렌더링 (변수가 남아있을 수 있으므로)
        // PDF 데이터가 있으면 템플릿 렌더링은 건너뛰고 PDF만 표시
        // rendered_content가 JSON 문자열이면 HTML 렌더링 건너뛰기
        if (contractData.form_data && !hasPdfData && !isRenderedContentJson) {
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
        } else if (hasPdfData || isRenderedContentJson) {
          // PDF 데이터가 있거나 rendered_content가 JSON 문자열이면 rendered_content는 빈 문자열로 설정 (PDF만 표시)
          setFinalRenderedContent('');
        } else {
          setFinalRenderedContent(contractData.rendered_content || '');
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
  };

  // 어노테이션을 각 PDF 페이지에 배치
  useEffect(() => {
    if (!pdfPreviewUrl || !contract || !pdfContainerRef.current) return;
    
    const annotations = contract.form_data?.annotations;
    if (!annotations || !Array.isArray(annotations)) return;
    
    // 이미 어노테이션이 설정되어 있으면 재설정하지 않음 (무한 루프 방지)
    if (annotationsSetupRef.current) {
      return;
    }
    
    const setupAnnotations = () => {
      // PDFViewer가 반환하는 pdfPages div를 찾기 (직접 자식 또는 내부)
      const pdfPages = pdfContainerRef.current?.querySelector(`.${editorStyles.pdfPages}`);
      if (!pdfPages) {
        setTimeout(setupAnnotations, 200);
        return;
      }
      
      const pageElements = pdfPages.querySelectorAll(`.${editorStyles.pdfPage}`);
      if (pageElements.length === 0) {
        setTimeout(setupAnnotations, 100);
        return;
      }
      
      // 이미 어노테이션이 설정되어 있으면 재설정하지 않음 (무한 루프 방지)
      const existingAnnotations = pdfPages.querySelectorAll('[data-annotation-id]');
      if (existingAnnotations.length > 0) {
        annotationsSetupRef.current = true;
        return;
      }
      
      // 기존 어노테이션 레이어 모두 제거 (중복 방지)
      pageElements.forEach((pageEl) => {
        const existingLayer = (pageEl as HTMLElement).querySelector(`.${editorStyles.annotationLayer}`);
        if (existingLayer) {
          existingLayer.remove();
        }
      });
      
      // 중복된 PDF 페이지 제거 (같은 페이지가 여러 개 있는 경우)
      const pageMap = new Map<number, HTMLElement>();
      pageElements.forEach((pageEl) => {
        const pageIndex = parseInt((pageEl as HTMLElement).getAttribute('data-page-index') || '0');
        if (pageMap.has(pageIndex)) {
          // 중복된 페이지 제거
          (pageEl as HTMLElement).remove();
        } else {
          pageMap.set(pageIndex, pageEl as HTMLElement);
        }
      });
      
      pageElements.forEach((pageEl, pageIndex) => {
        const pageDiv = pageEl as HTMLElement;
        const canvas = pageDiv.querySelector('canvas');
        if (!canvas) return;
        
        const canvasRect = canvas.getBoundingClientRect();
        const pageRect = pageDiv.getBoundingClientRect();
        
        // 해당 페이지의 어노테이션만 필터링 (텍스트와 서명 필드)
        const pageAnnotations = annotations.filter(
          (ann: any) => (ann.page || 0) === pageIndex && (ann.type === 'text' || ann.type === 'signature')
        );

        if (pageAnnotations.length === 0) return;
        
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

        // canvas의 실제 크기와 렌더링된 크기 비교
        const scaleX = canvasRect.width / canvas.width;
        const scaleY = canvasRect.height / canvas.height;
        
        pageAnnotations.forEach((annotation: any) => {
          // 저장된 좌표가 canvas의 실제 크기 기준이면 렌더링된 크기로 변환
          const scaledX = annotation.x * scaleX;
          const scaledY = annotation.y * scaleY;
          const scaledWidth = (annotation.width || 200) * scaleX;
          const scaledHeight = (annotation.height || 30) * scaleY;
          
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
            // 서명 데이터 찾기 (여러 위치에서 확인)
            let signatureData = annotation.data;
            
            // annotation.data가 없으면 form_data에서 확인
            if (!signatureData) {
              signatureData = contract.form_data[annotation.id] || contract.form_data[String(annotation.id)];
            }
            
            // 여전히 없으면 로컬 스토리지에서 확인
            if (!signatureData) {
              const storageKey = `contract_${resolvedParams.id}_annotation_${annotation.id}`;
              signatureData = localStorage.getItem(storageKey);
            }
            
            // 디버깅: 서명 데이터 확인
            if (!signatureData) {
              console.log('서명 데이터 없음:', {
                annotationId: annotation.id,
                annotationType: annotation.type,
                hasAnnotationData: !!annotation.data,
                hasFormData: !!contract.form_data[annotation.id],
                formDataKeys: Object.keys(contract.form_data || {}),
                annotation: annotation
              });
            }
            
            // 서명 데이터가 있으면 이미지 표시
            if (signatureData && signatureData.trim() && signatureData.length > 0) {
              const img = document.createElement('img');
              img.src = signatureData;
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
              // 이미지 로드 실패 시 처리
              img.onerror = () => {
                console.error('서명 이미지 로드 실패:', signatureData?.substring(0, 50));
                // 실패 시 placeholder 표시
                img.style.display = 'none';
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
                  user-select: none;
                `;
                placeholder.textContent = '서명 로드 실패';
                annotationDiv.appendChild(placeholder);
              };
              annotationDiv.appendChild(img);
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
                user-select: none;
              `;
              placeholder.textContent = '서명 없음';
              annotationDiv.appendChild(placeholder);
            }
          } else {
            // 텍스트 필드 처리
          const input = document.createElement('input');
          input.type = 'text';
          input.setAttribute('data-annotation-id', annotation.id);
          
          // 로컬 스토리지에서 값 확인 (새로고침 후에도 유지)
          const storageKey = `contract_${resolvedParams.id}_annotation_${annotation.id}`;
          const storedValue = localStorage.getItem(storageKey);
          const initialValue = storedValue || contract.form_data[annotation.id] || '';
          input.value = initialValue;
          
          // 초기값만 설정 (상태 업데이트는 하지 않음 - 무한 루프 방지)
          
          // 상세 보기 페이지이므로 읽기 전용으로 설정
          input.readOnly = true;
          input.style.cssText = `
            width: 100%;
            height: 100%;
            border: none;
            border-radius: 0;
            padding: 4px 8px;
            font-size: 14px;
            background-color: transparent;
            box-sizing: border-box;
            outline: none;
            position: absolute;
            left: 0;
            top: 0;
            cursor: pointer;
            color: inherit;
            user-select: all;
            -webkit-user-select: all;
          `;
          
          // 클릭 시 텍스트 필드 값 복사
          input.addEventListener('click', async (e) => {
            e.stopPropagation();
            const value = input.value;
            if (value && value.trim()) {
              try {
                await navigator.clipboard.writeText(value);
                // 복사 성공 피드백 (간단한 토스트 메시지)
                const originalBg = input.style.backgroundColor;
                input.style.backgroundColor = '#dbeafe';
                input.style.transition = 'background-color 0.3s';
                setTimeout(() => {
                  input.style.backgroundColor = originalBg;
                  setTimeout(() => {
                    input.style.transition = '';
                  }, 300);
                }, 300);
              } catch (err) {
                console.error('복사 실패:', err);
                // 폴백: 텍스트 선택
                input.select();
                input.setSelectionRange(0, 99999);
              }
            }
          });
          
          // 더블클릭 시에도 복사
          input.addEventListener('dblclick', async (e) => {
            e.stopPropagation();
            const value = input.value;
            if (value && value.trim()) {
              try {
                await navigator.clipboard.writeText(value);
              } catch (err) {
                console.error('복사 실패:', err);
              }
            }
          });
          
          annotationDiv.appendChild(input);
          }
          
          annotationLayer.appendChild(annotationDiv);
        });
        
        pageDiv.style.position = 'relative';
        pageDiv.appendChild(annotationLayer);
      });
      
      // 어노테이션 설정 완료 표시
      annotationsSetupRef.current = true;
    };
    
    // contract가 변경되면 어노테이션 재설정 허용
    if (contract) {
      annotationsSetupRef.current = false;
    }
    
    setTimeout(setupAnnotations, 500);
  }, [pdfPreviewUrl, contract]); // numPages 의존성 제거 - 중복 실행 방지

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
      
      const hasAnnotations = contract?.form_data?.annotations && Array.isArray(contract.form_data.annotations) && contract.form_data.annotations.length > 0;
      const hasPdfData = !!(pdfUrl || pdfData);
      const isPdfTemplate = hasAnnotations && hasPdfData;
      
      console.log('PDF 템플릿 확인:', {
        hasAnnotations,
        hasPdfData,
        isPdfTemplate,
        annotationsCount: contract?.form_data?.annotations?.length || 0,
        pdfUrl: pdfUrl ? '있음' : '없음',
        pdfData: pdfData ? '있음' : '없음',
        templateId: contract?.template_id
      });
      
      let response;
      const headers: HeadersInit = {
        'Content-Type': 'application/json',
      };
      
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }
      
      // PDF 템플릿이면 어노테이션 포함 PDF 생성 API 사용
      if (isPdfTemplate) {
        // 다운로드 전에 현재 입력 필드의 값을 수집 (텍스트와 서명 필드 모두)
        const currentFormData: Record<string, string> = {};
        if (contract?.form_data?.annotations && Array.isArray(contract.form_data.annotations)) {
          contract.form_data.annotations.forEach((annotation: any) => {
            const annotationId = String(annotation.id);
            const storageKey = `contract_${resolvedParams.id}_annotation_${annotationId}`;
            
            if (annotation.type === 'signature') {
              // 서명 필드: annotation.data 우선 사용
              let signatureData = annotation.data;
              
              // annotation.data가 없으면 form_data에서 확인
              if (!signatureData) {
                signatureData = contract.form_data[annotationId] || contract.form_data[annotation.id];
              }
              
              // 여전히 없으면 로컬 스토리지에서 확인
              if (!signatureData) {
                signatureData = localStorage.getItem(storageKey);
              }
              
              // 서명 데이터가 있으면 저장
              if (signatureData && signatureData.trim() && signatureData.length > 0) {
                currentFormData[annotationId] = signatureData;
                currentFormData[annotation.id] = signatureData; // 숫자 키도 추가
              }
            } else if (annotation.type === 'text') {
              // 텍스트 필드: 기존 로직 사용
            // 1순위: 로컬 스토리지에서 읽기 (가장 최신 값)
            const storedValue = localStorage.getItem(storageKey);
            
            // 2순위: DOM에서 현재 입력값 읽기
            const inputElement = document.querySelector(
              `input[data-annotation-id="${annotationId}"]`
            ) as HTMLInputElement;
            const domValue = inputElement?.value || '';
            
            // 3순위: contract 상태에서 읽기
            const contractValue = contract.form_data[annotationId] || contract.form_data[annotation.id] || '';
            
            // 우선순위: 로컬 스토리지 > DOM > contract 상태
            const finalValue = storedValue || domValue || contractValue;
            currentFormData[annotationId] = finalValue;
            currentFormData[annotation.id] = finalValue; // 숫자 키도 추가
            }
          });
        }
        
        // 디버깅: 수집된 입력값 상세 확인
        console.log('=== PDF 다운로드 입력값 수집 결과 ===');
        console.log('수집된 입력값 (currentFormData):', currentFormData);
        console.log('어노테이션 개수:', contract.form_data.annotations.length);
        console.log('각 어노테이션별 수집된 값:');
        contract.form_data.annotations.forEach((annotation: any) => {
          const annotationId = String(annotation.id);
          const storageKey = `contract_${resolvedParams.id}_annotation_${annotationId}`;
          
          if (annotation.type === 'signature') {
            // 서명 필드 디버깅
            let signatureData = annotation.data;
            if (!signatureData) {
              signatureData = contract.form_data[annotationId] || contract.form_data[annotation.id];
            }
            if (!signatureData) {
              signatureData = localStorage.getItem(storageKey);
            }
            
            console.log(`  서명 어노테이션 ${annotationId}:`, {
              annotationData: !!annotation.data,
              formDataValue: !!contract.form_data[annotationId],
              localStorageValue: !!localStorage.getItem(storageKey),
              최종값: signatureData ? `${signatureData.substring(0, 50)}...` : '(없음)',
              최종값길이: signatureData ? signatureData.length : 0
            });
          } else {
            // 텍스트 필드 디버깅
          const storedValue = localStorage.getItem(storageKey);
          const inputElement = document.querySelector(
            `input[data-annotation-id="${annotationId}"]`
          ) as HTMLInputElement;
          const domValue = inputElement?.value || '';
          const contractValue = contract.form_data[annotationId] || contract.form_data[annotation.id] || '';
          
            console.log(`  텍스트 어노테이션 ${annotationId}:`, {
            로컬스토리지: storedValue || '(없음)',
            DOM값: domValue || '(없음)',
            Contract상태: contractValue || '(없음)',
            최종값: currentFormData[annotationId] || currentFormData[annotation.id] || '(없음)'
          });
          }
        });
        console.log('=== 입력값 수집 완료 ===');
        
        // 클라이언트에서 찾은 PDF 데이터와 현재 입력값을 API에 전달
        response = await fetch('/api/contracts/generate-pdf-with-annotations', {
          method: 'POST',
          headers,
          body: JSON.stringify({ 
            contractId: resolvedParams.id,
            pdfUrl: pdfUrl || null,
            pdfData: pdfData || null,
            templateId: contract?.template_id || null,
            formData: currentFormData // 현재 입력값 전달
          }),
        });
      } else {
        // 일반 HTML 템플릿이면 기존 API 사용
        if (!contract?.rendered_content) {
          alert('다운로드할 내용이 없습니다.');
          return;
        }
        
        response = await fetch('/api/contracts/generate-pdf', {
          method: 'POST',
          headers,
          body: JSON.stringify({ 
            content: contract.rendered_content,
            contractId: resolvedParams.id
          }),
        });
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

  const handleDelete = async () => {
    if (!confirm('정말로 이 계약서를 삭제하시겠습니까?')) {
      return;
    }

    try {
      setLoading(true);
      
      const response = await fetch(`/api/contracts/${resolvedParams.id}`, {
        method: 'DELETE'
      });

      if (response.ok) {
        alert('계약서가 삭제되었습니다.');
        router.push('/contracts');
      } else {
        const errorData = await response.json();
        throw new Error(errorData.error || '계약서 삭제에 실패했습니다.');
      }
    } catch (error) {
      logger.error('계약서 삭제 오류:', error);
      alert(`계약서 삭제 중 오류가 발생했습니다: ${error instanceof Error ? error.message : '알 수 없는 오류'}`);
    } finally {
      setLoading(false);
    }
  };

  if (isLoading) {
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
              onClick={() => router.push('/contracts')}
            >
              <ArrowLeft size={16} />
              목록으로
            </button>
            <div className={styles.headerActions}>
              <button
                className={styles.editBtn}
                onClick={handleEdit}
                disabled={loading}
              >
                <Edit size={16} />
                수정
              </button>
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
              <button
                className={styles.deleteBtn}
                onClick={handleDelete}
                disabled={loading}
              >
                <Trash2 size={16} />
                삭제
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
                  }}
                  numPages={numPages}
                  zoom={zoom}
                />
              </div>
            ) : (
              <div 
                className={styles.renderedContent}
                dangerouslySetInnerHTML={{ __html: finalRenderedContent || contract.rendered_content }}
              />
            )}
          </div>

      
        </div>
      </div>
    </div>
  );
}