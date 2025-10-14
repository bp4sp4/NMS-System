"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter, useParams } from "next/navigation";
import { useAuth } from "@/components/AuthContext";
import Header from "@/components/Navigation";
import SignatureCanvas from "react-signature-canvas";
import { getContract, updateContract } from "@/lib/contract";
import type {
  Contract,
  CreateContractRequest,
  ContractType,
} from "@/types/contract";
import { Save, ArrowLeft } from "lucide-react";
import { logger } from "@/lib/logger";
import styles from "./page.module.css";

export default function EditContractPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const params = useParams();
  const contractId = params.id as string;

  const [contract, setContract] = useState<Contract | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 계약서 제목 수정 상태
  const [contractTitle, setContractTitle] = useState("");

  // 서명 관련 상태
  const [signatures, setSignatures] = useState<
    Array<{
      id: string;
      data: string;
      position: { x: number; y: number };
      size: { width: number; height: number };
      isSelected: boolean;
      pageNumber: number; // 어느 페이지의 서명인지 추적
    }>
  >([]);

  // PDF 페이지 네비게이션 상태
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [allPages, setAllPages] = useState<string[]>([]);
  const [currentSignature, setCurrentSignature] = useState<{
    data: string;
    position: { x: number; y: number };
    size: { width: number; height: number };
  } | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [resizeOffset, setResizeOffset] = useState({ x: 0, y: 0 });
  const [selectedSignatureId, setSelectedSignatureId] = useState<string | null>(
    null
  );
  const [editingSignatureId, setEditingSignatureId] = useState<string | null>(
    null
  );

  const signatureRef = useRef<SignatureCanvas>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const signatureContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user && !isLoading) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (contractId) {
      loadContract();
    }
  }, [contractId]);

  // 이미지 로드 후 서명 위치 조정
  useEffect(() => {
    if (contract?.contract_data?.original_image && signatures.length > 0) {
      // 이미지가 로드된 후 서명 위치를 다시 계산
      const img = new Image();
      img.onload = () => {};
      img.src = contract.contract_data.original_image;
    }
  }, [contract?.contract_data?.original_image, signatures]);

  const loadContract = async () => {
    setLoading(true);
    setError(null);

    try {
      const result = await getContract(contractId, user?.id);
      if (result.success && result.data) {
        setContract(result.data);
        setContractTitle(result.data.title || "");

        // 기존 서명 데이터 로드
        if (result.data.contract_data?.signatures) {
          setSignatures(
            result.data.contract_data.signatures.map(
              (sig: any, index: number) => ({
                id: `existing-${index}`,
                data: sig.data,
                position: sig.position,
                size: sig.size,
                isSelected: false,
                pageNumber: sig.pageNumber || 1, // 페이지 번호 추가
              })
            )
          );
        }

        // PDF 페이지 데이터 로드
        if (
          result.data.contract_data?.all_pages &&
          Array.isArray(result.data.contract_data.all_pages)
        ) {
          setAllPages(result.data.contract_data.all_pages);
        } else if (result.data.contract_data?.final_contract_image) {
          setAllPages([result.data.contract_data.final_contract_image]);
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

  // 서명 관련 함수들 (생성 페이지와 동일)
  // 간단한 드래그 시스템
  const handleDragStart = (e: React.MouseEvent, signatureId: string) => {
    e.preventDefault();
    const signature = signatures.find((sig) => sig.id === signatureId);
    if (!signature || !signatureContainerRef.current) return;

    const rect = signatureContainerRef.current.getBoundingClientRect();
    const startX = e.clientX - rect.left;
    const startY = e.clientY - rect.top;

    // 오프셋 계산
    const offsetX = startX - signature.position.x;
    const offsetY = startY - signature.position.y;

    setSelectedSignatureId(signatureId);
    setIsDragging(true);
    setDragOffset({ x: offsetX, y: offsetY });

    // 선택 상태 업데이트
    setSignatures((prev) =>
      prev.map((sig) => ({
        ...sig,
        isSelected: sig.id === signatureId,
      }))
    );

    // 마우스 이벤트 리스너 추가
    const handleMouseMove = (e: MouseEvent) => {
      if (!signatureContainerRef.current) return;

      const rect = signatureContainerRef.current.getBoundingClientRect();
      const newX = e.clientX - rect.left - offsetX;
      const newY = e.clientY - rect.top - offsetY;

      // 경계 체크
      const maxX = rect.width - signature.size.width;
      const maxY = rect.height - signature.size.height;

      setSignatures((prev) =>
        prev.map((sig) =>
          sig.id === signatureId
            ? {
                ...sig,
                position: {
                  x: Math.max(0, Math.min(newX, maxX)),
                  y: Math.max(0, Math.min(newY, maxY)),
                },
              }
            : sig
        )
      );
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
  };

  // 리사이즈 핸들러 (간단하게 유지)
  const handleResizeStart = (e: React.MouseEvent, signatureId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const signature = signatures.find((sig) => sig.id === signatureId);
    if (!signature || !signatureContainerRef.current) return;

    const rect = signatureContainerRef.current.getBoundingClientRect();
    const startX = e.clientX - rect.left;
    const startY = e.clientY - rect.top;

    setSelectedSignatureId(signatureId);
    setIsResizing(true);

    const handleMouseMove = (e: MouseEvent) => {
      const newWidth = Math.max(
        100,
        Math.min(400, e.clientX - rect.left - (startX - signature.size.width))
      );
      const newHeight = Math.max(
        50,
        Math.min(200, e.clientY - rect.top - (startY - signature.size.height))
      );

      setSignatures((prev) =>
        prev.map((sig) =>
          sig.id === signatureId
            ? { ...sig, size: { width: newWidth, height: newHeight } }
            : sig
        )
      );
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    setIsResizing(false);
    setSelectedSignatureId(null);
  };

  const handleSelectSignature = (signatureId: string) => {
    setSelectedSignatureId(signatureId);
    setSignatures((prev) =>
      prev.map((sig) => ({
        ...sig,
        isSelected: sig.id === signatureId,
      }))
    );
  };

  const handleDeleteSignature = (signatureId: string) => {
    setSignatures((prev) => prev.filter((sig) => sig.id !== signatureId));
    if (selectedSignatureId === signatureId) {
      setSelectedSignatureId(null);
    }
  };

  const handleClearSignature = () => {
    if (signatureRef.current) {
      signatureRef.current.clear();
    }
    setIsDrawing(false);
  };

  const handleSaveSignature = () => {
    if (!signatureRef.current || signatureRef.current.isEmpty()) {
      alert("서명을 그려주세요.");
      return;
    }

    try {
      const signatureData = signatureRef.current.toDataURL();
      const newSignature = {
        id: `signature-${Date.now()}`,
        data: signatureData,
        pageNumber: currentPageIndex + 1, // 현재 페이지 번호 추가
        position: {
          x: currentSignature?.position.x || 50,
          y: currentSignature?.position.y || 50,
        },
        size: currentSignature?.size || { width: 200, height: 100 },
        isSelected: false,
      };

      setSignatures((prev) => [...prev, newSignature]);
      setCurrentSignature(null);
      setIsDrawing(false);
    } catch (error) {
      logger.error("서명 저장 오류:", error);
      alert("서명 저장 중 오류가 발생했습니다.");
    }
  };

  const handleAddNewSignature = () => {
    setCurrentSignature({
      data: "",
      position: { x: 50, y: 20 },
      size: { width: 200, height: 150 },
    });
    setSelectedSignatureId(null);
    setEditingSignatureId(null);
    setSignatures((prev) => prev.map((sig) => ({ ...sig, isSelected: false })));
  };

  const handleEditSignature = (signatureId: string) => {
    const signature = signatures.find((sig) => sig.id === signatureId);
    if (signature) {
      setEditingSignatureId(signatureId);
      setCurrentSignature({
        data: signature.data,
        position: signature.position,
        size: signature.size,
      });
      setSelectedSignatureId(null);
      setSignatures((prev) =>
        prev.map((sig) => ({ ...sig, isSelected: false }))
      );
    }
  };

  const handleUpdateSignature = () => {
    if (!editingSignatureId || !currentSignature?.data) return;

    setSignatures((prev) =>
      prev.map((sig) =>
        sig.id === editingSignatureId
          ? {
              ...sig,
              data: currentSignature.data,
              position: currentSignature.position,
              size: currentSignature.size,
            }
          : sig
      )
    );

    setCurrentSignature(null);
    setEditingSignatureId(null);
  };

  const handleCancelEdit = () => {
    setCurrentSignature(null);
    setEditingSignatureId(null);
  };

  const handleSave = async () => {
    if (!contract) {
      setError("계약서 정보를 불러올 수 없습니다.");
      return;
    }

    if (!contractTitle.trim()) {
      setError("계약서 제목을 입력해주세요.");
      return;
    }

    if (signatures.length === 0) {
      setError("최소 하나의 서명을 추가해주세요.");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      // 모든 서명을 합성한 최종 이미지 생성
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // 원본 이미지 로드
      const img = new Image();
      img.onload = () => {
        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0);

        // 컨테이너 내부의 실제 이미지 표시 크기 찾기
        const imageElement =
          signatureContainerRef.current?.querySelector("img");
        if (!imageElement || !signatureContainerRef.current) return;

        const containerRect =
          signatureContainerRef.current.getBoundingClientRect();
        const imageRect = imageElement.getBoundingClientRect();

        // 이미지와 컨테이너의 오프셋 계산
        const offsetX = imageRect.left - containerRect.left;
        const offsetY = imageRect.top - containerRect.top;

        const scaleX = img.width / imageRect.width;
        const scaleY = img.height / imageRect.height;

        // 모든 서명을 그리기
        let loadedCount = 0;
        const totalSignatures = signatures.length;

        const saveContract = () => {
          const finalSignatureData = canvas.toDataURL();

          const request: CreateContractRequest = {
            template_id: "00000000-0000-0000-0000-000000000000",
            title: contractTitle.trim(),
            contract_type: contract.contract_type as ContractType,
            customer_id: contract.customer_id,
            customer_name: contract.contract_data?.customer_name || "",
            customer_phone: contract.contract_data?.customer_phone || "",
            customer_email: contract.contract_data?.customer_email || "",
            contract_data: {
              final_contract_image: finalSignatureData,
              original_image: contract.contract_data?.original_image,
              signatures: signatures,
            },
            contract_amount: contract.contract_amount || 0,
            contract_period_start: contract.contract_period_start,
            contract_period_end: contract.contract_period_end,
            priority: contract.contract_data?.priority || "normal",
          };

          updateContract(contractId, request, user?.id).then((result) => {
            if (result.success) {
              alert("계약서가 수정되었습니다.");
              router.push(`/contracts/${contractId}`);
            } else {
              setError(result.error || "계약서 수정에 실패했습니다.");
            }
            setSaving(false);
          });
        };

        signatures.forEach((signature) => {
          const sigImg = new Image();
          sigImg.onload = () => {
            // 이미지 기준 상대 위치로 계산 (헤더 높이 고려)
            const x = (signature.position.x - offsetX) * scaleX;
            const y = (signature.position.y - offsetY) * scaleY; // 헤더 높이 보정 제거 (저장할 때 이미 조정됨)
            const width = signature.size.width * scaleX;
            const height = signature.size.height * scaleY;

            ctx.drawImage(sigImg, x, y, width, height);

            loadedCount++;
            if (loadedCount === totalSignatures) {
              saveContract();
            }
          };
          sigImg.src = signature.data;
        });
      };

      if (contract.contract_data?.original_image) {
        img.src = contract.contract_data.original_image;
      } else {
        setError("원본 이미지를 찾을 수 없습니다.");
        setSaving(false);
      }
    } catch (error) {
      logger.error("계약서 수정 오류:", error);
      setError("계약서 수정 중 오류가 발생했습니다.");
      setSaving(false);
    }
  };

  if (isLoading || loading) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.loadingContainer}>
          <div className={styles.loading}>
            <h2>로딩 중...</h2>
          </div>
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
            <button onClick={() => router.back()}>돌아가기</button>
          </div>
        </div>
      </div>
    );
  }

  if (!contract) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.errorContainer}>
          <div className={styles.error}>
            <h2>계약서를 찾을 수 없습니다</h2>
            <button onClick={() => router.push("/contracts")}>
              계약서 목록으로
            </button>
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
          <button className={styles.backButton} onClick={() => router.back()}>
            <ArrowLeft size={20} />
            돌아가기
          </button>
          <h1>계약서 수정</h1>
        </div>

        {allPages.length > 0 && (
          <div className={styles.simpleUploadContainer}>
            {/* 제목 수정 섹션 */}
            <div className={styles.titleInputSection}>
              <label htmlFor="contractTitle" className={styles.titleLabel}>
                계약서 제목 <span className={styles.required}>*</span>
              </label>
              <input
                type="text"
                id="contractTitle"
                value={contractTitle}
                onChange={(e) => setContractTitle(e.target.value)}
                placeholder="예: 2025년 상반기 위탁 계약서"
                className={styles.titleInput}
                maxLength={100}
              />
            </div>

            <div className={styles.uploadContent}>
              <div className={styles.signatureSection}>
                <div className={styles.previewHeader}>
                  <h3>계약서 수정</h3>
                  <div
                    style={{
                      display: "flex",
                      gap: "10px",
                      alignItems: "center",
                    }}
                  >
                    {allPages.length > 1 && (
                      <div className={styles.pageNavigator}>
                        <button
                          className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`}
                          onClick={() =>
                            setCurrentPageIndex((prev) => Math.max(0, prev - 1))
                          }
                          disabled={currentPageIndex <= 0}
                        >
                          ← 이전
                        </button>
                        <span>
                          {currentPageIndex + 1} / {allPages.length}
                        </span>
                        <button
                          className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`}
                          onClick={() =>
                            setCurrentPageIndex((prev) =>
                              Math.min(allPages.length - 1, prev + 1)
                            )
                          }
                          disabled={currentPageIndex >= allPages.length - 1}
                        >
                          다음 →
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div
                  className={styles.signatureContainer}
                  ref={signatureContainerRef}
                  onClick={() => setSelectedSignatureId(null)} // 배경 클릭 시 선택 해제
                >
                  {/* 계약서 이미지 */}
                  <div className={styles.contractImagePreview}>
                    <img
                      src={allPages[currentPageIndex]}
                      alt={`계약서 페이지 ${currentPageIndex + 1}`}
                      className={styles.previewImage}
                    />
                  </div>

                  {/* 기존 서명들 표시 */}
                  {signatures
                    .filter((sig) => sig.pageNumber === currentPageIndex + 1)
                    .map((signature) => (
                      <div
                        key={signature.id}
                        className={`${styles.draggableSignature} ${
                          signature.isSelected ? styles.selected : ""
                        } ${
                          isDragging && selectedSignatureId === signature.id
                            ? styles.dragging
                            : ""
                        }`}
                        style={{
                          left: signature.position.x,
                          top: signature.position.y,
                          width: signature.size.width,
                          height: signature.size.height,
                        }}
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          handleDragStart(e, signature.id);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectSignature(signature.id);
                        }}
                      >
                        <div className={styles.signaturePreview}>
                          <img
                            src={signature.data}
                            alt="서명"
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "contain",
                            }}
                          />
                        </div>
                        {signature.isSelected && (
                          <div
                            className={styles.resizeHandle}
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              handleResizeStart(e, signature.id);
                            }}
                          />
                        )}
                      </div>
                    ))}

                  {/* 새 서명 캔버스 */}
                  {currentSignature && !editingSignatureId && (
                    <div
                      className={styles.newSignatureCanvas}
                      style={{
                        left: currentSignature.position.x,
                        top: currentSignature.position.y,
                        width: currentSignature.size.width,
                        height: currentSignature.size.height,
                      }}
                    >
                      <div className={styles.newSignatureLabel}>새 서명</div>
                      <div className={styles.signatureCanvasWrapper}>
                        <SignatureCanvas
                          ref={signatureRef}
                          canvasProps={{
                            className: styles.signatureCanvas,
                            onMouseDown: () => setIsDrawing(true),
                            onMouseUp: () => setIsDrawing(false),
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* === 통합 액션 바 === */}
              <div className={styles.actionsContainer}>
                {(selectedSignatureId || currentSignature) && (
                  <div className={styles.contextualActions}>
                    {/* 서명 선택 시 */}
                    {selectedSignatureId && (
                      <>
                        <button
                          className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`}
                          onClick={() =>
                            handleEditSignature(selectedSignatureId)
                          }
                        >
                          수정
                        </button>
                        <button
                          className={`${styles.btn} ${styles.btnDestructive} ${styles.btnSmall}`}
                          onClick={() =>
                            handleDeleteSignature(selectedSignatureId)
                          }
                        >
                          삭제
                        </button>
                      </>
                    )}

                    {/* 새 서명/서명 수정 시 */}
                    {currentSignature && (
                      <>
                        <button
                          className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`}
                          onClick={handleClearSignature}
                        >
                          지우기
                        </button>
                        <button
                          className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`}
                          onClick={
                            editingSignatureId
                              ? handleCancelEdit
                              : () => setCurrentSignature(null)
                          }
                        >
                          취소
                        </button>
                        <button
                          className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSmall}`}
                          onClick={
                            editingSignatureId
                              ? handleUpdateSignature
                              : handleSaveSignature
                          }
                          disabled={
                            !isDrawing && signatureRef.current?.isEmpty()
                          }
                        >
                          {editingSignatureId ? "수정 완료" : "서명 적용"}
                        </button>
                      </>
                    )}
                  </div>
                )}

                <div className={styles.mainActions}>
                  <button
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={handleAddNewSignature}
                    disabled={!!currentSignature}
                  >
                    + 새 서명 추가
                  </button>
                  <button
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    onClick={handleSave}
                    disabled={
                      saving || signatures.length === 0 || !contractTitle.trim()
                    }
                  >
                    <Save size={20} />
                    {saving ? "수정 중..." : "계약서 수정 완료"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 합성용 숨겨진 캔버스 */}
        <canvas ref={canvasRef} style={{ display: "none" }} />
      </div>
    </div>
  );
}
