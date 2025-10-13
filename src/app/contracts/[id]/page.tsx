"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import { logger } from "@/lib/logger";
import { useAuth } from "@/components/AuthContext";
import { useRouter, useParams } from "next/navigation";
import Header from "@/components/Navigation";
import SignatureCanvas from "react-signature-canvas";
import {
  getContract,
  processContractApproval,
  getContractApprovalHistory,
  getContractSignatures,
  saveContractSignature,
  deleteContract,
} from "@/lib/contract";
import type {
  Contract,
  ContractApprovalRequest,
  ContractApprovalHistory,
  ContractSignature,
} from "@/types/contract";
import {
  ArrowLeft,
  CheckCircle,
  XCircle,
  Clock,
  FileText,
  Edit,
  User,
  Calendar,
  DollarSign,
  Building,
  Phone,
  Mail,
  Signature,
} from "lucide-react";
import styles from "./page.module.css";

function ContractDetailContent() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const params = useParams();
  const contractId = params.id as string;

  const [contract, setContract] = useState<Contract | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [comment, setComment] = useState("");
  const [approvalHistory, setApprovalHistory] = useState<
    ContractApprovalHistory[]
  >([]);
  const [signatures, setSignatures] = useState<ContractSignature[]>([]);

  // 서명 관련 상태
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [signatureData, setSignatureData] = useState<string | null>(null);
  const [contractImage, setContractImage] = useState<string | null>(null);
  const signatureRef = useRef<SignatureCanvas>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (contractId) {
      loadContract();
    }
  }, [contractId]);

  const loadContract = async () => {
    setLoading(true);
    setError(null);

    try {
      const result = await getContract(contractId, user?.id);

      if (result.success && result.data) {
        setContract(result.data);

        // 승인 이력 로드
        const historyResult = await getContractApprovalHistory(contractId);
        if (historyResult.success && historyResult.data) {
          setApprovalHistory(historyResult.data);
        }

        // 서명 이력 로드
        const signaturesResult = await getContractSignatures(contractId);
        if (signaturesResult.success && signaturesResult.data) {
          setSignatures(signaturesResult.data);
        }
      } else {
        setError(result.error || "계약서를 불러오는데 실패했습니다.");
      }
    } catch (error) {
      logger.error("계약서 로드 오류:", error);
      setError("계약서를 불러오는데 실패했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteContract = async () => {
    if (!contract) return;

    const confirmed = confirm("정말로 이 계약서를 삭제하시겠습니까?");
    if (!confirmed) return;

    try {
      setProcessing(true);
      const result = await deleteContract(contract.id, user?.id);

      if (result.success) {
        alert("계약서가 삭제되었습니다.");
        router.push("/contracts");
      } else {
        alert(result.error || "계약서 삭제에 실패했습니다.");
      }
    } catch (error) {
      logger.error("계약서 삭제 오류:", error);
      alert("계약서 삭제 중 오류가 발생했습니다.");
    } finally {
      setProcessing(false);
    }
  };

  const handleApproval = async (action: "approve" | "reject") => {
    if (!contract || !user) return;

    setProcessing(true);
    try {
      const request: ContractApprovalRequest = {
        contract_id: contract.id,
        action,
        comment: comment.trim() || undefined,
      };

      const result = await processContractApproval(request, user.id);

      if (result.success) {
        alert(action === "approve" ? "승인되었습니다." : "반려되었습니다.");
        loadContract(); // 계약서 상태 새로고침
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
      case "pending":
        return <Clock size={20} className={styles.statusPending} />;
      case "approved":
        return <CheckCircle size={20} className={styles.statusApproved} />;
      case "rejected":
        return <XCircle size={20} className={styles.statusRejected} />;
      case "signed":
        return <Signature size={20} className={styles.statusSigned} />;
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
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("ko-KR", {
      style: "currency",
      currency: "KRW",
    }).format(amount);
  };

  const canApprove = () => {
    if (!user || !contract) return false;

    // 경영지원본부 실장만 승인 가능
    const isApprover = user.branch === "경영지원본부" && user.name === "경영";

    return isApprover && contract.status === "pending";
  };

  const canEdit = () => {
    if (!user || !contract) return false;
    return contract.applicant_id === user.id && contract.status === "draft";
  };

  // 서명 관련 함수들
  const handleOpenSignatureModal = () => {
    setShowSignatureModal(true);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setContractImage(event.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCloseSignatureModal = () => {
    setShowSignatureModal(false);
    setSignatureData(null);
    if (signatureRef.current) {
      signatureRef.current.clear();
    }
  };

  const handleSaveSignature = async () => {
    if (!signatureRef.current || !user || !contract) return;

    const isEmpty = signatureRef.current.isEmpty();
    if (isEmpty) {
      alert("서명을 작성해주세요.");
      return;
    }

    try {
      let finalSignatureData: string;

      // 계약서 이미지가 있으면 이미지와 서명 합성
      if (contractImage && canvasRef.current) {
        const canvas = canvasRef.current;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        // 이미지 로드
        const img = new Image();
        img.onload = async () => {
          // 캔버스 크기를 이미지 크기에 맞춤
          canvas.width = img.width;
          canvas.height = img.height;

          // 이미지 그리기
          ctx.drawImage(img, 0, 0);

          // 서명 그리기
          const signatureDataUrl = signatureRef.current!.toDataURL();
          const sigImg = new Image();
          sigImg.onload = async () => {
            // 서명을 이미지 하단 중앙에 배치
            const sigWidth = 300;
            const sigHeight = (sigImg.height / sigImg.width) * sigWidth;
            const x = (canvas.width - sigWidth) / 2;
            const y = canvas.height - sigHeight + 50;

            ctx.drawImage(sigImg, x, y, sigWidth, sigHeight);

            // 합성된 이미지를 데이터 URL로 변환
            finalSignatureData = canvas.toDataURL();
            setSignatureData(finalSignatureData);

            // 서명 데이터 저장
            await saveSignatureData(finalSignatureData);
          };
          sigImg.src = signatureDataUrl;
        };
        img.src = contractImage;
      } else {
        // 이미지 없이 서명만 저장
        finalSignatureData = signatureRef.current.toDataURL();
        setSignatureData(finalSignatureData);
        await saveSignatureData(finalSignatureData);
      }
    } catch (error) {
      logger.error("서명 저장 오류:", error);
      alert("서명 저장 중 오류가 발생했습니다.");
    }
  };

  const saveSignatureData = async (signatureDataUrl: string) => {
    if (!user || !contract) return;

    try {
      const result = await saveContractSignature(
        contract.id,
        user.id,
        signatureDataUrl
      );

      if (result.success) {
        logger.log("서명 저장 성공:", result.data);
        alert("서명이 저장되었습니다.");

        // 서명 목록 새로고침
        const signaturesResult = await getContractSignatures(contract.id);
        if (signaturesResult.success && signaturesResult.data) {
          setSignatures(signaturesResult.data);
        }

        handleCloseSignatureModal();
      } else {
        alert(result.error || "서명 저장에 실패했습니다.");
      }
    } catch (error) {
      logger.error("서명 저장 오류:", error);
      alert("서명 저장 중 오류가 발생했습니다.");
    }
  };

  const handleClearSignature = () => {
    if (signatureRef.current) {
      signatureRef.current.clear();
    }
  };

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

  if (error || !contract) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.errorContainer}>
          <div className={styles.error}>
            <h2>오류가 발생했습니다</h2>
            <p>{error}</p>
            <button
              className={styles.backButton}
              onClick={() => router.push("/contracts")}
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
            onClick={() => router.push("/contracts")}
          >
            <ArrowLeft size={20} />
            목록으로
          </button>
          <h1 className={styles.title}>{contract.title}</h1>
        </div>

        <div className={styles.contractInfo}>
          <div className={styles.infoRow}>
            <span className={styles.label}>계약서 번호:</span>
            <span className={styles.value}>{contract.contract_number}</span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.label}>상태:</span>
            <span
              className={`${styles.status} ${
                styles[
                  `status${
                    contract.status.charAt(0).toUpperCase() +
                    contract.status.slice(1)
                  }`
                ]
              }`}
            >
              {getStatusIcon(contract.status)}
              {getStatusText(contract.status)}
            </span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.label}>계약유형:</span>
            <span className={styles.value}>{contract.contract_type}</span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.label}>신청자:</span>
            <span className={styles.value}>
              {contract.applicant_name || "신청자"}
            </span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.label}>현재 승인자:</span>
            <span className={styles.value}>
              {contract.current_approver_name || "-"}
            </span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.label}>작성일:</span>
            <span className={styles.value}>
              {formatDate(contract.created_at)}
            </span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.label}>수정일:</span>
            <span className={styles.value}>
              {formatDate(contract.updated_at)}
            </span>
          </div>
        </div>

        {/* 고객 정보 섹션 */}
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <User size={20} />
            고객 정보
          </h2>
          <div className={styles.customerInfo}>
            <div className={styles.customerRow}>
              <Building size={16} />
              <span className={styles.customerLabel}>고객명:</span>
              <span className={styles.customerValue}>
                {contract.customer_name}
              </span>
            </div>
            {contract.customer_phone && (
              <div className={styles.customerRow}>
                <Phone size={16} />
                <span className={styles.customerLabel}>연락처:</span>
                <span className={styles.customerValue}>
                  {contract.customer_phone}
                </span>
              </div>
            )}
            {contract.customer_email && (
              <div className={styles.customerRow}>
                <Mail size={16} />
                <span className={styles.customerLabel}>이메일:</span>
                <span className={styles.customerValue}>
                  {contract.customer_email}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* 서명된 계약서 이미지 섹션 */}
        {contract.contract_data?.final_contract_image && (
          <div className={styles.section}>
            <h2 className={styles.sectionTitle}>
              <FileText size={20} />
              서명된 계약서
            </h2>
            <div className={styles.signatureImageContainer}>
              <img
                src={contract.contract_data.final_contract_image}
                alt="서명된 계약서"
                className={styles.signatureImage}
              />
            </div>
          </div>
        )}

        {/* 원본 계약서 이미지 섹션 */}
        {contract.contract_data?.original_image && (
          <div className={styles.section}>
            <h2 className={styles.sectionTitle}>
              <FileText size={20} />
              원본 계약서
            </h2>
            <div className={styles.contractImageContainer}>
              <img
                src={contract.contract_data.original_image}
                alt="원본 계약서"
                className={styles.contractImage}
              />
            </div>
          </div>
        )}

        {/* 계약서 내용 섹션 */}
        {contract.contract_data && (
          <div className={styles.section}>
            <h2 className={styles.sectionTitle}>
              <FileText size={20} />
              계약서 데이터
            </h2>
            <div className={styles.contractData}>
              {Object.entries(contract.contract_data)
                .filter(
                  ([key]) =>
                    key !== "final_contract_image" &&
                    key !== "original_image" &&
                    key !== "signatures"
                )
                .map(([key, value]) => (
                  <div key={key} className={styles.dataRow}>
                    <span className={styles.dataLabel}>{key}:</span>
                    <span className={styles.dataValue}>
                      {typeof value === "object"
                        ? JSON.stringify(value)
                        : String(value)}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* 계약 조건 섹션 */}
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <DollarSign size={20} />
            계약 조건
          </h2>
          <div className={styles.contractTerms}>
            <div className={styles.termRow}>
              <span className={styles.termLabel}>계약금액:</span>
              <span className={styles.termValue}>
                {formatCurrency(contract.contract_amount)}
              </span>
            </div>
            {contract.contract_period_start && (
              <div className={styles.termRow}>
                <span className={styles.termLabel}>계약기간:</span>
                <span className={styles.termValue}>
                  {formatDate(contract.contract_period_start)}
                  {contract.contract_period_end &&
                    ` ~ ${formatDate(contract.contract_period_end)}`}
                </span>
              </div>
            )}
            {contract.effective_date && (
              <div className={styles.termRow}>
                <span className={styles.termLabel}>효력발생일:</span>
                <span className={styles.termValue}>
                  {formatDate(contract.effective_date)}
                </span>
              </div>
            )}
            {contract.expiry_date && (
              <div className={styles.termRow}>
                <span className={styles.termLabel}>만료일:</span>
                <span className={styles.termValue}>
                  {formatDate(contract.expiry_date)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* 서명 이력 섹션 */}
        {signatures.length > 0 && (
          <div className={styles.section}>
            <h2 className={styles.sectionTitle}>
              <Signature size={20} />
              서명 이력
            </h2>
            <div className={styles.signaturesList}>
              {signatures.map((signature) => (
                <div key={signature.id} className={styles.signatureItem}>
                  <div className={styles.signatureHeader}>
                    <div className={styles.signatureInfo}>
                      <span className={styles.signerName}>
                        {signature.signer?.name || "서명자"}
                      </span>
                      <span className={styles.signerBranch}>
                        {signature.signer?.branch || "부서"}
                      </span>
                    </div>
                    <span className={styles.signatureDate}>
                      {formatDate(signature.signed_at)}
                    </span>
                  </div>
                  {signature.signature_data && (
                    <div className={styles.signatureImage}>
                      <img
                        src={signature.signature_data}
                        alt="서명"
                        className={styles.signatureImg}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 승인 처리 섹션 */}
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
                className={`${styles.actionButton} ${styles.signatureButton}`}
                onClick={handleOpenSignatureModal}
                disabled={processing}
              >
                <Signature size={20} />
                서명
              </button>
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

        {/* 승인 이력 섹션 */}
        {approvalHistory.length > 0 && (
          <div className={styles.historySection}>
            <h2 className={styles.sectionTitle}>승인 이력</h2>
            <div className={styles.historyList}>
              {approvalHistory.map((history) => (
                <div key={history.id} className={styles.historyItem}>
                  <div className={styles.historyHeader}>
                    <div className={styles.historyInfo}>
                      <span className={styles.historyApprover}>
                        {history.approver_name || "승인자"}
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
                      {formatDate(history.created_at)}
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

        {/* 수정/삭제 버튼 */}
        {canEdit() && (
          <div className={styles.editSection}>
            <button
              className={styles.editButton}
              onClick={() => router.push(`/contracts/${contract.id}/edit`)}
            >
              <Edit size={20} />
              수정하기
            </button>
            <button
              className={styles.deleteButton}
              onClick={handleDeleteContract}
            >
              <XCircle size={20} />
              삭제하기
            </button>
          </div>
        )}

        {/* 서명 모달 */}
        {showSignatureModal && (
          <div className={styles.signatureModal}>
            <div className={styles.signatureModalContent}>
              <div className={styles.signatureModalHeader}>
                <h2>전자 서명</h2>
                <button
                  className={styles.closeButton}
                  onClick={handleCloseSignatureModal}
                >
                  ×
                </button>
              </div>

              {/* 계약서 이미지 업로드 */}
              <div className={styles.imageUploadSection}>
                <label
                  htmlFor="contractImageUpload"
                  className={styles.uploadLabel}
                >
                  📄 계약서 이미지 업로드
                </label>
                <input
                  id="contractImageUpload"
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className={styles.fileInput}
                />
                {contractImage && (
                  <p className={styles.uploadSuccess}>
                    ✓ 이미지가 업로드되었습니다
                  </p>
                )}
              </div>

              <div className={styles.signatureCanvasContainer}>
                {contractImage ? (
                  /* 이미지가 있으면 이미지를 배경으로 표시 */
                  <div className={styles.imageWithSignature}>
                    <img
                      src={contractImage}
                      alt="계약서"
                      className={styles.contractBackgroundImage}
                    />
                    <div className={styles.signatureOverlay}>
                      <SignatureCanvas
                        ref={signatureRef}
                        canvasProps={{
                          className: styles.signatureCanvas,
                          width: 500,
                          height: 200,
                        }}
                        backgroundColor="rgba(255, 255, 255, 0)"
                        penColor="blue"
                      />
                    </div>
                  </div>
                ) : (
                  /* 이미지가 없으면 빈 캔버스 */
                  <SignatureCanvas
                    ref={signatureRef}
                    canvasProps={{
                      className: styles.signatureCanvas,
                      width: 500,
                      height: 200,
                    }}
                    backgroundColor="rgba(255, 255, 255, 0)"
                    penColor="black"
                  />
                )}
              </div>

              {/* 숨겨진 캔버스 (이미지와 서명 합성용) */}
              <canvas ref={canvasRef} style={{ display: "none" }} />

              <div className={styles.signatureModalActions}>
                <button
                  className={styles.clearButton}
                  onClick={handleClearSignature}
                >
                  서명 지우기
                </button>
                <div className={styles.signatureModalButtons}>
                  <button
                    className={styles.cancelButton}
                    onClick={handleCloseSignatureModal}
                  >
                    취소
                  </button>
                  <button
                    className={styles.saveButton}
                    onClick={handleSaveSignature}
                  >
                    저장
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function ContractDetailPage() {
  return (
    <Suspense
      fallback={
        <div className={styles.container}>
          <Header />
          <div className={styles.loadingContainer}>
            <div className={styles.loading}>계약서를 불러오는 중...</div>
          </div>
        </div>
      }
    >
      <ContractDetailContent />
    </Suspense>
  );
}
