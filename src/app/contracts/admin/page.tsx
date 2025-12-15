"use client";

import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { FileText, Download, Trash2, Eye, Search, Filter, Plus, ChevronDown } from "lucide-react";
import { isManagementSupport, isAdmin } from "@/lib/contractPermissions";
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

export default function AdminContractsPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [isUserFilterOpen, setIsUserFilterOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const userFilterRef = useRef<HTMLDivElement>(null);
  const [totalPages, setTotalPages] = useState(1);
  const pageSize = 5;

  useEffect(() => {
    if (user && !isLoading) {
      // 권한 체크: 어드민 또는 경영지원본부만 접근
      if (!isManagementSupport(user) && !isAdmin(user)) {
        router.push("/contracts");
        return;
      }
      loadContracts();
    }
  }, [user, isLoading, router, currentPage, selectedUsers]);

  const loadContracts = async () => {
    try {
      setLoading(true);
      setError(null);

      const params = new URLSearchParams({
        page: currentPage.toString(),
        pageSize: pageSize.toString(),
      });

      if (selectedUsers.length > 0) {
        // 다중 사용자 필터는 첫 번째 사용자만 API에 전달 (API가 단일 사용자만 지원)
        params.append("assigned_to", selectedUsers[0]);
      }

      const response = await fetch(`/api/contracts/admin?${params.toString()}`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include", // 쿠키 포함 (userId/Supabase)
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "계약서를 불러올 수 없습니다.");
      }

      const data = await response.json();
      setContracts(data.contracts || []);
      setTotalPages(data.totalPages || 1);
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

  const handleDelete = async (contractId: string) => {
    if (!confirm("정말로 이 계약서를 삭제하시겠습니까?")) return;

    try {
      const response = await fetch(`/api/contracts/${contractId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error("계약서 삭제에 실패했습니다.");
      }

      alert("계약서가 삭제되었습니다.");
      loadContracts();
    } catch (err) {
      logger.error("계약서 삭제 오류:", err);
      alert("계약서 삭제 중 오류가 발생했습니다.");
    }
  };

  const getStatusBadge = (status: string) => {
    const statusMap: { [key: string]: { text: string; className: string } } = {
      pending: { text: "대기중", className: styles.statusPending },
      in_progress: { text: "진행중", className: styles.statusInProgress },
      completed: { text: "완료", className: styles.statusCompleted },
      rejected: { text: "거부됨", className: styles.statusRejected },
    };

    const statusInfo = statusMap[status] || { text: status, className: styles.statusPending };
    return (
      <span className={`${styles.statusBadge} ${statusInfo.className}`}>
        {statusInfo.text}
      </span>
    );
  };

  // 할당된 사용자 목록 추출 (중복 제거)
  const assignedUsers = Array.from(
    new Map(
      contracts
        .filter((c) => c.assigned_user)
        .map((c) => [c.assigned_user!.id, c.assigned_user!])
    ).values()
  ).sort((a, b) => a.name.localeCompare(b.name));

  // 검색 및 사용자 필터링 (클라이언트 사이드)
  const filteredContracts = contracts.filter((contract) => {
    // 검색 필터
    if (searchTerm) {
      const searchLower = searchTerm.toLowerCase();
      const matchesSearch =
        contract.title.toLowerCase().includes(searchLower) ||
        contract.assigned_user?.name.toLowerCase().includes(searchLower) ||
        contract.assigned_user?.email.toLowerCase().includes(searchLower);
      if (!matchesSearch) return false;
    }

    // 사용자 필터 (다중 선택)
    if (selectedUsers.length > 0) {
      if (!contract.assigned_user || !selectedUsers.includes(contract.assigned_user.id)) {
        return false;
      }
    }

    return true;
  });

  const handleUserToggle = (userId: string) => {
    setSelectedUsers((prev) => {
      if (prev.includes(userId)) {
        return prev.filter((id) => id !== userId);
      } else {
        return [...prev, userId];
      }
    });
    setCurrentPage(1);
  };

  const handleSelectAllUsers = () => {
    if (selectedUsers.length === assignedUsers.length) {
      setSelectedUsers([]);
    } else {
      setSelectedUsers(assignedUsers.map((u) => u.id));
    }
    setCurrentPage(1);
  };

  // 외부 클릭 시 드롭다운 닫기
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        userFilterRef.current &&
        !userFilterRef.current.contains(event.target as Node)
      ) {
        setIsUserFilterOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  if (isLoading || !user) {
    return (
      <div className={styles.loading}>
        <div className={styles.spinner}></div>
        <p>로딩 중...</p>
      </div>
    );
  }

  if (!isManagementSupport(user) && !isAdmin(user)) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.content}>
          <div className={styles.errorAlert}>
            <p>권한이 없습니다. 경영지원본부만 접근할 수 있습니다.</p>
            <button onClick={() => router.push("/contracts")}>목록으로 돌아가기</button>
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
          <div>
            <h1 className={styles.title}>전자계약 관리</h1>
            <p className={styles.subtitle}>모든 계약서를 조회하고 관리하세요</p>
          </div>
          <button
            className={styles.assignButton}
            onClick={() => router.push("/contracts/create-assign")}
          >
            <Plus size={18} />
            <span>계약서 할당</span>
          </button>
        </div>

        {/* 검색 및 필터 */}
        <div className={styles.filters}>
          <div className={styles.searchWrapper}>
            <Search size={20} className={styles.searchIcon} />
            <input
              type="text"
              placeholder="계약서명, 사용자명으로 검색..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={styles.searchInput}
            />
          </div>
          <div className={styles.userFilterWrapper} ref={userFilterRef}>
            <button
              className={styles.filterButton}
              onClick={() => {
                setIsUserFilterOpen(!isUserFilterOpen);
              }}
            >
              할당된 사용자
            
              <ChevronDown
                size={16}
                className={`${styles.chevronIcon} ${isUserFilterOpen ? styles.chevronOpen : ""}`}
              />
            </button>
            {isUserFilterOpen && (
              <div className={styles.filterDropdown}>
                <label className={styles.filterOption}>
                  <input
                    type="checkbox"
                    checked={selectedUsers.length === assignedUsers.length && assignedUsers.length > 0}
                    onChange={handleSelectAllUsers}
                  />
                  <span className={selectedUsers.length === assignedUsers.length && assignedUsers.length > 0 ? styles.filterOptionSelected : ""}>
                    전체
                  </span>
                </label>
                <div className={styles.filterOptionsList}>
                  {assignedUsers.map((user) => (
                    <label key={user.id} className={styles.filterOption}>
                      <input
                        type="checkbox"
                        checked={selectedUsers.includes(user.id)}
                        onChange={() => handleUserToggle(user.id)}
                      />
                      <span className={selectedUsers.includes(user.id) ? styles.filterOptionSelected : ""}>
                        {user.name}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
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
        ) : filteredContracts.length === 0 ? (
          <div className={styles.emptyState}>
            <FileText size={48} className={styles.emptyIcon} />
            <h3>계약서가 없습니다</h3>
            <p>검색 결과가 없거나 할당된 계약서가 없습니다.</p>
          </div>
        ) : (
          <>
            <div className={styles.tableContainer}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>계약서명</th>
                    <th>할당된 사용자</th>
                    <th>상태</th>
                    <th>할당일</th>
                    <th>제출일</th>
                    <th>작업</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredContracts.map((contract) => (
                    <tr key={contract.id}>
                      <td>
                        <div className={styles.contractTitle}>{contract.title}</div>
                        {contract.template && (
                          <div className={styles.templateName}>
                            템플릿: {contract.template.name}
                          </div>
                        )}
                      </td>
                      <td>
                        {contract.assigned_user ? (
                          <div>
                            <div className={styles.userName}>{contract.assigned_user.name}</div>
                            <div className={styles.userEmail}>{contract.assigned_user.email}</div>
                            <div className={styles.userBranch}>{contract.assigned_user.branch}</div>
                          </div>
                        ) : (
                          <span className={styles.noUser}>할당되지 않음</span>
                        )}
                      </td>
                      <td>{getStatusBadge(contract.assignment_status)}</td>
                      <td>
                        {new Date(contract.assigned_at).toLocaleDateString("ko-KR", {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                        })}
                      </td>
                      <td>
                        {contract.submitted_at
                          ? new Date(contract.submitted_at).toLocaleDateString("ko-KR", {
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                            })
                          : "-"}
                      </td>
                      <td>
                        <div className={styles.actions}>
                          <button
                            className={styles.actionBtn}
                            onClick={() => router.push(`/contracts/${contract.id}`)}
                            title="상세보기"
                          >
                            <Eye size={16} />
                          </button>
                          <button
                            className={styles.actionBtn}
                            onClick={() => handleDownload(contract)}
                            title="다운로드"
                          >
                            <Download size={16} />
                          </button>
                          <button
                            className={styles.actionBtnDanger}
                            onClick={() => handleDelete(contract.id)}
                            title="삭제"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 페이지네이션 */}
            {totalPages > 1 && (
              <div className={styles.pagination}>
                <button
                  className={styles.pageBtn}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                >
                  이전
                </button>
                <span className={styles.pageInfo}>
                  {currentPage} / {totalPages}
                </span>
                <button
                  className={styles.pageBtn}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                >
                  다음
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}


