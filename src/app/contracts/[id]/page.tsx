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
  Signature,
  Download,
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

  // PDF 페이지 네비게이션 상태
  const [currentPageIndex, setCurrentPageIndex] = useState(0);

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

  const handleDownloadPDF = async () => {
    if (!contract) return;

    try {
      setProcessing(true);

      // PDF.js를 동적으로 import
      const pdfjsLib = await import("pdfjs-dist");
      pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";

      // 계약서 이미지들을 PDF로 변환
      const { jsPDF } = await import("jspdf");

      const contractData = contract.contract_data;
      const pagesToDownload =
        contractData?.all_pages && Array.isArray(contractData.all_pages)
          ? contractData.all_pages
          : contractData?.final_contract_image
          ? [contractData.final_contract_image]
          : [];

      if (pagesToDownload.length === 0) {
        alert("다운로드할 계약서 이미지가 없습니다.");
        return;
      }

      // 첫 번째 이미지로 PDF 크기 결정
      const firstImg = new Image();
      firstImg.crossOrigin = "anonymous";

      await new Promise<void>((resolve) => {
        firstImg.onload = () => {
          // 이미지 크기에 맞는 PDF 생성 (A4 비율 유지하되 크기 조정)
          const imgWidth = firstImg.width;
          const imgHeight = firstImg.height;
          const imgRatio = imgWidth / imgHeight;

          // A4 비율 (210mm x 297mm)
          const a4Ratio = 210 / 297;

          let pdfWidth, pdfHeight;

          if (imgRatio > a4Ratio) {
            // 이미지가 더 넓은 경우 - 너비 기준
            pdfWidth = 210;
            pdfHeight = 210 / imgRatio;
          } else {
            // 이미지가 더 높은 경우 - 높이 기준
            pdfHeight = 297;
            pdfWidth = 297 * imgRatio;
          }

          // PDF 생성 (이미지 크기에 맞춤)
          const pdf = new jsPDF({
            orientation: pdfWidth > pdfHeight ? "landscape" : "portrait",
            unit: "mm",
            format: [pdfWidth, pdfHeight],
          });

          // 모든 페이지 처리
          const processPages = async () => {
            for (let i = 0; i < pagesToDownload.length; i++) {
              if (i > 0) {
                pdf.addPage([pdfWidth, pdfHeight]);
              }

              const img = new Image();
              img.crossOrigin = "anonymous";

              await new Promise<void>((resolve) => {
                img.onload = () => {
                  // 이미지를 PDF 페이지 전체에 맞춤 (여백 없음)
                  pdf.addImage(img, "PNG", 0, 0, pdfWidth, pdfHeight);
                  resolve();
                };
                img.src = pagesToDownload[i];
              });
            }

            // PDF 다운로드
            const fileName = `${contract.title || "계약서"}_${
              new Date().toISOString().split("T")[0]
            }.pdf`;
            pdf.save(fileName);
          };

          processPages();
          resolve();
        };
        firstImg.src = pagesToDownload[0];
      });
    } catch (error) {
      logger.error("PDF 다운로드 오류:", error);
      alert("PDF 다운로드 중 오류가 발생했습니다.");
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
            className={`${styles.btn} ${styles.btnSecondary}`}
            onClick={() => router.push("/contracts")}
          >
            <ArrowLeft size={16} />
            목록으로
          </button>

          {/* 액션 버튼들 */}
          <div className={styles.pageActions}>
            <button
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={handleDownloadPDF}
              disabled={processing}
            >
              <Download size={16} />
              PDF 다운로드
            </button>
            {canEdit() && (
              <>
                <button
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  onClick={() => router.push(`/contracts/${contract.id}/edit`)}
                >
                  <Edit size={16} />
                  수정
                </button>
                <button
                  className={`${styles.btn} ${styles.btnDestructive}`}
                  onClick={handleDeleteContract}
                  disabled={processing}
                >
                  <XCircle size={16} />
                  삭제
                </button>
              </>
            )}
          </div>
        </div>

        <div className={styles.card}>
          <h2 className={styles.sectionTitle}>계약 정보</h2>
          <div className={styles.infoGrid}>
            <div className={styles.infoItem}>
              <span className={styles.label}>계약서 번호</span>
              <span className={styles.value}>{contract.contract_number}</span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.label}>제목</span>
              <span className={styles.value}>{contract.title}</span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.label}>계약유형</span>
              <span className={styles.value}>{contract.contract_type}</span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.label}>작성자</span>
              <span className={styles.value}>
                {contract.applicant_name || "-"}
              </span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.label}>작성일</span>
              <span className={styles.value}>
                {formatDate(contract.created_at)}
              </span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.label}>상태</span>
              <span className={styles.value}>
                {getStatusText(contract.status)}
              </span>
            </div>
          </div>
        </div>

        {/* 서명된 계약서 이미지 섹션 */}
        {(() => {
          const pages =
            contract.contract_data?.all_pages ||
            (contract.contract_data?.final_contract_image
              ? [contract.contract_data.final_contract_image]
              : []);
          if (pages.length === 0) return null;

          return (
            <div className={styles.card}>
              <div className={styles.contractViewerHeader}>
                <h2
                  className={styles.sectionTitle}
                  style={{ border: "none", padding: 0, margin: 0 }}
                >
                  <FileText size={20} />
                  계약서 보기
                </h2>
                {pages.length > 1 && (
                  <div className={styles.pageNavigator}>
                    <button
                      className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`}
                      onClick={() =>
                        setCurrentPageIndex((prev) => Math.max(0, prev - 1))
                      }
                      disabled={currentPageIndex === 0}
                    >
                      ←
                    </button>
                    <span>
                      {currentPageIndex + 1} / {pages.length}
                    </span>
                    <button
                      className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`}
                      onClick={() =>
                        setCurrentPageIndex((prev) =>
                          Math.min(pages.length - 1, prev + 1)
                        )
                      }
                      disabled={currentPageIndex >= pages.length - 1}
                    >
                      →
                    </button>
                  </div>
                )}
              </div>
              <div className={styles.signatureImageContainer}>
                <img
                  src={pages[currentPageIndex]}
                  alt={`서명된 계약서 페이지 ${currentPageIndex + 1}`}
                  className={styles.signatureImage}
                />
              </div>
            </div>
          );
        })()}

        {/* 승인 처리 섹션 */}
        {canApprove() && (
          <div className={`${styles.card} ${styles.approvalSection}`}>
            <h2 className={styles.sectionTitle}>승인 처리</h2>
            <textarea
              id="comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="승인 또는 반려 사유를 입력해주세요 (선택사항)"
              className={styles.commentTextarea}
              rows={3}
            />
            <div className={styles.approvalActions}>
              <button
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={handleOpenSignatureModal}
                disabled={processing}
              >
                <Signature size={16} />
                서명
              </button>
              <button
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={() => handleApproval("reject")}
                disabled={processing}
              >
                <XCircle size={16} />
                반려
              </button>
              <button
                className={`${styles.btn} ${styles.btnPrimary}`}
                onClick={() => handleApproval("approve")}
                disabled={processing}
              >
                <CheckCircle size={16} />
                승인
              </button>
            </div>
          </div>
        )}

        {/* 서명 이력 */}
        {signatures.length > 0 && (
          <div className={styles.card}>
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
                    </div>
                    <span className={styles.signatureDate}>
                      {formatDate(signature.signed_at)}
                    </span>
                  </div>
                  {signature.signature_data && (
                    <div className={styles.signatureImgContainer}>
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

        {/* 승인 이력 */}
        {approvalHistory.length > 0 && (
          <div className={styles.card}>
            <h2 className={styles.sectionTitle}>승인 이력</h2>
            <div className={styles.historyList}>
              {approvalHistory.map((history) => (
                <div key={history.id} className={styles.historyItem}>
                  <div className={styles.historyHeader}>
                    <div className={styles.historyInfo}>
                      <span className={styles.approverName}>
                        {history.approver_name || "승인자"}
                      </span>
                      <span
                        className={`${styles.actionBadge} ${
                          styles[
                            history.action === "approve"
                              ? "approved"
                              : "rejected"
                          ]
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
                    <p className={styles.historyComment}>{history.comment}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 서명 모달 */}
        {showSignatureModal && (
          <div className={styles.signatureModal}>
            <div className={styles.signatureModalContent}>
              <div className={styles.signatureModalHeader}>
                <h2>전자 서명</h2>
              </div>
              <div className={styles.signatureModalBody}>
                <div className={styles.signatureCanvasWrapper}>
                  <SignatureCanvas
                    ref={signatureRef}
                    canvasProps={{ className: styles.signatureCanvas }}
                    penColor="black"
                  />
                </div>
              </div>
              <div className={styles.signatureModalActions}>
                <button
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  onClick={handleClearSignature}
                >
                  다시 서명
                </button>
                <div>
                  <button
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={handleCloseSignatureModal}
                    style={{ marginRight: "0.5rem" }}
                  >
                    취소
                  </button>
                  <button
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    onClick={handleSaveSignature}
                  >
                    서명 저장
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
