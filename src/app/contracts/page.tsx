"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { useMaintenanceCheck } from "@/utils/maintenanceCheck";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { getContracts } from "@/lib/contract";
import { FileText, Plus, Eye, Download, Trash2, Edit, ExternalLink, Upload } from "lucide-react";
import styles from "./page.module.css";
import { isAdmin } from "@/lib/contractPermissions";

interface Contract {
  id: string;
  template_name?: string;
  template_id: string;
  title?: string;
  form_data: { [key: string]: string };
  rendered_content: string;
  created_at: string;
  updated_at: string;
  created_by?: string;
  submitted_at?: string;
  assignment_status?: string;
  assigned_user?: {
    id: string;
    name: string;
    email: string;
    branch: string;
  };
  assigner?: {
    id: string;
    name: string;
    email: string;
  };
  template?: {
    id: string;
    name: string;
    description: string;
  };
}

export default function ContractsPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const { MaintenanceGuard } = useMaintenanceCheck();

  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasPendingContracts, setHasPendingContracts] = useState(false);
  const [checkingPending, setCheckingPending] = useState(true);

  // 제출된 계약서 목록 로드 (useCallback으로 메모이제이션)
  // 클라이언트에서 필터링: 제출된 계약서만, 경영지원본부/대표이사/마스터는 전체 제출된 계약서
  const loadContracts = useCallback(async () => {
    try {
      setLoading(true);
      
      if (!user) {
        setError('사용자 정보가 없습니다.');
        setContracts([]);
        return;
      }

      // 내 계약서 조회 후 제출된 것만 필터
      const myContractsResult = await getContracts(user.id);
      const mySubmitted: Contract[] = myContractsResult.success && myContractsResult.data
        ? myContractsResult.data
            .filter((c: any) => c.submitted_at != null)
            .map((c: any) => ({
              id: c.id,
              template_id: c.template_id || '',
              title: c.title || '',
              form_data: c.contract_data || {},
              rendered_content: '',
              created_at: c.created_at,
              updated_at: c.updated_at,
              submitted_at: c.submitted_at,
              template_name: c.template?.name,
            }))
        : [];

      // 경영지원본부/대표이사/마스터
      const hasManagementPermission =
        user.branch === "경영지원본부" ||
        user.branch === "대표이사" ||
        user.is_super_admin === true ||
        user.name === "양병웅";

      if (hasManagementPermission) {
        const allContractsResult = await getContracts(null);
        const allSubmitted: Contract[] = allContractsResult.success && allContractsResult.data
          ? allContractsResult.data
              .filter((c: any) => c.submitted_at != null)
              .map((c: any) => ({
                id: c.id,
                template_id: c.template_id || '',
                title: c.title || '',
                form_data: c.contract_data || {},
                rendered_content: '',
                created_at: c.created_at,
                updated_at: c.updated_at,
                submitted_at: c.submitted_at,
                template_name: c.template?.name,
              }))
          : [];
        setContracts(allSubmitted);
      } else {
        setContracts(mySubmitted);
      }
    } catch (error) {
      logger.error('계약서 로드 오류:', error);
      setError('계약서를 불러오는 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  // pending 계약서 확인
  const checkPendingContracts = useCallback(async () => {
    if (!user || isLoading) return;
    
    try {
      const response = await fetch("/api/contracts/pending", {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include", // 쿠키 포함하여 할당 여부 정확히 확인
      });

      if (response.ok) {
        const data = await response.json();
        const pendingCount = data.contracts?.length || 0;
        setHasPendingContracts(pendingCount > 0);
        
        // pending 계약서가 있으면 자동으로 pending 페이지로 리다이렉트
        if (pendingCount > 0) {
          router.push('/contracts/pending');
          return;
        }
      }
    } catch (err) {
      logger.error('Pending 계약서 확인 오류:', err);
    } finally {
      setCheckingPending(false);
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    // 사용자 인증이 완료된 후에만 pending 확인
    if (user && !isLoading) {
      checkPendingContracts();
    }
  }, [user, isLoading, checkPendingContracts]);

  useEffect(() => {
    // pending이 없고 확인이 완료되었을 때만 제출된 계약서 로드
    if (user && !isLoading && !checkingPending && !hasPendingContracts) {
      loadContracts();
    }
  }, [user, isLoading, checkingPending, hasPendingContracts, loadContracts]);


  // 계약서 제목 생성 함수
  const generateContractTitle = (contract: Contract) => {
    // title이 있으면 우선 사용
    if (contract.title) {
      return contract.title;
    }
    // template_name이 있으면 사용
    if (contract.template_name) {
      return contract.template_name;
    }
    // form_data에서 이름을 찾아서 생성
    const name = contract.form_data?.name || contract.form_data?.worker_name || '근로자';
    return `${name} 근로계약서`;
  };

  // 계약서 삭제
  const handleDeleteContract = async (contractId: string) => {
    if (!confirm('정말로 이 계약서를 삭제하시겠습니까?')) return;

    try {
      const response = await fetch(`/api/contracts/${contractId}`, {
        method: 'DELETE'
      });

      if (response.ok) {
        alert('계약서가 삭제되었습니다.');
        loadContracts();
      } else {
        throw new Error('계약서 삭제에 실패했습니다.');
      }
    } catch (error) {
      logger.error('계약서 삭제 오류:', error);
      alert('계약서 삭제 중 오류가 발생했습니다.');
    }
  };

  // PDF 다운로드 (서버 사이드 생성)
  const handleDownloadPDF = async (contract: Contract) => {
    try {
      setLoading(true);
      
      // Supabase 클라이언트에서 토큰 가져오기
      const { data: { session } } = await supabase.auth.getSession();
      
      const headers: { [key: string]: string } = {};
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }

      // 새로운 PDF API 엔드포인트 사용
      const response = await fetch(`/api/contracts/${contract.id}/pdf`, {
        method: 'GET',
        headers
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'PDF 생성에 실패했습니다.');
      }

      // PDF 파일 다운로드
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = `${contract.title || contract.template_name || '계약서'}_${new Date(contract.created_at).toISOString().split('T')[0]}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

    } catch (error) {
      logger.error('PDF 다운로드 오류:', error);
      alert(`PDF 다운로드 중 오류가 발생했습니다: ${error instanceof Error ? error.message : '알 수 없는 오류'}`);
    } finally {
      setLoading(false);
    }
  };

  if (isLoading || checkingPending) {
    return (
      <div className={styles.loading}>
        <div className={styles.loadingSpinner}></div>
        <p>로딩 중...</p>
      </div>
    );
  }

  // pending 계약서가 있으면 리다이렉트 중이므로 아무것도 렌더링하지 않음
  if (hasPendingContracts) {
    return null;
  }

  return (
    <MaintenanceGuard>
    <div className={styles.container}>
      <Header />
      <div className={styles.content}>
        <div className={styles.header}>
          <h1 className={styles.title}>제출된 전자계약</h1>
          <p className={styles.subtitle}>
            작성 완료된 계약서를 확인하세요
          </p>
        </div>

        {error && (
          <div className={styles.errorAlert}>
            <p>{error}</p>
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        <div className={styles.actionsSection}>
          <button
            className={styles.createBtn}
            onClick={() => router.push('/contracts/pending')}
            style={{ marginRight: '0.75rem', backgroundColor: '#10b981' }}
          >
            <FileText size={16} />
            작성해야 할 계약서 보기
          </button>
          {isAdmin(user) && (
            <button
              className={styles.createBtn}
              onClick={() => router.push('/contracts/create-assign')}
            >
              <Plus size={16} />
              계약서 생성 및 할당
            </button>
          )}
        </div>

        {(!contracts || contracts.length === 0) ? (
          <div className={styles.emptyState}>
            <FileText size={48} className={styles.emptyIcon} />
            <h3>제출된 계약서가 없습니다</h3>
            <p>작성 완료된 계약서가 없습니다.</p>
            <button
              className={styles.createFirstBtn}
              onClick={() => router.push('/contracts/pending')}
            >
              <FileText size={16} />
              작성해야 할 계약서 보기
            </button>
          </div>
        ) : (
          <div className={styles.contractsGrid}>
            {contracts.map((contract) => (
              <div key={contract.id} className={styles.contractCard}>
                <div className={styles.contractHeader}>
                  <div className={styles.contractIcon}>
                    <FileText size={24} />
                  </div>
                  <div className={styles.contractInfo}>
                    <h3 className={styles.contractName}>{contract.title || generateContractTitle(contract)}</h3>
                    <p className={styles.contractDate}>
                      제출일: {contract.submitted_at 
                        ? new Date(contract.submitted_at).toLocaleDateString('ko-KR', {
                            year: 'numeric',
                            month: 'long',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })
                        : new Date(contract.created_at).toLocaleDateString('ko-KR', {
                            year: 'numeric',
                            month: 'long',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })
                      }
                    </p>
                  </div>
                </div>

                <div className={styles.contractContent}>
                  <div className={styles.contractPreview}>
                    {/* 템플릿 정보 */}
                    {contract.template_name && (
                      <div className={styles.formDataItem}>
                        <span className={styles.formDataKey}>템플릿:</span>
                        <span className={styles.formDataValue}>{contract.template_name}</span>
                      </div>
                    )}
                    
                    {/* 제출자 정보 (어드민만 표시) */}
                    {contract.assigned_user && isAdmin(user) && (
                      <div className={styles.formDataItem}>
                        <span className={styles.formDataKey}>제출자:</span>
                        <span className={styles.formDataValue}>
                          {contract.assigned_user.name} ({contract.assigned_user.branch})
                        </span>
                      </div>
                    )}
                    
                    {/* 서명 개수 */}
                    {contract.form_data?.annotations && (() => {
                      try {
                        const annotations = typeof contract.form_data.annotations === 'string' 
                          ? JSON.parse(contract.form_data.annotations) 
                          : contract.form_data.annotations;
                        const signatureCount = Array.isArray(annotations) 
                          ? annotations.filter((ann: any) => ann.type === 'signature').length 
                          : 0;
                        if (signatureCount > 0) {
                          return (
                            <div className={styles.formDataItem}>
                              <span className={styles.formDataKey}>서명:</span>
                              <span className={styles.formDataValue}>{signatureCount}개</span>
                            </div>
                          );
                        }
                      } catch (e) {
                        // 파싱 오류 무시
                      }
                      return null;
                    })()}
                    
                    {/* 마지막 수정일 (생성일과 다를 때만) */}
                    {contract.updated_at && contract.updated_at !== contract.created_at && (
                      <div className={styles.formDataItem}>
                        <span className={styles.formDataKey}>수정일:</span>
                        <span className={styles.formDataValue}>
                          {new Date(contract.updated_at).toLocaleDateString('ko-KR', {
                            month: 'long',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </span>
                      </div>
                    )}
                    
                    <h4 style={{ marginTop: '0.75rem', marginBottom: '0.5rem' }}>입력된 정보:</h4>
                    <div className={styles.formDataList}>
                      {contract.form_data && Object.entries(contract.form_data)
                        .filter(([key]) => {
                          // 중요한 필드 우선 표시
                          const importantKeys = ['name', 'worker_name', 'ceo_name', 'company_name', 'date', 'amount', 'price'];
                          return key !== 'annotations' && key !== 'fileName' && key !== 'fileType' && key !== 'signature';
                        })
                        .sort(([keyA], [keyB]) => {
                          // 중요한 필드를 먼저 정렬
                          const importantKeys = ['name', 'worker_name', 'ceo_name', 'company_name', 'date', 'amount', 'price'];
                          const indexA = importantKeys.indexOf(keyA);
                          const indexB = importantKeys.indexOf(keyB);
                          if (indexA !== -1 && indexB !== -1) return indexA - indexB;
                          if (indexA !== -1) return -1;
                          if (indexB !== -1) return 1;
                          return 0;
                        })
                        .slice(0, 3)
                        .map(([key, value]) => {
                          // value가 객체나 배열인 경우 문자열로 변환
                          let displayValue: string = '';
                          if (value === null || value === undefined || value === '') {
                            displayValue = '(없음)';
                          } else if (typeof value === 'object') {
                            if (Array.isArray(value)) {
                              displayValue = `[${(value as any[]).length}개 항목]`;
                            } else {
                              displayValue = '[객체]';
                            }
                          } else {
                            displayValue = String(value);
                            // 너무 긴 값은 자르기
                            if (displayValue.length > 30) {
                              displayValue = displayValue.substring(0, 30) + '...';
                            }
                          }
                          return (
                            <div key={key} className={styles.formDataItem}>
                              <span className={styles.formDataKey}>{key}:</span>
                              <span className={styles.formDataValue}>{displayValue}</span>
                            </div>
                          );
                        })}
                      {contract.form_data && (() => {
                        const filteredKeys = Object.keys(contract.form_data).filter(key => 
                          key !== 'annotations' && key !== 'fileName' && key !== 'fileType' && key !== 'signature'
                        );
                        return filteredKeys.length > 3 && (
                          <div className={styles.moreData}>
                            +{filteredKeys.length - 3}개 더...
                          </div>
                        );
                      })()}
                      {!contract.form_data && (
                        <div className={styles.noData}>
                          입력된 정보가 없습니다.
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className={styles.contractActions}>
                  <button
                    className={styles.actionBtn}
                    onClick={() => router.push(`/contracts/${contract.id}`)}
                    title="상세보기"
                  >
                    <Eye size={16} />
                    상세보기
                  </button>
                  <button
                    className={styles.actionBtn}
                    onClick={() => router.push(`/contracts/${contract.id}/write`)}
                    title="수정하기"
                    style={{ backgroundColor: '#3b82f6' }}
                  >
                    <Edit size={16} />
                    수정하기
                  </button>
                  <button
                    className={styles.actionBtn}
                    onClick={() => handleDownloadPDF(contract)}
                    title="다운로드"
                  >
                    <Download size={16} />
                    다운로드
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

      </div>
    </div>
    </MaintenanceGuard>
  );
}
