"use client";

import { useState, useEffect, use } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { parseTemplate, renderTemplate, type ParsedTemplate } from "@/lib/templateParser";
import { Download, Save, ArrowLeft, FileText } from "lucide-react";
import SignaturePad from "@/components/SignaturePad";
import { supabase } from "@/lib/supabase";
import styles from "./page.module.css";
import ComingSoon from "@/components/ComingSoon";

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
        
        setFormData(contractData.form_data || {});
        setSignatureData(contractData.form_data?.signature || "");
        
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

  if (!user || (!user.is_admin && !user.is_super_admin)) {
    return (
      <div className={styles.container}>
        <Header />
        <ComingSoon message="전자계약 서비스 준비중입니다" />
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

        <div className={styles.formContent}>
          <div className={styles.splitLayout}>
            {/* 왼쪽: 입력 폼 */}
            <div className={styles.inputSection}>
              <h3 className={styles.formSectionTitle}>계약 정보 수정</h3>
              <div className={styles.formFields}>
                {parsedTemplate?.variables
                  .filter((variable) => {
                    // 서명 관련 변수들은 개별 필드로 표시하지 않음
                    const signatureFields = ['signature', 'worker_signature', 'ceo_name', 'company_signature', 'employee_signature', 'employer_signature', 'user_signature'];
                    const shouldShow = !signatureFields.includes(variable.name);
                    console.log(`변수 ${variable.name} 필터링:`, shouldShow);
                    return shouldShow;
                  })
                  .sort((a, b) => {
                    // 표시할 순서 정의 (create 페이지와 동일)
                    const displayOrder = [
                      'name', 'year', 'month', 'day', 'workplace', 'salary', 'basic_salary',
                      'holiday_overtime_hours', 'overtime_hours', 'over_time', 'meal_allowance',
                      'position_allowance', 'total__salary', 'party_address', 'birth_date'
                    ];
                    
                    const indexA = displayOrder.indexOf(a.name);
                    const indexB = displayOrder.indexOf(b.name);
                    
                    // 순서에 없는 변수는 맨 뒤로
                    if (indexA === -1) return 1;
                    if (indexB === -1) return -1;
                    
                    return indexA - indexB;
                  })
                  .map((variable) => (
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
              
              {/* 주민등록증 등본/초본 업로드 */}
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
                    {!residentCertFull && residentCertFullUrl && (
                      <div className={styles.fileInfo}>
                        <span className={styles.fileName}>기존 파일</span>
                        <a
                          href={residentCertFullUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.fileLink}
                        >
                          보기
                        </a>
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
                    {!residentCertSummary && residentCertSummaryUrl && (
                      <div className={styles.fileInfo}>
                        <span className={styles.fileName}>기존 파일</span>
                        <a
                          href={residentCertSummaryUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.fileLink}
                        >
                          보기
                        </a>
                      </div>
                    )}
                  </div>
                </div>
                {uploading && (
                  <div className={styles.uploadingMessage}>파일 업로드 중...</div>
                )}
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
      </div>
    </div>
  );
}