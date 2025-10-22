"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Header from "@/components/Navigation";
import {
  getWorkCooperationRequests,
  createWorkCooperationRequest,
  respondToWorkCooperationRequest,
  updateWorkCooperationRequestStatus,
  getUsers,
  type WorkCooperationRequest,
  type CreateWorkCooperationRequest,
} from "@/lib/workCooperation";
import {
  Plus,
  Clock,
  CheckCircle,
  XCircle,
  Pause,
  Calendar,
  User,
  MessageSquare,
  Filter,
  Search,
  Eye,
  AlertTriangle,
  Timer,
} from "lucide-react";
import styles from "./page.module.css";

export default function WorkCooperationPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [requests, setRequests] = useState<WorkCooperationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showResponseModal, setShowResponseModal] = useState(false);
  const [selectedRequest, setSelectedRequest] =
    useState<WorkCooperationRequest | null>(null);
  const [filter, setFilter] = useState<"all" | "sent" | "received">("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [deadlineFilter, setDeadlineFilter] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");

  // 페이지네이션 상태
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  // 새 요청 생성 상태
  const [newRequest, setNewRequest] = useState<
    Partial<CreateWorkCooperationRequest>
  >({
    title: "",
    description: "",
    deadline_start: "",
    deadline_end: "",
    recipient_id: "",
  });
  const [users, setUsers] = useState<
    Array<{ id: string; name: string; email: string; is_admin?: boolean; is_super_admin?: boolean }>
  >([]);
  const [creating, setCreating] = useState(false);
  
  // 수신자 검색 관련 상태
  const [recipientSearch, setRecipientSearch] = useState('');
  const [showRecipientDropdown, setShowRecipientDropdown] = useState(false);
  const [filteredUsers, setFilteredUsers] = useState<
    Array<{ id: string; name: string; email: string; is_admin?: boolean; is_super_admin?: boolean }>
  >([]);

  // 응답 상태
  const [responseData, setResponseData] = useState({
    status: "approved" as "approved" | "rejected" | "on_hold",
    response_message: "",
  });
  const [responding, setResponding] = useState(false);

  useEffect(() => {
    if (isLoading) return;

    if (!user) {
      router.push("/auth/login");
      return;
    }

    loadData();
  }, [user, isLoading, router]);

  // 필터 변경 시 페이지를 1로 초기화
  useEffect(() => {
    setCurrentPage(1);
  }, [filter, statusFilter, deadlineFilter, searchTerm]);

  // 수신자 드롭다운 외부 클릭 시 닫기
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.recipientSearchContainer')) {
        setShowRecipientDropdown(false);
      }
    };

    if (showRecipientDropdown) {
      // mousedown 대신 click 이벤트 사용하고 약간의 지연 추가
      setTimeout(() => {
        document.addEventListener('click', handleClickOutside);
      }, 100);
      return () => document.removeEventListener('click', handleClickOutside);
    }
  }, [showRecipientDropdown]);

  // 수신자 검색 필터링 (관리자 제외)
  useEffect(() => {
    // 관리자가 아닌 사용자만 필터링 (자신도 제외)
    const nonAdminUsers = users.filter(u => 
      u.id !== user?.id &&
      u.is_admin !== true &&
      u.is_super_admin !== true
    );
    
    if (recipientSearch.trim()) {
      const filtered = nonAdminUsers.filter(u => 
        u.name.toLowerCase().includes(recipientSearch.toLowerCase()) ||
        u.email.toLowerCase().includes(recipientSearch.toLowerCase())
      );
      setFilteredUsers(filtered);
    } else {
      setFilteredUsers(nonAdminUsers);
    }
  }, [recipientSearch, users, user]);

  const loadData = async () => {
    if (!user) return;

    try {
      setLoading(true);
      const [requestsResult, usersResult] = await Promise.all([
        getWorkCooperationRequests(user.id),
        getUsers(),
      ]);

      if (requestsResult.success) {
        setRequests(requestsResult.data || []);
      }

      if (usersResult.success) {
        setUsers(usersResult.data || []);
      }
    } catch (error) {
      logger.error("데이터 로드 오류:", error);
    } finally {
      setLoading(false);
    }
  };

  // 수신자 선택 핸들러
  const handleRecipientSelect = (selectedUser: { id: string; name: string; email: string }) => {
    setNewRequest({...newRequest, recipient_id: selectedUser.id});
    setRecipientSearch(selectedUser.name);
    setShowRecipientDropdown(false);
  };

  // 수신자 검색 핸들러
  const handleRecipientSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setRecipientSearch(value);
    setShowRecipientDropdown(true);
    
    // 검색어가 비어있으면 선택된 수신자도 초기화
    if (!value.trim()) {
      setNewRequest({...newRequest, recipient_id: ''});
    }
  };

  const handleCreateRequest = async () => {
    if (
      !user ||
      !newRequest.title ||
      !newRequest.description ||
      !newRequest.recipient_id
    ) {
      alert("모든 필드를 입력해주세요.");
      return;
    }

    try {
      setCreating(true);
      const result = await createWorkCooperationRequest({
        requester_id: user.id,
        recipient_id: newRequest.recipient_id!,
        title: newRequest.title!,
        description: newRequest.description!,
        deadline_start: newRequest.deadline_start!,
        deadline_end: newRequest.deadline_end!,
        status: "pending",
      });

      if (result.success) {
        alert("업무협조요청이 생성되었습니다.");
        setShowCreateModal(false);
        setNewRequest({
          title: "",
          description: "",
          deadline_start: "",
          deadline_end: "",
          recipient_id: "",
        });
        setRecipientSearch('');
        setShowRecipientDropdown(false);
        loadData();
      } else {
        alert(result.error || "요청 생성 중 오류가 발생했습니다.");
      }
    } catch (error) {
      logger.error("요청 생성 오류:", error);
      alert("요청 생성 중 오류가 발생했습니다.");
    } finally {
      setCreating(false);
    }
  };

  const handleRespond = async () => {
    if (!selectedRequest || !responseData.response_message.trim()) {
      alert("응답 메시지를 입력해주세요.");
      return;
    }

    try {
      setResponding(true);
      const result = await respondToWorkCooperationRequest(selectedRequest.id, {
        status: responseData.status,
        response_message: responseData.response_message,
      });

      if (result.success) {
        alert("응답이 완료되었습니다.");
        setShowResponseModal(false);
        setSelectedRequest(null);
        setResponseData({ status: "approved", response_message: "" });
        loadData();
      } else {
        alert(result.error || "응답 처리 중 오류가 발생했습니다.");
      }
    } catch (error) {
      logger.error("응답 처리 오류:", error);
      alert("응답 처리 중 오류가 발생했습니다.");
    } finally {
      setResponding(false);
    }
  };

  const handleStatusUpdate = async (
    requestId: string,
    status: "completed" | "on_hold" | "extended"
  ) => {
    if (!confirm("상태를 변경하시겠습니까?")) return;

    try {
      const result = await updateWorkCooperationRequestStatus(requestId, {
        status,
      });
      if (result.success) {
        alert("상태가 업데이트되었습니다.");
        loadData();
      } else {
        alert(result.error || "상태 업데이트 중 오류가 발생했습니다.");
      }
    } catch (error) {
      logger.error("상태 업데이트 오류:", error);
      alert("상태 업데이트 중 오류가 발생했습니다.");
    }
  };

  // 날짜 포맷 함수
  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("ko-KR", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  // 데드라인 상태 계산
  const getDeadlineStatus = (deadlineEnd: string) => {
    const now = new Date();
    const deadline = new Date(deadlineEnd);
    const diffTime = deadline.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return {
        status: "overdue",
        days: Math.abs(diffDays),
        className: styles.deadlineOverdue,
      };
    } else if (diffDays === 0) {
      return {
        status: "today",
        days: 0,
        className: styles.deadlineToday,
      };
    } else if (diffDays <= 3) {
      return {
        status: "urgent",
        days: diffDays,
        className: styles.deadlineUrgent,
      };
    } else {
      return {
        status: "normal",
        days: diffDays,
        className: styles.deadlineNormal,
      };
    }
  };

  const filteredRequests = requests.filter((request) => {
    // 필터링
    if (filter === "sent" && request.requester_id !== user?.id) return false;
    if (filter === "received" && request.recipient_id !== user?.id)
      return false;
    if (statusFilter !== "all" && request.status !== statusFilter) return false;

    // 데드라인 필터링
    if (deadlineFilter !== "all") {
      const deadlineStatus = getDeadlineStatus(request.deadline_end);
      if (deadlineFilter === "overdue" && deadlineStatus.status !== "overdue")
        return false;
      if (deadlineFilter === "urgent" && deadlineStatus.status !== "urgent")
        return false;
      if (deadlineFilter === "today" && deadlineStatus.status !== "today")
        return false;
      if (deadlineFilter === "normal" && deadlineStatus.status !== "normal")
        return false;
    }

    // 검색
    if (
      searchTerm &&
      !request.title.toLowerCase().includes(searchTerm.toLowerCase())
    )
      return false;

    return true;
  });

  // 페이지네이션 계산
  const totalPages = Math.ceil(filteredRequests.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentRequests = filteredRequests.slice(startIndex, endIndex);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const getStatusBadge = (status: string) => {
    const statusMap = {
      pending: { label: "대기중", className: styles.statusPending },
      approved: { label: "승인됨", className: styles.statusApproved },
      rejected: { label: "거절됨", className: styles.statusRejected },
      on_hold: { label: "보류", className: styles.statusOnHold },
      completed: { label: "완료", className: styles.statusCompleted },
      extended: { label: "연장", className: styles.statusExtended },
    };

    const statusInfo = statusMap[status as keyof typeof statusMap] || {
      label: status,
      className: styles.statusOnHold,
    };

    return (
      <span className={`${styles.statusBadge} ${statusInfo.className}`}>
        {statusInfo.label}
      </span>
    );
  };

  // 데드라인 배지 컴포넌트
  const DeadlineBadge = ({ deadlineEnd }: { deadlineEnd: string }) => {
    const deadlineStatus = getDeadlineStatus(deadlineEnd);

    const getBadgeContent = () => {
      switch (deadlineStatus.status) {
        case "overdue":
          return (
            <>
              <AlertTriangle size={12} />
              <span>마감됨 ({deadlineStatus.days}일 전)</span>
            </>
          );
        case "today":
          return (
            <>
              <Timer size={12} />
              <span>오늘 마감</span>
            </>
          );
        case "urgent":
          return (
            <>
              <Clock size={12} />
              <span>{deadlineStatus.days}일 남음</span>
            </>
          );
        default:
          return (
            <>
              <Calendar size={12} />
              <span>{deadlineStatus.days}일 남음</span>
            </>
          );
      }
    };

    return (
      <span className={`${styles.deadlineBadge} ${deadlineStatus.className}`}>
        {getBadgeContent()}
      </span>
    );
  };

  if (isLoading) {
    return (
      <div className={styles.container}>
        <div className={styles.loadingContainer}>
          <div className={styles.spinner}></div>
          <p className={styles.loadingText}>로딩 중...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className={styles.container}>
      <Header />

      <div className={styles.contentWrapper}>
        {/* 헤더 */}
        <div className={styles.header}>
          <div className={styles.headerTop}>
            <div className={styles.titleSection}>
              <h1 className={styles.title}>업무협조요청</h1>
            </div>
            <button
              onClick={() => setShowCreateModal(true)}
              className={styles.createButton}
            >
              <Plus size={18} />새 요청하기
            </button>
          </div>
        </div>

        {/* 데드라인 임박 알림 */}
        {(() => {
          const urgentRequests = requests.filter((request) => {
            // 완료된 요청은 제외
            if (request.status === "completed") return false;

            const deadlineStatus = getDeadlineStatus(request.deadline_end);
            return (
              deadlineStatus.status === "overdue" ||
              deadlineStatus.status === "today" ||
              deadlineStatus.status === "urgent"
            );
          });

          if (urgentRequests.length === 0) return null;

          return (
            <div className={styles.urgentAlert}>
              <div className={styles.alertHeader}>
                <AlertTriangle size={20} />
                <h3 className={styles.alertTitle}>데드라인 임박 알림</h3>
              </div>
              <div className={styles.alertList}>
                {urgentRequests.slice(0, 3).map((request) => {
                  return (
                    <div key={request.id} className={styles.alertItem}>
                      <div className={styles.alertItemLeft}>
                        <DeadlineBadge deadlineEnd={request.deadline_end} />
                        <div>
                          <p className={styles.alertItemTitle}>
                            {request.title}
                          </p>
                          <p className={styles.alertItemMeta}>
                            {request.requester_id === user?.id
                              ? "받는 사람"
                              : "보낸 사람"}
                            :{" "}
                            {request.requester_id === user?.id
                              ? request.recipient_name
                              : request.requester_name}
                          </p>
                        </div>
                      </div>
                      <div className={styles.alertItemDate}>
                        마감: {formatDate(request.deadline_end)}
                      </div>
                    </div>
                  );
                })}
                {urgentRequests.length > 3 && (
                  <p className={styles.alertMore}>
                    외 {urgentRequests.length - 3}개의 요청이 더 있습니다.
                  </p>
                )}
              </div>
            </div>
          );
        })()}

        {/* 필터 및 검색 */}
        <div className={styles.filterSection}>
          <div className={styles.filterRow}>
            <div className={styles.filterTabs}>
              <button
                onClick={() => setFilter("all")}
                className={`${styles.filterTab} ${
                  filter === "all" ? styles.filterTabActive : ""
                }`}
              >
                전체
              </button>
              <button
                onClick={() => setFilter("sent")}
                className={`${styles.filterTab} ${
                  filter === "sent" ? styles.filterTabActive : ""
                }`}
              >
                보낸 요청
              </button>
              <button
                onClick={() => setFilter("received")}
                className={`${styles.filterTab} ${
                  filter === "received" ? styles.filterTabActive : ""
                }`}
              >
                받은 요청
              </button>
            </div>

            <div className={styles.filterSelects}>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className={styles.filterSelect}
              >
                <option value="all">모든 상태</option>
                <option value="pending">대기중</option>
                <option value="approved">승인됨</option>
                <option value="rejected">거절됨</option>
                <option value="on_hold">보류</option>
                <option value="completed">완료</option>
                <option value="extended">연장</option>
              </select>

              <select
                value={deadlineFilter}
                onChange={(e) => setDeadlineFilter(e.target.value)}
                className={styles.filterSelect}
              >
                <option value="all">모든 데드라인</option>
                <option value="overdue">마감됨</option>
                <option value="today">오늘 마감</option>
                <option value="urgent">3일 이내</option>
                <option value="normal">여유 있음</option>
              </select>
            </div>

            <div className={styles.searchWrapper}>
              <Search className={styles.searchIcon} size={16} />
              <input
                type="text"
                placeholder="요청 제목으로 검색..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className={styles.searchInput}
              />
            </div>
          </div>
        </div>

        {/* 요청 목록 */}
        <div className={styles.requestsCard}>
          {loading ? (
            <div className={styles.loadingContainer}>
              <div className={styles.spinner}></div>
              <p className={styles.loadingText}>로딩 중...</p>
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className={styles.emptyState}>
              <MessageSquare className={styles.emptyIcon} size={64} />
              <h3 className={styles.emptyTitle}>요청이 없습니다</h3>
              <p className={styles.emptyDescription}>
                {filter === "sent"
                  ? "보낸 요청이 없습니다."
                  : filter === "received"
                  ? "받은 요청이 없습니다."
                  : "업무협조요청이 없습니다."}
              </p>
            </div>
          ) : (
            <div className={styles.requestsList}>
              {currentRequests.map((request) => (
                <div key={request.id} className={styles.requestItem}>
                  <div className={styles.requestHeader}>
                    <div className={styles.requestMain}>
                      <div className={styles.requestTitleRow}>
                        <h3 className={styles.requestTitle}>{request.title}</h3>
                        {getStatusBadge(request.status)}
                        <DeadlineBadge deadlineEnd={request.deadline_end} />
                      </div>

                      <p className={styles.requestDescription}>
                        {request.description}
                      </p>

                      <div className={styles.requestMeta}>
                        <div className={styles.metaItem}>
                          <User size={16} />
                          <span>
                            {request.requester_id === user.id
                              ? "받는 사람"
                              : "보낸 사람"}
                            :{" "}
                            {request.requester_id === user.id
                              ? request.recipient_name
                              : request.requester_name}
                          </span>
                        </div>
                        <div className={styles.metaItem}>
                          <Calendar size={16} />
                          <span>
                            기간: {formatDate(request.deadline_start)} ~{" "}
                            {formatDate(request.deadline_end)}
                          </span>
                        </div>
                        <div className={styles.metaItem}>
                          <Clock size={16} />
                          <span>생성일: {formatDate(request.created_at)}</span>
                        </div>
                      </div>

                      {request.response_message && (
                        <div className={styles.responseBox}>
                          <p className={styles.responseText}>
                            <strong>응답:</strong> {request.response_message}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className={styles.requestActions}>
                      {request.recipient_id === user.id &&
                        request.status === "pending" && (
                          <button
                            onClick={() => {
                              setSelectedRequest(request);
                              setShowResponseModal(true);
                            }}
                            className={styles.actionButton}
                          >
                            <MessageSquare size={14} />
                            응답
                          </button>
                        )}

                      {request.status === "approved" && (
                        <>
                          <button
                            onClick={() =>
                              handleStatusUpdate(request.id, "completed")
                            }
                            className={`${styles.actionButton} ${styles.completeButton}`}
                          >
                            <CheckCircle size={12} />
                            완료
                          </button>
                          <button
                            onClick={() =>
                              handleStatusUpdate(request.id, "on_hold")
                            }
                            className={`${styles.actionButton} ${styles.holdButton}`}
                          >
                            <Pause size={12} />
                            보류
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 페이지네이션 */}
        {filteredRequests.length > 0 && totalPages > 1 && (
          <div className={styles.pagination}>
            <div className={styles.paginationContainer}>
              <button
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage === 1}
                className={styles.navButton}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  className="line-icon"
                >
                  <path
                    d="M14.3 17.4c-.2 0-.5-.1-.6-.3l-4.5-4.5c-.4-.4-.4-.9 0-1.3l4.5-4.5c.4-.4.9-.4 1.3 0s.4.9 0 1.3L11 12l3.9 3.9c.4.4.4.9 0 1.3-.2.1-.4.2-.6.2z"
                    fill="#a8b2bc"
                  ></path>
                </svg>
              </button>

              {/* 페이지 번호 (현재 페이지 기준 10개씩) */}
              {(() => {
                const startPage = Math.floor((currentPage - 1) / 10) * 10 + 1;
                const endPage = Math.min(startPage + 9, totalPages);

                return (
                  <>
                    {startPage > 1 && (
                      <>
                        <button
                          onClick={() => handlePageChange(1)}
                          className={`${styles.pageButton} ${styles.pageButtonInactive}`}
                        >
                          1
                        </button>
                        <span className={styles.ellipsis}>...</span>
                      </>
                    )}
                    {Array.from(
                      { length: endPage - startPage + 1 },
                      (_, i) => startPage + i
                    ).map((page) => (
                      <button
                        key={page}
                        onClick={() => handlePageChange(page)}
                        className={`${styles.pageButton} ${
                          currentPage === page
                            ? styles.pageButtonActive
                            : styles.pageButtonInactive
                        }`}
                      >
                        {page}
                      </button>
                    ))}
                    {endPage < totalPages && (
                      <>
                        <span className={styles.ellipsis}>...</span>
                        <button
                          onClick={() => handlePageChange(totalPages)}
                          className={`${styles.pageButton} ${styles.pageButtonInactive}`}
                        >
                          {totalPages}
                        </button>
                      </>
                    )}
                  </>
                );
              })()}

              <button
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === totalPages}
                className={styles.navButton}
              >
                <span
                  className="icon p-icon"
                  aria-hidden="false"
                  role="presentation"
                  style={{ height: "24px", width: "24px", minWidth: "24px" }}
                >
                  <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                    <path
                      d="m9.733 17.342c-.23 0-.46-.088-.636-.264-.352-.352-.352-.922 0-1.273l3.896-3.896-3.867-3.867c-.352-.351-.352-.921 0-1.272.352-.352.921-.352 1.272 0l4.504 4.503c.169.168.264.397.264.636s-.096.468-.264.636l-4.534 4.533c-.176.176-.406.264-.636.264z"
                      fill="#b0b8c1"
                    ></path>
                  </svg>
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 새 요청 생성 모달 */}
      {showCreateModal && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>새 업무협조요청</h3>
            </div>

            <div className={styles.modalForm}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>수신자</label>
                <div className={styles.recipientSearchContainer}>
                  <input
                    type="text"
                    value={recipientSearch}
                    onChange={handleRecipientSearch}
                    onFocus={() => setShowRecipientDropdown(true)}
                    placeholder="수신자 이름, 이메일로 검색..."
                    className={styles.recipientSearchInput}
                  />
                  {showRecipientDropdown && (
                    <div className={styles.recipientDropdown}>
                      {filteredUsers.length > 0 ? (
                        filteredUsers.map((user) => (
                          <div
                            key={user.id}
                            className={styles.recipientOption}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleRecipientSelect(user);
                            }}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleRecipientSelect(user);
                            }}
                          >
                            <div className={styles.recipientName}>{user.name}</div>
                            <div className={styles.recipientInfo}>
                              {user.email}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className={styles.noResults}>검색 결과가 없습니다</div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>제목</label>
                <input
                  type="text"
                  value={newRequest.title || ""}
                  onChange={(e) =>
                    setNewRequest({ ...newRequest, title: e.target.value })
                  }
                  className={styles.formInput}
                  placeholder="요청 제목을 입력하세요"
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>설명</label>
                <textarea
                  value={newRequest.description || ""}
                  onChange={(e) =>
                    setNewRequest({
                      ...newRequest,
                      description: e.target.value,
                    })
                  }
                  rows={4}
                  className={styles.formTextarea}
                  placeholder="요청 내용을 상세히 입력하세요"
                />
              </div>

              <div className={styles.formRow}>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>시작일</label>
                  <input
                    type="date"
                    value={newRequest.deadline_start || ""}
                    onChange={(e) =>
                      setNewRequest({
                        ...newRequest,
                        deadline_start: e.target.value,
                      })
                    }
                    className={styles.formInput}
                  />
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>마감일</label>
                  <input
                    type="date"
                    value={newRequest.deadline_end || ""}
                    onChange={(e) =>
                      setNewRequest({
                        ...newRequest,
                        deadline_end: e.target.value,
                      })
                    }
                    className={styles.formInput}
                  />
                </div>
              </div>
            </div>

            <div className={styles.modalActions}>
              <button
                onClick={() => setShowCreateModal(false)}
                className={`${styles.modalButton} ${styles.cancelButton}`}
              >
                취소
              </button>
              <button
                onClick={handleCreateRequest}
                disabled={creating}
                className={`${styles.modalButton} ${styles.submitButton}`}
              >
                {creating ? "생성 중..." : "생성"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 응답 모달 */}
      {showResponseModal && selectedRequest && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>요청 응답</h3>
            </div>

            <div className={styles.modalForm}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>응답</label>
                <select
                  value={responseData.status}
                  onChange={(e) =>
                    setResponseData({
                      ...responseData,
                      status: e.target.value as any,
                    })
                  }
                  className={styles.formSelect}
                >
                  <option value="approved">승인</option>
                  <option value="rejected">거절</option>
                  <option value="on_hold">보류</option>
                </select>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>응답 메시지</label>
                <textarea
                  value={responseData.response_message}
                  onChange={(e) =>
                    setResponseData({
                      ...responseData,
                      response_message: e.target.value,
                    })
                  }
                  rows={4}
                  className={styles.formTextarea}
                  placeholder="응답 메시지를 입력하세요"
                />
              </div>
            </div>

            <div className={styles.modalActions}>
              <button
                onClick={() => setShowResponseModal(false)}
                className={`${styles.modalButton} ${styles.cancelButton}`}
              >
                취소
              </button>
              <button
                onClick={handleRespond}
                disabled={responding}
                className={`${styles.modalButton} ${styles.submitButton}`}
              >
                {responding ? "처리 중..." : "응답"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
