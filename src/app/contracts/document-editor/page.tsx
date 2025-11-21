"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter, useSearchParams } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { 
  Upload, 
  ZoomIn, 
  ZoomOut, 
  Maximize2, 
  Printer, 
  Save, 
  ChevronLeft,
  Pen,
  Type,
  CheckSquare,
  Target,
  HelpCircle,
  X
} from "lucide-react";
import SignaturePad from "@/components/SignaturePad";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import mammoth from "mammoth";
import nextDynamic from "next/dynamic";
import styles from "./page.module.css";

// PDFViewer를 동적으로 로드 (SSR 완전 비활성화)
// SSR을 끄는 옵션 (ssr: false)이 핵심입니다.
const DynamicPDFViewer = nextDynamic(() => import("@/components/PDFViewer"), {
  ssr: false, // 이 부분이 서버 측 렌더링을 막아 오류를 방지합니다.
  loading: () => <p>PDF 뷰어를 불러오는 중...</p>, // 로딩 중 보여줄 컴포넌트
});

// 이 페이지는 동적으로만 렌더링 (SSR 비활성화)
export const dynamic = 'force-dynamic';

type EditMode = "edit" | "input";
type ToolType = "signature" | "text" | "checkbox" | "select" | null;

interface Annotation {
  id: string;
  type: ToolType;
  x: number;
  y: number;
  width?: number;
  height?: number;
  content?: string;
  data?: string; // 서명 이미지 데이터
}

export default function DocumentEditorPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const contractId = searchParams.get("id");

  // 상태 관리
  const [file, setFile] = useState<File | null>(null);
  const [fileType, setFileType] = useState<"pdf" | "hwp" | "docx" | null>(null);
  const [documentContent, setDocumentContent] = useState<string>("");
  const [pdfFileUrl, setPdfFileUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [zoom, setZoom] = useState(1.5);
  const pageRefs = useRef<{ [key: number]: HTMLDivElement | null }>({});
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [editMode, setEditMode] = useState<EditMode>("edit");
  const [selectedTool, setSelectedTool] = useState<ToolType>(null);
  // annotations 상태를 항상 배열로 유지하기 위한 래퍼
  const [annotationsRaw, setAnnotationsRaw] = useState<any>([]);
  const annotations = useMemo(() => {
    if (!annotationsRaw) return [];
    if (!Array.isArray(annotationsRaw)) {
      logger.error("annotationsRaw가 배열이 아닙니다:", annotationsRaw);
      return [];
    }
    return annotationsRaw;
  }, [annotationsRaw]);

  // 어노테이션 검증 함수
  const validateAnnotation = (ann: any): ann is Annotation => {
    if (!ann || typeof ann !== 'object') return false;
    if (typeof ann.id !== 'string' || !ann.id) return false;
    if (typeof ann.x !== 'number' || isNaN(ann.x)) return false;
    if (typeof ann.y !== 'number' || isNaN(ann.y)) return false;
    if (ann.type !== 'signature' && ann.type !== 'text' && ann.type !== 'checkbox' && ann.type !== 'select' && ann.type !== null) return false;
    return true;
  };

  // 어노테이션 배열 정리
  const sanitizeAnnotations = useCallback((anns: any): Annotation[] => {
    // null이나 undefined인 경우 빈 배열 반환
    if (!anns) return [];
    
    // 배열이 아닌 경우 처리
    if (!Array.isArray(anns)) {
      // 단일 객체인 경우 배열로 변환
      if (anns && typeof anns === 'object' && anns.id) {
        anns = [anns];
      } else {
        logger.error("어노테이션이 배열이 아닙니다:", anns);
        return [];
      }
    }
    
    try {
      // 평탄화: 중첩 배열인 경우 평탄화
      const flattened = anns.flat(Infinity);
      
      return flattened
        .filter(validateAnnotation)
        .map(ann => ({
          id: String(ann.id),
          type: ann.type,
          x: Number(ann.x),
          y: Number(ann.y),
          width: ann.width != null ? Number(ann.width) : undefined,
          height: ann.height != null ? Number(ann.height) : undefined,
          content: typeof ann.content === 'string' ? ann.content : (ann.content != null ? String(ann.content) : undefined),
          data: typeof ann.data === 'string' ? ann.data : undefined,
        }))
        .filter(ann => ann.id && !isNaN(ann.x) && !isNaN(ann.y));
    } catch (error) {
      logger.error("어노테이션 정리 오류:", error);
      return [];
    }
  }, []);

  // 안전한 어노테이션 설정 함수
  const setAnnotationsSafe = useCallback((updater: Annotation[] | ((prev: Annotation[]) => Annotation[])) => {
    setAnnotationsRaw((prev: any) => {
      // prev가 배열이 아닌 경우 빈 배열로 초기화
      const safePrev = Array.isArray(prev) ? prev : [];
      const newAnnotations = typeof updater === 'function' ? updater(safePrev) : updater;
      // 배열이 아닌 경우 빈 배열 반환
      if (!Array.isArray(newAnnotations)) {
        logger.error("어노테이션 배열이 아닙니다:", newAnnotations, typeof newAnnotations);
        return [];
      }
      const cleaned = sanitizeAnnotations(newAnnotations);
      // 최종 검증: cleaned가 배열인지 확인
      if (!Array.isArray(cleaned)) {
        logger.error("sanitizeAnnotations가 배열을 반환하지 않았습니다:", cleaned);
        return [];
      }
      return cleaned;
    });
  }, [sanitizeAnnotations]);

  // 안전한 어노테이션 배열 (메모이제이션)
  const safeAnnotations = useMemo(() => {
    try {
      if (!annotations) return [];
      if (!Array.isArray(annotations)) {
        logger.error("어노테이션이 배열이 아닙니다:", annotations, typeof annotations);
        return [];
      }
      const sanitized = sanitizeAnnotations(annotations);
      if (!Array.isArray(sanitized)) {
        logger.error("sanitizeAnnotations가 배열을 반환하지 않았습니다:", sanitized);
        return [];
      }
      // 최종 검증: 모든 항목이 유효한 어노테이션인지 확인
      const valid = sanitized.filter(ann => {
        if (!ann || typeof ann !== 'object') return false;
        if (Array.isArray(ann)) return false; // 배열이 아닌 객체만 허용
        if (!ann.id || typeof ann.id !== 'string') return false;
        if (typeof ann.x !== 'number' || isNaN(ann.x)) return false;
        if (typeof ann.y !== 'number' || isNaN(ann.y)) return false;
        // 어노테이션 객체의 모든 속성이 원시 타입인지 확인
        if (ann.content !== undefined && typeof ann.content !== 'string') return false;
        if (ann.data !== undefined && typeof ann.data !== 'string') return false;
        if (ann.width !== undefined && (typeof ann.width !== 'number' || isNaN(ann.width))) return false;
        if (ann.height !== undefined && (typeof ann.height !== 'number' || isNaN(ann.height))) return false;
        return true;
      });
      // 최종 안전성 검증: 반환된 배열이 실제로 배열인지 확인
      if (!Array.isArray(valid)) {
        logger.error("필터링 결과가 배열이 아닙니다:", valid);
        return [];
      }
      return valid;
    } catch (error) {
      logger.error("safeAnnotations 생성 오류:", error);
      return [];
    }
  }, [annotations, sanitizeAnnotations]);

  // annotations가 항상 배열인지 확인하는 useEffect
  useEffect(() => {
    if (!Array.isArray(annotations)) {
      logger.error("어노테이션이 배열이 아닙니다:", annotations);
      setAnnotationsSafe([]);
      return;
    }
    // 배열 내부에 객체가 직접 들어있는지 확인
    const hasInvalidItems = annotations.some(item => {
      if (!item || typeof item !== 'object') return false;
      // 어노테이션 객체가 아닌 경우 (예: 중첩 배열, 다른 객체)
      if (Array.isArray(item)) return true;
      if (!validateAnnotation(item)) return true;
      return false;
    });
    if (hasInvalidItems) {
      logger.error("어노테이션 배열에 잘못된 항목이 있습니다:", annotations);
      const cleaned = sanitizeAnnotations(annotations);
      if (Array.isArray(cleaned)) {
        setAnnotationsSafe(cleaned);
      } else {
        setAnnotationsSafe([]);
      }
    }
  }, [annotations, sanitizeAnnotations, validateAnnotation, setAnnotationsSafe]);

  const [isDragging, setIsDragging] = useState(false);
  const [draggedAnnotationId, setDraggedAnnotationId] = useState<string | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [isDrawingText, setIsDrawingText] = useState(false);
  const [textFieldStart, setTextFieldStart] = useState<{ x: number; y: number } | null>(null);
  const [textFieldPreview, setTextFieldPreview] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const [resizeHandle, setResizeHandle] = useState<string | null>(null);
  const [resizeStart, setResizeStart] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [contractTitle, setContractTitle] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [templateDescription, setTemplateDescription] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  
  // Refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const documentViewerRef = useRef<HTMLDivElement>(null);
  const pdfContainerRef = useRef<HTMLDivElement>(null);
  const annotationLayerRef = useRef<HTMLDivElement>(null);

  // 파일 업로드 처리
  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    // 클라이언트 사이드 체크
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }
    
    const uploadedFile = event.target.files?.[0];
    if (!uploadedFile) return;

    setFile(uploadedFile);
    const fileName = uploadedFile.name.toLowerCase();
    const fileExtension = fileName.split('.').pop();

    try {
      // 파일 로드 전 약간의 지연 (상태 업데이트 완료 대기)
      await new Promise(resolve => setTimeout(resolve, 100));
      
      if (fileExtension === 'pdf') {
        setFileType("pdf");
        await loadPDF(uploadedFile);
      } else if (fileExtension === 'docx' || fileExtension === 'doc') {
        setFileType("docx");
        await loadWordDocument(uploadedFile);
      } else if (fileExtension === 'hwp') {
        setFileType("hwp");
        alert("HWP 파일은 현재 지원되지 않습니다. DOCX 파일로 변환해주세요.");
      } else {
        alert("지원하지 않는 파일 형식입니다. PDF 또는 DOCX 파일을 업로드해주세요.");
      }
    } catch (error) {
      logger.error("파일 로드 오류:", error);
      console.error("파일 로드 상세 오류:", error);
      alert(`파일을 불러오는 중 오류가 발생했습니다: ${error instanceof Error ? error.message : "알 수 없는 오류"}`);
      // 파일 상태 초기화
      setFile(null);
      setFileType(null);
    }
  };
  
  // PDF 로드 - react-pdf 사용
  const loadPDF = useCallback(async (file: File) => {
    // 클라이언트 사이드 체크
    if (typeof window === "undefined" || typeof document === "undefined") {
      console.warn("PDF 로드는 클라이언트 사이드에서만 가능합니다.");
      return;
    }
    
    try {
      // PDF 파일 URL 생성
      const fileUrl = URL.createObjectURL(file);
      setPdfFileUrl(fileUrl);
      // react-pdf의 Document 컴포넌트가 자동으로 페이지 수를 설정함
    } catch (error) {
      logger.error("PDF 로드 오류:", error);
      console.error("PDF 로드 상세 오류:", error);
      throw error;
    }
  }, []);
  
  // PDF 문서 로드 완료 시 페이지 수 설정
  const onDocumentLoadSuccess = useCallback(({ numPages }: { numPages: number }) => {
    setNumPages(numPages);
  }, []);

  // Word 문서 로드 (mammoth 사용) - 클라이언트 사이드에서만 실행
  const loadWordDocument = useCallback(async (file: File) => {
    // 클라이언트 사이드 체크
    if (typeof window === "undefined" || typeof document === "undefined") {
      console.warn("Word 문서 로드는 클라이언트 사이드에서만 가능합니다.");
      return;
    }
    
    try {
      const arrayBuffer = await file.arrayBuffer();
      const result = await mammoth.convertToHtml({ arrayBuffer });
      setDocumentContent(result.value);
      
      if (result.messages.length > 0) {
        console.warn("변환 경고:", result.messages);
      }
    } catch (error) {
      logger.error("Word 문서 로드 오류:", error);
      throw error;
    }
  }, []);

  // 줌 인
  const handleZoomIn = () => {
    setZoom((prev) => Math.min(prev + 0.1, 3));
  };

  // 줌 아웃
  const handleZoomOut = () => {
    setZoom((prev) => Math.max(prev - 0.1, 0.5));
  };

  // 전체화면 토글
  const handleFullscreen = () => {
    if (!documentViewerRef.current) return;

    if (!isFullscreen) {
      if (documentViewerRef.current.requestFullscreen) {
        documentViewerRef.current.requestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
    setIsFullscreen(!isFullscreen);
  };

  // 인쇄
  const handlePrint = () => {
    window.print();
  };

  // 도구 선택
  const handleToolSelect = (tool: ToolType) => {
    if (tool === "signature") {
      setShowSignaturePad(true);
    } else {
      setSelectedTool(tool);
    }
  };

  // 서명 추가
  const handleSignatureComplete = (signatureData: string) => {
    setShowSignaturePad(false);
    // 서명을 어노테이션으로 추가
    const newAnnotation: Annotation = {
      id: Date.now().toString(),
      type: "signature",
      x: 100,
      y: 100,
      width: 200,
      height: 100,
      data: signatureData,
    };
    setAnnotationsSafe((prev) => [...prev, newAnnotation]);
  };

  // 문서 마우스 다운 (텍스트 필드 드래그 시작)
  const handleDocumentMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    // 드래그 중이면 무시
    if (isDragging || draggedAnnotationId) {
      return;
    }

    // 편집 모드에서만 필드 생성 가능
    if (!selectedTool || editMode !== "edit") return;
    if (!pdfContainerRef.current) return;

    const containerRect = pdfContainerRef.current.getBoundingClientRect();
    const x = (e.clientX - containerRect.left) / zoom;
    const y = (e.clientY - containerRect.top) / zoom;

    if (selectedTool === "text") {
      // 텍스트 필드 드래그 시작 (양식 필드 영역 지정)
      setIsDrawingText(true);
      setTextFieldStart({ x, y });
      setTextFieldPreview({ x, y, width: 0, height: 0 });
    } else if (selectedTool === "checkbox") {
      const newAnnotation: Annotation = {
        id: Date.now().toString(),
        type: "checkbox",
        x,
        y,
        width: 20,
        height: 20,
      };
      setAnnotationsSafe((prev) => [...prev, newAnnotation]);
    } else if (selectedTool === "select") {
      const newAnnotation: Annotation = {
        id: Date.now().toString(),
        type: "select",
        x,
        y,
        width: 100,
        height: 30,
      };
      setAnnotationsSafe((prev) => [...prev, newAnnotation]);
    }
  };

  // 문서 마우스 이동 (텍스트 필드 드래그 중)
  const handleDocumentMouseMove = useCallback((e: MouseEvent) => {
    if (!isDrawingText || !textFieldStart || !pdfContainerRef.current) return;

    const containerRect = pdfContainerRef.current.getBoundingClientRect();
    const currentX = (e.clientX - containerRect.left) / zoom;
    const currentY = (e.clientY - containerRect.top) / zoom;

    const width = Math.abs(currentX - textFieldStart.x);
    const height = Math.abs(currentY - textFieldStart.y);
    const x = Math.min(textFieldStart.x, currentX);
    const y = Math.min(textFieldStart.y, currentY);

    setTextFieldPreview({ x, y, width, height });
  }, [isDrawingText, textFieldStart, zoom]);

  // 문서 마우스 업 (텍스트 필드 생성)
  const handleDocumentMouseUp = useCallback(() => {
    if (isResizing) {
      setIsResizing(false);
      setResizeHandle(null);
      setResizeStart(null);
      return;
    }

    if (!isDrawingText || !textFieldPreview || !textFieldStart) return;

    // 최소 크기 체크 (너무 작으면 무시)
    if (textFieldPreview.width < 50 || textFieldPreview.height < 20) {
      setIsDrawingText(false);
      setTextFieldStart(null);
      setTextFieldPreview(null);
      return;
    }

    // 양식 필드 생성 (입력 필드 영역 지정)
    const newAnnotation: Annotation = {
      id: Date.now().toString(),
      type: "text",
      x: textFieldPreview.x,
      y: textFieldPreview.y,
      width: textFieldPreview.width,
      height: textFieldPreview.height,
      content: "", // 입력 모드에서 입력할 내용
    };
    setAnnotationsSafe((prev) => [...prev, newAnnotation]);
    setSelectedAnnotationId(newAnnotation.id);

    setIsDrawingText(false);
    setTextFieldStart(null);
    setTextFieldPreview(null);
  }, [isDrawingText, textFieldPreview, textFieldStart, isResizing]);

  // 문서 클릭 시 어노테이션 추가 (기존 기능 유지 - 다른 도구용)
  const handleDocumentClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // 드래그 중이면 클릭 이벤트 무시
    if (isDragging || draggedAnnotationId || isDrawingText) {
      return;
    }
    // 텍스트 도구는 드래그 방식만 사용
    if (selectedTool === "text") {
      return;
    }
  };

  // 어노테이션 클릭 (선택)
  const handleAnnotationClick = (e: React.MouseEvent<HTMLDivElement>, annotationId: string) => {
    if (editMode !== "edit") return;
    e.stopPropagation();
    setSelectedAnnotationId(annotationId);
  };

  // 어노테이션 드래그 시작
  const handleAnnotationMouseDown = (e: React.MouseEvent<HTMLDivElement>, annotationId: string) => {
    if (editMode !== "edit") return;
    
    // 크기 조절 핸들 클릭인지 확인
    const target = e.target as HTMLElement;
    if (target.classList.contains(styles.resizeHandle)) {
      return; // 크기 조절 핸들 이벤트는 별도 처리
    }
    
    e.stopPropagation();
    setIsDragging(true);
    setDraggedAnnotationId(annotationId);
    setSelectedAnnotationId(annotationId);
    
    if (!pdfContainerRef.current) return;
    
    const containerRect = pdfContainerRef.current.getBoundingClientRect();
    if (!Array.isArray(annotations)) return;
    const annotation = annotations.find((ann) => ann && typeof ann === 'object' && ann.id === annotationId);
    if (!annotation || !validateAnnotation(annotation)) return;
    
    const startX = (e.clientX - containerRect.left) / zoom - annotation.x;
    const startY = (e.clientY - containerRect.top) / zoom - annotation.y;
    setDragStart({ x: startX, y: startY });
  };

  // 크기 조절 핸들 마우스 다운
  const handleResizeMouseDown = (e: React.MouseEvent<HTMLDivElement>, annotationId: string, handle: string) => {
    if (editMode !== "edit") return;
    e.stopPropagation();
    
    if (!Array.isArray(annotations)) return;
    const annotation = annotations.find((ann) => ann && typeof ann === 'object' && ann.id === annotationId);
    if (!annotation || !validateAnnotation(annotation) || !annotation.width || !annotation.height) return;
    
    setIsResizing(true);
    setResizeHandle(handle);
    setSelectedAnnotationId(annotationId);
    
    if (!pdfContainerRef.current) return;
    
    const containerRect = pdfContainerRef.current.getBoundingClientRect();
    const startX = (e.clientX - containerRect.left) / zoom;
    const startY = (e.clientY - containerRect.top) / zoom;
    
    setResizeStart({
      x: startX,
      y: startY,
      width: annotation.width,
      height: annotation.height,
    });
  };

  // 크기 조절 중 마우스 이동
  const handleResizeMouseMove = useCallback((e: MouseEvent) => {
    if (!isResizing || !resizeHandle || !resizeStart || !selectedAnnotationId || !pdfContainerRef.current) return;

    const containerRect = pdfContainerRef.current.getBoundingClientRect();
    const currentX = (e.clientX - containerRect.left) / zoom;
    const currentY = (e.clientY - containerRect.top) / zoom;

    // 현재 annotations에서 찾기 (safeAnnotations는 의존성 문제로 직접 사용 불가)
    const currentAnnotations = Array.isArray(annotations) ? annotations : [];
    const annotation = currentAnnotations.find((ann) => ann && typeof ann === 'object' && ann.id === selectedAnnotationId);
    if (!annotation || !validateAnnotation(annotation)) return;

    let newWidth = resizeStart.width;
    let newHeight = resizeStart.height;
    let newX = annotation.x;
    let newY = annotation.y;

    const deltaX = currentX - resizeStart.x;
    const deltaY = currentY - resizeStart.y;

    // 핸들 위치에 따라 크기 조절
    switch (resizeHandle) {
      case "nw": // 왼쪽 위
        newWidth = Math.max(50, resizeStart.width - deltaX);
        newHeight = Math.max(20, resizeStart.height - deltaY);
        newX = annotation.x + (resizeStart.width - newWidth);
        newY = annotation.y + (resizeStart.height - newHeight);
        break;
      case "n": // 위
        newHeight = Math.max(20, resizeStart.height - deltaY);
        newY = annotation.y + (resizeStart.height - newHeight);
        break;
      case "ne": // 오른쪽 위
        newWidth = Math.max(50, resizeStart.width + deltaX);
        newHeight = Math.max(20, resizeStart.height - deltaY);
        newY = annotation.y + (resizeStart.height - newHeight);
        break;
      case "e": // 오른쪽
        newWidth = Math.max(50, resizeStart.width + deltaX);
        break;
      case "se": // 오른쪽 아래
        newWidth = Math.max(50, resizeStart.width + deltaX);
        newHeight = Math.max(20, resizeStart.height + deltaY);
        break;
      case "s": // 아래
        newHeight = Math.max(20, resizeStart.height + deltaY);
        break;
      case "sw": // 왼쪽 아래
        newWidth = Math.max(50, resizeStart.width - deltaX);
        newHeight = Math.max(20, resizeStart.height + deltaY);
        newX = annotation.x + (resizeStart.width - newWidth);
        break;
      case "w": // 왼쪽
        newWidth = Math.max(50, resizeStart.width - deltaX);
        newX = annotation.x + (resizeStart.width - newWidth);
        break;
    }

    setAnnotationsSafe((prev) =>
      prev.map((ann) =>
        ann.id === selectedAnnotationId
          ? { ...ann, x: newX, y: newY, width: newWidth, height: newHeight }
          : ann
      )
    );
  }, [isResizing, resizeHandle, resizeStart, selectedAnnotationId, zoom, annotations, validateAnnotation]);

  // 크기 조절 종료
  const handleResizeMouseUp = useCallback(() => {
    setIsResizing(false);
    setResizeHandle(null);
    setResizeStart(null);
  }, []);

  // 드래그 상태를 ref로 관리하여 최신 값 유지
  const dragStateRef = useRef({
    isDragging: false,
    draggedAnnotationId: null as string | null,
    dragStart: null as { x: number; y: number } | null,
  });

  // 드래그 상태 동기화
  useEffect(() => {
    dragStateRef.current.isDragging = isDragging;
    dragStateRef.current.draggedAnnotationId = draggedAnnotationId;
    dragStateRef.current.dragStart = dragStart;
  }, [isDragging, draggedAnnotationId, dragStart]);

  // 마우스 이동 (드래그 중)
  const handleMouseMove = useCallback((e: MouseEvent) => {
    const dragState = dragStateRef.current;
    if (!dragState.isDragging || !dragState.draggedAnnotationId || !dragState.dragStart || !pdfContainerRef.current) {
      return;
    }

    const containerRect = pdfContainerRef.current.getBoundingClientRect();
    const x = (e.clientX - containerRect.left) / zoom - dragState.dragStart.x;
    const y = (e.clientY - containerRect.top) / zoom - dragState.dragStart.y;

    setAnnotationsSafe((prev) =>
      prev.map((ann) =>
        ann.id === dragState.draggedAnnotationId
          ? { ...ann, x: Math.max(0, x), y: Math.max(0, y) }
          : ann
      )
    );
  }, [zoom]);

  // 마우스 업 (드래그 종료)
  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
    setDraggedAnnotationId(null);
    setDragStart(null);
  }, []);

  // 어노테이션 삭제
  const handleAnnotationDelete = (id: string) => {
    setAnnotationsSafe((prev) => prev.filter((ann) => ann.id !== id));
  };

  // PDF 생성 (공통 함수)
  const generatePDF = async (): Promise<jsPDF> => {
    if (!pdfContainerRef.current && !documentContent) {
      throw new Error("저장할 문서가 없습니다.");
    }

    if (fileType === "pdf" && pdfFileUrl && numPages > 0) {
      // PDF의 경우: react-pdf로 렌더링된 페이지와 어노테이션을 함께 캡처
      const pdf = new jsPDF("p", "mm", "a4");
      const pdfWidth = 210; // A4 width in mm

      // PDF 페이지 컨테이너 찾기
      const pdfPagesContainer = pdfContainerRef.current?.querySelector(`.${styles.pdfPages}`);
      if (!pdfPagesContainer) {
        throw new Error("PDF 페이지를 찾을 수 없습니다.");
      }

      // 각 PDF 페이지 요소 가져오기
      const pageElements = pdfPagesContainer.querySelectorAll(`.${styles.pdfPage}`);
      
      for (let i = 0; i < pageElements.length; i++) {
        if (i > 0) {
          pdf.addPage();
        }

        const pageElement = pageElements[i] as HTMLElement;
        if (!pageElement) continue;

        // 페이지 요소와 어노테이션을 함께 캡처
        const pageCanvas = await html2canvas(pageElement, {
          scale: 2,
          useCORS: true,
          logging: false,
          backgroundColor: "#ffffff",
          windowWidth: pageElement.offsetWidth,
          windowHeight: pageElement.offsetHeight,
        });

        const imgWidth = pdfWidth;
        const imgHeight = (pageCanvas.height * imgWidth) / pageCanvas.width;

        // 페이지 이미지 추가
        pdf.addImage(
          pageCanvas.toDataURL("image/png"),
          "PNG",
          0,
          0,
          imgWidth,
          imgHeight
        );
      }

      return pdf;
    } else if (fileType === "docx" && documentContent) {
      // DOCX의 경우: html2canvas로 문서 캡처
      if (!pdfContainerRef.current) {
        throw new Error("문서를 불러올 수 없습니다.");
      }

      const canvas = await html2canvas(pdfContainerRef.current, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: "#ffffff",
      });

      // jsPDF로 PDF 생성
      const pdf = new jsPDF("p", "mm", "a4");
      const imgWidth = 210; // A4 width in mm
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      const pageHeight = 297; // A4 height in mm
      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
      }

      return pdf;
    } else {
      throw new Error("저장할 문서가 없습니다.");
    }
  };

  // 문서 저장 (PDF로 다운로드)
  const handleSave = async () => {
    try {
      const pdf = await generatePDF();
      
      // 파일명 생성
      const fileName = file
        ? `${file.name.replace(/\.[^/.]+$/, "")}_edited.pdf`
        : `document_${new Date().toISOString().split("T")[0]}.pdf`;

      pdf.save(fileName);
      alert("문서가 저장되었습니다.");
    } catch (error) {
      logger.error("문서 저장 오류:", error);
      alert(error instanceof Error ? error.message : "문서 저장 중 오류가 발생했습니다.");
    }
  };

  // 계약서 서버에 저장
  const handleSaveToServer = async () => {
    if (!contractTitle.trim()) {
      alert("계약서 제목을 입력해주세요.");
      return;
    }

    if (!user) {
      alert("로그인이 필요합니다.");
      return;
    }

    setIsSaving(true);
    try {
      // PDF 생성
      const pdf = await generatePDF();
      const pdfBlob = pdf.output("blob");
      
      // PDF를 base64로 변환
      const reader = new FileReader();
      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => {
          const result = reader.result as string;
          // data:application/pdf;base64, 제거
          const base64 = result.split(",")[1];
          resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(pdfBlob);
      });

      // 렌더링된 HTML 콘텐츠 생성 (어노테이션 포함)
      // 실제 문서 내용을 HTML로 변환하여 저장
      let renderedContent = "";
      if (fileType === "pdf" && pdfFileUrl && numPages > 0) {
        // PDF의 경우: react-pdf로 렌더링된 페이지를 캡처하고 어노테이션을 포함한 HTML 생성
        const pdfPagesContainer = pdfContainerRef.current?.querySelector(`.${styles.pdfPages}`);
        if (pdfPagesContainer) {
          const pageElements = pdfPagesContainer.querySelectorAll(`.${styles.pdfPage}`);
          const pagesHtml = Array.from(pageElements).map((pageElement, index) => {
            // 페이지를 canvas로 캡처
            return html2canvas(pageElement as HTMLElement, {
              scale: 1,
              useCORS: true,
              logging: false,
              backgroundColor: "#ffffff",
            }).then(canvas => {
              // 안전한 어노테이션 배열 사용
              const safeAnns = Array.isArray(annotations) ? sanitizeAnnotations(annotations) : [];
              const pageAnnotations = safeAnns
                .map(ann => {
                  if (!ann || typeof ann !== 'object' || !ann.id) return "";
                  if (ann.type === "signature" && ann.data) {
                    return `<div style="position: absolute; left: ${ann.x}px; top: ${ann.y}px; z-index: 10;"><img src="${ann.data}" alt="서명" style="max-width: ${ann.width || 200}px; max-height: ${ann.height || 100}px;" /></div>`;
                  } else if (ann.type === "text") {
                    const textContent = typeof ann.content === "string" ? ann.content : "";
                    return `<div style="position: absolute; left: ${ann.x}px; top: ${ann.y}px; z-index: 10; background: rgba(255, 255, 0, 0.3); padding: 2px 4px; border-radius: 2px;">${textContent}</div>`;
                  } else if (ann.type === "checkbox") {
                    return `<div style="position: absolute; left: ${ann.x}px; top: ${ann.y}px; z-index: 10;"><input type="checkbox" checked disabled /></div>`;
                  } else if (ann.type === "select") {
                    return `<div style="position: absolute; left: ${ann.x}px; top: ${ann.y}px; z-index: 10;"><select disabled><option>선택하세요</option></select></div>`;
                  }
                  return "";
                })
                .join("");
              
              return `<div style="position: relative; page-break-after: always; margin-bottom: 1rem;">
                <img src="${canvas.toDataURL()}" alt="Page ${index + 1}" style="width: 100%; max-width: 794px; display: block;" />
                ${pageAnnotations}
              </div>`;
            });
          });
          
          const pagesHtmlResolved = await Promise.all(pagesHtml);
          renderedContent = `<div class="contract-document" style="font-family: 'Pretendard', 'Noto Sans KR', sans-serif;">
            <h1>${contractTitle}</h1>
            ${pagesHtmlResolved.join("")}
          </div>`;
        }
      } else if (fileType === "docx" && documentContent) {
        // DOCX의 경우: 원본 HTML + 어노테이션
        // 안전한 어노테이션 배열 사용
        const safeAnns = Array.isArray(annotations) ? sanitizeAnnotations(annotations) : [];
        const annotationsHtml = safeAnns
          .map(ann => {
            if (!ann || typeof ann !== 'object' || !ann.id) return "";
            if (ann.type === "signature" && ann.data) {
              return `<div style="position: absolute; left: ${ann.x}px; top: ${ann.y}px; z-index: 10;"><img src="${ann.data}" alt="서명" style="max-width: ${ann.width || 200}px; max-height: ${ann.height || 100}px;" /></div>`;
            } else if (ann.type === "text") {
              const textContent = typeof ann.content === "string" ? ann.content : "";
              return `<div style="position: absolute; left: ${ann.x}px; top: ${ann.y}px; z-index: 10; background: rgba(255, 255, 0, 0.3); padding: 2px 4px; border-radius: 2px;">${textContent}</div>`;
            } else if (ann.type === "checkbox") {
              return `<div style="position: absolute; left: ${ann.x}px; top: ${ann.y}px; z-index: 10;"><input type="checkbox" checked disabled /></div>`;
            } else if (ann.type === "select") {
              return `<div style="position: absolute; left: ${ann.x}px; top: ${ann.y}px; z-index: 10;"><select disabled><option>선택하세요</option></select></div>`;
            }
            return "";
          })
          .join("");
        
        renderedContent = `<div class="contract-document" style="position: relative;">
          ${documentContent}
          ${annotationsHtml}
        </div>`;
      }

      // 사용자 정보를 쿠키에 저장
      if (user?.id) {
        document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;
        if (user.branch) {
          document.cookie = `userBranch=${encodeURIComponent(user.branch)}; path=/; max-age=3600`;
        }
      }

      // 세션 가져오기
      const { data: { session } } = await supabase.auth.getSession();
      
      // 헤더 설정
      const headers: HeadersInit = {
        "Content-Type": "application/json",
      };
      
      // 세션이 있으면 토큰 추가
      if (session?.access_token) {
        headers["Authorization"] = `Bearer ${session.access_token}`;
      }

      // 안전한 어노테이션 배열 사용
      const safeAnnsForSave = Array.isArray(annotations) ? sanitizeAnnotations(annotations) : [];

      // 계약서 저장 API 호출
      const response = await fetch("/api/contracts", {
        method: "POST",
        headers,
        body: JSON.stringify({
          template_id: "00000000-0000-0000-0000-000000000000", // 파일 업로드 방식이므로 임시 ID
          title: contractTitle,
          form_data: {
            annotations: safeAnnsForSave,
            fileName: file?.name || "uploaded_document",
            fileType: fileType,
          },
          rendered_content: renderedContent,
          pdf_data: pdfBase64, // PDF 데이터도 함께 저장
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: "알 수 없는 오류" }));
        throw new Error(errorData.error || "계약서 저장에 실패했습니다.");
      }

      const result = await response.json();
      setShowSaveModal(false);
      setContractTitle("");
      alert("계약서가 저장되었습니다.");
      
      // 계약서 목록 페이지로 이동
      router.push("/contracts");
    } catch (error) {
      logger.error("계약서 저장 오류:", error);
      alert(error instanceof Error ? error.message : "계약서 저장 중 오류가 발생했습니다.");
    } finally {
      setIsSaving(false);
    }
  };

  // 템플릿으로 저장
  const handleSaveAsTemplate = async () => {
    if (!templateName.trim()) {
      alert("템플릿 이름을 입력해주세요.");
      return;
    }

    if (!user) {
      alert("로그인이 필요합니다.");
      return;
    }

    if (!user.is_admin && !user.is_super_admin) {
      alert("템플릿 저장은 관리자만 가능합니다.");
      return;
    }

    setIsSaving(true);
    try {
      // PDF 생성
      const pdf = await generatePDF();
      const pdfBlob = pdf.output("blob");
      
      // PDF를 base64로 변환
      const reader = new FileReader();
      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => {
          const result = reader.result as string;
          const base64 = result.split(",")[1];
          resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(pdfBlob);
      });

      // 안전한 어노테이션 배열 사용
      const safeAnnsForSave = Array.isArray(annotations) ? sanitizeAnnotations(annotations) : [];

      // 템플릿 데이터 생성 (어노테이션 정보를 포함한 JSON)
      const templateData = {
        name: templateName,
        description: templateDescription || `파일 업로드로 생성된 양식 (${safeAnnsForSave.length}개 입력 필드)`,
        content: JSON.stringify({
          type: 'uploaded_template',
          fileName: file?.name || "uploaded_document",
          fileType: fileType,
          annotations: safeAnnsForSave,
          pdf_data: pdfBase64,
        }),
        variables: [] // 파일 업로드 템플릿은 변수가 없음
      };

      // 세션 가져오기
      const { data: { session } } = await supabase.auth.getSession();
      
      const headers: HeadersInit = {
        "Content-Type": "application/json",
      };
      
      if (session?.access_token) {
        headers["Authorization"] = `Bearer ${session.access_token}`;
      }

      // 템플릿 저장 API 호출
      const response = await fetch("/api/contract-templates", {
        method: "POST",
        headers,
        body: JSON.stringify(templateData),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: "알 수 없는 오류" }));
        throw new Error(errorData.error || "템플릿 저장에 실패했습니다.");
      }

      const result = await response.json();
      setShowTemplateModal(false);
      setTemplateName("");
      setTemplateDescription("");
      alert("템플릿이 저장되었습니다.");
      
      // 어드민 템플릿 관리 페이지로 이동
      router.push("/admin/templates");
    } catch (error) {
      logger.error("템플릿 저장 오류:", error);
      alert(error instanceof Error ? error.message : "템플릿 저장 중 오류가 발생했습니다.");
    } finally {
      setIsSaving(false);
    }
  };

  // 이전 페이지로
  const handlePrevious = () => {
    router.back();
  };

  // sessionStorage에서 업로드된 파일 로드
  useEffect(() => {
    // 클라이언트 사이드에서만 실행 - 엄격한 체크
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }
    
    // 컴포넌트가 완전히 마운트된 후 실행
    const loadUploadedFile = async () => {
      // 추가 안전 지연 - 컴포넌트가 완전히 렌더링된 후 실행
      await new Promise((resolve) => setTimeout(resolve, 300));
      
      try {
        const fileDataStr = sessionStorage.getItem("uploadedFile");
        if (fileDataStr && !file) {
          const fileData = JSON.parse(fileDataStr);
          
          // base64를 ArrayBuffer로 변환
          const binaryString = atob(fileData.data);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          const arrayBuffer = bytes.buffer;
          
          // File 객체 생성
          const blob = new Blob([arrayBuffer], { type: fileData.type });
          const uploadedFile = new File([blob], fileData.name, { type: fileData.type });
          
          // 파일 설정
          setFile(uploadedFile);
          
          // 파일 타입에 따라 로드 (상태 업데이트 완료 대기)
          await new Promise(resolve => setTimeout(resolve, 200));
          
          const fileName = uploadedFile.name.toLowerCase();
          const fileExtension = fileName.split('.').pop();
          
          try {
            if (fileExtension === 'pdf') {
              setFileType("pdf");
              // react-pdf를 사용하므로 직접 로드만 하면 됨
              await loadPDF(uploadedFile);
            } else if (fileExtension === 'docx' || fileExtension === 'doc') {
              setFileType("docx");
              await loadWordDocument(uploadedFile);
            } else if (fileExtension === 'hwp') {
              setFileType("hwp");
              alert("HWP 파일은 현재 지원되지 않습니다. DOCX 파일로 변환해주세요.");
            } else {
              alert("지원하지 않는 파일 형식입니다. PDF 또는 DOCX 파일을 업로드해주세요.");
            }
          } catch (loadError) {
            logger.error("파일 로드 오류:", loadError);
            console.error("파일 로드 상세 오류:", loadError);
            alert(`파일을 불러오는 중 오류가 발생했습니다: ${loadError instanceof Error ? loadError.message : "알 수 없는 오류"}`);
            // 파일 상태 초기화
            setFile(null);
            setFileType(null);
          }
          
          // sessionStorage에서 제거
          sessionStorage.removeItem("uploadedFile");
        }
      } catch (error) {
        logger.error("업로드된 파일 로드 오류:", error);
        console.error("업로드된 파일 로드 상세 오류:", error);
        sessionStorage.removeItem("uploadedFile");
        setFile(null);
        setFileType(null);
      }
    };
    
    // 사용자가 로드되고 컴포넌트가 마운트된 후에만 실행
    if (!isLoading && user) {
      // requestIdleCallback을 사용하여 브라우저가 준비된 후 실행
      if (window.requestIdleCallback) {
        window.requestIdleCallback(() => {
          loadUploadedFile();
        }, { timeout: 1000 });
      } else {
        // requestIdleCallback을 지원하지 않는 경우
        setTimeout(() => {
          loadUploadedFile();
        }, 500);
      }
    }
  }, [isLoading, user, loadPDF, loadWordDocument]); // loadPDF, loadWordDocument 의존성 추가

  // 계약서 불러오기 (contractId가 있을 때)
  useEffect(() => {
    if (!contractId || !user) return;

    const loadContract = async () => {
      try {
        // 사용자 정보를 쿠키에 저장
        document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;
        if (user.branch) {
          document.cookie = `userBranch=${encodeURIComponent(user.branch)}; path=/; max-age=3600`;
        }

        // 세션 가져오기
        const { data: { session } } = await supabase.auth.getSession();
        
        const headers: HeadersInit = {
          "Content-Type": "application/json",
        };
        
        if (session?.access_token) {
          headers["Authorization"] = `Bearer ${session.access_token}`;
        }

        const response = await fetch(`/api/contracts/${contractId}`, { headers });
        
        if (response.ok) {
          const data = await response.json();
          const contractData = data.contract;
          
          // 계약서 제목 설정
          if (contractData.title) {
            setContractTitle(contractData.title);
          }
          
          // 어노테이션 복원
          if (contractData.form_data?.annotations) {
            const annotationsData = contractData.form_data.annotations;
            if (Array.isArray(annotationsData)) {
              const restoredAnnotations = sanitizeAnnotations(annotationsData);
              setAnnotationsSafe(restoredAnnotations);
            } else if (typeof annotationsData === 'object' && annotationsData !== null) {
              // 단일 객체인 경우 배열로 변환
              const restoredAnnotations = sanitizeAnnotations([annotationsData]);
              setAnnotationsSafe(restoredAnnotations);
            }
          }
          
          // PDF 데이터가 있으면 로드
          if (contractData.pdf_data) {
            try {
              // base64를 Blob으로 변환
              const binaryString = atob(contractData.pdf_data);
              const bytes = new Uint8Array(binaryString.length);
              for (let i = 0; i < binaryString.length; i++) {
                bytes[i] = binaryString.charCodeAt(i);
              }
              const blob = new Blob([bytes], { type: "application/pdf" });
              const pdfFile = new File([blob], contractData.form_data?.fileName || "contract.pdf", { type: "application/pdf" });
              
              setFile(pdfFile);
              await new Promise(resolve => setTimeout(resolve, 200));
              
              setFileType("pdf");
              await loadPDF(pdfFile);
            } catch (error) {
              logger.error("PDF 로드 오류:", error);
            }
          }
        }
      } catch (error) {
        logger.error("계약서 불러오기 오류:", error);
      }
    };

    loadContract();
  }, [contractId, user, loadPDF]);

  useEffect(() => {
    // 전체화면 이벤트 리스너
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  // 드래그 이벤트 리스너 (어노테이션 이동용)
  useEffect(() => {
    if (isDragging) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      // 마우스가 문서 밖으로 나가도 드래그 종료
      document.addEventListener("mouseleave", handleMouseUp);
    }

    return () => {
      if (isDragging) {
        document.removeEventListener("mousemove", handleMouseMove);
        document.removeEventListener("mouseup", handleMouseUp);
        document.removeEventListener("mouseleave", handleMouseUp);
      }
    };
  }, [isDragging, handleMouseMove, handleMouseUp]);

  // 텍스트 필드 드래그 이벤트 리스너
  useEffect(() => {
    if (isDrawingText) {
      document.addEventListener("mousemove", handleDocumentMouseMove);
      document.addEventListener("mouseup", handleDocumentMouseUp);
      document.addEventListener("mouseleave", handleDocumentMouseUp);
    }

    return () => {
      if (isDrawingText) {
        document.removeEventListener("mousemove", handleDocumentMouseMove);
        document.removeEventListener("mouseup", handleDocumentMouseUp);
        document.removeEventListener("mouseleave", handleDocumentMouseUp);
      }
    };
  }, [isDrawingText, handleDocumentMouseMove, handleDocumentMouseUp]);

  // 크기 조절 이벤트 리스너
  useEffect(() => {
    if (isResizing) {
      document.addEventListener("mousemove", handleResizeMouseMove);
      document.addEventListener("mouseup", handleResizeMouseUp);
      document.addEventListener("mouseleave", handleResizeMouseUp);
    }

    return () => {
      if (isResizing) {
        document.removeEventListener("mousemove", handleResizeMouseMove);
        document.removeEventListener("mouseup", handleResizeMouseUp);
        document.removeEventListener("mouseleave", handleResizeMouseUp);
      }
    };
  }, [isResizing, handleResizeMouseMove, handleResizeMouseUp]);

  // 문서 클릭 시 선택 해제
  useEffect(() => {
    const handleDocumentClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest(`.${styles.annotation}`) && !target.closest(`.${styles.resizeHandle}`)) {
        setSelectedAnnotationId(null);
      }
    };

    if (editMode === "edit") {
      document.addEventListener("click", handleDocumentClickOutside);
    }

    return () => {
      document.removeEventListener("click", handleDocumentClickOutside);
    };
  }, [editMode]);

  // react-pdf CSS는 자동으로 로드됨 (필요시 추가)

  if (isLoading) {
    return (
      <div className={styles.loading}>
        <div className={styles.spinner}></div>
        <p>로딩 중...</p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Header />
      
      <div className={styles.editorContainer}>
        {/* 좌측 사이드바 */}
        <div className={styles.sidebar}>
          {/* 도구모음 */}
          <div className={styles.toolbox}>
            <div className={styles.toolboxHeader}>도구모음</div>
            <div className={styles.toolGrid}>
              <button
                className={`${styles.toolButton} ${selectedTool === "signature" ? styles.toolButtonActive : ""}`}
                onClick={() => handleToolSelect("signature")}
                title="서명입력"
              >
                <Pen size={24} />
              </button>
              <button
                className={`${styles.toolButton} ${selectedTool === "text" ? styles.toolButtonActive : ""}`}
                onClick={() => handleToolSelect("text")}
                title="텍스트입력"
              >
                <Type size={24} />
              </button>
              <button
                className={`${styles.toolButton} ${selectedTool === "checkbox" ? styles.toolButtonActive : ""}`}
                onClick={() => handleToolSelect("checkbox")}
                title="체크항목"
              >
                <CheckSquare size={24} />
              </button>
              <button
                className={`${styles.toolButton} ${selectedTool === "select" ? styles.toolButtonActive : ""}`}
                onClick={() => handleToolSelect("select")}
                title="선택항목"
              >
                <Target size={24} />
              </button>
            </div>
          </div>

          {/* 모드 선택 */}
          <div className={styles.modeSelection}>
            <button
              className={`${styles.modeButton} ${editMode === "edit" ? styles.modeButtonActive : ""}`}
              onClick={() => setEditMode("edit")}
            >
              편집모드
            </button>
            <button
              className={`${styles.modeButton} ${editMode === "input" ? styles.modeButtonActive : ""}`}
              onClick={() => setEditMode("input")}
            >
              입력모드
            </button>
          </div>

          {/* 참여자 섹션 */}
          <div className={styles.participantSection}>
            <div className={styles.participantHeader}>참여자1</div>
          </div>

          {/* 도움말 */}
          <div className={styles.helpSection}>
            <button
              className={styles.helpButton}
              onClick={() => setShowHelp(!showHelp)}
            >
              <HelpCircle size={20} />
              도움말
            </button>
          </div>
        </div>

        {/* 메인 콘텐츠 영역 */}
        <div className={styles.mainContent}>
          {/* 상단 툴바 */}
          <div className={styles.toolbar}>
            <div className={styles.toolbarLeft}>
              <button
                className={styles.toolbarButton}
                onClick={handleZoomOut}
                title="줌 아웃"
              >
                <ZoomOut size={20} />
              </button>
              <button
                className={styles.toolbarButton}
                onClick={handleZoomIn}
                title="줌 인"
              >
                <ZoomIn size={20} />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.doc"
                onChange={handleFileUpload}
                style={{ display: "none" }}
              />
              <button
                className={styles.toolbarButton}
                onClick={() => fileInputRef.current?.click()}
                title="파일 업로드"
              >
                <Upload size={20} />
              </button>
              <button
                className={styles.toolbarButton}
                onClick={handleFullscreen}
                title="전체화면"
              >
                <Maximize2 size={20} />
              </button>
              <button
                className={styles.toolbarButton}
                onClick={handlePrint}
                title="인쇄"
              >
                <Printer size={20} />
              </button>
            </div>
          </div>

          {/* 문서 뷰어 */}
          <div
            ref={documentViewerRef}
            className={styles.documentViewer}
            onClick={handleDocumentClick}
            onMouseDown={handleDocumentMouseDown}
            style={{ cursor: selectedTool === "text" && editMode === "edit" ? "crosshair" : "default" }}
          >
            <div
              ref={pdfContainerRef}
              className={styles.documentContainer}
              style={{ transform: `scale(${zoom})`, transformOrigin: "top center" }}
            >
              {fileType === "pdf" && pdfFileUrl ? (
                <div className={styles.pdfPages} style={{ position: "relative" }}>
                  <DynamicPDFViewer
                    file={pdfFileUrl}
                    onLoadSuccess={onDocumentLoadSuccess}
                    numPages={numPages}
                    zoom={zoom}
                  />
                  {/* 어노테이션 레이어 */}
                  <div className={styles.annotationLayer} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%" }}>
                    {/* 텍스트 필드 드래그 미리보기 */}
                    {isDrawingText && textFieldPreview && (
                      <div
                        style={{
                          position: "absolute",
                          left: `${textFieldPreview.x}px`,
                          top: `${textFieldPreview.y}px`,
                          width: `${textFieldPreview.width}px`,
                          height: `${textFieldPreview.height}px`,
                          border: "2px dashed #2563eb",
                          backgroundColor: "rgba(37, 99, 235, 0.1)",
                          pointerEvents: "none",
                          zIndex: 100,
                        }}
                      />
                    )}
                    {/* 어노테이션들 */}
                    {numPages > 0 && Array.isArray(safeAnnotations) && safeAnnotations.length > 0 && safeAnnotations.map((annotation) => {
                    // 추가 안전 검증
                    if (!annotation || typeof annotation !== 'object' || Array.isArray(annotation)) {
                      return null;
                    }
                    if (!annotation.id || typeof annotation.id !== 'string') {
                      return null;
                    }
                    if (typeof annotation.x !== 'number' || typeof annotation.y !== 'number') {
                      return null;
                    }
                    return (
                    <div
                      key={annotation.id}
                      className={`${styles.annotation} ${draggedAnnotationId === annotation.id ? styles.annotationDragging : ""} ${selectedAnnotationId === annotation.id ? styles.annotationSelected : ""}`}
                      style={{
                        position: "absolute",
                        left: `${annotation.x}px`,
                        top: `${annotation.y}px`,
                        width: annotation.width ? `${annotation.width}px` : "auto",
                        height: annotation.height ? `${annotation.height}px` : "auto",
                        zIndex: draggedAnnotationId === annotation.id || selectedAnnotationId === annotation.id ? 20 : 10,
                        cursor: editMode === "edit" && annotation.type !== "text" ? "move" : "default",
                      }}
                      onClick={(e) => handleAnnotationClick(e, annotation.id)}
                      onMouseDown={(e) => handleAnnotationMouseDown(e, annotation.id)}
                    >
                      {annotation.type === "signature" && annotation.data && (
                        <img
                          src={annotation.data}
                          alt="서명"
                          className={styles.signatureImage}
                          style={{
                            width: annotation.width ? `${annotation.width}px` : "auto",
                            height: annotation.height ? `${annotation.height}px` : "auto",
                          }}
                        />
                      )}
                      {annotation.type === "text" && (
                        <>
                          {editMode === "edit" ? (
                            // 편집 모드: 필드 영역만 표시 (입력 불가)
                            <div
                              className={styles.textFieldPlaceholder}
                              style={{
                                width: annotation.width ? `${annotation.width}px` : "200px",
                                height: annotation.height ? `${annotation.height}px` : "30px",
                                position: "absolute",
                                left: 0,
                                top: 0,
                              }}
                            >
                              <span className={styles.fieldLabel}>입력 필드</span>
                            </div>
                          ) : (
                            // 입력 모드: 실제 입력 가능한 필드
                            <input
                              type="text"
                              className={styles.textInput}
                              value={typeof annotation.content === "string" ? annotation.content : ""}
                              onChange={(e) => {
                                setAnnotationsSafe((prev) =>
                                  prev.map((ann) =>
                                    ann.id === annotation.id
                                      ? { ...ann, content: e.target.value }
                                      : ann
                                  )
                                );
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                              }}
                              style={{
                                width: annotation.width ? `${annotation.width}px` : "200px",
                                height: annotation.height ? `${annotation.height}px` : "30px",
                                position: "absolute",
                                left: 0,
                                top: 0,
                              }}
                              placeholder="여기에 입력하세요"
                            />
                          )}
                          {selectedAnnotationId === annotation.id && editMode === "edit" && (
                            <>
                              {/* 크기 조절 핸들들 */}
                              <div
                                className={`${styles.resizeHandle} ${styles.resizeHandleNw}`}
                                onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "nw")}
                              />
                              <div
                                className={`${styles.resizeHandle} ${styles.resizeHandleN}`}
                                onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "n")}
                              />
                              <div
                                className={`${styles.resizeHandle} ${styles.resizeHandleNe}`}
                                onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "ne")}
                              />
                              <div
                                className={`${styles.resizeHandle} ${styles.resizeHandleE}`}
                                onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "e")}
                              />
                              <div
                                className={`${styles.resizeHandle} ${styles.resizeHandleSe}`}
                                onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "se")}
                              />
                              <div
                                className={`${styles.resizeHandle} ${styles.resizeHandleS}`}
                                onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "s")}
                              />
                              <div
                                className={`${styles.resizeHandle} ${styles.resizeHandleSw}`}
                                onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "sw")}
                              />
                              <div
                                className={`${styles.resizeHandle} ${styles.resizeHandleW}`}
                                onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "w")}
                              />
                            </>
                          )}
                        </>
                      )}
                      {annotation.type === "checkbox" && (
                        <input type="checkbox" className={styles.checkboxAnnotation} />
                      )}
                      {annotation.type === "select" && (
                        <select className={styles.selectAnnotation}>
                          <option>선택하세요</option>
                        </select>
                      )}
                      {editMode === "edit" && selectedAnnotationId === annotation.id && (
                        <button
                          className={styles.annotationDelete}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAnnotationDelete(annotation.id);
                            setSelectedAnnotationId(null);
                          }}
                        >
                          <X size={16} />
                        </button>
                      )}
                    </div>
                    );
                  })}
                  </div>
                </div>
              ) : fileType === "docx" && documentContent ? (
                <div className={styles.htmlViewerContainer}>
                  <div
                    className={styles.htmlViewer}
                    dangerouslySetInnerHTML={{ __html: documentContent }}
                  />
                  {/* DOCX 문서의 어노테이션 레이어 */}
                  <div className={styles.annotationLayer}>
                    {/* 텍스트 필드 드래그 미리보기 */}
                    {isDrawingText && textFieldPreview && (
                      <div
                        style={{
                          position: "absolute",
                          left: `${textFieldPreview.x}px`,
                          top: `${textFieldPreview.y}px`,
                          width: `${textFieldPreview.width}px`,
                          height: `${textFieldPreview.height}px`,
                          border: "2px dashed #2563eb",
                          backgroundColor: "rgba(37, 99, 235, 0.1)",
                          pointerEvents: "none",
                          zIndex: 100,
                        }}
                      />
                    )}
                    {Array.isArray(safeAnnotations) && safeAnnotations.length > 0 && safeAnnotations.map((annotation) => {
                      // 추가 안전 검증
                      if (!annotation || typeof annotation !== 'object' || Array.isArray(annotation)) {
                        return null;
                      }
                      if (!annotation.id || typeof annotation.id !== 'string') {
                        return null;
                      }
                      if (typeof annotation.x !== 'number' || typeof annotation.y !== 'number') {
                        return null;
                      }
                      return (
                      <div
                        key={annotation.id}
                        className={`${styles.annotation} ${draggedAnnotationId === annotation.id ? styles.annotationDragging : ""} ${selectedAnnotationId === annotation.id ? styles.annotationSelected : ""}`}
                        style={{
                          position: "absolute",
                          left: `${annotation.x}px`,
                          top: `${annotation.y}px`,
                          width: annotation.width ? `${annotation.width}px` : "auto",
                          height: annotation.height ? `${annotation.height}px` : "auto",
                          zIndex: draggedAnnotationId === annotation.id || selectedAnnotationId === annotation.id ? 20 : 10,
                          cursor: editMode === "edit" && annotation.type !== "text" ? "move" : "default",
                        }}
                        onClick={(e) => handleAnnotationClick(e, annotation.id)}
                        onMouseDown={(e) => handleAnnotationMouseDown(e, annotation.id)}
                      >
                        {annotation.type === "signature" && annotation.data && (
                          <img
                            src={annotation.data}
                            alt="서명"
                            className={styles.signatureImage}
                            style={{
                              width: annotation.width ? `${annotation.width}px` : "auto",
                              height: annotation.height ? `${annotation.height}px` : "auto",
                            }}
                          />
                        )}
                        {annotation.type === "text" && (
                          <>
                            {editMode === "edit" ? (
                              // 편집 모드: 필드 영역만 표시 (입력 불가)
                              <div
                                className={styles.textFieldPlaceholder}
                                style={{
                                  width: annotation.width ? `${annotation.width}px` : "200px",
                                  height: annotation.height ? `${annotation.height}px` : "30px",
                                  position: "absolute",
                                  left: 0,
                                  top: 0,
                                }}
                              >
                                <span className={styles.fieldLabel}>입력 필드</span>
                              </div>
                            ) : (
                              // 입력 모드: 실제 입력 가능한 필드
                              <input
                                type="text"
                                className={styles.textInput}
                                value={typeof annotation.content === "string" ? annotation.content : ""}
                                onChange={(e) => {
                                  setAnnotationsSafe((prev) =>
                                    prev.map((ann) =>
                                      ann.id === annotation.id
                                        ? { ...ann, content: e.target.value }
                                        : ann
                                    )
                                  );
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                }}
                                style={{
                                  width: annotation.width ? `${annotation.width}px` : "200px",
                                  height: annotation.height ? `${annotation.height}px` : "30px",
                                  position: "absolute",
                                  left: 0,
                                  top: 0,
                                }}
                                placeholder="여기에 입력하세요"
                              />
                            )}
                            {selectedAnnotationId === annotation.id && editMode === "edit" && (
                              <>
                                {/* 크기 조절 핸들들 */}
                                <div
                                  className={`${styles.resizeHandle} ${styles.resizeHandleNw}`}
                                  onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "nw")}
                                />
                                <div
                                  className={`${styles.resizeHandle} ${styles.resizeHandleN}`}
                                  onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "n")}
                                />
                                <div
                                  className={`${styles.resizeHandle} ${styles.resizeHandleNe}`}
                                  onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "ne")}
                                />
                                <div
                                  className={`${styles.resizeHandle} ${styles.resizeHandleE}`}
                                  onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "e")}
                                />
                                <div
                                  className={`${styles.resizeHandle} ${styles.resizeHandleSe}`}
                                  onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "se")}
                                />
                                <div
                                  className={`${styles.resizeHandle} ${styles.resizeHandleS}`}
                                  onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "s")}
                                />
                                <div
                                  className={`${styles.resizeHandle} ${styles.resizeHandleSw}`}
                                  onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "sw")}
                                />
                                <div
                                  className={`${styles.resizeHandle} ${styles.resizeHandleW}`}
                                  onMouseDown={(e) => handleResizeMouseDown(e, annotation.id, "w")}
                                />
                              </>
                            )}
                          </>
                        )}
                        {annotation.type === "checkbox" && (
                          <input type="checkbox" className={styles.checkboxAnnotation} />
                        )}
                        {annotation.type === "select" && (
                          <select className={styles.selectAnnotation}>
                            <option>선택하세요</option>
                          </select>
                        )}
                        {editMode === "edit" && selectedAnnotationId === annotation.id && (
                          <button
                            className={styles.annotationDelete}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAnnotationDelete(annotation.id);
                              setSelectedAnnotationId(null);
                            }}
                          >
                            <X size={16} />
                          </button>
                        )}
                      </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className={styles.emptyState}>
                  <Upload size={48} />
                  <p>PDF 또는 DOCX 파일을 업로드하세요</p>
                </div>
              )}
            </div>
          </div>

          {/* 하단 네비게이션 */}
          <div className={styles.bottomNav}>
            <button className={styles.navButton} onClick={handlePrevious}>
              <ChevronLeft size={20} />
              이전
            </button>
            <button 
              className={styles.navButton} 
              onClick={handleSave}
              title="PDF로 다운로드"
            >
              <Save size={20} />
              다운로드
            </button>
            <button 
              className={styles.navButtonPrimary} 
              onClick={() => setShowSaveModal(true)}
              disabled={!file}
              title="계약서로 저장"
            >
              <Save size={20} />
              계약서 저장
            </button>
            {user && (user.is_admin || user.is_super_admin) && (
              <button 
                className={styles.navButtonPrimary}
                onClick={() => setShowTemplateModal(true)}
                disabled={!file}
                title="템플릿으로 저장"
              >
                <Save size={20} />
                템플릿 저장
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 서명 패드 모달 */}
      {showSignaturePad && (
        <div className={styles.modal}>
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <h2>서명 입력</h2>
              <button
                className={styles.modalClose}
                onClick={() => setShowSignaturePad(false)}
              >
                <X size={24} />
              </button>
            </div>
            <div className={styles.modalBody}>
              <SignaturePad
                onSignatureChange={handleSignatureComplete}
                width={400}
                height={300}
              />
            </div>
          </div>
        </div>
      )}

      {/* 도움말 모달 */}
      {showHelp && (
        <div className={styles.modal} onClick={() => setShowHelp(false)}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2>도움말</h2>
              <button
                className={styles.modalClose}
                onClick={() => setShowHelp(false)}
              >
                <X size={24} />
              </button>
            </div>
            <div className={styles.modalBody}>
              <h3>사용 방법</h3>
              <ul>
                <li>파일 업로드: 상단 툴바의 업로드 버튼을 클릭하여 PDF 또는 DOCX 파일을 업로드하세요.</li>
                <li>편집 모드: 좌측 사이드바에서 원하는 도구를 선택한 후 문서를 클릭하여 요소를 추가하세요.</li>
                <li>입력 모드: 입력 모드에서는 문서의 입력 필드를 채울 수 있습니다.</li>
                <li>서명: 서명 입력 버튼을 클릭하여 서명을 작성한 후 문서에 추가하세요.</li>
                <li>다운로드: 하단의 다운로드 버튼을 클릭하여 편집한 문서를 PDF로 다운로드하세요.</li>
                <li>저장: 하단의 저장 버튼을 클릭하여 편집한 문서를 서버에 저장하세요.</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* 템플릿 저장 모달 */}
      {showTemplateModal && (
        <div className={styles.modal} onClick={() => setShowTemplateModal(false)}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2>템플릿으로 저장</h2>
              <button
                className={styles.modalClose}
                onClick={() => setShowTemplateModal(false)}
              >
                <X size={24} />
              </button>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.formGroup}>
                <label>템플릿 이름 *</label>
                <input
                  type="text"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="예: 근로계약서 양식"
                  className={styles.input}
                />
              </div>
              <div className={styles.formGroup}>
                <label>설명</label>
                <textarea
                  value={templateDescription}
                  onChange={(e) => setTemplateDescription(e.target.value)}
                  placeholder="템플릿에 대한 설명을 입력하세요"
                  className={styles.textarea}
                  rows={3}
                />
              </div>
              <div className={styles.modalFooter}>
                <button
                  className={styles.cancelButton}
                  onClick={() => {
                    setShowTemplateModal(false);
                    setTemplateName("");
                    setTemplateDescription("");
                  }}
                  disabled={isSaving}
                >
                  취소
                </button>
                <button
                  className={styles.saveButton}
                  onClick={handleSaveAsTemplate}
                  disabled={isSaving || !templateName.trim()}
                >
                  {isSaving ? "저장 중..." : "템플릿 저장"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 저장 모달 */}
      {showSaveModal && (
        <div className={styles.modal} onClick={() => setShowSaveModal(false)}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2>계약서 저장</h2>
              <button
                className={styles.modalClose}
                onClick={() => setShowSaveModal(false)}
              >
                <X size={24} />
              </button>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.formGroup}>
                <label htmlFor="contractTitle" className={styles.label}>
                  계약서 제목
                </label>
                <input
                  id="contractTitle"
                  type="text"
                  className={styles.input}
                  placeholder="계약서 제목을 입력하세요"
                  value={contractTitle}
                  onChange={(e) => setContractTitle(e.target.value)}
                  autoFocus
                />
              </div>
              <div className={styles.modalActions}>
                <button
                  className={styles.modalButton}
                  onClick={() => setShowSaveModal(false)}
                  disabled={isSaving}
                >
                  취소
                </button>
                <button
                  className={styles.modalButtonPrimary}
                  onClick={handleSaveToServer}
                  disabled={isSaving || !contractTitle.trim()}
                >
                  {isSaving ? "저장 중..." : "저장"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

