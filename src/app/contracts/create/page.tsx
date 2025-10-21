"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { parseTemplate, renderTemplate, type ParsedTemplate } from "@/lib/templateParser";
import { FileText, Download, Save } from "lucide-react";
import SignaturePad from "@/components/SignaturePad";
import styles from "./page.module.css";

interface Template {
  id: string;
  name: string;
  description: string;
  content: string;
  variables: string[];
  created_at: string;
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
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user && !isLoading) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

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
    const parsed = parseTemplate(template.content);
    setParsedTemplate(parsed);
    
    // 서명 변수 확인
    const signatureVariables = ['signature', 'worker_signature', 'company_signature'];
    const hasSignature = parsed.variables.some(variable => 
      signatureVariables.includes(variable.name)
    );
    setHasSignatureVariables(hasSignature);
    
    // 폼 데이터 초기화
    const initialData: { [key: string]: string } = {};
    parsed.variables.forEach(variable => {
      initialData[variable.name] = '';
    });
    setFormData(initialData);
    
    // 초기 렌더링
    updateRenderedContent(initialData, parsed);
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
    const signatureMapping = getSignatureMapping();
    const dataWithSignature = { ...data, ...signatureMapping };
    
    // 변수를 하이라이트된 형태로 렌더링
    let rendered = template.content;
    
    // 서명 변수는 특별한 스타일 적용
    rendered = rendered.replace(/\{\{(signature|worker_signature|company_signature)\}\}/g, (match, variableName) => {
      const value = dataWithSignature[variableName];
      const isEmpty = !value || value.trim() === '';
      const className = isEmpty ? 'signature-variable empty' : 'signature-variable';
      const displayValue = value ? `<img src="${value}" alt="서명" style="width: 100px !important; height: 30px !important; max-width: 100px !important; max-height: 30px !important; object-fit: cover !important;" />` : variableName;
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
    
    // 일반 변수에 형관펜 스타일 적용
    rendered = rendered.replace(/\{\{([^}]+)\}\}/g, (match, variableName) => {
      const value = dataWithSignature[variableName];
      const isEmpty = !value || value.trim() === '';
      const className = isEmpty ? 'variable empty' : 'variable';
      const displayValue = value || variableName;
      return `<span class="${className}" data-variable="${variableName}">${displayValue}</span>`;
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
        company_signature: signatureData
      };
    }
    // 서명 데이터가 없으면 빈 문자열
    return {
      signature: '',
      worker_signature: '',
      company_signature: ''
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


  // 계약서 저장
  const handleSaveContract = async () => {
    if (!selectedTemplate || !parsedTemplate) {
      alert('템플릿을 선택해주세요.');
      return;
    }

    // 필수 필드 검증
    const requiredFields = parsedTemplate.variables.filter(v => v.required);
    const missingFields = requiredFields.filter(v => !formData[v.name]?.trim());
    
    if (missingFields.length > 0) {
      alert(`다음 필수 필드를 입력해주세요:\n${missingFields.map(f => f.label).join(', ')}`);
      return;
    }

    try {
      setLoading(true);
      
      const signatureMapping = getSignatureMapping();
      const contractData = {
        template_id: selectedTemplate.id,
        template_name: selectedTemplate.name,
        form_data: { ...formData, ...signatureMapping },
        rendered_content: renderedContent
      };

      const response = await fetch('/api/contracts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contractData)
      });

      if (response.ok) {
        alert('계약서가 성공적으로 저장되었습니다!');
        router.push('/contracts');
      } else {
        const errorData = await response.json();
        console.error('API 오류 응답:', errorData);
        throw new Error(errorData.details ? JSON.stringify(errorData.details) : errorData.error || '계약서 저장에 실패했습니다.');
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
          <h1 className={styles.title}> 전자계약 생성</h1>
          <p className={styles.subtitle}>
            템플릿을 선택하고 정보를 입력하여 계약서를 생성하세요
          </p>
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
                      <FileText size={32} />
                    </div>
                    <h3 className={styles.templateName}>{template.name}</h3>
                    <p className={styles.templateDescription}>
                      {template.description || '설명이 없습니다.'}
                    </p>
                    <div className={styles.templateInfo}>
                      <span className={styles.templateVariables}>
                        {template.variables?.length || 0}개 필드
                      </span>
                      <span className={styles.templateDate}>
                        {new Date(template.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <button
                      className={styles.selectBtn}
                      onClick={() => handleTemplateSelect(template)}
                    >
                      이 템플릿 사용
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
              <div className={styles.formActions}>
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
                  {loading ? '저장 중...' : '계약서 저장'}
                </button>
              </div>
            </div>

            <div className={styles.formContent}>
              <div className={styles.splitLayout}>
                {/* 왼쪽: 입력 폼 */}
                <div className={styles.inputSection}>
                  <h3 className={styles.formSectionTitle}>계약 정보 입력</h3>
                  <div className={styles.formFields}>
                    {parsedTemplate?.variables.map((variable) => (
                      <div key={variable.name} className={styles.formField}>
                        <label className={styles.fieldLabel}>
                          {variable.label}
                          {variable.required && <span className={styles.required}>*</span>}
                        </label>
                        {variable.type === 'date' ? (
                          <input
                            type="date"
                            name={variable.name}
                            value={formData[variable.name] || ''}
                            onChange={(e) => handleFormDataChange(variable.name, e.target.value)}
                            className={styles.fieldInput}
                            required={variable.required}
                          />
                        ) : variable.type === 'email' ? (
                          <input
                            type="email"
                            name={variable.name}
                            value={formData[variable.name] || ''}
                            onChange={(e) => handleFormDataChange(variable.name, e.target.value)}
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
                  
                  {/* 서명 패드 - 서명 변수가 있을 때만 표시 */}
                  {hasSignatureVariables && (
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

            {/* 오른쪽: 실시간 미리보기 */}
            <div className={styles.previewSection}>
              <h3 className={styles.previewTitle}>실시간 미리보기</h3>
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
