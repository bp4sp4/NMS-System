"use client";

import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { useMaintenanceCheck } from "@/utils/maintenanceCheck";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { FileText, Plus, Eye, Download, Trash2, Edit, ExternalLink, Upload } from "lucide-react";
import styles from "./page.module.css";
import Pagination from "@/components/Pagination";
import ComingSoon from "@/components/ComingSoon";

interface Contract {
  id: string;
  template_name?: string;
  template_id: string;
  title?: string;
  form_data: { [key: string]: string };
  rendered_content: string;
  created_at: string;
  updated_at: string;
  created_by: string;
}

export default function ContractsPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const { MaintenanceGuard } = useMaintenanceCheck();

  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const pageSize = 6;


  useEffect(() => {
    // 사용자 인증이 완료된 후에만 계약서 로드
    if (user && !isLoading) {
      
      loadContracts();
    }
  }, [user, isLoading, currentPage]);

  // 계약서 목록 로드
  const loadContracts = async () => {
    try {
      setLoading(true);
     
      
      // 사용자가 없으면 로드하지 않음
      if (!user) {
        
        setError('사용자 정보가 없습니다.');
        return;
      }
      
      // Supabase 세션에서 토큰 가져오기
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session?.access_token) {
        
        // 사용자 정보를 쿠키에 저장
        document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;
        document.cookie = `userBranch=${encodeURIComponent(user.branch)}; path=/; max-age=3600`;
        
        // GET 요청으로 시도
        const response = await fetch(`/api/contracts?page=${currentPage}&pageSize=${pageSize}`, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json'
          }
        });
        
        if (response.ok) {
          const data = await response.json();
          // 파일 업로드로 만든 계약서(template_id가 "00000000-0000-0000-0000-000000000000")는 제외
          const filteredContracts = (data.contracts || []).filter((contract: Contract) => 
            contract.template_id !== "00000000-0000-0000-0000-000000000000"
          );
          setContracts(filteredContracts);
          setTotalCount(filteredContracts.length);
        } else {
          const errorData = await response.json().catch(() => ({ error: '알 수 없는 오류' }));
          console.log('API 오류 응답 (GET):', errorData);
          console.log('오류 세부사항:', errorData.details);
          
          if (response.status === 500) {
            setError(`서버 오류가 발생했습니다: ${errorData.details || errorData.error}`);
          } else {
            setError(errorData.error || `계약서를 불러오는 중 오류가 발생했습니다. (${response.status})`);
          }
        }
        return;
      }

      console.log('API 호출 시작: /api/contracts (세션 있음)');
      
      // 세션이 있는 경우 GET 요청
      const response = await fetch(`/api/contracts?page=${currentPage}&pageSize=${pageSize}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
          'Content-Type': 'application/json'
        }
      });
      
      if (response.ok) {
        const data = await response.json();
        // 파일 업로드로 만든 계약서(template_id가 "00000000-0000-0000-0000-000000000000")는 제외
        const filteredContracts = (data.contracts || []).filter((contract: Contract) => 
          contract.template_id !== "00000000-0000-0000-0000-000000000000"
        );
        setContracts(filteredContracts);
        setTotalCount(filteredContracts.length);
      } else if (response.status === 401) {
        setError('인증이 필요합니다.');
        router.push('/auth/login');
      } else {
        const errorData = await response.json().catch(() => ({ error: '알 수 없는 오류' }));
        setError(errorData.error || `계약서를 불러오는 중 오류가 발생했습니다. (${response.status})`);
        console.error('계약서 로드 오류 응답:', errorData);
      }
    } catch (error) {
      logger.error('계약서 로드 오류:', error);
      setError('계약서를 불러오는 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  // 페이지 변경 핸들러
  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  // 계약서 제목 생성 함수
  const generateContractTitle = (contract: Contract) => {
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

  if (isLoading) {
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

  return (
    <MaintenanceGuard>
    <div className={styles.container}>
      <Header />
      <div className={styles.content}>
        <div className={styles.header}>
          <h1 className={styles.title}>계약서 관리</h1>
          <p className={styles.subtitle}>
            생성된 계약서를 확인하고 관리하세요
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
            onClick={() => router.push('/contracts/create')}
          >
            <Plus size={16} />
            새 계약서 생성
          </button>
        </div>

        {(!contracts || contracts.length === 0) ? (
          <div className={styles.emptyState}>
            <FileText size={48} className={styles.emptyIcon} />
            <h3>생성된 계약서가 없습니다</h3>
            <p>새 계약서를 생성하여 시작하세요.</p>
            <button
              className={styles.createFirstBtn}
              onClick={() => router.push('/contracts/create')}
            >
              <Plus size={16} />
              첫 계약서 생성하기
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
                    <h3 className={styles.contractName}>{generateContractTitle(contract)}</h3>
                    <p className={styles.contractDate}>
                      {new Date(contract.created_at).toLocaleDateString('ko-KR', {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </p>
                  </div>
                </div>

                <div className={styles.contractContent}>
                  <div className={styles.contractPreview}>
                    <h4>입력된 정보:</h4>
                    <div className={styles.formDataList}>
                      {contract.form_data && Object.entries(contract.form_data)
                        .filter(([key]) => key !== 'annotations' && key !== 'fileName' && key !== 'fileType') // annotations, fileName, fileType 제외
                        .slice(0, 3)
                        .map(([key, value]) => {
                          // value가 객체나 배열인 경우 문자열로 변환
                          let displayValue: string = '';
                          if (value === null || value === undefined) {
                            displayValue = '';
                          } else if (typeof value === 'object') {
                            if (Array.isArray(value)) {
                              displayValue = `[${(value as any[]).length}개 항목]`;
                            } else {
                              displayValue = '[객체]';
                            }
                          } else {
                            displayValue = String(value);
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
                          key !== 'annotations' && key !== 'fileName' && key !== 'fileType'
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
                    onClick={() => router.push(`/contracts/document-editor?id=${contract.id}`)}
                    title="상세보기"
                  >
                    <ExternalLink size={16} />
                  </button>
                  <button
                    className={styles.actionBtn}
                    onClick={() => router.push(`/contracts/${contract.id}/edit`)}
                    title="수정"
                  >
                    <Edit size={16} />
                  </button>
                  <button
                    className={styles.actionBtn}
                    onClick={() => handleDeleteContract(contract.id)}
                    title="삭제"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 페이징 컴포넌트 */}
        {contracts && contracts.length > 0 && (
          <div className={styles.paginationContainer}>
            <Pagination
              currentPage={currentPage}
              totalPages={Math.ceil(totalCount / pageSize)}
              totalCount={totalCount}
              pageSize={pageSize}
              onPageChange={handlePageChange}
              showPageSizeSelector={false}
            />
          </div>
        )}
      </div>
    </div>
    </MaintenanceGuard>
  );
}
