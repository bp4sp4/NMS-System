"use client";

import { useState, useEffect, Suspense } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter, useSearchParams } from "next/navigation";
import Header from "@/components/Navigation";
import ApprovalFormSelectModal from "@/components/ApprovalFormSelectModal";
import Pagination from "@/components/Pagination";
import {
  Plus,
  FileText,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  Send,
  Inbox,
} from "lucide-react";
import {
  getApprovalDocuments,
  getPendingApprovalDocuments,
  getApprovedDocuments,
  getMyCompletedDocuments,
} from "@/lib/approval";
import type { ApprovalDocument, FormTemplate } from "@/types/approval";
import styles from "./page.module.css";

function ApprovalPageContent() {
  const { user, isLoading, updateUser } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [documents, setDocuments] = useState<ApprovalDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [activeTab, setActiveTab] = useState<
    | "pending-approvals"
    | "approved-documents"
    | "my-documents"
    | "draft-box"
    | "approved-box"
    | "reference-box"
    | "sent-box"
  >("pending-approvals");
  const [canApprove, setCanApprove] = useState(false);

  // 인증 상태 확인 및 리다이렉트
  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.push("/auth/login");
      return;
    }

    // URL 파라미터에서 탭 확인
    const tabParam = searchParams.get("tab");

    // 승인 권한 확인: 경영지원본부 실장(level 5+)만 접근 가능
    const userLevel = user?.positions?.level ?? 0;
    const hasApprovalPermission =
      user.branch === "경영지원본부" && userLevel >= 5;

    // 권한이 없는 사용자가 결재 관련 탭에 접근하려고 하면 my-documents로 리다이렉트
    if (!hasApprovalPermission) {
      if (
        tabParam === "pending-approvals" ||
        tabParam === "approved-documents" ||
        tabParam === "reference-box"
      ) {
        router.replace("/approval?tab=my-documents");
        setActiveTab("my-documents");
        return;
      }
      // 권한이 없으면 기본적으로 my-documents 탭으로 설정
      setActiveTab("my-documents");
      return;
    }
  }, [user, isLoading, router, searchParams]);

  // 사용자 직급 확인 및 문서 목록 로드
  useEffect(() => {
    if (user) {
      // positions 정보가 없으면 다시 로드
      if (!user.positions) {
        loadUserWithPositions();
        return;
      }

      checkApprovalPermission();

      // URL 파라미터에서 탭 확인
      const tabParam = searchParams.get("tab");

      // 권한에 따른 초기 탭 설정
      if (canViewPendingApprovals()) {
        // 권한이 있는 경우 URL 파라미터가 있으면 해당 탭으로, 없으면 기본값
        if (
          tabParam &&
          [
            "pending-approvals",
            "approved-documents",
            "reference-box",
            "my-documents",
            "draft-box",
            "approved-box",
            "sent-box",
          ].includes(tabParam)
        ) {
          setActiveTab(tabParam as any);
        } else {
          setActiveTab("pending-approvals");
        }
      } else {
        // 권한이 없는 경우 my-documents로만 설정
        setActiveTab("my-documents");
      }

      loadDocuments();
    }
  }, [user]);

  // 탭 변경 시 문서 로드
  useEffect(() => {
    if (user?.id) {
      // 권한이 없는 탭으로 변경하려고 하면 my-documents로 강제 변경
      if (activeTab === "pending-approvals" && !canViewPendingApprovals()) {
        setActiveTab("my-documents");
        return;
      }
      if (activeTab === "approved-documents" && !canViewPendingApprovals()) {
        setActiveTab("my-documents");
        return;
      }
      if (activeTab === "reference-box" && !canViewReferenceDocuments()) {
        setActiveTab("my-documents");
        return;
      }

      setCurrentPage(1); // 탭 변경 시 첫 페이지로 이동
      loadDocuments();
    }
  }, [activeTab, user?.id]);

  // 페이지 변경 시 문서 로드
  useEffect(() => {
    if (user?.id) {
      loadDocuments();
    }
  }, [currentPage, pageSize, user?.id]);

  // 페이지 변경 핸들러
  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  // 페이지 크기 변경 핸들러
  const handlePageSizeChange = (newPageSize: number) => {
    setPageSize(newPageSize);
    setCurrentPage(1); // 페이지 크기 변경 시 첫 페이지로 이동
  };

  const loadUserWithPositions = async () => {
    if (!user?.id) return;

    try {
      const { getUserProfile } = await import("@/lib/auth");
      const userWithPositions = await getUserProfile(user.id);
      if (userWithPositions) {
        // AuthContext의 updateUser 함수를 사용하여 사용자 정보 업데이트
        updateUser(userWithPositions);
      }
    } catch (error) {
      console.error("사용자 정보 로드 실패:", error);
    }
  };

  const checkApprovalPermission = () => {
    const userLevel = user?.positions?.level ?? 0;

    // 경영지원본부 실장(level 5+)만 결재 권한 있음
    if (user?.branch === "경영지원본부" && userLevel >= 5) {
      setCanApprove(true);
      return;
    }

    setCanApprove(false);
  };

  // 권한 체크 함수들
  const canViewPendingApprovals = () => {
    // 경영지원본부 실장(level 5+)만 결재 대기 문서 볼 수 있음
    const userLevel = user?.positions?.level ?? 0;

    const canView = user?.branch === "경영지원본부" && userLevel >= 5;

    // 임시 디버깅
    console.log("결재하기 권한 체크:", {
      user: user?.name,
      branch: user?.branch,
      level: userLevel,
      positions: user?.positions,
      canView,
    });

    return canView;
  };

  const canViewReferenceDocuments = () => {
    // 참조/열람 대기 문서는 결재 권한과 동일
    return canViewPendingApprovals();
  };

  const loadDocuments = async () => {
    setLoading(true);
    try {
      if (!user?.id) {
        setDocuments([]);
        setLoading(false);
        return;
      }

      let result;

      if (activeTab === "my-documents") {
        // 내가 작성한 문서들 조회
        result = await getApprovalDocuments(
          user.id,
          undefined,
          currentPage,
          pageSize
        );
      } else if (activeTab === "approved-documents") {
        // 결재 완료된 문서들 조회
        result = await getApprovedDocuments(user.id, currentPage, pageSize);
      } else if (activeTab === "reference-box") {
        // 참조/열람 대기 문서 조회 (현재는 결재 대기 문서와 동일)
        result = await getPendingApprovalDocuments(
          user.id,
          currentPage,
          pageSize
        );
      } else if (activeTab === "approved-box") {
        // 자기가 올린 결재 완료된 문서들 조회 (승인/반려 완료)
        result = await getMyCompletedDocuments(user.id, currentPage, pageSize);
      } else if (activeTab === "draft-box" || activeTab === "sent-box") {
        // 기안 문서함, 발송 문서함 (현재는 빈 상태)
        result = {
          success: true,
          data: { documents: [], totalCount: 0, totalPages: 0 },
        };
      } else {
        // 내가 결재해야 할 문서들 조회
        result = await getPendingApprovalDocuments(
          user.id,
          currentPage,
          pageSize
        );
      }

      if (result.success && result.data) {
        // 페이징 데이터 구조 처리
        const documents = result.data.documents || [];
        const totalCount = result.data.totalCount || 0;
        const totalPages = result.data.totalPages || 0;

        // 데이터 변환
        const transformedDocuments: ApprovalDocument[] = documents.map(
          (doc: any) => ({
            id: doc.id,
            title: doc.title,
            status: doc.status,
            priority: doc.priority,
            applicant_name: doc.applicant?.name || "알 수 없음",
            current_approver_name: doc.current_approver?.name || null,
            created_at: doc.created_at,
            updated_at: doc.updated_at,
            attachments: doc.attachments || [],
          })
        );

        setDocuments(transformedDocuments);
        setTotalCount(totalCount);
        setTotalPages(totalPages);
      } else {
        console.error("문서 로드 실패:", result.error);
        setDocuments([]);
        setTotalCount(0);
        setTotalPages(0);
      }
    } catch (error) {
      console.error("문서 로드 오류:", error);
      setDocuments([]);
    } finally {
      setLoading(false);
    }
  };

  const handleFormSelect = (template: FormTemplate) => {
    // 양식 작성 페이지로 이동
    router.push(`/approval/create?template=${template.id}`);
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "draft":
        return <FileText size={16} className={styles.statusDraft} />;
      case "submitted":
        return <Clock size={16} className={styles.statusSubmitted} />;
      case "pending":
        return <Clock size={16} className={styles.statusPending} />;
      case "approved":
        return <CheckCircle size={16} className={styles.statusApproved} />;
      case "rejected":
        return <XCircle size={16} className={styles.statusRejected} />;
      case "cancelled":
        return <AlertCircle size={16} className={styles.statusCancelled} />;
      default:
        return <FileText size={16} />;
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case "draft":
        return "임시저장";
      case "submitted":
        return "제출됨";
      case "pending":
        return "승인대기";
      case "approved":
        return "승인됨";
      case "rejected":
        return "반려됨";
      case "cancelled":
        return "취소됨";
      default:
        return status;
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case "very_urgent":
        return styles.priorityVeryUrgent;
      case "urgent":
        return styles.priorityUrgent;
      case "high":
        return styles.priorityHigh;
      case "normal":
        return styles.priorityNormal;
      case "low":
        return styles.priorityLow;
      default:
        return styles.priorityNormal;
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("ko-KR", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  if (isLoading) {
    return (
      <div className={styles.loadingContainer}>
        <div className={styles.loading}>로딩 중...</div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Header />

      <div className={styles.layout}>
        {/* 사이드메뉴 */}
        <aside className={styles.sidebar}>
          <div className={styles.sidebarHeader}>
            <button
              className={styles.newApprovalButton}
              onClick={() => setIsModalOpen(true)}
            >
              <Plus size={20} />새 결재 진행
            </button>
          </div>

          <nav className={styles.sidebarNav}>
            {/* 결재하기 섹션 - 경영지원본부 실장만 */}
            {canViewPendingApprovals() && (
              <div className={styles.navSection}>
                <h3 className={styles.navSectionTitle}>결재하기</h3>
                <ul className={styles.navList}>
                  <li>
                    <button
                      className={`${styles.navItem} ${
                        activeTab === "pending-approvals"
                          ? styles.activeNavItem
                          : ""
                      }`}
                      onClick={() => {
                        if (canViewPendingApprovals()) {
                          setActiveTab("pending-approvals");
                        } else {
                          setActiveTab("my-documents");
                        }
                      }}
                    >
                      <Clock size={16} />
                      결재 대기 문서
                    </button>
                  </li>
                  <li>
                    <button
                      className={`${styles.navItem} ${
                        activeTab === "approved-documents"
                          ? styles.activeNavItem
                          : ""
                      }`}
                      onClick={() => {
                        if (canViewPendingApprovals()) {
                          setActiveTab("approved-documents");
                        } else {
                          setActiveTab("my-documents");
                        }
                      }}
                    >
                      <CheckCircle size={16} />
                      결재 완료 문서함
                    </button>
                  </li>
                  <li>
                    <button
                      className={`${styles.navItem} ${
                        activeTab === "reference-box"
                          ? styles.activeNavItem
                          : ""
                      }`}
                      onClick={() => {
                        if (canViewReferenceDocuments()) {
                          setActiveTab("reference-box");
                        } else {
                          setActiveTab("my-documents");
                        }
                      }}
                    >
                      <Inbox size={16} />
                      참조/열람 대기 문서
                    </button>
                  </li>
                </ul>
              </div>
            )}

            {/* 개인 문서함 섹션 */}
            <div className={styles.navSection}>
              <div className={styles.navSectionHeader}>
                <h3 className={styles.navSectionTitle}>개인 문서함</h3>
              </div>
              <ul className={styles.navList}>
                <li>
                  <button
                    className={`${styles.navItem} ${
                      activeTab === "my-documents" ? styles.activeNavItem : ""
                    }`}
                    onClick={() => setActiveTab("my-documents")}
                  >
                    <FileText size={16} />내 문서
                  </button>
                </li>
                <li>
                  <button
                    className={`${styles.navItem} ${
                      activeTab === "draft-box" ? styles.activeNavItem : ""
                    }`}
                    onClick={() => setActiveTab("draft-box")}
                  >
                    <FileText size={16} />
                    기안 문서함
                  </button>
                </li>
                <li>
                  <button
                    className={`${styles.navItem} ${
                      activeTab === "approved-box" ? styles.activeNavItem : ""
                    }`}
                    onClick={() => setActiveTab("approved-box")}
                  >
                    <CheckCircle size={16} />
                    결재완료 문서함
                  </button>
                </li>
                <li>
                  <button
                    className={`${styles.navItem} ${
                      activeTab === "sent-box" ? styles.activeNavItem : ""
                    }`}
                    onClick={() => setActiveTab("sent-box")}
                  >
                    <Send size={16} />
                    발송 문서함
                  </button>
                </li>
              </ul>
            </div>
          </nav>
        </aside>

        {/* 메인 콘텐츠 */}
        <main className={styles.main}>
          <div className={styles.header}>
            <h1 className={styles.title}>
              {activeTab === "pending-approvals" && "결재 대기 문서"}
              {activeTab === "approved-documents" && "결재 완료 문서함"}
              {activeTab === "my-documents" && "내가 작성한 결재 문서"}
              {activeTab === "draft-box" && "기안 문서함"}
              {activeTab === "approved-box" && "결재완료 문서함"}
              {activeTab === "reference-box" && "참조/열람 대기 문서"}
              {activeTab === "sent-box" && "발송 문서함"}
            </h1>
            <p className={styles.subtitle}>
              {user?.branch} - {user?.name}님의 결재 문서를 관리하세요
            </p>
          </div>

          <div className={styles.content}>
            {loading ? (
              <div className={styles.loading}>문서를 불러오는 중...</div>
            ) : documents.length === 0 ? (
              <div className={styles.emptyState}>
                <FileText size={48} className={styles.emptyIcon} />
                <h3 className={styles.emptyTitle}>
                  {activeTab === "my-documents" &&
                    "작성한 결재 문서가 없습니다"}
                  {activeTab === "pending-approvals" &&
                    "결재할 문서가 없습니다"}
                  {activeTab === "approved-documents" &&
                    "결재 완료된 문서가 없습니다"}
                  {activeTab === "draft-box" && "임시저장된 문서가 없습니다"}
                  {activeTab === "approved-box" && "결재완료된 문서가 없습니다"}
                  {activeTab === "reference-box" &&
                    "참조/열람할 문서가 없습니다"}
                  {activeTab === "sent-box" && "발송된 문서가 없습니다"}
                </h3>
                <p className={styles.emptyDescription}>
                  {activeTab === "my-documents" &&
                    "아직 작성한 결재 문서가 없습니다."}
                  {activeTab === "pending-approvals" &&
                    "결재 대기 중인 문서가 없습니다."}
                  {activeTab === "approved-documents" &&
                    "결재가 완료된 문서가 없습니다."}
                  {activeTab === "draft-box" && "임시저장된 문서가 없습니다."}
                  {activeTab === "approved-box" &&
                    "결재완료된 문서가 없습니다."}
                  {activeTab === "reference-box" &&
                    "참조/열람이 필요한 문서가 없습니다."}
                  {activeTab === "sent-box" && "발송된 문서가 없습니다."}
                </p>
              </div>
            ) : (
              <div className={styles.documentList}>
                <div className={styles.tableHeader}>
                  <div className={styles.headerCell}>긴급</div>
                  <div className={styles.headerCell}>제목</div>
                  <div className={styles.headerCell}>상태</div>
                  <div className={styles.headerCell}>첨부</div>
                  <div className={styles.headerCell}>신청자</div>
                  <div className={styles.headerCell}>승인자</div>
                  <div className={styles.headerCell}>작성일</div>
                </div>

                {documents.map((document) => (
                  <div
                    key={document.id}
                    className={styles.documentRow}
                    onClick={() => router.push(`/approval/${document.id}`)}
                  >
                    <div className={styles.cell}>
                      <span
                        className={`${styles.priorityBadge} ${getPriorityColor(
                          document.priority
                        )}`}
                      >
                        {document.priority === "very_urgent"
                          ? "매우긴급"
                          : document.priority === "urgent"
                          ? "긴급"
                          : document.priority === "normal"
                          ? "보통"
                          : "낮음"}
                      </span>
                    </div>
                    <div className={styles.cell}>
                      <div className={styles.documentTitle}>
                        {getStatusIcon(document.status)}
                        {document.title}
                      </div>
                    </div>
                    <div className={styles.cell}>
                      <span
                        className={`${styles.statusBadge} ${
                          styles[
                            `status${
                              document.status.charAt(0).toUpperCase() +
                              document.status.slice(1)
                            }`
                          ]
                        }`}
                      >
                        {getStatusText(document.status)}
                      </span>
                    </div>
                    <div className={styles.cell}>
                      {(() => {
                        const attachments = (document as any).attachments || [];
                        console.log(
                          "문서 첨부파일:",
                          document.title,
                          attachments
                        );
                        return attachments && attachments.length > 0 ? (
                          <span className={styles.attachmentBadge}>
                            📎 {attachments.length}개
                          </span>
                        ) : (
                          <span className={styles.noAttachment}>-</span>
                        );
                      })()}
                    </div>
                    <div className={styles.cell}>{document.applicant_name}</div>
                    <div className={styles.cell}>
                      {document.current_approver_name || "-"}
                    </div>
                    <div className={styles.cell}>
                      {formatDate(document.created_at)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* 페이징 컴포넌트 */}
            {documents.length > 0 && (
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                totalCount={totalCount}
                pageSize={pageSize}
                onPageChange={handlePageChange}
                onPageSizeChange={handlePageSizeChange}
                pageSizeOptions={[10, 20, 50, 100]}
              />
            )}
          </div>
        </main>
      </div>

      <ApprovalFormSelectModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSelect={handleFormSelect}
        userBranch={user?.branch}
        userId={user?.id}
      />
    </div>
  );
}

export default function ApprovalPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-white flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <p className="text-gray-600">로딩 중...</p>
          </div>
        </div>
      }
    >
      <ApprovalPageContent />
    </Suspense>
  );
}
