"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { FileText, Plus, Eye, Download, Trash2, Edit, ExternalLink } from "lucide-react";
import styles from "./page.module.css";

interface Contract {
  id: string;
  template_name: string;
  template_id: string;
  form_data: { [key: string]: string };
  rendered_content: string;
  created_at: string;
  updated_at: string;
  created_by: string;
}

export default function ContractsPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user && !isLoading) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    loadContracts();
  }, []);

  // 계약서 목록 로드
  const loadContracts = async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/contracts');
      if (response.ok) {
        const data = await response.json();
        setContracts(data.contracts || []);
      }
    } catch (error) {
      logger.error('계약서 로드 오류:', error);
      setError('계약서를 불러오는 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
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
      
      // 서버에서 PDF 생성
      const response = await fetch('/api/contracts/generate-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          content: contract.rendered_content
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
      a.download = `${contract.template_name}_${new Date(contract.created_at).toISOString().split('T')[0]}.pdf`;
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

  if (isLoading && (!contracts || contracts.length === 0)) {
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
          <h1 className={styles.title}>📄 계약서 관리</h1>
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
                    <h3 className={styles.contractName}>{contract.template_name}</h3>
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
                      {contract.form_data && Object.entries(contract.form_data).slice(0, 3).map(([key, value]) => (
                        <div key={key} className={styles.formDataItem}>
                          <span className={styles.formDataKey}>{key}:</span>
                          <span className={styles.formDataValue}>{value}</span>
                        </div>
                      ))}
                      {contract.form_data && Object.keys(contract.form_data).length > 3 && (
                        <div className={styles.moreData}>
                          +{Object.keys(contract.form_data).length - 3}개 더...
                        </div>
                      )}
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
                    onClick={() => handleDownloadPDF(contract)}
                    title="PDF 다운로드"
                    disabled={loading}
                  >
                    <Download size={16} />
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
      </div>
    </div>
  );
}
