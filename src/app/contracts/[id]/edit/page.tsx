"use client";

import { useState, useEffect, use, useRef } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { parseTemplate, renderTemplate, type ParsedTemplate } from "@/lib/templateParser";
import { Download, Save, ArrowLeft, FileText } from "lucide-react";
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
  const [numPages, setNumPages] = useState<number>(0);
  const [zoom] = useState(1.1);
  const [annotations, setAnnotations] = useState<any[]>([]);
  const pdfContainerRef = useRef<HTMLDivElement>(null);
  const annotationsSetupRef = useRef<boolean>(false);
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [residentCertFull, setResidentCertFull] = useState<File | null>(null);
  const [residentCertFullUrl, setResidentCertFullUrl] = useState<string | null>(null);
  const [residentCertSummary, setResidentCertSummary] = useState<File | null>(null);
  const [residentCertSummaryUrl, setResidentCertSummaryUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  
  // 서명 변수 확인
  const hasSignatureVariables = parsedTemplate?.variables.some(v => v.name === 'signature' || v.name === 'worker_signature' || v.name === 'company_signature' || v.name === 'employee_signature' || v.name === 'employer_signature' || v.name === 'user_signature') || 
    (parsedTemplate?.content && (parsedTemplate.content.includes('{{signature}}') || parsedTemplate.content.includes('{{worker_signature}}')));
  
  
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

  // PDF 위에 어노테이션 레이어 렌더
  useEffect(() => {
    if (!pdfPreviewUrl || !pdfContainerRef.current) return;
    if (!annotations || annotations.length === 0) return;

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

      pageElements.forEach((pageEl) => {
        const existingLayer = (pageEl as HTMLElement).querySelector(`.${documentEditorStyles.annotationLayer}`);
        if (existingLayer) existingLayer.remove();
      });

      pageElements.forEach((pageEl, pageIndex) => {
        const pageDiv = pageEl as HTMLElement;
        const canvas = pageDiv.querySelector('canvas');
        if (!canvas) return;

        const canvasRect = canvas.getBoundingClientRect();
        const pageRect = pageDiv.getBoundingClientRect();

        const pageAnnotations = annotations.filter(
          (ann) => (ann.page || 0) === pageIndex && (ann.type === 'text' || ann.type === 'signature')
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

          if (annotation.type === 'signature') {
            const signatureValue = annotation.data || formData[annotation.id] || '';
            if (signatureValue) {
              const img = document.createElement('img');
              img.src = signatureValue;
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
                user-select: none;
              `;
              placeholder.textContent = '서명 없음';
              annotationDiv.appendChild(placeholder);
            }
          } else {
            const input = document.createElement('input');
            input.type = 'text';
            input.setAttribute('data-annotation-id', annotation.id);
            input.value = formData[annotation.id] || annotation.content || '';
            input.readOnly = false;
            input.style.cssText = `
              width: 100%;
              height: 100%;
              border: 1px solid #d1d5db;
              border-radius: 4px;
              padding: 4px 6px;
              font-size: 14px;
              background-color: rgba(255,255,255,0.9);
              box-sizing: border-box;
              outline: none;
              position: absolute;
              left: 0;
              top: 0;
              color: #111827;
            `;
            input.addEventListener('input', (evt) => {
              const value = (evt.target as HTMLInputElement).value;
              setFormData((prev) => ({ ...prev, [annotation.id]: value }));
              setAnnotations((prev) =>
                prev.map((ann) => (ann.id === annotation.id ? { ...ann, content: value } : ann))
              );
            });
            annotationDiv.appendChild(input);
          }

          annotationLayer.appendChild(annotationDiv);
        });

        pageDiv.style.position = 'relative';
        pageDiv.appendChild(annotationLayer);
      });

      annotationsSetupRef.current = true;
    };

    setTimeout(setupAnnotations, 500);
  }, [pdfPreviewUrl, annotations, formData]);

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
        setFormData(formDataRaw || {});
        setSignatureData(formDataRaw?.signature || "");
        if (Array.isArray(formDataRaw?.annotations)) {
          setAnnotations(formDataRaw.annotations);
        }

        // PDF/어노테이션 추출 (form_data 우선, 없으면 template_content 파싱)
        let foundPdfUrl: string | null = formDataRaw?.pdf_url || contractData.pdf_url || null;
        let foundPdfData: string | null = formDataRaw?.pdf_data || contractData.pdf_data || null;
        let foundAnnotations: any[] | null = Array.isArray(formDataRaw?.annotations) ? formDataRaw.annotations : null;

        // template_content에 JSON이 들어있는 경우 추출
        if (!(foundPdfUrl || foundPdfData) && contractData.template_content) {
          try {
            const parsedContent = JSON.parse(contractData.template_content);
            if (parsedContent?.pdf_url) foundPdfUrl = parsedContent.pdf_url;
            if (parsedContent?.pdf_data) foundPdfData = parsedContent.pdf_data;
            if (Array.isArray(parsedContent?.annotations)) foundAnnotations = parsedContent.annotations;
          } catch {
            // 문자열 템플릿이면 무시
          }
        }
        if (foundAnnotations) setAnnotations(foundAnnotations);

        if (foundPdfUrl) {
          setPdfPreviewUrl(foundPdfUrl);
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
            setPdfPreviewUrl(url);
          } catch (err) {
            console.error("PDF 데이터 변환 오류:", err);
          }
        }
        
        // 기존 주민등록증 파일 URL 로드
        if (contractData.resident_certificate_full) {
          setResidentCertFullUrl(contractData.resident_certificate_full);
        }
        if (contractData.resident_certificate_summary) {
          setResidentCertSummaryUrl(contractData.resident_certificate_summary);
        }
        
        // 템플릿 파싱 - 최신 양식을 가져오기 위해 템플릿 API 호출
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

  // 서명 변경 핸들러
  const handleSignatureChange = (signature: string) => {
    setSignatureData(signature);
    // 서명이 변경되면 미리보기 업데이트
    updateRenderedContent(formData, parsedTemplate);
  };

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
      const contractData: any = {
        title: contract.title,
        form_data: { ...formData, ...signatureMapping },
        rendered_content: renderedContent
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

        {/* 생성 화면처럼 PDF 미리보기 + 오버레이 필드만 표시 */}
        <div className={styles.viewerOnly}>
          <h3 className={styles.previewTitle}>실시간 미리보기</h3>
          {pdfPreviewUrl ? (
            <div
              ref={pdfContainerRef}
              style={{ position: "relative", minHeight: "400px", background: "#f3f4f6", borderRadius: "8px", padding: "1rem" }}
            >
              <DynamicPDFViewer
                file={pdfPreviewUrl}
                onLoadSuccess={({ numPages }: { numPages: number }) => setNumPages(numPages)}
                numPages={numPages}
                zoom={zoom}
              />
            </div>
          ) : (
            <div className={styles.previewContent}>
              <p>PDF를 불러올 수 없습니다.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}