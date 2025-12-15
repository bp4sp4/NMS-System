"use client";

import { useState, useEffect, Suspense } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter, useParams } from "next/navigation";
import { logger } from "@/lib/logger";
import Header from "@/components/Navigation";
import ApprovalFormRenderer from "@/components/ApprovalFormRenderer";
import {
  getApprovalDocument,
  processApproval,
  getApprovalHistory,
} from "@/lib/approval";
import type { ApprovalDocument } from "@/types/approval";
import { CheckCircle, XCircle, ArrowLeft, Clock, FileText } from "lucide-react";
import styles from "./page.module.css";

function ApprovalDetailContent() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const params = useParams();
  const documentId = params.id as string;

  const [document, setDocument] = useState<ApprovalDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [comment, setComment] = useState("");
  const [approvalHistory, setApprovalHistory] = useState<any[]>([]);

  // 문서 로드 및 접근 권한 확인
  useEffect(() => {
    if (documentId && user) {
      loadDocument();
    }
  }, [documentId, user, router]);

  const loadDocument = async () => {
    setLoading(true);
    setError(null);

    try {
      const result = await getApprovalDocument(documentId, user?.id);

      if (result.success && result.data) {
        const document = result.data;

        // 접근 권한 확인
        const userLevel = user?.positions?.level ?? 0;
        const hasApprovalPermission =
          user?.branch === "경영지원본부" ||
          user?.branch === "대표이사" ||
          userLevel >= 6 ||
          user?.name === "양병웅";

        // 권한이 있는 사용자이거나 문서 작성자이거나 결재 완료된 문서인 경우 접근 허용
        const canAccess =
          hasApprovalPermission ||
          document.applicant_id === user?.id ||
          document.status === "approved" ||
          document.status === "rejected";

        if (!canAccess) {
          setError("이 문서에 접근할 권한이 없습니다.");
          router.push("/approval?tab=my-documents");
          return;
        }

        logger.log("Document loaded:", document);
        logger.log("Applicant name:", document.applicant_name);
        logger.log("Applicant branch:", document.applicant_branch);
        logger.log("Approval history:", document.approval_history);
        setDocument(document);

        // 승인 이력은 이미 document에 포함되어 있음
        if (document.approval_history) {
          setApprovalHistory(document.approval_history);
        }
      } else {
        setError(result.error || "문서를 불러오는데 실패했습니다.");
      }
    } catch (error) {
      logger.error("문서 로드 오류:", error);
      setError("문서를 불러오는데 실패했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handleApproval = async (action: "approve" | "reject") => {
    if (!document || !user) return;

    setProcessing(true);
    try {
      const result = await processApproval(
        {
          document_id: document.id,
          action,
          comment: comment.trim() || undefined,
        },
        user.id
      );

      if (result.success) {
        alert(action === "approve" ? "승인되었습니다." : "반려되었습니다.");
        // 댓글 입력란 초기화
        setComment("");

        // 문서를 다시 로드하여 최신 상태 확인
        const updatedDocument = await getApprovalDocument(document.id, user?.id);
        
        if (updatedDocument.success && updatedDocument.data) {
          const doc = updatedDocument.data;
          
          // 문서 상태 업데이트
          setDocument(doc);
          
          // 결재가 완료된 경우 (승인 또는 반려) 결재 완료 문서함으로 이동
          if (doc.status === "approved" || doc.status === "rejected") {
            setTimeout(() => {
              router.push("/approval?tab=approved-documents");
            }, 500);
            return;
          }
          
          // 다음 결재자로 넘어간 경우, 현재 사용자가 더 이상 승인할 수 없으면 목록으로 이동
          if (doc.current_approver_id !== user.id) {
            // 현재 사용자가 다음 결재자가 아니면 대기 목록에서 사라지도록 목록으로 이동
            setTimeout(() => {
              router.push("/approval?tab=pending-documents");
            }, 500);
            return;
          }
          
          // 승인 이력 다시 로드
          const historyResult = await getApprovalHistory(document.id);
          if (historyResult.success && historyResult.data) {
            setApprovalHistory(historyResult.data);
          }
        } else {
          // 문서 로드 실패 시 목록으로 이동
          setTimeout(() => {
            router.push("/approval?tab=pending-documents");
          }, 500);
        }
      } else {
        alert(result.error || "처리에 실패했습니다.");
      }
    } catch (error) {
      logger.error("승인 처리 오류:", error);
      alert("처리 중 오류가 발생했습니다.");
    } finally {
      setProcessing(false);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "draft":
        return <FileText size={20} className={styles.statusDraft} />;
      case "submitted":
      case "pending":
        return <Clock size={20} className={styles.statusPending} />;
      case "approved":
        return <CheckCircle size={20} className={styles.statusApproved} />;
      case "rejected":
        return <XCircle size={20} className={styles.statusRejected} />;
      default:
        return <FileText size={20} />;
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

  const canApprove = () => {
    if (!user || !document) return false;

    // 승인이 이미 완료된 경우 (approved, rejected, cancelled) 승인 처리 섹션 숨김
    if (
      document.status === "approved" ||
      document.status === "rejected" ||
      document.status === "cancelled"
    ) {
      return false;
    }

    const userLevel = user?.positions?.level ?? 0;

    // 디버깅 로그
    logger.log("canApprove 디버깅:");
    logger.log("- userName:", user?.name);
    logger.log("- userBranch:", user?.branch);
    logger.log("- userLevel:", userLevel);
    logger.log("- documentTemplate:", document.template?.name);
    logger.log("- currentApproverId:", document.current_approver_id);
    logger.log("- userId:", user?.id);
    logger.log(
      "- isCurrentApprover:",
      document.current_approver_id === user?.id
    );

    // 현재 결재자인지 확인
    const isCurrentApprover = document.current_approver_id === user?.id;

    // 정채림의 경우 회계 관련 문서에 대해서만 승인 권한 부여
    // 단, 정채림이 현재 승인자인 경우는 모든 문서 승인 가능
    const isAccountingDocument =
      document.template?.name &&
      [
        "[운영비]입금요청서",
        "[운영비] 입금요청서",
        "[제휴]입금요청서",
        "[제휴] 입금요청서",
        "[적립금] 지출결의서",
        "[제휴] 환불요청서",
        "법인카드 사용내역 제출서",
      ].includes(document.template.name);

    const isChaerim = user?.name === "정채림";
    const hasChaerimAccountingPermission =
      isChaerim && isAccountingDocument;

    // 경영지원본부 사원 레벨(level 2)은 참조자 역할이므로 승인 권한 없음
    // 단, 회계 담당자(정채림)는 예외
    // 정채림이 현재 승인자인 경우는 모든 문서 승인 가능
    if (
      user?.branch === "경영지원본부" &&
      userLevel === 2 &&
      !hasChaerimAccountingPermission &&
      !(isChaerim && isCurrentApprover)
    ) {
      return false;
    }

    // 사용자 역할 체크 (향후 역할 테이블로 대체 예정)
    const isCEO = userLevel >= 6 || user?.name === "양병웅"; // 대표이사 레벨 또는 양병웅 (임시)
    const isAccountingManager = user?.name === "정채림"; // 회계 담당자 (임시 - 향후 역할 테이블로 대체)
    const isGeneralManager = user?.branch === "경영지원본부" && userLevel >= 3; // 경영지원본부 실장급 이상

    // TODO: 향후 사용자 역할 테이블을 만들어서 관리
    // 예: user_roles 테이블에서 role_type (CEO, ACCOUNTING_MANAGER, GENERAL_MANAGER 등)으로 관리

    // CEO가 승인할 수 없는 문서 유형 (휴가, 사원증, 명함 등)
    const isCEORestrictedDocument =
      isCEO &&
      document.template?.name &&
      [
        "휴가신청서",
        "사원증신청서",
        "사원증 신청서",
        "명함신청서",
        "명함 신청서",
      ].includes(document.template.name);

    // CEO는 제한된 문서가 아닌 경우 승인 가능
    const isCEOApprovalLine = isCEO && !isCEORestrictedDocument;

    // 경영지원본부는 직급과 관계없이 승인 가능
    // 단, 회계 담당자와 CEO는 별도 처리 (CEO 권한이 우선)
    // 정채림이 현재 승인자인 경우도 포함
    const hasGeneralApprovalPermission =
      (user?.branch === "경영지원본부" && !isAccountingManager && !isCEO) ||
      hasChaerimAccountingPermission ||
      (isChaerim && isCurrentApprover);

    // 순서대로 승인하도록 수정: 현재 결재자만 승인 가능
    // 단, currentApproverId가 null인 경우는 일반 권한 사용 (임시 해결책)
    const isApprover =
      isCurrentApprover ||
      (document.current_approver_id === null && hasGeneralApprovalPermission);

    // 디버깅 로그
    logger.log("권한 체크 결과:");
    logger.log("- isCurrentApprover:", isCurrentApprover);
    logger.log("- isCEO:", isCEO);
    logger.log("- isCEOApprovalLine:", isCEOApprovalLine);
    logger.log("- hasGeneralApprovalPermission:", hasGeneralApprovalPermission);
    logger.log(
      "- hasChaerimAccountingPermission:",
      hasChaerimAccountingPermission
    );
    logger.log("- isAccountingDocument:", isAccountingDocument);
    logger.log("- isApprover:", isApprover);
    logger.log("- documentStatus:", document.status);

    return (
      isApprover &&
      (document.status === "submitted" || document.status === "pending")
    );
  };

  const canEdit = () => {
    if (!user || !document) return false;
    return document.applicant_id === user.id && document.status === "draft";
  };

  if (isLoading || loading) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.loadingContainer}>
          <div className={styles.loading}>문서를 불러오는 중...</div>
        </div>
      </div>
    );
  }

  if (error || !document) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.errorContainer}>
          <div className={styles.error}>
            <h2>오류가 발생했습니다</h2>
            <p>{error}</p>
            <button
              className={styles.backButton}
              onClick={() => router.push("/approval")}
            >
              목록으로 돌아가기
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
          <button
            className={styles.backButton}
            onClick={() => router.push("/approval")}
          >
            <ArrowLeft size={20} />
            목록으로
          </button>
          <h1 className={styles.title}>{document.title}</h1>
        </div>

        <div className={styles.documentInfo}>
          <div className={styles.infoRow}>
            <span className={styles.label}>문서 ID:</span>
            <span className={styles.value}>{document.id}</span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.label}>상태:</span>
            <span
              className={`${styles.status} ${
                styles[
                  `status${
                    document.status.charAt(0).toUpperCase() +
                    document.status.slice(1)
                  }`
                ]
              }`}
            >
              {getStatusIcon(document.status)}
              {getStatusText(document.status)}
            </span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.label}>신청자:</span>
            <span className={styles.value}>{document.applicant_name}</span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.label}>현재 승인자:</span>
            <span className={styles.value}>
              {document.current_approver_name || "-"}
            </span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.label}>우선순위:</span>
            <span
              className={`${styles.priority} ${
                styles[
                  `priority${
                    document.priority.charAt(0).toUpperCase() +
                    document.priority.slice(1)
                  }`
                ]
              }`}
            >
              {document.priority === "urgent" ? "긴급" : "보통"}
            </span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.label}>작성일:</span>
            <span className={styles.value}>
              {formatDate(document.created_at)}
            </span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.label}>수정일:</span>
            <span className={styles.value}>
              {formatDate(document.updated_at)}
            </span>
          </div>
        </div>

        <div className={styles.formSection}>
          <h2 className={styles.sectionTitle}>양식 내용</h2>
          {document.template && (
            <>
              {logger.log("Passing documentInfo:", {
                applicant_name: document.applicant_name,
                applicant_branch: document.applicant_branch,
              })}
              <ApprovalFormRenderer
                template={document.template}
                initialData={document.form_data}
                readonly={!canEdit()}
                loading={false}
                onSubmit={() => {}} // 읽기 전용이므로 빈 함수
                onSave={() => {}} // 읽기 전용이므로 빈 함수
                documentInfo={{
                  applicant_name: document.applicant_name,
                  applicant_branch: document.applicant_branch,
                  approval_history: approvalHistory,
                  attachments: document.attachments || [],
                }}
              />
            </>
          )}
        </div>

        {canApprove() && (
          <div className={styles.approvalSection}>
            <h2 className={styles.sectionTitle}>승인 처리</h2>
            <div className={styles.commentSection}>
              <label htmlFor="comment" className={styles.commentLabel}>
                의견 (선택사항)
              </label>
              <textarea
                id="comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="승인 또는 반려 사유를 입력해주세요."
                className={styles.commentTextarea}
                rows={4}
              />
            </div>
            <div className={styles.actionButtons}>
              <button
                className={`${styles.actionButton} ${styles.approveButton}`}
                onClick={() => handleApproval("approve")}
                disabled={processing}
              >
                <CheckCircle size={20} />
                승인
              </button>
              <button
                className={`${styles.actionButton} ${styles.rejectButton}`}
                onClick={() => handleApproval("reject")}
                disabled={processing}
              >
                <XCircle size={20} />
                반려
              </button>
            </div>
          </div>
        )}

        {/* 결재 완료 상태 표시 */}
        {document &&
          (document.status === "approved" ||
            document.status === "rejected") && (
            <div className={styles.completedSection}>
              <div
                className={`${styles.completedMessage} ${
                  document.status === "approved"
                    ? styles.approvedMessage
                    : styles.rejectedMessage
                }`}
              >
                <div className={styles.completedIcon}>
                  {document.status === "approved" ? (
                    <CheckCircle size={24} />
                  ) : (
                    <XCircle size={24} />
                  )}
                </div>
                <div className={styles.completedContent}>
                  <h3 className={styles.completedTitle}>
                    {document.status === "approved"
                      ? "결재가 승인되었습니다"
                      : "결재가 반려되었습니다"}
                  </h3>
                  <p className={styles.completedDescription}>
                    {document.status === "approved"
                      ? "이 문서는 승인되어 결재가 완료되었습니다."
                      : "이 문서는 반려되어 결재가 완료되었습니다."}
                  </p>
                </div>
              </div>
            </div>
          )}

        {/* 승인 이력 섹션 */}
        {approvalHistory.length > 0 && (
          <div className={styles.historySection}>
            <h2 className={styles.sectionTitle}>승인 이력</h2>
            <div className={styles.historyList}>
              {approvalHistory.map((history, index) => (
                <div key={history.id} className={styles.historyItem}>
                  <div className={styles.historyHeader}>
                    <div className={styles.historyInfo}>
                      <span className={styles.historyApprover}>
                        {history.approver?.name || "승인자"}
                      </span>
                      <span
                        className={`${styles.historyAction} ${
                          history.action === "approve"
                            ? styles.approved
                            : styles.rejected
                        }`}
                      >
                        {history.action === "approve" ? "승인" : "반려"}
                      </span>
                    </div>
                    <span className={styles.historyDate}>
                      {new Date(history.created_at).toLocaleString("ko-KR")}
                    </span>
                  </div>
                  {history.comment && (
                    <div className={styles.historyComment}>
                      &ldquo;{history.comment}&rdquo;
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {canEdit() && (
          <div className={styles.editSection}>
            <button
              className={styles.editButton}
              onClick={() => router.push(`/approval/${document.id}/edit`)}
            >
              수정하기
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

export default function ApprovalDetailPage() {
  return (
    <Suspense
      fallback={
        <div className={styles.container}>
          <Header />
          <div className={styles.loadingContainer}>
            <div className={styles.loading}>문서를 불러오는 중...</div>
          </div>
        </div>
      }
    >
      <ApprovalDetailContent />
    </Suspense>
  );
}
