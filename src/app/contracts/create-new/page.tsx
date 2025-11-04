"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { parseTemplate, renderTemplate, type ParsedTemplate } from "@/lib/templateParser";
import { FileText, Download, Save, Eye } from "lucide-react";
import styles from "./page.module.css";
import ComingSoon from "@/components/ComingSoon";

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
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);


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
    
    const rendered = renderTemplate(template.content, data);
    setRenderedContent(rendered);
  };

  // 미리보기 토글
  const handlePreview = () => {
    setShowPreview(!showPreview);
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
      
      const contractData = {
        template_id: selectedTemplate.id,
        template_name: selectedTemplate.name,
        form_data: formData,
        rendered_content: renderedContent,
        created_by: user?.id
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
        throw new Error(errorData.error || '계약서 저장에 실패했습니다.');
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
    return <ComingSoon message="전자계약 서비스 준비중입니다" />;
  }

  if (isLoading && templates.length === 0) {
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
          <h1 className={styles.title}>전자계약 생성</h1>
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
                        {template.variables.length}개 필드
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
                  className={styles.previewBtn}
                  onClick={handlePreview}
                >
                  <Eye size={16} />
                  {showPreview ? '폼 보기' : '미리보기'}
                </button>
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
              {!showPreview ? (
                /* 입력 폼 */
                <div className={styles.inputForm}>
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
                            value={formData[variable.name] || ''}
                            onChange={(e) => handleFormDataChange(variable.name, e.target.value)}
                            className={styles.fieldInput}
                            required={variable.required}
                          />
                        ) : variable.type === 'email' ? (
                          <input
                            type="email"
                            value={formData[variable.name] || ''}
                            onChange={(e) => handleFormDataChange(variable.name, e.target.value)}
                            className={styles.fieldInput}
                            placeholder={variable.placeholder}
                            required={variable.required}
                          />
                        ) : variable.type === 'phone' ? (
                          <input
                            type="tel"
                            value={formData[variable.name] || ''}
                            onChange={(e) => handleFormDataChange(variable.name, e.target.value)}
                            className={styles.fieldInput}
                            placeholder={variable.placeholder}
                            required={variable.required}
                          />
                        ) : variable.type === 'number' ? (
                          <input
                            type="number"
                            value={formData[variable.name] || ''}
                            onChange={(e) => handleFormDataChange(variable.name, e.target.value)}
                            className={styles.fieldInput}
                            placeholder={variable.placeholder}
                            required={variable.required}
                          />
                        ) : (
                          <input
                            type="text"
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
                </div>
              ) : (
                /* 미리보기 */
                <div className={styles.previewContainer}>
                  <h3 className={styles.previewTitle}>계약서 미리보기</h3>
                  <div 
                    className={styles.previewContent}
                    dangerouslySetInnerHTML={{ __html: renderedContent }}
                  />
                </div>
              )}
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

