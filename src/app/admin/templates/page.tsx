"use client";

import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import TemplateEditor from "@/components/TemplateEditor";
import { parseTemplate, validateTemplate, type ParsedTemplate } from "@/lib/templateParser";
import { Plus, Save, Eye, Trash2, Edit, FileText, Upload, Users } from "lucide-react";
import styles from "./page.module.css";

interface Template {
  id: string;
  name: string;
  description: string;
  content: string;
  variables: string[];
  created_at: string;
  updated_at: string;
}

export default function AdminTemplatesNewPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  // 상태 관리
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // 템플릿 생성/편집 상태
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [templateDescription, setTemplateDescription] = useState("");
  const [templateContent, setTemplateContent] = useState("");
  const [parsedTemplate, setParsedTemplate] = useState<ParsedTemplate | null>(null);
  
  // 미리보기 상태
  const [showPreview, setShowPreview] = useState(false);
  const [previewData, setPreviewData] = useState<{ [key: string]: string }>({});
  
  // 파일 업로드용 ref
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isLoading && (!user || (!user.is_admin && !user.is_super_admin))) {
      router.push("/");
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

  // 템플릿 내용 변경 처리
  const handleContentChange = (content: string) => {
    setTemplateContent(content);
    
    // 템플릿 파싱
    const parsed = parseTemplate(content);
    setParsedTemplate(parsed);
  };

  // 템플릿 저장
  const handleSaveTemplate = async () => {
    // 유효성 검사
    const validation = validateTemplate(templateContent);
    if (!validation.isValid) {
      alert(`템플릿 오류:\n${validation.errors.join('\n')}`);
      return;
    }

    if (!templateName?.trim()) {
      alert('템플릿 이름을 입력해주세요.');
      return;
    }

    try {
      setLoading(true);
      
      const templateData = {
        name: templateName,
        description: templateDescription,
        content: templateContent,
        variables: parsedTemplate?.variables.map(v => v.name) || []
      };

      const url = editingTemplate 
        ? `/api/contract-templates/${editingTemplate.id}`
        : '/api/contract-templates';
      
      const method = editingTemplate ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(templateData)
      });

      if (response.ok) {
        alert(editingTemplate ? '템플릿이 수정되었습니다.' : '템플릿이 생성되었습니다.');
        setShowCreateModal(false);
        resetForm();
        loadTemplates();
      } else {
        const errorData = await response.json();
        console.error('API 오류 응답:', errorData);
        throw new Error(errorData.details || errorData.error || '템플릿 저장에 실패했습니다.');
      }
    } catch (error) {
      logger.error('템플릿 저장 오류:', error);
      alert(`템플릿 저장 중 오류가 발생했습니다: ${error instanceof Error ? error.message : '알 수 없는 오류'}`);
    } finally {
      setLoading(false);
    }
  };

  // 템플릿 삭제
  const handleDeleteTemplate = async (templateId: string) => {
    if (!confirm('정말로 이 템플릿을 삭제하시겠습니까?')) return;

    try {
      const response = await fetch(`/api/contract-templates/${templateId}`, {
        method: 'DELETE'
      });

      if (response.ok) {
        alert('템플릿이 삭제되었습니다.');
        loadTemplates();
      } else {
        throw new Error('템플릿 삭제에 실패했습니다.');
      }
    } catch (error) {
      logger.error('템플릿 삭제 오류:', error);
      alert('템플릿 삭제 중 오류가 발생했습니다.');
    }
  };

  // 템플릿 편집 - PDF 편집기로 이동
  const handleEditTemplate = (template: Template) => {
    // PDF 편집기로 이동하면서 템플릿 ID 전달
    router.push(`/contracts/document-editor?templateId=${template.id}`);
  };

  // 폼 초기화
  const resetForm = () => {
    setEditingTemplate(null);
    setTemplateName("");
    setTemplateDescription("");
    setTemplateContent("");
    setParsedTemplate(null);
  };

  // 미리보기 데이터 생성
  const generatePreviewData = () => {
    if (!parsedTemplate) return {};
    
    const data: { [key: string]: string } = {};
    parsedTemplate.variables.forEach(variable => {
      data[variable.name] = `[${variable.label}]`;
    });
    return data;
  };

  // 미리보기 열기
  const handlePreview = () => {
    setPreviewData(generatePreviewData());
    setShowPreview(true);
  };

  if (isLoading) {
    return (
      <div className={styles.loading}>
        <div className={styles.loadingSpinner}></div>
        <p>로딩 중...</p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
    
      
      <div className={styles.content}>
        <div className={styles.header}>
          <h1 className={styles.title}>📝 템플릿 관리</h1>
          <p className={styles.subtitle}>
            Markdown과 Handlebars 구문을 사용하여 계약서 템플릿을 생성하세요
          </p>
        </div>

        {error && (
          <div className={styles.errorAlert}>
            <p>{error}</p>
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        {/* 템플릿 목록 */}
        <div className={styles.templatesSection}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>템플릿 목록</h2>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                className={styles.createBtn}
                onClick={() => fileInputRef.current?.click()}
                style={{ backgroundColor: '#3b82f6' }}
              >
                <Upload size={16} />
                파일 템플릿 만들기
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.doc"
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    // 파일을 sessionStorage에 저장하고 문서 편집기로 이동
                    const reader = new FileReader();
                    reader.onload = (event) => {
                      const arrayBuffer = event.target?.result as ArrayBuffer;
                      const base64 = btoa(
                        new Uint8Array(arrayBuffer).reduce(
                          (data, byte) => data + String.fromCharCode(byte),
                          ""
                        )
                      );
                      
                      // 파일 정보를 sessionStorage에 저장
                      sessionStorage.setItem("uploadedFile", JSON.stringify({
                        name: file.name,
                        type: file.type,
                        size: file.size,
                        data: base64,
                      }));
                      
                      // 문서 편집기로 이동
                      router.push("/contracts/document-editor");
                    };
                    reader.readAsArrayBuffer(file);
                  }
                }}
              />
              <button
                className={styles.createBtn}
                onClick={() => router.push("/contracts/create-assign")}
                style={{ backgroundColor: '#10b981' }}
              >
                <Users size={16} />
                계약 지정
              </button>
            </div>
          </div>

          {(!templates || templates.length === 0) ? (
            <div className={styles.emptyState}>
              <FileText size={48} className={styles.emptyIcon} />
              <h3>템플릿이 없습니다</h3>
              <p>새 템플릿을 생성하여 시작하세요.</p>
            </div>
          ) : (
            <div className={styles.templatesGrid}>
              {templates.map((template) => (
                <div key={template.id} className={styles.templateCard}>
                  <div className={styles.templateHeader}>
                    <h3 className={styles.templateName}>{template.name}</h3>
                    <div className={styles.templateActions}>
                      <button
                        className={styles.actionBtn}
                        onClick={() => router.push("/contracts/create-assign")}
                        title="계약 지정"
                        style={{ backgroundColor: '#10b981', color: 'white' }}
                      >
                        <Users size={16} />
                      </button>
                      <button
                        className={styles.actionBtn}
                        onClick={() => handleEditTemplate(template)}
                        title="편집"
                      >
                        <Edit size={16} />
                      </button>
                      <button
                        className={styles.actionBtn}
                        onClick={() => handleDeleteTemplate(template.id)}
                        title="삭제"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                  
                  <p className={styles.templateDescription}>
                    {template.description || '설명이 없습니다.'}
                  </p>
                  
                  <div className={styles.templateInfo}>
                    <span className={styles.templateVariables}>
                      {template.variables?.length || 0}개 변수
                    </span>
                    <span className={styles.templateDate}>
                      {new Date(template.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  
                  <div className={styles.templatePreview}>
                    <h4>변수:</h4>
                    <div className={styles.variablesList}>
                      {(template.variables || []).map((variable, index) => (
                        <span key={index} className={styles.variableTag}>
                          {`{{${variable}}}`}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 템플릿 생성/편집 모달 */}
        {showCreateModal && (
          <div className={styles.modalOverlay}>
            <div className={styles.modalContent}>
              <div className={styles.modalHeader}>
                <h2 className={styles.modalTitle}>
                  {editingTemplate ? '템플릿 편집' : '새 템플릿 생성'}
                </h2>
                <button
                  className={styles.modalClose}
                  onClick={() => {
                    setShowCreateModal(false);
                    resetForm();
                  }}
                >
                  ×
                </button>
              </div>
              
              <div className={styles.modalBody}>
                <div className={styles.formSection}>
                  <label className={styles.formLabel}>
                    템플릿 이름 *
                  </label>
                  <input
                    type="text"
                    value={templateName}
                    onChange={(e) => setTemplateName(e.target.value)}
                    placeholder="예: 근로계약서 템플릿"
                    className={styles.formInput}
                  />
                </div>
                
                <div className={styles.formSection}>
                  <label className={styles.formLabel}>
                    설명
                  </label>
                  <textarea
                    value={templateDescription}
                    onChange={(e) => setTemplateDescription(e.target.value)}
                    placeholder="템플릿에 대한 설명을 입력하세요"
                    className={styles.formTextarea}
                    rows={3}
                  />
                </div>
                
                <div className={styles.formSection}>
                  <label className={styles.formLabel}>
                    템플릿 내용 *
                  </label>
                  <TemplateEditor
                    content={templateContent}
                    onChange={handleContentChange}
                    placeholder="템플릿 내용을 입력하세요..."
                  />
                </div>
                
                {parsedTemplate && (
                  <div className={styles.parsedInfo}>
                    <h4>파싱된 변수:</h4>
                    <div className={styles.variablesGrid}>
                      {parsedTemplate.variables.map((variable, index) => (
                        <div key={index} className={styles.variableItem}>
                          <span className={styles.variableName}>
                            {`{{${variable.name}}}`}
                          </span>
                          <span className={styles.variableLabel}>
                            {variable.label}
                          </span>
                          <span className={styles.variableType}>
                            {variable.type}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              
              <div className={styles.modalFooter}>
                <button
                  className={styles.cancelBtn}
                  onClick={() => {
                    setShowCreateModal(false);
                    resetForm();
                  }}
                >
                  취소
                </button>
                <button
                  className={styles.previewBtn}
                  onClick={handlePreview}
                  disabled={!parsedTemplate}
                >
                  <Eye size={16} />
                  미리보기
                </button>
                <button
                  className={styles.saveBtn}
                  onClick={handleSaveTemplate}
                  disabled={loading || !templateName?.trim() || !templateContent?.trim()}
                >
                  <Save size={16} />
                  {loading ? '저장 중...' : '저장'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 미리보기 모달 */}
        {showPreview && parsedTemplate && (
          <div className={styles.modalOverlay}>
            <div className={styles.modalContent}>
              <div className={styles.modalHeader}>
                <h2 className={styles.modalTitle}>템플릿 미리보기</h2>
                <button
                  className={styles.modalClose}
                  onClick={() => setShowPreview(false)}
                >
                  ×
                </button>
              </div>
              
              <div className={styles.modalBody}>
                <div className={styles.previewContainer}>
                  <div 
                    className={styles.previewContent}
                    dangerouslySetInnerHTML={{ 
                      __html: parsedTemplate.html 
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
