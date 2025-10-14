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

  // 계약서 기본 정보
  const [contractTitle, setContractTitle] = useState("");

  // 서명 관련 상태
  const [contractImage, setContractImage] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null); // PDF 문서 객체
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [allPages, setAllPages] = useState<string[]>([]);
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

  // PDF 페이지 렌더링 함수
  const renderPdfPage = async (pdf: any, pageNumber: number) => {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("Canvas context를 가져올 수 없습니다");
    }

    canvas.height = viewport.height;
    canvas.width = viewport.width;

    await page.render({
      canvasContext: context,
      viewport: viewport,
      canvas: canvas,
    }).promise;

    return canvas.toDataURL("image/png");
  };

  // 페이지 변경 함수 (부드러운 전환)
  const handlePageChange = (newPage: number) => {
    if (newPage < 1 || newPage > totalPages || !allPages[newPage - 1]) return;

    // 현재 스크롤 위치 저장
    const currentScrollY = window.scrollY;

    // 상태 업데이트를 한 번에 처리
    setContractImage(allPages[newPage - 1]);
    setCurrentPage(newPage);
    setCurrentSignature(null);
    setSelectedSignatureId(null);

    if (signatureRef.current) {
      signatureRef.current.clear();
    }

    // 페이지 변경 후 스크롤 위치 복원
    requestAnimationFrame(() => {
      window.scrollTo(0, currentScrollY);
    });
  };

  // 서명 관련 함수들
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // PDF 파일 처리
    if (file.type === "application/pdf") {
      try {
        setLoading(true);

        // PDF.js를 동적으로 import (클라이언트에서만 실행)
        const pdfjsLib = await import("pdfjs-dist");

        // PDF.js 워커 설정 (로컬 워커 파일 사용)
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";

        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

        // PDF 문서 정보 저장
        setPdfDoc(pdf);
        setTotalPages(pdf.numPages);
        setCurrentPage(1);

        // 모든 페이지를 미리 렌더링
        const pageImages: string[] = [];
        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          const imageDataUrl = await renderPdfPage(pdf, pageNum);
          pageImages.push(imageDataUrl);
        }

        setAllPages(pageImages);
        setContractImage(pageImages[0]); // 첫 페이지 표시
        setSignatures([]); // 모든 서명 초기화
        setTextFields([]); // 모든 텍스트 필드 초기화
        setCurrentSignature(null);
        setSelectedSignatureId(null);
        if (signatureRef.current) {
          signatureRef.current.clear();
        }
        setLoading(false);
      } catch (error) {
        logger.error("PDF 로드 오류:", error);
        alert("PDF 파일을 로드하는 중 오류가 발생했습니다.");
        setLoading(false);
      }
    } else {
      // 이미지 파일 처리
      setPdfDoc(null);
      setTotalPages(0);
      setCurrentPage(1);

      const reader = new FileReader();
      reader.onload = (event) => {
        const imageDataUrl = event.target?.result as string;
        setAllPages([imageDataUrl]); // 단일 이미지를 배열로 설정
        setContractImage(imageDataUrl);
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
        pageNumber: currentPage, // 현재 페이지 번호 저장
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

      // 기존 서명을 캔버스에 로드
      if (signatureRef.current) {
        signatureRef.current.clear();
        signatureRef.current.fromDataURL(signature.data);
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

  // 텍스트 필드 핸들러
  const handleAddTextField = () => {
    const newTextField = {
      id: Date.now().toString(),
      text: "",
      position: { x: 50, y: 50 },
      size: { width: 200, height: 40 },
      fontSize: 16,
      isSelected: true,
      pageNumber: currentPage,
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

  const handleSave = async () => {
    if (!contractTitle.trim()) {
      setError("계약서 제목을 입력해주세요.");
      return;
    }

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
      // PDF의 경우 모든 페이지를 처리
      if (pdfDoc && totalPages > 1) {
        await handleSavePdfContract();
      } else {
        // 단일 이미지 처리
        await handleSaveSinglePageContract();
      }
    } catch (error) {
      logger.error("계약서 저장 오류:", error);
      setError("계약서 저장 중 오류가 발생했습니다.");
      setSaving(false);
    }
  };

  const handleSaveSinglePageContract = async () => {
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
      const imageElement = signatureContainerRef.current?.querySelector("img");
      if (!imageElement || !signatureContainerRef.current) return;

      const containerRect =
        signatureContainerRef.current.getBoundingClientRect();
      const imageRect = imageElement.getBoundingClientRect();

      // 이미지와 컨테이너의 오프셋 계산
      const offsetX = imageRect.left - containerRect.left;
      const offsetY = imageRect.top - containerRect.top;

      const scaleX = img.width / imageRect.width;
      const scaleY = img.height / imageRect.height;

      // 현재 페이지의 서명만 필터링
      const currentPageSignatures = signatures.filter(
        (sig) => sig.pageNumber === currentPage
      );

      // 모든 서명을 그리기 (비동기 처리)
      let loadedCount = 0;
      const totalSignatures = currentPageSignatures.length;

      const saveContract = () => {
        // 텍스트 필드 렌더링 (서명 없을 때를 위해)
        const currentPageTextFields = textFields.filter(
          (field) => field.pageNumber === currentPage
        );

        currentPageTextFields.forEach((field) => {
          if (field.text.trim()) {
            const x = (field.position.x - offsetX) * scaleX;
            const y = (field.position.y - offsetY) * scaleY;
            const fontSize = field.fontSize * scaleX;

            ctx.font = `${fontSize}px Pretendard, sans-serif`;
            ctx.fillStyle = "#000000";
            ctx.textBaseline = "top";
            ctx.fillText(field.text, x + 12 * scaleX, y + 8 * scaleY);
          }
        });

        // 합성된 이미지를 데이터 URL로 변환
        const finalSignatureData = canvas.toDataURL();

        const request: CreateContractRequest = {
          template_id: "00000000-0000-0000-0000-000000000000",
          title: contractTitle.trim(),
          contract_type: "계약서" as ContractType,
          customer_id: undefined,
          customer_name: "",
          customer_phone: "",
          customer_email: "",
          contract_data: {
            original_pages: [contractImage!], // 원본 페이지 저장
            all_pages: [finalSignatureData], // 최종 페이지 저장
            signatures: signatures,
            textFields: textFields,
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

      if (totalSignatures === 0) {
        saveContract();
        return;
      }

      currentPageSignatures.forEach((signature) => {
        const sigImg = new Image();
        sigImg.onload = () => {
          const x = (signature.position.x - offsetX) * scaleX;
          const y = (signature.position.y - offsetY) * scaleY;
          const width = signature.size.width * scaleX;
          const height = signature.size.height * scaleY;

          ctx.drawImage(sigImg, x, y, width, height);

          loadedCount++;
          if (loadedCount === totalSignatures) {
            // 텍스트 필드 렌더링
            const currentPageTextFields = textFields.filter(
              (field) => field.pageNumber === currentPage
            );

            currentPageTextFields.forEach((field) => {
              if (field.text.trim()) {
                const x = (field.position.x - offsetX) * scaleX;
                const y = (field.position.y - offsetY) * scaleY;
                const fontSize = field.fontSize * scaleX;

                ctx.font = `${fontSize}px Pretendard, sans-serif`;
                ctx.fillStyle = "#000000";
                ctx.textBaseline = "top";
                ctx.fillText(field.text, x + 12 * scaleX, y + 8 * scaleY);
              }
            });

            saveContract();
          }
        };
        sigImg.src = signature.data;
      });
    };
    img.src = contractImage!;
  };

  const handleSavePdfContract = async () => {
    if (!pdfDoc) return;

    const originalPageImages: string[] = [];
    const finalCompositedImages: string[] = [];

    // 모든 페이지를 렌더링하고 서명 합성
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const pageImageUrl = allPages[pageNum - 1]; // 미리 렌더링된 원본 이미지 사용
      originalPageImages.push(pageImageUrl);

      const pageSignatures = signatures.filter(
        (sig) => sig.pageNumber === pageNum
      );

      // 서명이 있으면 합성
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
              (field) => field.pageNumber === pageNum
            );

            pageTextFields.forEach((field) => {
              if (field.text.trim()) {
                const x = (field.position.x - offsetX) * scaleX;
                const y = (field.position.y - offsetY) * scaleY;
                const fontSize = field.fontSize * scaleX;

                ctx.font = `${fontSize}px Pretendard, sans-serif`;
                ctx.fillStyle = "#000000";
                ctx.textBaseline = "top";
                ctx.fillText(field.text, x + 12 * scaleX, y + 8 * scaleY);
              }
            });

            finalCompositedImages.push(canvas.toDataURL());
            resolve();
          };
          img.src = pageImageUrl;
        });
      } else {
        finalCompositedImages.push(pageImageUrl); // 서명 없으면 원본 이미지를 최종본으로
      }
    }

    const request: CreateContractRequest = {
      template_id: "00000000-0000-0000-0000-000000000000",
      title: contractTitle.trim(),
      contract_type: "계약서" as ContractType,
      customer_id: undefined,
      customer_name: "",
      customer_phone: "",
      customer_email: "",
      contract_data: {
        original_pages: originalPageImages, // 원본 페이지들 저장
        all_pages: finalCompositedImages, // 최종 페이지들 저장
        signatures: signatures,
        textFields: textFields,
        total_pages: totalPages,
      },
      contract_amount: 0,
      contract_period_start: undefined,
      contract_period_end: undefined,
      priority: "normal",
    };

    const result = await createContract(request, user?.id);
    if (result.success) {
      alert("계약서가 저장되었습니다.");
      router.push("/contracts");
    } else {
      setError(result.error || "계약서 저장에 실패했습니다.");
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
      <div className={styles.content}>
        <div className={styles.header}>
          <button
            className={`${styles.btn} ${styles.btnSecondary}`}
            onClick={() => router.back()}
          >
            <ArrowLeft size={16} />
            뒤로가기
          </button>
          <h1>새 계약서 작성</h1>
        </div>

        {error && (
          <div className={styles.errorAlert}>
            <p>{error}</p>
          </div>
        )}

        <div className={styles.simpleUploadContainer}>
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
            {!contractImage ? (
              <div className={styles.uploadArea}>
                <div className={styles.uploadIcon}>📄</div>
                <h3>계약서 파일 업로드</h3>
                <p>
                  JPG, PNG, 또는 PDF 파일을 여기에 끌어다 놓거나 선택하세요.
                </p>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={handleImageUpload}
                  className={styles.uploadInput}
                  id="contractUpload"
                />
                <label
                  htmlFor="contractUpload"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                >
                  파일 선택
                </label>
              </div>
            ) : (
              <div className={styles.signatureSection}>
                <div className={styles.previewHeader}>
                  <h3>계약서 미리보기</h3>
                  <div className={styles.pageNavigator}>
                    {totalPages > 1 && (
                      <>
                        <button
                          className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`}
                          onClick={() => handlePageChange(currentPage - 1)}
                          disabled={currentPage <= 1 || loading}
                        >
                          ←
                        </button>
                        <span>
                          {currentPage} / {totalPages}
                        </span>
                        <button
                          className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`}
                          onClick={() => handlePageChange(currentPage + 1)}
                          disabled={currentPage >= totalPages || loading}
                        >
                          →
                        </button>
                      </>
                    )}
                    <button
                      className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`}
                      onClick={() => setContractImage(null)}
                    >
                      파일 변경
                    </button>
                  </div>
                </div>

                <div
                  ref={signatureContainerRef}
                  className={styles.signatureContainer}
                  onClick={() => setSelectedSignatureId(null)}
                >
                  <div className={styles.contractImagePreview}>
                    <img
                      src={contractImage}
                      alt="계약서"
                      className={styles.previewImage}
                    />
                  </div>

                  {signatures
                    .filter((sig) => sig.pageNumber === currentPage)
                    .map((signature) => (
                      <div
                        key={signature.id}
                        className={`${styles.draggableSignature} ${
                          signature.isSelected ? styles.selected : ""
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
                          <img src={signature.data} alt="서명" />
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

                  {textFields
                    .filter((field) => field.pageNumber === currentPage)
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
                          canvasProps={{ className: styles.signatureCanvas }}
                          onEnd={() => setIsDrawing(true)}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className={styles.actionsContainer}>
                  {(selectedSignatureId || currentSignature) && (
                    <div className={styles.contextualActions}>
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
                      {saving ? "저장 중..." : "계약서 저장"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <canvas ref={canvasRef} style={{ display: "none" }} />
      </div>
    </div>
  );
}
