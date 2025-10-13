"use client";

import { useState, useEffect, useRef } from "react";
import { logger } from "@/lib/logger";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import SignatureCanvas from "react-signature-canvas";
import { createContract } from "@/lib/contract";
import type { ContractType, CreateContractRequest } from "@/types/contract";
import { ArrowLeft, Save } from "lucide-react";
import styles from "./page.module.css";

export default function CreateContractPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 서명 관련 상태
  const [contractImage, setContractImage] = useState<string | null>(null);
  const [signatures, setSignatures] = useState<
    Array<{
      id: string;
      data: string;
      position: { x: number; y: number };
      size: { width: number; height: number };
      isSelected: boolean;
    }>
  >([]);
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

  // 서명 관련 함수들
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setContractImage(event.target?.result as string);
        setSignatures([]); // 모든 서명 초기화
        setCurrentSignature(null);
        setSelectedSignatureId(null);
        if (signatureRef.current) {
          signatureRef.current.clear();
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleClearSignature = () => {
    if (signatureRef.current) {
      signatureRef.current.clear();
    }
    setCurrentSignature(null);
    setIsDrawing(false);
  };

  const handleDeleteSignature = (signatureId: string) => {
    setSignatures((prev) => prev.filter((sig) => sig.id !== signatureId));
    if (selectedSignatureId === signatureId) {
      setSelectedSignatureId(null);
    }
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
  };

  const handleSaveSignature = async () => {
    if (!signatureRef.current || !contractImage) return;

    const isEmpty = signatureRef.current.isEmpty();
    if (isEmpty) {
      alert("서명을 작성해주세요.");
      return;
    }

    try {
      const signatureDataUrl = signatureRef.current.toDataURL();
      const newSignature = {
        id: Date.now().toString(),
        data: signatureDataUrl,
        position: {
          x: currentSignature?.position.x || 0,
          y: currentSignature?.position.y || 0,
        },
        size: currentSignature?.size || { width: 200, height: 100 },
        isSelected: false,
      };

      setSignatures((prev) => [...prev, newSignature]);
      setCurrentSignature(null);
      setIsDrawing(false);

      if (signatureRef.current) {
        signatureRef.current.clear();
      }

      alert("서명이 추가되었습니다.");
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
    if (!contractImage) {
      setError("계약서 이미지를 업로드해주세요.");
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

      // 이미지 로드
      const img = new Image();
      img.onload = () => {
        // 캔버스 크기를 이미지 크기에 맞춤
        canvas.width = img.width;
        canvas.height = img.height;

        // 이미지 그리기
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

        // 모든 서명을 그리기 (비동기 처리)
        let loadedCount = 0;
        const totalSignatures = signatures.length;

        const saveContract = () => {
          // 합성된 이미지를 데이터 URL로 변환
          const finalSignatureData = canvas.toDataURL();

          const request: CreateContractRequest = {
            template_id: "00000000-0000-0000-0000-000000000000",
            title: "계약서",
            contract_type: "계약서" as ContractType,
            customer_id: undefined,
            customer_name: "",
            customer_phone: "",
            customer_email: "",
            contract_data: {
              final_contract_image: finalSignatureData,
              original_image: contractImage,
              signatures: signatures, // 개별 서명 데이터도 저장
            },
            contract_amount: 0,
            contract_period_start: undefined,
            contract_period_end: undefined,
            priority: "normal",
          };

          createContract(request, user?.id).then((result) => {
            if (result.success) {
              alert("계약서가 저장되었습니다.");
              router.push("/contracts");
            } else {
              setError(result.error || "계약서 저장에 실패했습니다.");
            }
            setSaving(false);
          });
        };

        signatures.forEach((signature) => {
          const sigImg = new Image();
          sigImg.onload = () => {
            // 컨테이너 기준 위치에서 이미지 오프셋과 헤더 높이를 빼서 이미지 기준 위치로 변환
            const x = (signature.position.x - offsetX) * scaleX;
            const y = (signature.position.y - offsetY) * scaleY; // 헤더 높이 보정 제거 (저장할 때 이미 조정됨)
            const width = signature.size.width * scaleX;
            const height = signature.size.height * scaleY;

            ctx.drawImage(sigImg, x, y, width, height);

            loadedCount++;
            if (loadedCount === totalSignatures) {
              // 모든 서명이 로드되면 저장
              saveContract();
            }
          };
          sigImg.src = signature.data;
        });
      };
      img.src = contractImage;
    } catch (error) {
      logger.error("계약서 저장 오류:", error);
      setError("계약서 저장 중 오류가 발생했습니다.");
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
            <button
              className={styles.retryButton}
              onClick={() => router.push("/contracts")}
            >
              계약서 목록으로 돌아가기
            </button>
          </div>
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
      <main className={styles.main}>
        <div className={styles.header}>
          <button className={styles.backButton} onClick={() => router.back()}>
            <ArrowLeft size={20} />
            뒤로가기
          </button>
          <h1 className={styles.title}>계약서 업로드</h1>
        </div>

        {error && (
          <div className={styles.errorAlert}>
            <p>{error}</p>
          </div>
        )}

        <div className={styles.simpleUploadContainer}>
          <div className={styles.uploadHeader}>
            <h2 className={styles.uploadTitle}>계약서 업로드 및 서명</h2>
            <p className={styles.uploadDescription}>
              계약서 이미지를 업로드하고 이미지 위에 직접 서명하세요
            </p>
          </div>

          <div className={styles.uploadContent}>
            {!contractImage ? (
              <div className={styles.uploadArea}>
                <div className={styles.uploadIcon}>📄</div>
                <h3>계약서 이미지를 업로드하세요</h3>
                <p>JPG, PNG 파일을 지원합니다</p>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className={styles.uploadInput}
                  id="contractUpload"
                />
                <label htmlFor="contractUpload" className={styles.uploadButton}>
                  파일 선택
                </label>
              </div>
            ) : (
              <div className={styles.signatureSection}>
                <div className={styles.previewHeader}>
                  <h3>계약서에 서명하기</h3>
                  <button
                    className={styles.changeButton}
                    onClick={() => {
                      setContractImage(null);
                      setSignatures([]);
                      setCurrentSignature(null);
                      if (signatureRef.current) {
                        signatureRef.current.clear();
                      }
                    }}
                  >
                    이미지 변경
                  </button>
                </div>

                {/* 계약서 이미지와 서명 영역 */}
                <div
                  ref={signatureContainerRef}
                  className={styles.signatureContainer}
                >
                  {/* 계약서 이미지 */}
                  <div className={styles.contractImagePreview}>
                    <img
                      src={contractImage}
                      alt="계약서"
                      className={styles.previewImage}
                    />
                  </div>

                  {/* 기존 서명들 표시 */}
                  {signatures.map((signature, index) => (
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
                      onMouseDown={(e) => handleDragStart(e, signature.id)}
                      onClick={() => handleSelectSignature(signature.id)}
                    >
                      <div
                        className={styles.signaturePreview}
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          handleDragStart(e, signature.id);
                        }}
                      >
                        <img
                          src={signature.data}
                          alt="서명"
                          style={{
                            width: "100%",
                            height: signature.size.height,
                            objectFit: "contain",
                          }}
                        />
                      </div>
                      {/* 크기 조절 핸들 */}
                      <div
                        className={styles.resizeHandle}
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          handleResizeStart(e, signature.id);
                        }}
                      />
                    </div>
                  ))}

                  {/* 새 서명 캔버스 */}
                  {currentSignature && (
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
                          }}
                          onEnd={() => setIsDrawing(true)}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* 선택된 서명 편집/삭제 버튼들 */}
                {selectedSignatureId && (
                  <div className={styles.selectedSignatureActions}>
                    <button
                      className={styles.editButton}
                      onClick={() => handleEditSignature(selectedSignatureId)}
                    >
                      ✏️ 수정
                    </button>
                    <button
                      className={styles.deleteButton}
                      onClick={() => handleDeleteSignature(selectedSignatureId)}
                    >
                      × 삭제
                    </button>
                  </div>
                )}

                {/* 서명 액션 버튼들 */}
                <div className={styles.signatureActions}>
                  <button
                    className={styles.addSignatureButton}
                    onClick={handleAddNewSignature}
                  >
                    + 새 서명 추가
                  </button>
                  {currentSignature && (
                    <>
                      <button
                        className={styles.clearButton}
                        onClick={handleClearSignature}
                      >
                        지우기
                      </button>
                      {editingSignatureId ? (
                        <>
                          <button
                            className={styles.cancelButton}
                            onClick={handleCancelEdit}
                          >
                            취소
                          </button>
                          <button
                            className={styles.applySignatureButton}
                            onClick={handleUpdateSignature}
                            disabled={signatureRef.current?.isEmpty()}
                          >
                            수정 완료
                          </button>
                        </>
                      ) : (
                        <button
                          className={styles.applySignatureButton}
                          onClick={handleSaveSignature}
                          disabled={signatureRef.current?.isEmpty()}
                        >
                          서명 적용
                        </button>
                      )}
                    </>
                  )}
                </div>

                {/* 저장 버튼 */}
                <div className={styles.finalActions}>
                  <button
                    className={styles.finalSaveButton}
                    onClick={handleSave}
                    disabled={saving || signatures.length === 0}
                  >
                    <Save size={20} />
                    {saving ? "저장 중..." : "계약서 저장"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 합성용 숨겨진 캔버스 */}
        <canvas ref={canvasRef} style={{ display: "none" }} />
      </main>
    </div>
  );
}
