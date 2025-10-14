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
  const [textFields, setTextFields] = useState<
    Array<{
      id: string;
      text: string;
      position: { x: number; y: number };
      size: { width: number; height: number };
      fontSize: number;
      isSelected: boolean;
      pageNumber: number;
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
  const [dragStartPos, setDragStartPos] = useState({ x: 0, y: 0 });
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

  // 디버깅용: selectedSignatureId 변경 감지
  useEffect(() => {
    console.log("selectedSignatureId 변경됨:", selectedSignatureId);
  }, [selectedSignatureId]);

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

        // 기존 서명 데이터 로드 (중복 제거)
        if (result.data.contract_data?.signatures) {
          const uniqueSignatures = result.data.contract_data.signatures
            .filter((sig: any, index: number, arr: any[]) => {
              // 같은 위치와 크기를 가진 서명 중복 제거
              return (
                arr.findIndex(
                  (s) =>
                    s.position.x === sig.position.x &&
                    s.position.y === sig.position.y &&
                    s.size.width === sig.size.width &&
                    s.size.height === sig.size.height
                ) === index
              );
            })
            .map((sig: any, index: number) => ({
              id: `existing-${index}`,
              data: sig.data,
              position: sig.position,
              size: sig.size,
              isSelected: false,
              pageNumber: sig.pageNumber || 1, // 페이지 번호 추가
            }));

          setSignatures(uniqueSignatures);
        }

        // 기존 텍스트 필드 데이터 로드
        if (result.data.contract_data?.textFields) {
          const loadedTextFields = result.data.contract_data.textFields.map(
            (field: any, index: number) => ({
              id: `existing-text-${index}`,
              text: field.text || "",
              position: field.position,
              size: field.size,
              fontSize: field.fontSize || 16,
              isSelected: false,
              pageNumber: field.pageNumber || 1,
            })
          );
          setTextFields(loadedTextFields);
        }

        // 페이지 데이터 로드: 새로운 데이터 구조(original_pages)를 우선하고, 구 데이터(all_pages)에 대한 하위 호환성 보장
        const contractData = result.data.contract_data;
        if (
          contractData?.original_pages &&
          Array.isArray(contractData.original_pages) &&
          contractData.original_pages.length > 0
        ) {
          // 1순위: 원본 페이지 배열이 있으면 그것을 사용 (가장 이상적인 케이스)
          setAllPages(contractData.original_pages);
        } else if (
          contractData?.all_pages &&
          Array.isArray(contractData.all_pages) &&
          contractData.all_pages.length > 0
        ) {
          // 2순위: 원본 페이지 배열이 없는 구 데이터의 경우, 최종본 페이지 배열이라도 사용 (서명 중복은 감수)
          setAllPages(contractData.all_pages);
        } else if (contractData?.original_image) {
          // 3순위: 단일 원본 이미지가 있는 경우 (구 단일 이미지 계약서)
          setAllPages([contractData.original_image]);
        } else if (contractData?.final_contract_image) {
          // 4순위: 최후의 보루 (구 단일 이미지 계약서)
          setAllPages([contractData.final_contract_image]);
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

    // 드래그 시작 위치 저장
    setDragStartPos({ x: e.clientX, y: e.clientY });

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

  // 텍스트 필드 핸들러
  const handleAddTextField = () => {
    const newTextField = {
      id: Date.now().toString(),
      text: "",
      position: { x: 50, y: 50 },
      size: { width: 200, height: 40 },
      fontSize: 16,
      isSelected: true,
      pageNumber: currentPageIndex + 1,
    };
    setTextFields((prev) => [
      ...prev.map((field) => ({ ...field, isSelected: false })),
      newTextField,
    ]);
    setSelectedSignatureId(null);
  };

  const handleTextFieldChange = (id: string, text: string) => {
    setTextFields((prev) =>
      prev.map((field) => (field.id === id ? { ...field, text } : field))
    );
  };

  const handleSelectTextField = (id: string) => {
    setTextFields((prev) =>
      prev.map((field) => ({
        ...field,
        isSelected: field.id === id,
      }))
    );
    setSelectedSignatureId(null);
  };

  const handleDeleteTextField = (id: string) => {
    setTextFields((prev) => prev.filter((field) => field.id !== id));
  };

  const handleFontSizeChange = (id: string, fontSize: number) => {
    setTextFields((prev) =>
      prev.map((field) =>
        field.id === id
          ? { ...field, fontSize: Math.max(8, Math.min(fontSize, 48)) }
          : field
      )
    );
  };

  const handleTextFieldDragStart = (
    e: React.MouseEvent,
    textFieldId: string
  ) => {
    e.preventDefault();
    const textField = textFields.find((field) => field.id === textFieldId);
    if (!textField || !signatureContainerRef.current) return;

    const rect = signatureContainerRef.current.getBoundingClientRect();
    const startX = e.clientX - rect.left;
    const startY = e.clientY - rect.top;

    const offsetX = startX - textField.position.x;
    const offsetY = startY - textField.position.y;

    handleSelectTextField(textFieldId);
    setIsDragging(true);
    setDragOffset({ x: offsetX, y: offsetY });

    const handleMouseMove = (e: MouseEvent) => {
      if (!signatureContainerRef.current) return;

      const rect = signatureContainerRef.current.getBoundingClientRect();
      const newX = e.clientX - rect.left - offsetX;
      const newY = e.clientY - rect.top - offsetY;

      const maxX = rect.width - textField.size.width;
      const maxY = rect.height - textField.size.height;

      setTextFields((prev) =>
        prev.map((field) =>
          field.id === textFieldId
            ? {
                ...field,
                position: {
                  x: Math.max(0, Math.min(newX, maxX)),
                  y: Math.max(0, Math.min(newY, maxY)),
                },
              }
            : field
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

  const handleTextFieldResizeStart = (
    e: React.MouseEvent,
    textFieldId: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const textField = textFields.find((field) => field.id === textFieldId);
    if (!textField || !signatureContainerRef.current) return;

    const rect = signatureContainerRef.current.getBoundingClientRect();
    const startX = e.clientX - rect.left;
    const startY = e.clientY - rect.top;

    handleSelectTextField(textFieldId);
    setIsResizing(true);

    const handleMouseMove = (e: MouseEvent) => {
      const newWidth = Math.max(
        100,
        Math.min(600, e.clientX - rect.left - (startX - textField.size.width))
      );
      const newHeight = Math.max(
        30,
        Math.min(100, e.clientY - rect.top - (startY - textField.size.height))
      );

      setTextFields((prev) =>
        prev.map((field) =>
          field.id === textFieldId
            ? { ...field, size: { width: newWidth, height: newHeight } }
            : field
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
    console.log("서명 선택:", signatureId);
    console.log("현재 selectedSignatureId:", selectedSignatureId);

    // 서명을 클릭하면 항상 선택 (선택 해제는 배경 클릭으로만)
    setSelectedSignatureId(signatureId);
    setSignatures((prev) =>
      prev.map((sig) => ({
        ...sig,
        isSelected: sig.id === signatureId,
      }))
    );
    console.log("서명 선택됨:", signatureId);
  };

  const handleDeleteSignature = (signatureId: string) => {
    if (!signatureId) {
      alert("삭제할 서명이 선택되지 않았습니다.");
      return;
    }

    if (confirm("정말로 이 서명을 삭제하시겠습니까?")) {
      setSignatures((prev) => prev.filter((sig) => sig.id !== signatureId));
      if (selectedSignatureId === signatureId) {
        setSelectedSignatureId(null);
      }
      alert("서명이 삭제되었습니다.");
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

      setSignatures((prev) => {
        // 같은 위치에 서명이 있는지 확인
        const isDuplicate = prev.some(
          (sig) =>
            sig.pageNumber === newSignature.pageNumber &&
            Math.abs(sig.position.x - newSignature.position.x) < 10 &&
            Math.abs(sig.position.y - newSignature.position.y) < 10
        );

        if (isDuplicate) {
          alert("같은 위치에 이미 서명이 있습니다. 다른 위치에 서명해주세요.");
          return prev;
        }

        return [...prev, newSignature];
      });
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

      // 기존 서명을 캔버스에 로드
      if (signatureRef.current) {
        signatureRef.current.clear();
        // 약간의 지연을 두고 서명 로드
        setTimeout(() => {
          if (signatureRef.current) {
            signatureRef.current.fromDataURL(signature.data);
          }
        }, 100);
      }
    }
  };

  const handleUpdateSignature = () => {
    if (!editingSignatureId) return;

    // SignatureCanvas에서 현재 서명 데이터 가져오기
    const signatureData = signatureRef.current?.toDataURL();

    if (!signatureData || signatureRef.current?.isEmpty()) {
      alert("서명을 그려주세요.");
      return;
    }

    setSignatures((prev) =>
      prev.map((sig) =>
        sig.id === editingSignatureId
          ? {
              ...sig,
              data: signatureData,
            }
          : sig
      )
    );

    setCurrentSignature(null);
    setEditingSignatureId(null);

    if (signatureRef.current) {
      signatureRef.current.clear();
    }

    alert("서명이 수정되었습니다.");
  };

  const handleCancelEdit = () => {
    setCurrentSignature(null);
    setEditingSignatureId(null);

    if (signatureRef.current) {
      signatureRef.current.clear();
    }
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

    setSaving(true);
    setError(null);

    try {
      const isMultiPage = allPages.length > 1;
      if (isMultiPage) {
        await handleUpdatePdfContract();
      } else {
        await handleUpdateSinglePageContract();
      }
    } catch (error) {
      logger.error("계약서 수정 오류:", error);
      setError("계약서 수정 중 오류가 발생했습니다.");
      setSaving(false);
    }
  };

  const handleUpdateSinglePageContract = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !contract) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const originalPage = allPages[0];
    const img = new Image();

    img.onload = async () => {
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);

      const imageElement = signatureContainerRef.current?.querySelector("img");
      if (!imageElement || !signatureContainerRef.current) return;

      const containerRect =
        signatureContainerRef.current.getBoundingClientRect();
      const imageRect = imageElement.getBoundingClientRect();
      const offsetX = imageRect.left - containerRect.left;
      const offsetY = imageRect.top - containerRect.top;
      const scaleX = img.width / imageRect.width;
      const scaleY = img.height / imageRect.height;

      for (const signature of signatures) {
        const sigImg = new Image();
        await new Promise<void>((resolve) => {
          sigImg.onload = () => {
            const x = (signature.position.x - offsetX) * scaleX;
            const y = (signature.position.y - offsetY) * scaleY;
            const width = signature.size.width * scaleX;
            const height = signature.size.height * scaleY;
            ctx.drawImage(sigImg, x, y, width, height);
            resolve();
          };
          sigImg.src = signature.data;
        });
      }

      // 텍스트 필드 렌더링
      for (const field of textFields) {
        if (field.text.trim()) {
          const x = (field.position.x - offsetX) * scaleX;
          const y = (field.position.y - offsetY) * scaleY;
          const fontSize = field.fontSize * scaleX;

          ctx.font = `${fontSize}px Pretendard, sans-serif`;
          ctx.fillStyle = "#000000";
          ctx.textBaseline = "top";
          ctx.fillText(field.text, x + 12 * scaleX, y + 8 * scaleY);
        }
      }

      const finalSignatureData = canvas.toDataURL();
      const request: CreateContractRequest = {
        template_id: contract.template_id,
        title: contractTitle.trim(),
        contract_type: contract.contract_type,
        customer_id: contract.customer_id,
        customer_name: contract.customer_name,
        customer_phone: contract.customer_phone,
        customer_email: contract.customer_email,
        contract_amount: contract.contract_amount,
        contract_period_start: contract.contract_period_start,
        contract_period_end: contract.contract_period_end,
        priority: contract.priority,
        notes: contract.notes,
        contract_data: {
          ...contract.contract_data,
          original_pages: [originalPage], // 원본 페이지 보존
          all_pages: [finalSignatureData], // 최종 페이지 업데이트
          signatures: signatures,
          textFields: textFields,
        },
      };

      const result = await updateContract(contractId, request, user?.id);
      if (result.success) {
        alert("계약서가 수정되었습니다.");
        router.push(`/contracts/${contractId}`);
      } else {
        setError(result.error || "계약서 수정에 실패했습니다.");
      }
      setSaving(false);
    };

    img.src = originalPage;
  };

  const handleUpdatePdfContract = async () => {
    if (!contract) return;

    const finalCompositedImages: string[] = [];
    const originalPages = contract.contract_data?.original_pages || allPages;

    for (let i = 0; i < originalPages.length; i++) {
      const pageImageUrl = originalPages[i];
      const pageSignatures = signatures.filter(
        (sig) => sig.pageNumber === i + 1
      );

      if (pageSignatures.length > 0) {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) continue;

        const img = new Image();
        await new Promise<void>((resolve) => {
          img.onload = async () => {
            canvas.width = img.width;
            canvas.height = img.height;
            ctx.drawImage(img, 0, 0);

            const imageElement =
              signatureContainerRef.current?.querySelector("img");
            if (!imageElement || !signatureContainerRef.current) {
              resolve();
              return;
            }

            const containerRect =
              signatureContainerRef.current.getBoundingClientRect();
            const imageRect = imageElement.getBoundingClientRect();
            const offsetX = imageRect.left - containerRect.left;
            const offsetY = imageRect.top - containerRect.top;
            const scaleX = img.width / imageRect.width;
            const scaleY = img.height / imageRect.height;

            for (const signature of pageSignatures) {
              const sigImg = new Image();
              await new Promise<void>((resolveSig) => {
                sigImg.onload = () => {
                  const x = (signature.position.x - offsetX) * scaleX;
                  const y = (signature.position.y - offsetY) * scaleY;
                  const width = signature.size.width * scaleX;
                  const height = signature.size.height * scaleY;
                  ctx.drawImage(sigImg, x, y, width, height);
                  resolveSig();
                };
                sigImg.src = signature.data;
              });
            }

            // 텍스트 필드 렌더링
            const pageTextFields = textFields.filter(
              (field) => field.pageNumber === i + 1
            );
            for (const field of pageTextFields) {
              if (field.text.trim()) {
                const x = (field.position.x - offsetX) * scaleX;
                const y = (field.position.y - offsetY) * scaleY;
                const fontSize = field.fontSize * scaleX;

                ctx.font = `${fontSize}px Pretendard, sans-serif`;
                ctx.fillStyle = "#000000";
                ctx.textBaseline = "top";
                ctx.fillText(field.text, x + 12 * scaleX, y + 8 * scaleY);
              }
            }

            finalCompositedImages.push(canvas.toDataURL());
            resolve();
          };
          img.src = pageImageUrl;
        });
      } else {
        finalCompositedImages.push(pageImageUrl);
      }
    }

    const request: CreateContractRequest = {
      template_id: contract.template_id,
      title: contractTitle.trim(),
      contract_type: contract.contract_type,
      customer_id: contract.customer_id,
      customer_name: contract.customer_name,
      customer_phone: contract.customer_phone,
      customer_email: contract.customer_email,
      contract_amount: contract.contract_amount,
      contract_period_start: contract.contract_period_start,
      contract_period_end: contract.contract_period_end,
      priority: contract.priority,
      notes: contract.notes,
      contract_data: {
        ...contract.contract_data,
        original_pages: originalPages, // 원본 페이지 보존
        all_pages: finalCompositedImages, // 최종 페이지 업데이트
        signatures: signatures,
        textFields: textFields,
      },
    };

    const result = await updateContract(contractId, request, user?.id);
    if (result.success) {
      alert("계약서가 수정되었습니다.");
      router.push(`/contracts/${contractId}`);
    } else {
      setError(result.error || "계약서 수정에 실패했습니다.");
    }
    setSaving(false);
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
                  onClick={(e) => {
                    // 배경 클릭 시에만 선택 해제 (서명 클릭이 아닌 경우)
                    if (e.target === e.currentTarget) {
                      setSelectedSignatureId(null);
                    }
                  }}
                >
                  {/* 계약서 이미지 */}
                  <div className={styles.contractImagePreview}>
                    <img
                      src={allPages[currentPageIndex]}
                      alt={`계약서 페이지 ${currentPageIndex + 1}`}
                      className={styles.previewImage}
                    />
                  </div>

                  {/* 기존 서명들 표시 (중복 제거) */}
                  {signatures
                    .filter((sig) => sig.pageNumber === currentPageIndex + 1)
                    .filter((sig, index, arr) => {
                      // 같은 페이지에서 같은 위치의 서명 중복 제거
                      return (
                        arr.findIndex(
                          (s) =>
                            s.position.x === sig.position.x &&
                            s.position.y === sig.position.y &&
                            s.size.width === sig.size.width &&
                            s.size.height === sig.size.height
                        ) === index
                      );
                    })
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
                          e.preventDefault();

                          // 드래그 거리 계산
                          const dragDistance = Math.sqrt(
                            Math.pow(e.clientX - dragStartPos.x, 2) +
                              Math.pow(e.clientY - dragStartPos.y, 2)
                          );

                          // 5픽셀 이내의 움직임은 클릭으로 간주
                          if (dragDistance < 5) {
                            handleSelectSignature(signature.id);
                          }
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

                  {/* 텍스트 필드 렌더링 */}
                  {textFields
                    .filter(
                      (field) => field.pageNumber === currentPageIndex + 1
                    )
                    .map((field) => (
                      <div
                        key={field.id}
                        className={`${styles.draggableTextField} ${
                          field.isSelected ? styles.selected : ""
                        }`}
                        style={{
                          left: field.position.x,
                          top: field.position.y,
                          width: field.size.width,
                          height: field.size.height,
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectTextField(field.id);
                        }}
                      >
                        {field.isSelected && (
                          <div
                            className={styles.dragHandle}
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              handleTextFieldDragStart(e, field.id);
                            }}
                            title="드래그하여 이동"
                          >
                            ⋮⋮
                          </div>
                        )}
                        <input
                          type="text"
                          value={field.text}
                          onChange={(e) =>
                            handleTextFieldChange(field.id, e.target.value)
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectTextField(field.id);
                          }}
                          onMouseDown={(e) => e.stopPropagation()}
                          onFocus={(e) => {
                            e.stopPropagation();
                            handleSelectTextField(field.id);
                          }}
                          placeholder="텍스트 입력"
                          className={styles.textFieldInput}
                          style={{ fontSize: `${field.fontSize}px` }}
                        />
                        {field.isSelected && (
                          <>
                            <div className={styles.fontSizeControls}>
                              <button
                                className={styles.fontSizeBtn}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleFontSizeChange(
                                    field.id,
                                    field.fontSize - 2
                                  );
                                }}
                                title="폰트 크기 감소"
                              >
                                A-
                              </button>
                              <span className={styles.fontSizeDisplay}>
                                {field.fontSize}
                              </span>
                              <button
                                className={styles.fontSizeBtn}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleFontSizeChange(
                                    field.id,
                                    field.fontSize + 2
                                  );
                                }}
                                title="폰트 크기 증가"
                              >
                                A+
                              </button>
                            </div>
                            <div
                              className={styles.resizeHandle}
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                handleTextFieldResizeStart(e, field.id);
                              }}
                              title="크기 조절"
                            />
                            <button
                              className={styles.deleteFieldBtn}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteTextField(field.id);
                              }}
                              title="삭제"
                            >
                              ✕
                            </button>
                          </>
                        )}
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
                      <div className={styles.newSignatureLabel}>
                        {editingSignatureId ? "서명 수정" : "새 서명"}
                      </div>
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
                {/* 서명이 선택되었거나 새 서명을 작성 중일 때 */}
                {(selectedSignatureId || currentSignature) && (
                  <div className={styles.contextualActions}>
                    {/* 서명 선택 시 - 항상 표시 */}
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
                    onClick={handleAddTextField}
                  >
                    + 텍스트 필드 추가
                  </button>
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
                    disabled={saving || !contractTitle.trim()}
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
