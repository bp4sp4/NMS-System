"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { FileText, Download, Eye, Filter, CheckCircle, Clock, XCircle } from "lucide-react";
import styles from "./page.module.css";

interface Contract {
  id: string;
  title: string;
  template_id: string;
  form_data: any;
  rendered_content: string;
  status: string;
  submitted_at?: string;
  created_at: string;
  updated_at: string;
  assignment_id: string;
  assignment_status: string;
  assigned_at: string;
  completed_at?: string;
  template?: {
    id: string;
    name: string;
    description: string;
  };
}

export default function MyContractsPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("");

  // userId 쿠키를 확실히 갱신하여 API가 최신 사용자 기준으로 인증하도록 보조
  const ensureUserCookie = () => {
    if (typeof document === "undefined" || !user) return;
    const maxAge = 60 * 60 * 24; // 24h
    document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=${maxAge}; sameSite=Lax`;
  };

  useEffect(() => {
    if (user && !isLoading) {
      ensureUserCookie();
      loadMyContracts();
    }
  }, [user, isLoading, statusFilter]);

  const loadMyContracts = async () => {
    try {
      setLoading(true);
      setError(null);

      const params = new URLSearchParams();
      if (statusFilter) {
        params.append("status", statusFilter);
      }

      const response = await fetch(`/api/contracts/my?${params.toString()}`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include", // Supabase 쿠키 및 userId 쿠키 포함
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
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async (contract: Contract) => {
    try {
      const response = await fetch(`/api/contracts/${contract.id}/pdf`, {
        method: "GET",
      });

      if (!response.ok) {
        throw new Error("PDF 다운로드에 실패했습니다.");
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${contract.title}_${new Date(contract.created_at).toISOString().split("T")[0]}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      logger.error("PDF 다운로드 오류:", err);
      alert("PDF 다운로드 중 오류가 발생했습니다.");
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
          <h1 className={styles.title}>내 전자계약</h1>
          <p className={styles.subtitle}>작성한 모든 계약서를 확인하세요</p>
        </div>

        {/* 필터 */}
        <div className={styles.filters}>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={styles.filterSelect}
          >
            <option value="">전체 상태</option>
            <option value="pending">대기중</option>
            <option value="in_progress">진행중</option>
            <option value="completed">완료</option>
            <option value="rejected">거부됨</option>
          </select>
        </div>

        {error && (
          <div className={styles.errorAlert}>
            <p>{error}</p>
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        {loading ? (
          <div className={styles.loading}>계약서를 불러오는 중...</div>
        ) : contracts.length === 0 ? (
          <div className={styles.emptyState}>
            <FileText size={48} className={styles.emptyIcon} />
            <h3>계약서가 없습니다</h3>
            <p>작성한 계약서가 없습니다.</p>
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
                  {contract.submitted_at && (
                    <div className={styles.submittedDate}>
                      제출일: {new Date(contract.submitted_at).toLocaleDateString("ko-KR", {
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                      })}
                    </div>
                  )}
                </div>

                <div className={styles.contractActions}>
                  <button
                    className={styles.actionBtn}
                    onClick={() => router.push(`/contracts/${contract.id}`)}
                  >
                    <Eye size={16} />
                    상세보기
                  </button>
                  <button
                    className={styles.actionBtn}
                    onClick={() => handleDownload(contract)}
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
  );
}


