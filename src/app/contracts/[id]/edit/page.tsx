"use client";

import { useState, useEffect, use } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { parseTemplate, renderTemplate, type ParsedTemplate } from "@/lib/templateParser";
import { Download, Save, ArrowLeft } from "lucide-react";
import SignaturePad from "@/components/SignaturePad";
import styles from "./page.module.css";

interface Contract {
  id: string;
  title: string;
  contract_number: string;
  contract_type: string;
  amount: number;
  status: string;
  form_data: { [key: string]: string };
  rendered_content: string;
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
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const resolvedParams = use(params);

  useEffect(() => {
    if (!user && !isLoading) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (resolvedParams.id) {
      loadContract();
    }
  }, [resolvedParams.id]);

  const loadContract = async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/contracts/${resolvedParams.id}`);
      
      if (response.ok) {
        const data = await response.json();
        const contractData = data.contract;
        setContract(contractData);
        
        // 기존 데이터로 폼 초기화
        setFormData(contractData.form_data || {});
        setSignatureData(contractData.form_data?.signature || "");
        setRenderedContent(contractData.rendered_content || "");
        
        // 템플릿 파싱 (템플릿 ID가 있다면)
        if (contractData.template_id) {
          // 템플릿 내용을 가져와서 파싱
          // 실제로는 템플릿 API를 호출해야 함
          const parsed = parseTemplate(contractData.rendered_content);
          setParsedTemplate(parsed);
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
    const newFormData = { ...formData, [variableName]: value };
    setFormData(newFormData);
    updateRenderedContent(newFormData, parsedTemplate);
  };

  // 렌더링된 내용 업데이트
  const updateRenderedContent = (data: { [key: string]: string }, template: ParsedTemplate | null) => {
    if (!template) return;
    
    // 서명 데이터를 포함한 데이터로 렌더링
    const dataWithSignature = { ...data, signature: signatureData };
    const rendered = renderTemplate(template.content, dataWithSignature);
    setRenderedContent(rendered);
  };

  // 서명 변경 핸들러
  const handleSignatureChange = (signature: string) => {
    setSignatureData(signature);
    // 서명이 변경되면 미리보기 업데이트
    updateRenderedContent(formData, parsedTemplate);
  };

  // 계약서 저장
  const handleSaveContract = async () => {
    if (!contract) {
      alert('계약서 정보가 없습니다.');
      return;
    }

    try {
      setLoading(true);
      
      const contractData = {
        title: contract.title,
        form_data: { ...formData, signature: signatureData },
        rendered_content: renderedContent
      };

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
      
      // HTML을 PDF로 변환
      const html2canvas = (await import('html2canvas')).default;
      const jsPDF = (await import('jspdf')).jsPDF;
      
      // 미리보기 영역을 찾아서 캔버스로 변환
      const previewElement = document.querySelector('.previewContent');
      if (!previewElement) {
        throw new Error('미리보기 영역을 찾을 수 없습니다.');
      }

      // HTML을 캔버스로 변환 (고품질 설정, 읽기 좋은 너비로 제한)
      const canvas = await html2canvas(previewElement as HTMLElement, {
        scale: 2, // 고해상도
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        logging: false,
        width: Math.min(previewElement.scrollWidth, 800), // 최대 800px로 제한
        height: previewElement.scrollHeight,
        scrollX: 0,
        scrollY: 0
      });

      // PDF 생성 (A4 크기)
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      // A4 페이지 크기 계산
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      const imgWidth = canvas.width;
      const imgHeight = canvas.height;
      const ratio = Math.min(pdfWidth / imgWidth, pdfHeight / imgHeight);
      const imgX = (pdfWidth - imgWidth * ratio) / 2;
      const imgY = 0;

      // 이미지를 PDF에 추가
      pdf.addImage(imgData, 'PNG', imgX, imgY, imgWidth * ratio, imgHeight * ratio);

      // PDF 다운로드
      const fileName = `${contract?.title || '계약서'}_${new Date().toISOString().split('T')[0]}.pdf`;
      pdf.save(fileName);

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
                className={styles.downloadBtn}
                onClick={handleDownloadPDF}
                disabled={loading}
              >
                <Download size={16} />
                PDF 다운로드
              </button>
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

        <div className={styles.formContent}>
          <div className={styles.splitLayout}>
            {/* 왼쪽: 입력 폼 */}
            <div className={styles.inputSection}>
              <h3 className={styles.formSectionTitle}>계약 정보 수정</h3>
              <div className={styles.formFields}>
                {Object.entries(formData).map(([key, value]) => (
                  <div key={key} className={styles.formField}>
                    <label className={styles.fieldLabel}>
                      {key}
                      {key === 'signature' && <span className={styles.required}>*</span>}
                    </label>
                    {key === 'signature' ? (
                      <SignaturePad 
                        onSignatureChange={handleSignatureChange}
                        width={400}
                        height={150}
                        className={styles.signaturePad}
                      />
                    ) : (
                      <input
                        type="text"
                        value={value}
                        onChange={(e) => handleFormDataChange(key, e.target.value)}
                        className={styles.fieldInput}
                        placeholder={`${key}을(를) 입력하세요`}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* 오른쪽: 실시간 미리보기 */}
            <div className={styles.previewSection}>
              <h3 className={styles.previewTitle}>실시간 미리보기</h3>
              <div 
                className={styles.previewContent}
                dangerouslySetInnerHTML={{ __html: renderedContent }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}