"use client";

import { useState, useEffect } from "react";
import { logger } from "@/lib/logger";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import {
  getContracts,
  getPendingContracts,
  deleteContract,
} from "@/lib/contract";
import type { Contract } from "@/types/contract";
import {
  FileText,
  Plus,
  Clock,
  CheckCircle,
  XCircle,
  Edit,
  Trash2,
  Search,
  Filter,
} from "lucide-react";
import styles from "./page.module.css";

export default function ContractsPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  const [contracts, setContracts] = useState<Contract[]>([]);
  const [pendingContracts, setPendingContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"my" | "pending">("my");
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    if (user) {
      loadContracts();
    }
  }, [user]);

  const loadContracts = async () => {
    setLoading(true);
    setError(null);

    try {
      // 내 계약서 로드
      const myContractsResult = await getContracts(user?.id);
      if (myContractsResult.success && myContractsResult.data) {
        setContracts(myContractsResult.data);
      }

      // 승인 대기 계약서 로드
      const pendingResult = await getPendingContracts(user?.id);
      if (pendingResult.success && pendingResult.data) {
        setPendingContracts(pendingResult.data);
      }
    } catch (error) {
      logger.error("계약서 로드 오류:", error);
      setError("계약서를 불러오는데 실패했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteContract = async (
    contractId: string,
    e: React.MouseEvent
  ) => {
    e.stopPropagation(); // 카드 클릭 이벤트 방지

    if (!confirm("정말로 이 계약서를 삭제하시겠습니까?")) {
      return;
    }

    try {
      const result = await deleteContract(contractId, user?.id);
      if (result.success) {
        alert("계약서가 삭제되었습니다.");
        loadContracts(); // 목록 새로고침
      } else {
        alert(result.error || "계약서 삭제에 실패했습니다.");
      }
    } catch (error) {
      logger.error("계약서 삭제 오류:", error);
      alert("계약서 삭제 중 오류가 발생했습니다.");
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "draft":
        return <FileText size={20} className={styles.statusDraft} />;
      case "pending":
        return <Clock size={20} className={styles.statusPending} />;
      case "approved":
        return <CheckCircle size={20} className={styles.statusApproved} />;
      case "rejected":
        return <XCircle size={20} className={styles.statusRejected} />;
      case "signed":
        return <CheckCircle size={20} className={styles.statusSigned} />;
      case "active":
        return <CheckCircle size={20} className={styles.statusActive} />;
      case "expired":
        return <XCircle size={20} className={styles.statusExpired} />;
      case "cancelled":
        return <XCircle size={20} className={styles.statusCancelled} />;
      default:
        return <FileText size={20} />;
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case "draft":
        return "임시저장";
      case "pending":
        return "승인대기";
      case "approved":
        return "승인됨";
      case "rejected":
        return "반려됨";
      case "signed":
        return "서명완료";
      case "active":
        return "계약진행중";
      case "expired":
        return "계약만료";
      case "cancelled":
        return "계약취소";
      default:
        return status;
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("ko-KR", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("ko-KR", {
      style: "currency",
      currency: "KRW",
    }).format(amount);
  };

  const filteredContracts = contracts.filter(
    (contract) =>
      contract.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      contract.customer_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      contract.contract_type.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredPendingContracts = pendingContracts.filter(
    (contract) =>
      contract.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      contract.customer_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      contract.contract_type.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (isLoading || loading) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.loadingContainer}>
          <div className={styles.loading}>계약서를 불러오는 중...</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.errorContainer}>
          <div className={styles.error}>
            <h2>오류가 발생했습니다</h2>
            <p>{error}</p>
            <button className={styles.retryButton} onClick={loadContracts}>
              다시 시도
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Header />

      <main className={styles.main}>
        <div className={styles.header}>
          <h1 className={styles.title}>전자계약</h1>
          <button
            className={styles.createButton}
            onClick={() => router.push("/contracts/create")}
          >
            <Plus size={20} />
            계약서 작성
          </button>
        </div>

        <div className={styles.tabs}>
          <button
            className={`${styles.tab} ${
              activeTab === "my" ? styles.active : ""
            }`}
            onClick={() => setActiveTab("my")}
          >
            내 계약서 ({contracts.length})
          </button>
          <button
            className={`${styles.tab} ${
              activeTab === "pending" ? styles.active : ""
            }`}
            onClick={() => setActiveTab("pending")}
          >
            승인 대기 ({pendingContracts.length})
          </button>
        </div>

        <div className={styles.searchSection}>
          <div className={styles.searchBox}>
            <Search size={20} className={styles.searchIcon} />
            <input
              type="text"
              placeholder="계약서 제목, 고객명, 계약유형으로 검색..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={styles.searchInput}
            />
          </div>
        </div>

        <div className={styles.content}>
          {activeTab === "my" ? (
            <div className={styles.contractList}>
              {filteredContracts.length === 0 ? (
                <div className={styles.emptyState}>
                  <FileText size={48} className={styles.emptyIcon} />
                  <h3>계약서가 없습니다</h3>
                  <p>새로운 계약서를 작성해보세요.</p>
                  <button
                    className={styles.createButton}
                    onClick={() => router.push("/contracts/create")}
                  >
                    <Plus size={20} />
                    계약서 작성
                  </button>
                </div>
              ) : (
                filteredContracts.map((contract) => (
                  <div
                    key={contract.id}
                    className={styles.contractCard}
                    onClick={() => router.push(`/contracts/${contract.id}`)}
                    style={{ cursor: "pointer" }}
                  >
                    <div className={styles.contractHeader}>
                      <div className={styles.contractInfo}>
                        <h3 className={styles.contractTitle}>
                          {contract.title}
                        </h3>
                        <div className={styles.contractMeta}>
                          <span className={styles.contractNumber}>
                            {contract.contract_number}
                          </span>
                          <span className={styles.contractType}>
                            {contract.contract_type}
                          </span>
                        </div>
                      </div>
                      <div className={styles.contractStatus}>
                        {getStatusIcon(contract.status)}
                        <span className={styles.statusText}>
                          {getStatusText(contract.status)}
                        </span>
                      </div>
                    </div>

                    <div className={styles.contractDetails}>
                      <div className={styles.detailRow}>
                        <span className={styles.detailLabel}>고객명:</span>
                        <span className={styles.detailValue}>
                          {contract.customer_name}
                        </span>
                      </div>
                      <div className={styles.detailRow}>
                        <span className={styles.detailLabel}>계약금액:</span>
                        <span className={styles.detailValue}>
                          {formatCurrency(contract.contract_amount)}
                        </span>
                      </div>
                      <div className={styles.detailRow}>
                        <span className={styles.detailLabel}>작성일:</span>
                        <span className={styles.detailValue}>
                          {formatDate(contract.created_at)}
                        </span>
                      </div>
                      {contract.effective_date && (
                        <div className={styles.detailRow}>
                          <span className={styles.detailLabel}>계약기간:</span>
                          <span className={styles.detailValue}>
                            {formatDate(contract.effective_date)}
                            {contract.expiry_date &&
                              ` ~ ${formatDate(contract.expiry_date)}`}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className={styles.contractActions}>
                      <button
                        className={styles.actionButton}
                        onClick={(e) => {
                          e.stopPropagation();
                          router.push(`/contracts/${contract.id}/edit`);
                        }}
                      >
                        <Edit size={16} />
                        수정
                      </button>
                      <button
                        className={`${styles.actionButton} ${styles.deleteButton}`}
                        onClick={(e) => handleDeleteContract(contract.id, e)}
                      >
                        <Trash2 size={16} />
                        삭제
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className={styles.contractList}>
              {filteredPendingContracts.length === 0 ? (
                <div className={styles.emptyState}>
                  <Clock size={48} className={styles.emptyIcon} />
                  <h3>승인 대기 중인 계약서가 없습니다</h3>
                  <p>승인을 기다리는 계약서가 없습니다.</p>
                </div>
              ) : (
                filteredPendingContracts.map((contract) => (
                  <div key={contract.id} className={styles.contractCard}>
                    <div className={styles.contractHeader}>
                      <div className={styles.contractInfo}>
                        <h3 className={styles.contractTitle}>
                          {contract.title}
                        </h3>
                        <div className={styles.contractMeta}>
                          <span className={styles.contractNumber}>
                            {contract.contract_number}
                          </span>
                          <span className={styles.contractType}>
                            {contract.contract_type}
                          </span>
                        </div>
                      </div>
                      <div className={styles.contractStatus}>
                        {getStatusIcon(contract.status)}
                        <span className={styles.statusText}>
                          {getStatusText(contract.status)}
                        </span>
                      </div>
                    </div>

                    <div className={styles.contractDetails}>
                      <div className={styles.detailRow}>
                        <span className={styles.detailLabel}>신청자:</span>
                        <span className={styles.detailValue}>
                          {contract.applicant_name || "신청자"}
                        </span>
                      </div>
                      <div className={styles.detailRow}>
                        <span className={styles.detailLabel}>고객명:</span>
                        <span className={styles.detailValue}>
                          {contract.customer_name}
                        </span>
                      </div>
                      <div className={styles.detailRow}>
                        <span className={styles.detailLabel}>계약금액:</span>
                        <span className={styles.detailValue}>
                          {formatCurrency(contract.contract_amount)}
                        </span>
                      </div>
                      <div className={styles.detailRow}>
                        <span className={styles.detailLabel}>제출일:</span>
                        <span className={styles.detailValue}>
                          {formatDate(contract.created_at)}
                        </span>
                      </div>
                    </div>

                    <div className={styles.contractActions}>
                      <button
                        className={styles.actionButton}
                        onClick={() => router.push(`/contracts/${contract.id}`)}
                      >
                        <CheckCircle size={16} />
                        승인하기
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
