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
  form_data: { [key: string]: string };
  rendered_content: string;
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
  const pdfContainerRef = useRef<HTMLDivElement>(null);
  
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
    
    const setupAnnotations = () => {
      const pdfPages = pdfContainerRef.current?.querySelector(`.${editorStyles.pdfPages}`);
      if (!pdfPages) {
        setTimeout(setupAnnotations, 100);
        return;
      }
      
      const pageElements = pdfPages.querySelectorAll(`.${editorStyles.pdfPage}`);
      if (pageElements.length === 0) {
        setTimeout(setupAnnotations, 100);
        return;
      }
      
      pageElements.forEach((pageEl) => {
        const existingLayer = (pageEl as HTMLElement).querySelector(`.${editorStyles.annotationLayer}`);
        if (existingLayer) {
          existingLayer.remove();
        }
      });
      
      pageElements.forEach((pageEl) => {
        const pageDiv = pageEl as HTMLElement;
        const canvas = pageDiv.querySelector('canvas');
        if (!canvas) return;
        
        const canvasRect = canvas.getBoundingClientRect();
        const pageRect = pageDiv.getBoundingClientRect();
        
        const annotationLayer = document.createElement('div');
        annotationLayer.className = editorStyles.annotationLayer;
        annotationLayer.style.cssText = `
          position: absolute;
          top: ${canvasRect.top - pageRect.top}px;
          left: ${canvasRect.left - pageRect.left}px;
          width: ${canvas.width}px;
          height: ${canvas.height}px;
          pointer-events: none;
        `;
        
        annotations
          .filter((ann: any) => ann.type === 'text')
          .forEach((annotation: any) => {
            const annotationDiv = document.createElement('div');
            annotationDiv.style.cssText = `
              position: absolute;
              left: ${annotation.x}px;
              top: ${annotation.y}px;
              width: ${annotation.width || 200}px;
              height: ${annotation.height || 30}px;
              pointer-events: auto;
            `;
            
            const input = document.createElement('input');
            input.type = 'text';
            input.value = contract.form_data[annotation.id] || '';
            input.className = editorStyles.textInput;
            input.style.cssText = `
              width: 100%;
              height: 100%;
              position: absolute;
              left: 0;
              top: 0;
            `;
            input.readOnly = true;
            input.style.backgroundColor = 'rgba(255, 255, 255, 0.9)';
            
            annotationDiv.appendChild(input);
            annotationLayer.appendChild(annotationDiv);
          });
        
        pageDiv.appendChild(annotationLayer);
      });
    };
    
    setTimeout(setupAnnotations, 500);
  }, [pdfPreviewUrl, contract, numPages]);

  const handleDownloadPDF = async () => {
    if (!contract?.rendered_content) {
      alert('다운로드할 내용이 없습니다.');
      return;
    }

    try {
      setLoading(true);
      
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
      
      let response;
      if (session?.access_token) {
        // 세션이 있는 경우 토큰으로 요청
        response = await fetch('/api/contracts/generate-pdf', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ 
            content: contract.rendered_content,
            contractId: resolvedParams.id
          }),
        });
      } else {
        // 세션이 없는 경우 쿠키만으로 요청
        response = await fetch('/api/contracts/generate-pdf', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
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
                className={styles.downloadBtn}
                onClick={handleDownloadPDF}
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
          <div className={styles.formDataSection}>
            <h3 className={styles.sectionTitle}>입력된 정보</h3>
            <div className={styles.formDataGrid}>
              {contract.form_data && (() => {
                // 변수명을 한글로 변환하는 함수
                const getKoreanLabel = (key: string): string => {
                  const labelMap: { [key: string]: string } = {
                    'name': '이름',
                    'year': '년도',
                    'month': '월',
                    'day': '일',
                    'workplace': '담당업무',
                    'salary': '급여',
                    'basic_salary': '기본급',
                    'holiday_overtime_hours': '고정',
                    'overtime_hours': '연장근무시간',
                    'over_time': '연장/야간/휴일',
                    'meal_allowance': '식대',
                    'position_allowance': '직책수당',
                    'total__salary': '합계',
                    'birth_date': '생년월일',
                    'party_address': '주소',
                    'signature': '서명',
                    'worker_signature': '근로자 서명',
                    'company_signature': '회사 서명',
                    'employee_signature': '직원 서명',
                    'employer_signature': '고용주 서명',
                    'user_signature': '사용자 서명'
                  };
                  return labelMap[key] || key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
                };

                // 표시할 순서 정의 (create 페이지와 동일)
                const displayOrder = [
                  'name', 'year', 'month', 'day', 'workplace', 'salary', 'basic_salary',
                  'holiday_overtime_hours', 'overtime_hours', 'over_time', 'meal_allowance',
                  'position_allowance', 'total__salary', 'party_address', 'birth_date',
                  'signature', 'worker_signature', 'company_signature', 'employee_signature',
                  'employer_signature', 'user_signature'
                ];

                // 순서대로 필터링하고 표시
                const orderedEntries = displayOrder
                  .filter(key => contract.form_data[key] !== undefined)
                  .map(key => [key, contract.form_data[key]]);

                return orderedEntries.map(([key, value]) => {
                  // 서명 관련 변수들과 사용자 이름 제외 (worker_signature 제외)
                  const signatureFields = ['signature', 'ceo_name', 'company_signature', 'employee_signature', 'employer_signature', 'user_signature'];
                  if (signatureFields.includes(key)) return null;

                  // worker_signature는 이미지로 표시
                  if (key === 'worker_signature' && value) {
                    return (
                      <div key={key} className={styles.formDataItem}>
                        <span className={styles.formDataKey}>{getKoreanLabel(key)}:</span>
                        <span className={styles.formDataValue}>
                          <img 
                            src={value} 
                            alt="근로자 서명" 
                            className={styles.signatureImage}
                          />
                        </span>
                      </div>
                    );
                  }
                  
                  // 긴 데이터는 잘라서 표시
                  const displayValue = value && value.length > 100 
                    ? `${value.substring(0, 100)}...` 
                    : value;
                  
                  return (
                    <div key={key} className={styles.formDataItem}>
                      <span className={styles.formDataKey}>{getKoreanLabel(key)}:</span>
                      <span className={styles.formDataValue}>{displayValue}</span>
                    </div>
                  );
                });
              })()}
            </div>
                {/* 주민등록증 첨부 파일 다운로드 */}
          {(contract.resident_certificate_full || contract.resident_certificate_summary) && (
            <div className={styles.attachmentSection}>
              <h3 className={styles.sectionTitle}>주민등록증 첨부 파일</h3>
              <div className={styles.attachmentButtons}>
                {contract.resident_certificate_full && (
                  <a
                    href={contract.resident_certificate_full}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.downloadAttachmentBtn}
                    download
                  >
                    <Download size={16} />
                    주민등록증 등본 다운로드
                  </a>
                )}
                {contract.resident_certificate_summary && (
                  <a
                    href={contract.resident_certificate_summary}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.downloadAttachmentBtn}
                    download
                  >
                    <Download size={16} />
                    통장사본 다운로드
                  </a>
                )}
              </div>
            </div>
          )}
          </div>

          <div className={styles.renderedSection}>
            <h3 className={styles.sectionTitle}>계약서 내용</h3>
            {pdfPreviewUrl ? (
              <div style={{ padding: 0, height: '800px', overflow: 'auto', position: 'relative', background: '#e5e7eb' }}>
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
                      zoom={1.0}
                    />
                  </div>
                </div>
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