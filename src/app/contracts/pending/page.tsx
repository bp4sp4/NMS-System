"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { FileText, Clock, CheckCircle, XCircle, ArrowRight, Eye } from "lucide-react";
import { isAdmin } from "@/lib/contractPermissions";
import styles from "./page.module.css";

interface Contract {
  id: string;
  title: string;
  template_id: string;
  form_data: any;
  rendered_content: string;
  status: string;
  created_at: string;
  updated_at: string;
  assignment_id: string;
  assignment_status: string;
  assigned_at: string;
  submitted_at?: string;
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

export default function PendingContractsPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  const [contracts, setContracts] = useState<Contract[]>([]);
  const [submittedContracts, setSubmittedContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user && !isLoading) {
      loadPendingContracts();
      loadSubmittedContracts();
    }
  }, [user, isLoading]);

  const loadPendingContracts = async () => {
    try {
      setError(null);

      const response = await fetch("/api/contracts/pending", {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include", // 쿠키 포함하여 인증 통과
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "계약서를 불러올 수 없습니다.");
      }

      const data = await response.json();
      setContracts(data.contracts || []);
    } catch (err) {
      logger.error("계약서 로드 오류:", err);
      setError(err instanceof Error ? err.message : "계약서를 불러오는 중 오류가 발생했습니다.");
    }
  };

  const loadSubmittedContracts = async () => {
    try {
      const response = await fetch("/api/contracts/my?status=completed", {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include", // 쿠키 포함
      });

      if (response.ok) {
        const data = await response.json();
        setSubmittedContracts(data.contracts || []);
      }
    } catch (err) {
      logger.error("제출된 계약서 로드 오류:", err);
    } finally {
      setLoading(false);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed":
        return <CheckCircle size={20} className={styles.statusIconCompleted} />;
      case "rejected":
        return <XCircle size={20} className={styles.statusIconRejected} />;
      case "in_progress":
        return <Clock size={20} className={styles.statusIconInProgress} />;
      default:
        return <Clock size={20} className={styles.statusIconPending} />;
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case "pending":
        return "대기중";
      case "in_progress":
        return "진행중";
      case "completed":
        return "완료";
      case "rejected":
        return "거부됨";
      default:
        return status;
    }
  };

  const handleContractClick = (contract: Contract) => {
    router.push(`/contracts/${contract.id}/write`);
  };

  const handleViewDetail = (contract: Contract, e: React.MouseEvent) => {
    e.stopPropagation();
    router.push(`/contracts/${contract.id}`);
  };

  if (isLoading || !user) {
    return (
      <div className={styles.loading}>
        <div className={styles.spinner}></div>
        <p>로딩 중...</p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Header />
      <div className={styles.content}>
        <div className={styles.header}>
          <div>
            <h1 className={styles.title}>전자계약 관리</h1>
            <p className={styles.subtitle}>
              할당된 계약서를 작성하고 제출하세요
            </p>
          </div>
        </div>

        {error && (
          <div className={styles.errorAlert}>
            <p>{error}</p>
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        {loading ? (
          <div className={styles.loading}>계약서를 불러오는 중...</div>
        ) : (
          <>
            {/* 작성해야 할 계약서 섹션 */}
            <div style={{ marginBottom: '2rem' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '1rem', color: '#1f2937' }}>
                작성해야 할 전자계약
              </h2>
              {contracts.length === 0 ? (
                <div className={styles.emptyState}>
                  <FileText size={48} className={styles.emptyIcon} />
                  <h3>아직 작성할 전자계약이 없습니다</h3>
                  <p>어드민이 계약서를 지정하지 않았습니다.</p>
                </div>
              ) : (
                <div className={styles.contractsGrid}>
                  {contracts.map((contract) => (
                    <div
                      key={contract.id}
                      className={styles.contractCard}
                      onClick={() => handleContractClick(contract)}
                    >
                      <div className={styles.contractHeader}>
                        <div className={styles.contractIcon}>
                          <FileText size={24} />
                        </div>
                        <div className={styles.contractInfo}>
                          <h3 className={styles.contractName}>{contract.title}</h3>
                          <p className={styles.contractDate}>
                            할당일: {new Date(contract.assigned_at).toLocaleDateString("ko-KR", {
                              year: "numeric",
                              month: "long",
                              day: "numeric",
                            })}
                          </p>
                        </div>
                      </div>

                      <div className={styles.contractContent}>
                        {contract.template && (
                          <div className={styles.templateInfo}>
                            <span className={styles.templateLabel}>템플릿:</span>
                            <span className={styles.templateName}>{contract.template.name}</span>
                          </div>
                        )}
                        <div className={styles.statusInfo}>
                          {getStatusIcon(contract.assignment_status)}
                          <span className={styles.statusText}>
                            {getStatusText(contract.assignment_status)}
                          </span>
                        </div>
                      </div>

                      <div className={styles.contractActions}>
                        <button
                          className={styles.actionBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleViewDetail(contract, e);
                          }}
                          style={{ marginRight: '0.5rem', backgroundColor: '#6b7280' }}
                        >
                          <Eye size={16} />
                          상세보기
                        </button>
                        <button
                          className={styles.actionBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleContractClick(contract);
                          }}
                        >
                          {contract.assignment_status === "completed" ? "수정하기" : "작성하기"}
                          <ArrowRight size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 제출된 계약서 섹션 */}
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '1rem', color: '#1f2937' }}>
                제출된 전자계약
              </h2>
              {submittedContracts.length === 0 ? (
                <div className={styles.emptyState}>
                  <FileText size={48} className={styles.emptyIcon} />
                  <h3>제출된 계약서가 없습니다</h3>
                  <p>작성 완료된 계약서가 없습니다.</p>
                </div>
              ) : (
                <div className={styles.contractsGrid}>
                  {submittedContracts.map((contract) => (
                    <div
                      key={contract.id}
                      className={styles.contractCard}
                      onClick={() => handleViewDetail(contract, {} as React.MouseEvent)}
                    >
                      <div className={styles.contractHeader}>
                        <div className={styles.contractIcon}>
                          <FileText size={24} />
                        </div>
                        <div className={styles.contractInfo}>
                          <h3 className={styles.contractName}>{contract.title}</h3>
                          <p className={styles.contractDate}>
                            {contract.submitted_at 
                              ? `제출일: ${new Date(contract.submitted_at).toLocaleDateString("ko-KR", {
                                  year: "numeric",
                                  month: "long",
                                  day: "numeric",
                                })}`
                              : `할당일: ${new Date(contract.assigned_at).toLocaleDateString("ko-KR", {
                                  year: "numeric",
                                  month: "long",
                                  day: "numeric",
                                })}`
                            }
                          </p>
                        </div>
                      </div>

                      <div className={styles.contractContent}>
                        {contract.template && (
                          <div className={styles.templateInfo}>
                            <span className={styles.templateLabel}>템플릿:</span>
                            <span className={styles.templateName}>{contract.template.name}</span>
                          </div>
                        )}
                        {contract.assigned_user && isAdmin(user) && (
                          <div className={styles.templateInfo} style={{ marginTop: '0.5rem' }}>
                            <span className={styles.templateLabel}>제출자:</span>
                            <span className={styles.templateName}>
                              {contract.assigned_user.name} ({contract.assigned_user.branch})
                            </span>
                          </div>
                        )}
                        <div className={styles.statusInfo}>
                          {getStatusIcon(contract.assignment_status)}
                          <span className={styles.statusText}>
                            {getStatusText(contract.assignment_status)}
                          </span>
                        </div>
                      </div>

                      <div className={styles.contractActions}>
                        <button
                          className={styles.actionBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleViewDetail(contract, e);
                          }}
                          style={{ marginRight: '0.5rem', backgroundColor: '#6b7280' }}
                        >
                          <Eye size={16} />
                          상세보기
                        </button>
                        <button
                          className={styles.actionBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleContractClick(contract);
                          }}
                        >
                          수정하기
                          <ArrowRight size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}


