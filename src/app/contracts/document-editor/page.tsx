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
  X,
  Settings,
  Trash2
} from "lucide-react";
import SignaturePad from "@/components/SignaturePad";
import html2canvas from "html2canvas";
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
  page?: number; // 페이지 인덱스 (0부터 시작)
  content?: string;
  data?: string; // 서명 이미지 데이터
}

export default function DocumentEditorPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const contractId = searchParams.get("id");
  const templateId = searchParams.get("templateId");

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
          page: ann.page != null ? Number(ann.page) : undefined,
        }))
        .filter(ann => {
          // 기본 유효성 검사
          if (!ann.id || isNaN(ann.x) || isNaN(ann.y)) return false;
          
          // 너무 작은 크기 필터링
          const width = ann.width || 200;
          const height = ann.height || 30;
          if (width < 10 || height < 10) return false;
          
          return true;
        });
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
  const [textFieldStart, setTextFieldStart] = useState<{ x: number; y: number; page?: number } | null>(null);
  const [textFieldPreview, setTextFieldPreview] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [hasDragged, setHasDragged] = useState(false); // 실제로 드래그했는지 확인
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [widthInputValue, setWidthInputValue] = useState<string>("");
  const [heightInputValue, setHeightInputValue] = useState<string>("");
  const [xInputValue, setXInputValue] = useState<string>("");
  const [yInputValue, setYInputValue] = useState<string>("");
  const [isResizing, setIsResizing] = useState(false);
  const [resizeHandle, setResizeHandle] = useState<string | null>(null);
  const [resizeStart, setResizeStart] = useState<{ x: number; y: number; width: number; height: number; initialX?: number; initialY?: number } | null>(null);
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [pendingSignaturePosition, setPendingSignaturePosition] = useState<{ x: number; y: number; width: number; height: number; page: number } | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [contractTitle, setContractTitle] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [templateDescription, setTemplateDescription] = useState("");
  const [currentTemplateId, setCurrentTemplateId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [draggingFieldType, setDraggingFieldType] = useState<'text' | 'signature' | null>(null);
  const lastClickTimeRef = useRef<number>(0);
  const lastClickPositionRef = useRef<{ x: number; y: number } | null>(null);
  const creatingAnnotationRef = useRef<boolean>(false);
  const skipNextClickRef = useRef<boolean>(false);
  const lastDoubleClickTimeRef = useRef<number>(0);
  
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
      // 편집 모드에서는 서명 필드 도구만 선택 (서명 패드 열지 않음)
      setSelectedTool(tool);
    } else {
      setSelectedTool(tool);
    }
  };

  // 서명 추가/업데이트
  const handleSignatureComplete = (signatureData: string) => {
    setShowSignaturePad(false);
    
    // pendingSignaturePosition이 있으면 새 서명 필드 추가
    if (pendingSignaturePosition) {
    const newAnnotation: Annotation = {
      id: Date.now().toString(),
      type: "signature",
        x: pendingSignaturePosition.x,
        y: pendingSignaturePosition.y,
        width: pendingSignaturePosition.width,
        height: pendingSignaturePosition.height,
        page: pendingSignaturePosition.page,
      data: signatureData,
    };
      
    setAnnotationsSafe((prev) => [...prev, newAnnotation]);
      setSelectedAnnotationId(newAnnotation.id);
      setPendingSignaturePosition(null);
    } else if (selectedAnnotationId) {
      // 선택된 서명 필드가 있으면 업데이트
      setAnnotationsSafe((prev) =>
        prev.map((ann) =>
          ann.id === selectedAnnotationId
            ? { ...ann, data: signatureData }
            : ann
        )
      );
    }
  };

  // 문서 더블 클릭 (텍스트 필드 즉시 생성)
  const handleDocumentDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!selectedTool || editMode !== "edit" || selectedTool !== "text") return;
    if (!pdfContainerRef.current) return;

    // 어노테이션이나 리사이즈 핸들, 툴바를 클릭한 경우 무시
    const target = e.target as HTMLElement;
    if (
      target.closest(`[data-annotation-id]`) ||
      target.closest(`.${styles.resizeHandle}`) ||
      target.closest(`.${styles.annotationToolbar}`) ||
      target.closest(`.${styles.annotationDelete}`) ||
      target.closest(`.${styles.annotationLayer}`)
    ) {
      e.stopPropagation();
      return;
    }

    // 실제 더블클릭인지 확인 (300ms 이내 두 번 클릭)
    const now = Date.now();
    if (now - lastDoubleClickTimeRef.current < 300) {
      // 중복 더블클릭 방지
      return;
    }
    lastDoubleClickTimeRef.current = now;

    // PDF 페이지 내의 실제 캔버스 위치 찾기
    const pdfPages = pdfContainerRef.current.querySelector(`.${styles.pdfPages}`);
    if (!pdfPages) return;

    const pageElements = pdfPages.querySelectorAll(`.${styles.pdfPage}`);
    let targetPage: HTMLElement | null = null;
    let pageOffsetX = 0;
    let pageOffsetY = 0;

    for (const pageEl of Array.from(pageElements)) {
      const pageRect = (pageEl as HTMLElement).getBoundingClientRect();
      if (
        e.clientX >= pageRect.left &&
        e.clientX <= pageRect.right &&
        e.clientY >= pageRect.top &&
        e.clientY <= pageRect.bottom
      ) {
        targetPage = pageEl as HTMLElement;
        const canvas = pageEl.querySelector('canvas');
        if (canvas) {
          const canvasRect = canvas.getBoundingClientRect();
          pageOffsetX = canvasRect.left - pageRect.left;
          pageOffsetY = canvasRect.top - pageRect.top;
        }
        break;
      }
    }

    if (!targetPage) return;

    // 페이지 인덱스 가져오기
    const pageIndex = parseInt(targetPage.getAttribute('data-page-index') || '0', 10);

    const pageRect = targetPage.getBoundingClientRect();
    const canvas = targetPage.querySelector('canvas');
    if (!canvas) return;
    
    const canvasRect = canvas.getBoundingClientRect();
    // canvas의 실제 크기와 렌더링된 크기 비교
    const scaleX = canvasRect.width / canvas.width;
    const scaleY = canvasRect.height / canvas.height;
    
    // 렌더링된 크기 기준 좌표 저장 (canvas의 실제 크기 기준으로 정규화)
    // 줌 레벨과 관계없이 항상 canvas의 실제 크기 기준으로 저장
    const x = (e.clientX - pageRect.left - pageOffsetX) / scaleX;
    const y = (e.clientY - pageRect.top - pageOffsetY) / scaleY;

    // 기본 크기의 텍스트 필드 생성
    // 중복 생성 방지: 같은 위치에 이미 어노테이션이 있는지 확인
    const existingAnnotation = Array.isArray(annotations) ? annotations.find((ann: Annotation) => {
      if (!ann || typeof ann !== 'object') return false;
      // 같은 페이지이고, 좌표가 거의 비슷한 경우 (10px 이내)
      const samePage = (ann.page === undefined || ann.page === null ? 0 : ann.page) === pageIndex;
      const similarX = Math.abs((ann.x || 0) - x) < 10;
      const similarY = Math.abs((ann.y || 0) - y) < 10;
      return samePage && similarX && similarY;
    }) : null;
    
    if (existingAnnotation) {
      console.warn('같은 위치에 이미 어노테이션이 있습니다. 중복 생성을 방지합니다.', existingAnnotation);
      setSelectedAnnotationId(existingAnnotation.id);
      return;
    }
    
    // 텍스트 필드 기본 크기 통일 (드래그 생성과 동일)
    const DEFAULT_TEXT_WIDTH = 200;
    const DEFAULT_TEXT_HEIGHT = 30;
    
    const newAnnotation: Annotation = {
      id: Date.now().toString(),
      type: "text",
      x,
      y,
      width: DEFAULT_TEXT_WIDTH,
      height: DEFAULT_TEXT_HEIGHT,
      content: "",
      page: pageIndex, // 페이지 인덱스 저장
    };
    
    console.log('새 어노테이션 생성 (더블클릭):', newAnnotation);
    setAnnotationsSafe((prev) => {
      const newList = [...prev, newAnnotation];
      console.log('어노테이션 목록 업데이트:', { before: prev.length, after: newList.length, newAnnotation });
      return newList;
    });
    setSelectedAnnotationId(newAnnotation.id);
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

    // PDF 페이지 내의 실제 캔버스 위치 찾기
    const pdfPages = pdfContainerRef.current.querySelector(`.${styles.pdfPages}`);
    if (!pdfPages) return;

    const pageElements = pdfPages.querySelectorAll(`.${styles.pdfPage}`);
    let targetPage: HTMLElement | null = null;
    let pageOffsetX = 0;
    let pageOffsetY = 0;

    for (const pageEl of Array.from(pageElements)) {
      const pageRect = (pageEl as HTMLElement).getBoundingClientRect();
      if (
        e.clientX >= pageRect.left &&
        e.clientX <= pageRect.right &&
        e.clientY >= pageRect.top &&
        e.clientY <= pageRect.bottom
      ) {
        targetPage = pageEl as HTMLElement;
        const canvas = pageEl.querySelector('canvas');
        if (canvas) {
          const canvasRect = canvas.getBoundingClientRect();
          pageOffsetX = canvasRect.left - pageRect.left;
          pageOffsetY = canvasRect.top - pageRect.top;
        }
        break;
      }
    }

    if (!targetPage) return;

    // 페이지 인덱스 가져오기
    const pageIndex = parseInt(targetPage.getAttribute('data-page-index') || '0', 10);

    const pageRect = targetPage.getBoundingClientRect();
    const canvas = targetPage.querySelector('canvas');
    if (!canvas) return;
    
    const canvasRect = canvas.getBoundingClientRect();
    // canvas의 실제 크기와 렌더링된 크기 비교
    const scaleX = canvasRect.width / canvas.width;
    const scaleY = canvasRect.height / canvas.height;
    
    // 렌더링된 크기 기준 좌표 계산
    const x = e.clientX - pageRect.left - pageOffsetX;
    const y = e.clientY - pageRect.top - pageOffsetY;
    
    // 정규화된 좌표로 저장 (canvas의 실제 크기 기준)
    const normalizedX = x / scaleX;
    const normalizedY = y / scaleY;

    if (selectedTool === "text") {
      // 텍스트 필드 드래그 시작 (양식 필드 영역 지정)
      setIsDrawingText(true);
      setHasDragged(false); // 드래그 상태 초기화
      setTextFieldStart({ x: normalizedX, y: normalizedY, page: pageIndex }); // 정규화된 좌표로 저장
      setTextFieldPreview({ x: normalizedX, y: normalizedY, width: 0, height: 0 });
    } else if (selectedTool === "checkbox") {
      const newAnnotation: Annotation = {
        id: Date.now().toString(),
        type: "checkbox",
        x: normalizedX,
        y: normalizedY,
        width: 20,
        height: 20,
        page: pageIndex, // 페이지 인덱스 저장
      };
      setAnnotationsSafe((prev) => [...prev, newAnnotation]);
    } else if (selectedTool === "select") {
      const newAnnotation: Annotation = {
        id: Date.now().toString(),
        type: "select",
        x: normalizedX,
        y: normalizedY,
        width: 100,
        height: 30,
        page: pageIndex, // 페이지 인덱스 저장
      };
      setAnnotationsSafe((prev) => [...prev, newAnnotation]);
    }
  };

  // 화면 픽셀 좌표를 정규화된 PDF 좌표로 변환하는 헬퍼 함수
  const screenToNormalized = useCallback((
    clientX: number,
    clientY: number,
    pageRect: DOMRect,
    canvasRect: DOMRect,
    scaleX: number,
    scaleY: number
  ) => {
    // canvas의 pageDiv 내부에서의 상대적 위치
    const pageOffsetX = canvasRect.left - pageRect.left;
    const pageOffsetY = canvasRect.top - pageRect.top;
    
    // 클라이언트 좌표 - 페이지 시작 오프셋 - canvas 오프셋
    const x = clientX - pageRect.left - pageOffsetX;
    const y = clientY - pageRect.top - pageOffsetY;
    
    // PDF 뷰어의 렌더링 스케일을 역으로 적용하여 정규화된 좌표 획득
    const normalizedX = x / scaleX;
    const normalizedY = y / scaleY;
    
    return { x: normalizedX, y: normalizedY };
  }, []);

  // 문서 마우스 이동 (텍스트 필드 드래그 중)
  const handleDocumentMouseMove = useCallback((e: MouseEvent) => {
    if (!isDrawingText || !textFieldStart || !pdfContainerRef.current) return;

    // PDF 페이지 내의 실제 캔버스 위치 찾기
    const pdfPages = pdfContainerRef.current.querySelector(`.${styles.pdfPages}`);
    if (!pdfPages) return;

    const pageElements = pdfPages.querySelectorAll(`.${styles.pdfPage}`);
    
    // textFieldStart.page를 사용하여 해당 페이지 찾기
    const targetPageIndex = textFieldStart.page !== undefined ? textFieldStart.page : 0;
    const targetPage = pageElements[targetPageIndex] as HTMLElement | null;
    
    if (!targetPage) return;

    const pageRect = targetPage.getBoundingClientRect();
    const canvas = targetPage.querySelector('canvas');
    if (!canvas) return;
    
    const canvasRect = canvas.getBoundingClientRect();
    // canvas의 실제 크기와 렌더링된 크기 비교
    const scaleX = canvasRect.width / canvas.width;
    const scaleY = canvasRect.height / canvas.height;
    
    // 현재 마우스 위치를 정규화된 좌표로 변환
    const { x: currentNormalizedX, y: currentNormalizedY } = screenToNormalized(
      e.clientX,
      e.clientY,
      pageRect,
      canvasRect,
      scaleX,
      scaleY
    );

    // 시작점과 현재 마우스 위치를 기준으로 너비와 높이 계산 (정규화된 좌표 기준)
    const startX = textFieldStart.x; // 이미 정규화됨
    const startY = textFieldStart.y; // 이미 정규화됨
    const width = Math.abs(currentNormalizedX - startX);
    const height = Math.abs(currentNormalizedY - startY);
    const left = Math.min(startX, currentNormalizedX);
    const top = Math.min(startY, currentNormalizedY);

    // 실제로 드래그했는지 확인 (최소 5px 이상 이동)
    if (width > 5 || height > 5) {
      setHasDragged(true);
    }

    // 미리보기 업데이트 (정규화된 좌표 기준)
    setTextFieldPreview({ 
      x: left, 
      y: top, 
      width, 
      height 
    });

    // 미리보기 표시를 위한 렌더링된 크기 좌표 (정규화된 좌표를 다시 스케일)
    const previewX = left * scaleX;
    const previewY = top * scaleY;
    const previewWidth = width * scaleX;
    const previewHeight = height * scaleY;

    // DOM을 직접 조작하여 미리보기 표시 (첫 번째 드래그부터 보이도록)
    const annotationLayer = targetPage.querySelector(`.${styles.annotationLayer}`);
    
    // annotationLayer가 없으면 생성
    let layer = annotationLayer as HTMLElement;
    if (!layer) {
      const canvas = targetPage.querySelector('canvas');
      if (canvas) {
        const canvasRect = canvas.getBoundingClientRect();
        const pageRect = targetPage.getBoundingClientRect();
        layer = document.createElement('div');
        layer.className = styles.annotationLayer;
        layer.style.cssText = `
          position: absolute;
          top: ${canvasRect.top - pageRect.top}px;
          left: ${canvasRect.left - pageRect.left}px;
          width: ${canvasRect.width}px;
          height: ${canvasRect.height}px;
          pointer-events: none;
        `;
        targetPage.appendChild(layer);
      } else {
        return; // canvas가 없으면 미리보기 표시 불가
      }
    }

    // 기존 미리보기 제거
    const existingPreview = layer.querySelector('.text-field-preview');
    if (existingPreview) {
      existingPreview.remove();
    }

    // 미리보기 생성 (렌더링된 크기 좌표 사용 - 화면 표시용)
    const preview = document.createElement('div');
    preview.className = 'text-field-preview';
    preview.style.cssText = `
      position: absolute;
      left: ${previewX}px;
      top: ${previewY}px;
      width: ${previewWidth}px;
      height: ${previewHeight}px;
      border: 2px dashed #2563eb;
      background: rgba(37, 99, 235, 0.1);
      pointer-events: none;
      z-index: 10000;
      box-sizing: border-box;
    `;

    // 크기 정보 표시 (정규화된 크기로 표시)
    if (width > 50 && height > 20) {
      const sizeInfo = document.createElement('div');
      sizeInfo.style.cssText = `
        position: absolute;
        top: -20px;
        left: 0;
        background: rgba(37, 99, 235, 0.9);
        color: white;
        font-size: 11px;
        padding: 2px 6px;
        border-radius: 3px;
        white-space: nowrap;
        font-family: monospace;
      `;
      sizeInfo.textContent = `${Math.round(width)}×${Math.round(height)}`;
      preview.appendChild(sizeInfo);
    }

    layer.appendChild(preview);
  }, [isDrawingText, textFieldStart, screenToNormalized]);

  // 문서 마우스 업 (텍스트 필드 생성)
  const handleDocumentMouseUp = useCallback(() => {
    if (isResizing) {
      setIsResizing(false);
      setResizeHandle(null);
      setResizeStart(null);
      return;
    }

    if (!isDrawingText || !textFieldPreview || !textFieldStart || !pdfContainerRef.current) {
      // 드래그 상태 초기화
      setIsDrawingText(false);
      setTextFieldStart(null);
      setTextFieldPreview(null);
      setHasDragged(false);
      return;
    }

    // 실제로 드래그하지 않았으면 텍스트 필드 생성하지 않음 (한 번 클릭만으로 생성 방지)
    if (!hasDragged) {
      setIsDrawingText(false);
      setTextFieldStart(null);
      setTextFieldPreview(null);
      setHasDragged(false);
      return;
    }

    // PDF 페이지 내의 실제 캔버스 위치 찾기 (좌표 정규화를 위해)
    const pdfPages = pdfContainerRef.current.querySelector(`.${styles.pdfPages}`);
    if (!pdfPages) return;

    const pageElements = pdfPages.querySelectorAll(`.${styles.pdfPage}`);
    const targetPageIndex = textFieldStart.page !== undefined ? textFieldStart.page : 0;
    const targetPage = pageElements[targetPageIndex] as HTMLElement;
    if (!targetPage) return;

    const canvas = targetPage.querySelector('canvas');
    if (!canvas) return;

    const canvasRect = canvas.getBoundingClientRect();
    // canvas의 실제 크기와 렌더링된 크기 비교
    const scaleX = canvasRect.width / canvas.width;
    const scaleY = canvasRect.height / canvas.height;

    // textFieldPreview는 이미 정규화된 좌표이므로 그대로 사용
    const normalizedX = textFieldPreview.x;
    const normalizedY = textFieldPreview.y;
    const normalizedW = textFieldPreview.width;
    const normalizedH = textFieldPreview.height;

    // 양식 필드 생성 (입력 필드 영역 지정)
    // 중복 생성 방지: 같은 위치에 이미 어노테이션이 있는지 확인
    const existingAnnotation = Array.isArray(annotations) ? annotations.find((ann: Annotation) => {
      if (!ann || typeof ann !== 'object') return false;
      // 같은 페이지이고, 좌표가 거의 비슷한 경우 (10px 이내)
      const samePage = (ann.page === undefined || ann.page === null ? 0 : ann.page) === targetPageIndex;
      const similarX = Math.abs((ann.x || 0) - normalizedX) < 10;
      const similarY = Math.abs((ann.y || 0) - normalizedY) < 10;
      return samePage && similarX && similarY;
    }) : null;
    
    if (existingAnnotation) {
      console.warn('같은 위치에 이미 어노테이션이 있습니다. 중복 생성을 방지합니다.', existingAnnotation);
      setIsDrawingText(false);
      setTextFieldStart(null);
      setTextFieldPreview(null);
      return;
    }
    
    // 최소 크기 보장 및 기본 크기 통일
    const MIN_WIDTH = 100;
    const MIN_HEIGHT = 25;
    const DEFAULT_WIDTH = 200;
    const DEFAULT_HEIGHT = 30;
    
    // 최소 크기보다 작으면 기본 크기로 설정
    const finalWidth = normalizedW < MIN_WIDTH ? DEFAULT_WIDTH : normalizedW;
    const finalHeight = normalizedH < MIN_HEIGHT ? DEFAULT_HEIGHT : normalizedH;
    
    const newAnnotation: Annotation = {
      id: Date.now().toString(),
      type: "text",
      x: normalizedX,
      y: normalizedY,
      width: finalWidth,
      height: finalHeight,
      content: "", // 입력 모드에서 입력할 내용
      page: targetPageIndex, // 페이지 인덱스 저장
    };
    
    console.log('새 어노테이션 생성:', newAnnotation);
    setAnnotationsSafe((prev) => {
      const newList = [...prev, newAnnotation];
      console.log('어노테이션 목록 업데이트:', { before: prev.length, after: newList.length, newAnnotation });
      return newList;
    });
    setSelectedAnnotationId(newAnnotation.id);

    // 텍스트 필드 드래그 미리보기 제거
    if (pdfContainerRef.current) {
      const pdfPages = pdfContainerRef.current.querySelector(`.${styles.pdfPages}`);
      if (pdfPages) {
        const pageElements = pdfPages.querySelectorAll(`.${styles.pdfPage}`);
        pageElements.forEach(pageEl => {
          const annotationLayer = (pageEl as HTMLElement).querySelector(`.${styles.annotationLayer}`);
          if (annotationLayer) {
            const existingPreview = annotationLayer.querySelector('.text-field-preview');
            if (existingPreview) {
              existingPreview.remove();
            }
          }
        });
      }
    }

    setIsDrawingText(false);
    setTextFieldStart(null);
    setTextFieldPreview(null);
    setHasDragged(false);
  }, [isDrawingText, textFieldPreview, textFieldStart, isResizing, annotations, pdfContainerRef, hasDragged]);

  // 드래그 시작 (사이드바에서 필드 드래그)
  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, fieldType: 'text' | 'signature') => {
    setDraggingFieldType(fieldType);
    e.dataTransfer.setData('field/type', fieldType);
    e.dataTransfer.effectAllowed = 'move';
  };

  // 드롭 영역 위에서 드래그 중일 때
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  // 드롭 시 필드 추가
  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation(); // 클릭 이벤트 전파 차단
    if (!pdfContainerRef.current || !draggingFieldType) return;

    // PDF 페이지 컨테이너 찾기
    const pdfPages = pdfContainerRef.current.querySelector(`.${styles.pdfPages}`);
    if (!pdfPages) return;

    const pageElements = pdfPages.querySelectorAll(`.${styles.pdfPage}`);
    if (pageElements.length === 0) return;

    // 드롭된 위치가 어느 페이지인지 찾기
    let targetPage: HTMLElement | null = null;
    let targetPageIndex = 0;
    let pageOffsetX = 0;
    let pageOffsetY = 0;

    for (let i = 0; i < pageElements.length; i++) {
      const pageEl = pageElements[i] as HTMLElement;
      const pageRect = pageEl.getBoundingClientRect();
      if (
        e.clientX >= pageRect.left &&
        e.clientX <= pageRect.right &&
        e.clientY >= pageRect.top &&
        e.clientY <= pageRect.bottom
      ) {
        targetPage = pageEl;
        targetPageIndex = i;
        const canvas = pageEl.querySelector('canvas');
        if (canvas) {
          const canvasRect = canvas.getBoundingClientRect();
          pageOffsetX = canvasRect.left - pageRect.left;
          pageOffsetY = canvasRect.top - pageRect.top;
        }
        break;
      }
    }

    if (!targetPage) return;

    const pageRect = targetPage.getBoundingClientRect();
    const dropX = e.clientX - pageRect.left - pageOffsetX;
    const dropY = e.clientY - pageRect.top - pageOffsetY;

    // 필드 크기 (기본값)
    const fieldWidth = draggingFieldType === 'text' ? 200 : 250;
    const fieldHeight = draggingFieldType === 'text' ? 30 : 100;

    // canvas의 실제 크기와 렌더링된 크기 비교
    const canvas = targetPage.querySelector('canvas');
    if (!canvas) return;

    const canvasRect = canvas.getBoundingClientRect();
    const scaleX = canvasRect.width / canvas.width;
    const scaleY = canvasRect.height / canvas.height;

    // 드롭 좌표를 canvas 좌표로 변환
    const normalizedX = dropX / scaleX - fieldWidth / 2 / scaleX;
    const normalizedY = dropY / scaleY - fieldHeight / 2 / scaleY;

    // 서명 필드 또는 텍스트 필드 추가
    const newAnnotation: Annotation = {
      id: Date.now().toString(),
      type: draggingFieldType,
      x: Math.max(0, normalizedX),
      y: Math.max(0, normalizedY),
      width: fieldWidth,
      height: fieldHeight,
      content: "",
      page: targetPageIndex,
      // 서명 필드는 data 없이 빈 필드로 배치 (입력 모드에서 서명 입력)
      ...(draggingFieldType === 'signature' ? { data: undefined } : {}),
    };

    setAnnotationsSafe((prev) => [...prev, newAnnotation]);
    setSelectedAnnotationId(newAnnotation.id);
    setDraggingFieldType(null);

    // 드롭 직후 발생할 수 있는 클릭 이벤트 무시 (더 긴 시간)
    skipNextClickRef.current = true;
    setTimeout(() => {
      skipNextClickRef.current = false;
    }, 100); // 100ms 동안 클릭 무시
  };

  // 문서 클릭으로는 필드 생성하지 않음 (드래그로만 생성)
  const handleDocumentClick = (e: React.MouseEvent<HTMLDivElement>) => {
      return;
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
    
    // PDF 페이지 내의 실제 캔버스 위치 찾기
    const pdfPages = pdfContainerRef.current.querySelector(`.${styles.pdfPages}`);
    if (!pdfPages) return;

    const pageElements = pdfPages.querySelectorAll(`.${styles.pdfPage}`);
    let targetPage: HTMLElement | null = null;
    let pageOffsetX = 0;
    let pageOffsetY = 0;

    for (const pageEl of Array.from(pageElements)) {
      const pageRect = (pageEl as HTMLElement).getBoundingClientRect();
      if (
        e.clientX >= pageRect.left &&
        e.clientX <= pageRect.right &&
        e.clientY >= pageRect.top &&
        e.clientY <= pageRect.bottom
      ) {
        targetPage = pageEl as HTMLElement;
        const canvas = pageEl.querySelector('canvas');
        if (canvas) {
          const canvasRect = canvas.getBoundingClientRect();
          pageOffsetX = canvasRect.left - pageRect.left;
          pageOffsetY = canvasRect.top - pageRect.top;
        }
        break;
      }
    }

    if (!targetPage || !Array.isArray(annotations)) return;
    const annotation = annotations.find((ann) => ann && typeof ann === 'object' && ann.id === annotationId);
    if (!annotation || !validateAnnotation(annotation)) return;

    const pageRect = targetPage.getBoundingClientRect();
    const startX = e.clientX - pageRect.left - pageOffsetX - annotation.x;
    const startY = e.clientY - pageRect.top - pageOffsetY - annotation.y;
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
    const startX = e.clientX - containerRect.left;
    const startY = e.clientY - containerRect.top;
    
    // DOM에서 초기 위치와 크기 가져오기
    const annotationDiv = pdfContainerRef.current.querySelector(`[data-annotation-id="${annotationId}"]`) as HTMLElement;
    if (!annotationDiv) return;
    
    const initialLeft = parseFloat(annotationDiv.style.left) || 0;
    const initialTop = parseFloat(annotationDiv.style.top) || 0;
    const initialWidth = parseFloat(annotationDiv.style.width) || annotation.width;
    const initialHeight = parseFloat(annotationDiv.style.height) || annotation.height;
    
    setResizeStart({
      x: startX,
      y: startY,
      width: initialWidth,
      height: initialHeight,
      initialX: initialLeft,
      initialY: initialTop,
    } as any);
  };

  // 크기 조절 중 마우스 이동 (직접 DOM 조작으로 빠른 반응)
  const handleResizeMouseMove = useCallback((e: MouseEvent) => {
    if (!isResizing || !resizeHandle || !resizeStart || !selectedAnnotationId || !pdfContainerRef.current) return;

    const containerRect = pdfContainerRef.current.getBoundingClientRect();
    const currentX = e.clientX - containerRect.left;
    const currentY = e.clientY - containerRect.top;

    // DOM에서 직접 어노테이션 요소 찾기
    const annotationDiv = pdfContainerRef.current.querySelector(`[data-annotation-id="${selectedAnnotationId}"]`) as HTMLElement;
    if (!annotationDiv) return;

    // 초기 위치와 크기 가져오기
    const initialX = (resizeStart as any).initialX ?? 0;
    const initialY = (resizeStart as any).initialY ?? 0;
    const initialWidth = resizeStart.width;
    const initialHeight = resizeStart.height;

    // 마우스 이동 거리 계산 (컨테이너 기준)
    const deltaX = currentX - resizeStart.x;
    const deltaY = currentY - resizeStart.y;
    
    // 스냅 적용 (너무 작은 변화는 무시)
    const MIN_DELTA = 1;
    const adjustedDeltaX = Math.abs(deltaX) < MIN_DELTA ? 0 : deltaX;
    const adjustedDeltaY = Math.abs(deltaY) < MIN_DELTA ? 0 : deltaY;

    let newWidth = initialWidth;
    let newHeight = initialHeight;
    let newX = initialX;
    let newY = initialY;

    // 핸들 위치에 따라 크기 조절
    // deltaX/deltaY는 마우스 이동 거리 (오른쪽/아래가 양수)
    switch (resizeHandle) {
      case "nw": // 왼쪽 위 - 오른쪽 아래로 드래그하면 크기 증가
        newWidth = Math.max(15, initialWidth - adjustedDeltaX);
        newHeight = Math.max(15, initialHeight - adjustedDeltaY);
        // 위치 조정: 오른쪽 아래 모서리는 고정, 왼쪽 위만 이동
        newX = initialX + (initialWidth - newWidth);
        newY = initialY + (initialHeight - newHeight);
        break;
      case "n": // 위 - 아래로 드래그하면 높이 증가
        newHeight = Math.max(15, initialHeight - adjustedDeltaY);
        newY = initialY + (initialHeight - newHeight);
        break;
      case "ne": // 오른쪽 위 - 왼쪽 아래로 드래그하면 크기 증가
        newWidth = Math.max(15, initialWidth + adjustedDeltaX);
        newHeight = Math.max(15, initialHeight - adjustedDeltaY);
        newY = initialY + (initialHeight - newHeight);
        break;
      case "e": // 오른쪽 - 오른쪽으로 드래그하면 너비 증가
        newWidth = Math.max(15, initialWidth + adjustedDeltaX);
        break;
      case "se": // 오른쪽 아래 - 왼쪽 위로 드래그하면 크기 증가
        newWidth = Math.max(15, initialWidth + adjustedDeltaX);
        newHeight = Math.max(15, initialHeight + adjustedDeltaY);
        break;
      case "s": // 아래 - 아래로 드래그하면 높이 증가
        newHeight = Math.max(15, initialHeight + adjustedDeltaY);
        break;
      case "sw": // 왼쪽 아래 - 오른쪽 위로 드래그하면 크기 증가
        newWidth = Math.max(15, initialWidth - adjustedDeltaX);
        newHeight = Math.max(15, initialHeight + adjustedDeltaY);
        newX = initialX + (initialWidth - newWidth);
        break;
      case "w": // 왼쪽 - 오른쪽으로 드래그하면 너비 증가
        newWidth = Math.max(15, initialWidth - adjustedDeltaX);
        newX = initialX + (initialWidth - newWidth);
        break;
    }

    // 직접 DOM 조작으로 즉시 반영 (상태 업데이트 없이)
    annotationDiv.style.left = `${newX}px`;
    annotationDiv.style.top = `${newY}px`;
    annotationDiv.style.width = `${newWidth}px`;
    annotationDiv.style.height = `${newHeight}px`;
  }, [isResizing, resizeHandle, resizeStart, selectedAnnotationId]);

  // 크기 조절 종료 (마우스 업 시 상태 동기화)
  const handleResizeMouseUp = useCallback(() => {
    if (!isResizing || !selectedAnnotationId || !pdfContainerRef.current) {
      setIsResizing(false);
      setResizeHandle(null);
      setResizeStart(null);
      return;
    }

    // DOM에서 최종 값 가져와서 상태에 반영
    const annotationDiv = pdfContainerRef.current.querySelector(`[data-annotation-id="${selectedAnnotationId}"]`) as HTMLElement;
    if (annotationDiv) {
      const finalX = parseFloat(annotationDiv.style.left) || 0;
      const finalY = parseFloat(annotationDiv.style.top) || 0;
      const finalWidth = parseFloat(annotationDiv.style.width) || 0;
      const finalHeight = parseFloat(annotationDiv.style.height) || 0;

      // 캔버스 스케일 계산
      const pageDiv = annotationDiv.closest(`.${styles.pdfPage}`) as HTMLElement;
      if (pageDiv) {
        const canvas = pageDiv.querySelector('canvas');
        if (canvas) {
          const canvasRect = canvas.getBoundingClientRect();
          const scaleX = canvasRect.width / canvas.width;
          const scaleY = canvasRect.height / canvas.height;

          // 실제 좌표 계산 (스케일 고려)
          const actualX = finalX / scaleX;
          const actualY = finalY / scaleY;
          const actualWidth = finalWidth / scaleX;
          const actualHeight = finalHeight / scaleY;

          // 상태 업데이트 (마우스 업 시에만)
          setAnnotationsSafe((prev) =>
            prev.map((ann) =>
              ann.id === selectedAnnotationId
                ? { ...ann, x: actualX, y: actualY, width: actualWidth, height: actualHeight }
                : ann
            )
          );
          
          // 크기 입력 필드 업데이트
          const updateSizeFn = (annotationDiv as any).__updateSizeInputs;
          if (typeof updateSizeFn === 'function') {
            updateSizeFn();
          }
        }
      }
    }

    setIsResizing(false);
    setResizeHandle(null);
    setResizeStart(null);
  }, [isResizing, selectedAnnotationId, setAnnotationsSafe]);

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

  // 마우스 이동 (드래그 중) - requestAnimationFrame으로 성능 최적화
  const handleMouseMove = useCallback((e: MouseEvent) => {
    const dragState = dragStateRef.current;
    if (!dragState.isDragging || !dragState.draggedAnnotationId || !dragState.dragStart || !pdfContainerRef.current) {
      return;
    }

    // requestAnimationFrame으로 부드러운 업데이트
    requestAnimationFrame(() => {
      // dragState 다시 확인 (requestAnimationFrame 내부에서)
      const currentDragState = dragStateRef.current;
      if (!currentDragState.isDragging || !currentDragState.draggedAnnotationId || !currentDragState.dragStart || !pdfContainerRef.current) {
        return;
      }

      // PDF 페이지 내의 실제 캔버스 위치 찾기
      const pdfPages = pdfContainerRef.current.querySelector(`.${styles.pdfPages}`);
      if (!pdfPages) return;

      const pageElements = pdfPages.querySelectorAll(`.${styles.pdfPage}`);
      let targetPage: HTMLElement | null = null;
      let pageOffsetX = 0;
      let pageOffsetY = 0;

      for (const pageEl of Array.from(pageElements)) {
        const pageRect = (pageEl as HTMLElement).getBoundingClientRect();
        if (
          e.clientX >= pageRect.left &&
          e.clientX <= pageRect.right &&
          e.clientY >= pageRect.top &&
          e.clientY <= pageRect.bottom
        ) {
          targetPage = pageEl as HTMLElement;
          const canvas = pageEl.querySelector('canvas');
          if (canvas) {
            const canvasRect = canvas.getBoundingClientRect();
            pageOffsetX = canvasRect.left - pageRect.left;
            pageOffsetY = canvasRect.top - pageRect.top;
          }
          break;
        }
      }

      if (!targetPage) return;

      const pageRect = targetPage.getBoundingClientRect();
      const x = e.clientX - pageRect.left - pageOffsetX - currentDragState.dragStart.x;
      const y = e.clientY - pageRect.top - pageOffsetY - currentDragState.dragStart.y;

      // 현재 어노테이션 정보 가져오기
      const currentAnnotations = Array.isArray(annotations) ? annotations : [];
      const draggedAnnotation = currentAnnotations.find((ann: any) => ann && typeof ann === 'object' && ann.id === currentDragState.draggedAnnotationId);
      if (!draggedAnnotation) return;

      // DOM을 직접 조작하여 위치만 업데이트 (상태 업데이트로 인한 재렌더링 방지)
      const annotationLayer = targetPage.querySelector(`.${styles.annotationLayer}`);
      if (annotationLayer) {
        let annotationDiv = annotationLayer.querySelector(`[data-annotation-id="${currentDragState.draggedAnnotationId}"]`) as HTMLElement;
        
        // 어노테이션이 없으면 생성 (드래그 중 재생성 방지했지만 혹시 모를 경우 대비)
        if (!annotationDiv) {
          annotationDiv = document.createElement('div');
          annotationDiv.setAttribute('data-annotation-id', currentDragState.draggedAnnotationId);
          annotationDiv.className = styles.annotation;
          annotationDiv.style.position = 'absolute';
          
          // 어노테이션 내용 추가
          // placeholder 제거 - 회색 네모 박스가 나타나지 않도록 함
          // 드래그 중에도 placeholder를 생성하지 않음
          
          annotationLayer.appendChild(annotationDiv);
        }
        
        // 위치 및 크기 업데이트
        const finalX = Math.max(0, x);
        const finalY = Math.max(0, y);
        const width = draggedAnnotation.width || 200;
        const height = draggedAnnotation.height || 30;
        
        annotationDiv.style.left = `${finalX}px`;
        annotationDiv.style.top = `${finalY}px`;
        annotationDiv.style.width = `${width}px`;
        annotationDiv.style.height = `${height}px`;
        
        // 드래그 중 시각적 피드백 유지 (매번 설정하여 재생성 시에도 유지)
        annotationDiv.style.opacity = '1';
        annotationDiv.style.transform = 'translateZ(0) scale(1.02)';
        annotationDiv.style.boxShadow = '0 8px 24px rgba(37, 99, 235, 0.5), 0 0 0 2px rgba(37, 99, 235, 0.3)';
        annotationDiv.style.zIndex = '9999';
        annotationDiv.style.transition = 'none'; // 드래그 중에는 transition 비활성화
        annotationDiv.style.backgroundColor = 'rgba(255, 255, 255, 0.95)';
        annotationDiv.style.border = '2px solid #2563eb';
        annotationDiv.style.pointerEvents = 'none'; // 드래그 중에는 다른 이벤트 방지
        
        // 드래그 중임을 표시하는 클래스 추가
        annotationDiv.classList.add(styles.annotationDragging);
        
        // 드래그 중 위치 및 크기 정보 표시 (미리보기 박스)
        let dragPreview = annotationLayer.querySelector('.drag-preview') as HTMLElement;
        if (!dragPreview) {
          dragPreview = document.createElement('div');
          dragPreview.className = 'drag-preview';
          annotationLayer.appendChild(dragPreview);
        }
        dragPreview.style.cssText = `
          position: absolute;
          left: ${finalX}px;
          top: ${finalY}px;
          width: ${width}px;
          height: ${height}px;
          background: rgba(37, 99, 235, 0.05);
          border: 2px dashed #2563eb;
          pointer-events: none;
          z-index: 9998;
          box-sizing: border-box;
        `;
        
        // 위치 정보 텍스트 표시
        let dragInfo = annotationLayer.querySelector('.drag-info') as HTMLElement;
        if (!dragInfo) {
          dragInfo = document.createElement('div');
          dragInfo.className = 'drag-info';
          dragInfo.style.cssText = `
            position: absolute;
            background: rgba(37, 99, 235, 0.9);
            color: white;
            pointer-events: none;
            z-index: 10000;
            font-size: 11px;
            padding: 2px 6px;
            border-radius: 3px;
            white-space: nowrap;
            font-family: monospace;
          `;
          annotationLayer.appendChild(dragInfo);
        }
        dragInfo.style.left = `${finalX}px`;
        dragInfo.style.top = `${finalY - 20}px`;
        dragInfo.textContent = `위치: (${Math.round(finalX)}, ${Math.round(finalY)}) | 크기: ${width}×${height}`;
      }
    });
  }, [annotations]);

  // 마우스 업 (드래그 종료) - 드래그 종료 시 상태 업데이트
  const handleMouseUp = useCallback(() => {
    const dragState = dragStateRef.current;
    if (dragState.isDragging && dragState.draggedAnnotationId && pdfContainerRef.current) {
      // 드래그 종료 시 DOM에서 최종 위치를 읽어서 상태 업데이트
      const pdfPages = pdfContainerRef.current.querySelector(`.${styles.pdfPages}`);
      if (pdfPages) {
        const pageElements = pdfPages.querySelectorAll(`.${styles.pdfPage}`);
        for (const pageEl of Array.from(pageElements)) {
          const annotationLayer = (pageEl as HTMLElement).querySelector(`.${styles.annotationLayer}`);
          if (annotationLayer) {
            // 드래그 미리보기 및 정보 제거
            const dragPreview = annotationLayer.querySelector('.drag-preview');
            if (dragPreview) {
              dragPreview.remove();
            }
            const dragInfo = annotationLayer.querySelector('.drag-info');
            if (dragInfo) {
              dragInfo.remove();
            }
            
            const annotationDiv = annotationLayer.querySelector(`[data-annotation-id="${dragState.draggedAnnotationId}"]`) as HTMLElement;
            if (annotationDiv) {
              const x = parseFloat(annotationDiv.style.left) || 0;
              const y = parseFloat(annotationDiv.style.top) || 0;
              
              // 드래그 종료 시 시각적 피드백 제거
              annotationDiv.style.opacity = '';
              annotationDiv.style.transform = '';
              annotationDiv.style.boxShadow = '';
              annotationDiv.style.zIndex = '';
              annotationDiv.style.transition = '';
              annotationDiv.style.backgroundColor = '';
              annotationDiv.style.border = '';
              annotationDiv.style.pointerEvents = '';
              annotationDiv.classList.remove(styles.annotationDragging);
              
              // 상태 업데이트 (드래그 종료 시 한 번만)
              setAnnotationsSafe((prev) =>
                prev.map((ann) =>
                  ann.id === dragState.draggedAnnotationId
                    ? { ...ann, x: Math.max(0, x), y: Math.max(0, y) }
                    : ann
                )
              );
              break;
            }
          }
        }
      }
    }
    
    setIsDragging(false);
    setDraggedAnnotationId(null);
    setDragStart(null);
  }, [annotations]);

  // 어노테이션 삭제
  const handleAnnotationDelete = (id: string) => {
    setAnnotationsSafe((prev) => prev.filter((ann) => ann.id !== id));
  };

  // PDF 생성 함수 제거됨 - 다시 구현 필요
  // 문서 저장 (PDF로 다운로드) - 제거됨
  const handleSave = async () => {
    alert("PDF 생성 기능이 제거되었습니다. 다시 구현이 필요합니다.");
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
      // PDF 생성 제거됨 - 다시 구현 필요
      // 임시로 빈 base64 사용 (나중에 PDF 생성 로직 추가 필요)
      const pdfBase64 = "";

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
      // 원본 PDF 파일을 base64로 변환
      let pdfBase64 = "";
      
      if (file && fileType === "pdf") {
        try {
          // File을 ArrayBuffer로 읽기
          const arrayBuffer = await file.arrayBuffer();
          // ArrayBuffer를 base64로 변환
          const bytes = new Uint8Array(arrayBuffer);
          const binaryString = Array.from(bytes, byte => String.fromCharCode(byte)).join('');
          pdfBase64 = btoa(binaryString);
          logger.log('원본 PDF 파일을 base64로 변환 완료, 길이:', pdfBase64.length);
        } catch (error) {
          logger.error('PDF 파일 변환 오류:', error);
          alert('PDF 파일을 변환하는 중 오류가 발생했습니다.');
          setIsSaving(false);
          return;
        }
      } else if (fileType === "docx" && pdfFileUrl) {
        // DOCX의 경우 PDF URL이 있으면 사용 (이미 변환된 경우)
        try {
          const response = await fetch(pdfFileUrl);
          const blob = await response.blob();
          const arrayBuffer = await blob.arrayBuffer();
          const bytes = new Uint8Array(arrayBuffer);
          const binaryString = Array.from(bytes, byte => String.fromCharCode(byte)).join('');
          pdfBase64 = btoa(binaryString);
          logger.log('DOCX에서 PDF를 base64로 변환 완료, 길이:', pdfBase64.length);
        } catch (error) {
          logger.error('PDF 변환 오류:', error);
        }
      }

      if (!pdfBase64 || pdfBase64.length === 0) {
        alert('PDF 데이터를 준비할 수 없습니다. PDF 파일이 업로드되었는지 확인해주세요.');
        setIsSaving(false);
        return;
      }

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

      // 템플릿 저장/수정 API 호출
      const url = currentTemplateId 
        ? `/api/contract-templates/${currentTemplateId}`
        : "/api/contract-templates";
      const method = currentTemplateId ? "PUT" : "POST";
      
      const response = await fetch(url, {
        method,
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
      alert(currentTemplateId ? "템플릿이 수정되었습니다." : "템플릿이 저장되었습니다.");
      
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

  // 템플릿 불러오기 (templateId가 있을 때)
  useEffect(() => {
    if (!templateId || !user) return;

    const loadTemplate = async () => {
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

        const response = await fetch(`/api/contract-templates/${templateId}`, { headers });
        
        if (response.ok) {
          const data = await response.json();
          const templateData = data.template;
          
          // 템플릿 이름 설정
          if (templateData.name) {
            setTemplateName(templateData.name);
            setContractTitle(templateData.name);
          }
          
          // 템플릿 설명 설정
          if (templateData.description) {
            setTemplateDescription(templateData.description);
          }
          
          // templateId를 상태로 저장 (수정 시 사용)
          if (templateId) {
            setCurrentTemplateId(templateId);
          }
          
          // 템플릿 내용이 JSON인 경우 파싱 (PDF 기반 템플릿)
          if (templateData.content || templateData.template_content) {
            const content = templateData.content || templateData.template_content;
            try {
              const parsedContent = JSON.parse(content);
              if (parsedContent && parsedContent.type === 'uploaded_template') {
                // PDF 기반 템플릿인 경우
                if (parsedContent.pdf_data) {
                  try {
                    // base64를 Blob으로 변환
                    const binaryString = atob(parsedContent.pdf_data);
                    const bytes = new Uint8Array(binaryString.length);
                    for (let i = 0; i < binaryString.length; i++) {
                      bytes[i] = binaryString.charCodeAt(i);
                    }
                    const blob = new Blob([bytes], { type: "application/pdf" });
                    const pdfFile = new File([blob], parsedContent.fileName || "template.pdf", { type: "application/pdf" });
                    
                    setFile(pdfFile);
                    await new Promise(resolve => setTimeout(resolve, 200));
                    
                    setFileType("pdf");
                    await loadPDF(pdfFile);
                    
                    // 어노테이션 복원
                    if (parsedContent.annotations) {
                      const annotationsData = parsedContent.annotations;
                      if (Array.isArray(annotationsData)) {
                        const restoredAnnotations = sanitizeAnnotations(annotationsData);
                        setAnnotationsSafe(restoredAnnotations);
                      } else if (typeof annotationsData === 'object' && annotationsData !== null) {
                        const restoredAnnotations = sanitizeAnnotations([annotationsData]);
                        setAnnotationsSafe(restoredAnnotations);
                      }
                    }
                  } catch (error) {
                    logger.error("PDF 로드 오류:", error);
                  }
                }
              }
            } catch (e) {
              // JSON이 아니면 텍스트 기반 템플릿이므로 무시
              logger.log("텍스트 기반 템플릿입니다.");
            }
          }
        }
      } catch (error) {
        logger.error("템플릿 불러오기 오류:", error);
      }
    };

    loadTemplate();
  }, [templateId, user, loadPDF, sanitizeAnnotations, setAnnotationsSafe]);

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
    if (isDragging && draggedAnnotationId) {
      const handleMouseMoveWrapper = (e: MouseEvent) => {
        handleMouseMove(e);
      };
      const handleMouseUpWrapper = () => {
        handleMouseUp();
      };
      
      document.addEventListener("mousemove", handleMouseMoveWrapper, { passive: true });
      document.addEventListener("mouseup", handleMouseUpWrapper);
      // 마우스가 문서 밖으로 나가도 드래그 종료
      document.addEventListener("mouseleave", handleMouseUpWrapper);

      return () => {
        document.removeEventListener("mousemove", handleMouseMoveWrapper);
        document.removeEventListener("mouseup", handleMouseUpWrapper);
        document.removeEventListener("mouseleave", handleMouseUpWrapper);
      };
    }
  }, [isDragging, draggedAnnotationId, handleMouseMove, handleMouseUp]);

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
    let clickTimeout: NodeJS.Timeout | null = null;
    
    const handleDocumentClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      // 어노테이션, 리사이즈 핸들, 삭제 버튼, 사이드바 클릭은 무시
      if (
        target.closest(`.${styles.annotation}`) || 
        target.closest(`.${styles.resizeHandle}`) ||
        target.closest(`.${styles.annotationDelete}`) ||
        target.closest(`.${styles.annotationToolbar}`) ||
        target.closest(`.${styles.sidebar}`) || // 사이드바 클릭 무시
        target.closest(`.${styles.toolbox}`) || // 툴박스 클릭 무시
        target.classList.contains(styles.annotationDelete) ||
        target.classList.contains(styles.annotationToolbar) ||
        target.closest('[data-annotation-id]') ||
        target.closest('svg') || // SVG 아이콘 클릭도 무시
        target.tagName === 'INPUT' || // 입력 필드 클릭 무시
        target.tagName === 'LABEL' // 라벨 클릭 무시
      ) {
        // 기존 타이머 취소
        if (clickTimeout) {
          clearTimeout(clickTimeout);
          clickTimeout = null;
        }
        return;
      }
      // 충분한 지연을 두어 어노테이션 클릭 이벤트가 먼저 처리되도록
      if (clickTimeout) {
        clearTimeout(clickTimeout);
      }
      clickTimeout = setTimeout(() => {
        setSelectedAnnotationId(null);
        clickTimeout = null;
      }, 200); // 200ms 지연으로 충분한 시간 확보
    };

    if (editMode === "edit") {
      // click 이벤트로 변경하여 어노테이션 클릭이 먼저 처리되도록
      document.addEventListener("click", handleDocumentClickOutside, true);

      return () => {
        if (clickTimeout) {
          clearTimeout(clickTimeout);
        }
        document.removeEventListener("click", handleDocumentClickOutside, true);
      };
    }
  }, [editMode]);

  // PDF 페이지에 어노테이션 동적으로 배치 (페이지별 필터링)
  useEffect(() => {
    // 드래그 중이면 어노테이션 재생성하지 않음 (성능 최적화)
    if (isDragging || draggedAnnotationId) return;
    
    if (!pdfFileUrl || !numPages || !pdfContainerRef.current) return;
    
    const safeAnns = Array.isArray(annotations) ? sanitizeAnnotations(annotations) : [];
    if (safeAnns.length === 0) return;

    const setupAnnotations = () => {
      const pdfPages = pdfContainerRef.current?.querySelector(`.${styles.pdfPages}`);
      if (!pdfPages) {
        setTimeout(setupAnnotations, 100);
        return;
      }

      const pageElements = pdfPages.querySelectorAll(`.${styles.pdfPage}`);
      if (pageElements.length === 0) {
        setTimeout(setupAnnotations, 100);
        return;
      }

      // 기존 어노테이션 레이어 제거
      pageElements.forEach((pageEl) => {
        const existingLayer = (pageEl as HTMLElement).querySelector(`.${styles.annotationLayer}`);
        if (existingLayer) {
          existingLayer.remove();
        }
      });

      // 각 페이지에 어노테이션 배치
      pageElements.forEach((pageEl, pageIndex) => {
        const pageDiv = pageEl as HTMLElement;
        const canvas = pageDiv.querySelector('canvas');
        if (!canvas) return;

        const canvasRect = canvas.getBoundingClientRect();
        const pageRect = pageDiv.getBoundingClientRect();

        // 해당 페이지의 어노테이션만 필터링
        const pageAnnotations = safeAnns.filter((ann: Annotation) => {
          // page 속성이 없으면 첫 번째 페이지(0)에만 표시
          if (ann.page === undefined || ann.page === null) {
            return pageIndex === 0;
          }
          // page 속성이 있으면 해당 페이지에만 표시
          return ann.page === pageIndex;
        });

        if (pageAnnotations.length === 0) return;

        const annotationLayer = document.createElement('div');
        annotationLayer.className = styles.annotationLayer;
        annotationLayer.style.cssText = `
          position: absolute;
          top: ${canvasRect.top - pageRect.top}px;
          left: ${canvasRect.left - pageRect.left}px;
          width: ${canvasRect.width}px;
          height: ${canvasRect.height}px;
          pointer-events: none;
        `;

        // canvas의 실제 크기와 렌더링된 크기 비교
        const scaleX = canvasRect.width / canvas.width;
        const scaleY = canvasRect.height / canvas.height;
        
        pageAnnotations.forEach((annotation: Annotation) => {
          // 저장된 좌표가 canvas의 실제 크기 기준이면 렌더링된 크기로 변환
          const scaledX = annotation.x * scaleX;
          const scaledY = annotation.y * scaleY;
          const scaledWidth = (annotation.width || 200) * scaleX;
          const scaledHeight = (annotation.height || 30) * scaleY;
          
          const annotationDiv = document.createElement('div');
          annotationDiv.className = styles.annotation;
          annotationDiv.style.cssText = `
            position: absolute;
            left: ${scaledX}px;
            top: ${scaledY}px;
            width: ${scaledWidth}px;
            height: ${scaledHeight}px;
            pointer-events: auto;
            cursor: ${editMode === "edit" && (annotation.type !== "text" && annotation.type !== "signature") ? "move" : editMode === "edit" && (annotation.type === "text" || annotation.type === "signature") ? "default" : "default"};
            z-index: 10;
          `;
          annotationDiv.setAttribute('data-annotation-id', annotation.id);

          if (annotation.type === "text") {
            // editMode에 따라 다르게 처리
            if (editMode === "edit") {
              // 편집 모드: 선택된 경우에는 파란색 테두리, 선택되지 않은 경우는 매우 얇은 실선
              if (selectedAnnotationId === annotation.id || draggedAnnotationId === annotation.id) {
                annotationDiv.style.border = '2px dashed #2563eb';
                annotationDiv.style.backgroundColor = 'rgba(37, 99, 235, 0.1)';
              } else {
                // 선택되지 않은 경우: 매우 얇은 실선으로 위치 표시 (점선 아님)
                annotationDiv.style.border = '1px solid rgba(156, 163, 175, 0.3)';
                annotationDiv.style.backgroundColor = 'rgba(243, 244, 246, 0.1)';
              }
            } else {
              // 입력 모드: 실제 input 필드 표시
              const input = document.createElement('input');
              input.type = 'text';
              input.className = styles.textInput;
              input.value = typeof annotation.content === "string" ? annotation.content : "";
              input.style.cssText = `
                width: 100%;
                height: 100%;
                position: absolute;
                left: 0;
                top: 0;
                border: none !important;
                background: transparent !important;
                padding: 2px 4px;
                box-sizing: border-box;
                outline: none;
                font-size: 0.875rem;
                color: #1f2937;
              `;
              input.placeholder = "";
              
              // input 클릭 시 선택 상태 유지 및 리사이즈 핸들 추가
              input.addEventListener('mousedown', (e) => {
                e.stopPropagation();
                setSelectedAnnotationId(annotation.id);
                addResizeHandles(annotationDiv);
              });
              
              input.addEventListener('click', (e) => {
                e.stopPropagation();
                setSelectedAnnotationId(annotation.id);
                addResizeHandles(annotationDiv);
              });
              
              // input 포커스 시에도 선택 상태 유지 및 리사이즈 핸들 추가
              input.addEventListener('focus', () => {
                setSelectedAnnotationId(annotation.id);
                addResizeHandles(annotationDiv);
              });
              
              input.addEventListener('change', (e) => {
                const target = e.target as HTMLInputElement;
                setAnnotationsSafe((prev) =>
                  prev.map((ann) =>
                    ann.id === annotation.id
                      ? { ...ann, content: target.value }
                      : ann
                  )
                );
              });
              
              // input 이벤트로 실시간 업데이트
              input.addEventListener('input', (e) => {
                const target = e.target as HTMLInputElement;
                setAnnotationsSafe((prev) =>
                  prev.map((ann) =>
                    ann.id === annotation.id
                      ? { ...ann, content: target.value }
                      : ann
                  )
                );
              });
              
              annotationDiv.appendChild(input);
            }
          } else if (annotation.type === "signature") {
            // 편집 모드에서 선택된 경우 테두리 표시
            if (editMode === "edit") {
              if (selectedAnnotationId === annotation.id || draggedAnnotationId === annotation.id) {
                annotationDiv.style.border = '2px dashed #2563eb';
                annotationDiv.style.backgroundColor = 'rgba(37, 99, 235, 0.05)';
              } else {
                annotationDiv.style.border = '1px solid rgba(156, 163, 175, 0.3)';
                annotationDiv.style.backgroundColor = 'rgba(243, 244, 246, 0.1)';
              }
            }
            
            // 서명 데이터가 있으면 이미지 표시
            if (annotation.data) {
            const img = document.createElement('img');
            img.src = annotation.data;
            img.alt = "서명";
            img.className = styles.signatureImage;
            img.style.cssText = `
                width: 100%;
                height: 100%;
                object-fit: contain;
                display: block;
            `;
            annotationDiv.appendChild(img);
            } else {
              // 서명이 없으면 빈 필드 표시 (입력 모드에서 클릭 가능)
              const placeholder = document.createElement('div');
              placeholder.style.cssText = `
                width: 100%;
                height: 100%;
                display: flex;
                align-items: center;
                justify-content: center;
                border: 2px dashed #9ca3af;
                border-radius: 4px;
                background: rgba(243, 244, 246, 0.5);
                color: #6b7280;
                font-size: 0.875rem;
                cursor: ${editMode === "input" ? "pointer" : "default"};
                user-select: none;
              `;
              placeholder.textContent = editMode === "input" ? "클릭하여 서명하기" : "서명 필드";
              annotationDiv.appendChild(placeholder);
              
              // 입력 모드에서 클릭 시 서명 패드 열기
              if (editMode === "input") {
                placeholder.addEventListener('click', (e) => {
                  e.stopPropagation();
                  setSelectedAnnotationId(annotation.id);
                  setShowSignaturePad(true);
                });
              }
            }
          } else if (annotation.type === "checkbox") {
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.className = styles.checkboxAnnotation;
            annotationDiv.appendChild(checkbox);
          } else if (annotation.type === "select") {
            const select = document.createElement('select');
            select.className = styles.selectAnnotation;
            const option = document.createElement('option');
            option.textContent = '선택하세요';
            select.appendChild(option);
            annotationDiv.appendChild(select);
          }

          // 리사이즈 핸들을 즉시 추가하는 함수
          const addResizeHandles = (div: HTMLElement) => {
            // 기존 핸들 제거
            const existingHandles = div.querySelectorAll(`.${styles.resizeHandle}`);
            existingHandles.forEach(handle => handle.remove());
            
            // 리사이즈 핸들 (8개 방향)
            const resizeHandles = [
              { class: styles.resizeHandleNw, handle: 'nw', style: 'top: -4px; left: -4px; cursor: nw-resize;' },
              { class: styles.resizeHandleN, handle: 'n', style: 'top: -4px; left: 50%; transform: translateX(-50%); cursor: n-resize;' },
              { class: styles.resizeHandleNe, handle: 'ne', style: 'top: -4px; right: -4px; cursor: ne-resize;' },
              { class: styles.resizeHandleE, handle: 'e', style: 'top: 50%; right: -4px; transform: translateY(-50%); cursor: e-resize;' },
              { class: styles.resizeHandleSe, handle: 'se', style: 'bottom: -4px; right: -4px; cursor: se-resize;' },
              { class: styles.resizeHandleS, handle: 's', style: 'bottom: -4px; left: 50%; transform: translateX(-50%); cursor: s-resize;' },
              { class: styles.resizeHandleSw, handle: 'sw', style: 'bottom: -4px; left: -4px; cursor: sw-resize;' },
              { class: styles.resizeHandleW, handle: 'w', style: 'top: 50%; left: -4px; transform: translateY(-50%); cursor: w-resize;' },
            ];

            resizeHandles.forEach(({ class: handleClass, handle, style }) => {
              const handleDiv = document.createElement('div');
              handleDiv.className = `${styles.resizeHandle} ${handleClass}`;
              handleDiv.style.cssText = `
                position: absolute;
                width: 8px;
                height: 8px;
                background: #2563eb;
                border: 1px solid white;
                border-radius: 50%;
                z-index: 30;
                ${style}
              `;
              handleDiv.addEventListener('mousedown', (e) => {
                e.stopPropagation();
                e.preventDefault(); // 기본 동작 방지
                // 편집 모드와 입력 모드 모두에서 리사이즈 가능
                if (editMode !== "edit" && editMode !== "input") return;
                
                // 리사이즈 핸들 클릭 시 다른 어노테이션 선택 방지
                // 먼저 선택 상태를 설정하여 다른 이벤트가 발생하지 않도록
                setSelectedAnnotationId(annotation.id);
                setIsResizing(true);
                setResizeHandle(handle);
                
                // 리사이즈 핸들에 마커 추가하여 이벤트 전파 차단
                (handleDiv as any).__isResizeHandle = true;
                
                // 전역 이벤트 리스너로 다른 어노테이션 선택 방지
                const preventOtherSelection = (evt: MouseEvent) => {
                  evt.stopPropagation();
                };
                document.addEventListener('click', preventOtherSelection, true);
                setTimeout(() => {
                  document.removeEventListener('click', preventOtherSelection, true);
                }, 100);
                
                if (!pdfContainerRef.current) return;
                
                const containerRect = pdfContainerRef.current.getBoundingClientRect();
                const startX = e.clientX - containerRect.left;
                const startY = e.clientY - containerRect.top;
                
                // DOM에서 초기 위치와 크기 가져오기
                const annotationDiv = pdfContainerRef.current.querySelector(`[data-annotation-id="${annotation.id}"]`) as HTMLElement;
                if (!annotationDiv) return;
                
                const initialLeft = parseFloat(annotationDiv.style.left) || 0;
                const initialTop = parseFloat(annotationDiv.style.top) || 0;
                const initialWidth = parseFloat(annotationDiv.style.width) || annotation.width || 200;
                const initialHeight = parseFloat(annotationDiv.style.height) || annotation.height || 30;
                
                setResizeStart({
                  x: startX,
                  y: startY,
                  width: initialWidth,
                  height: initialHeight,
                  initialX: initialLeft,
                  initialY: initialTop,
                } as any);
              });
              div.appendChild(handleDiv);
            });
          };

          // 클릭 및 드래그 기능 통합 처리
          annotationDiv.addEventListener('mousedown', (e) => {
            // 편집 모드에서만 드래그 가능, 입력 모드에서는 리사이즈만
            if (editMode !== "edit" && editMode !== "input") return;
            const target = e.target as HTMLElement;
            
            // 삭제 버튼이나 리사이즈 핸들, 툴바 클릭이면 무시 (드래그도 하지 않음)
            if (
              target.closest(`.${styles.resizeHandle}`) ||
              target.closest(`.${styles.annotationDelete}`) ||
              target.closest(`.${styles.annotationToolbar}`) ||
              target.classList.contains(styles.annotationDelete) ||
              target.classList.contains(styles.annotationToolbar) ||
              (target as any).__isResizeHandle
            ) {
              e.stopPropagation();
              e.preventDefault();
              return;
            }
            
            e.stopPropagation();
            
            // 즉시 선택 상태 설정 및 리사이즈 핸들 추가
            setSelectedAnnotationId(annotation.id);
            addResizeHandles(annotationDiv);
            
            // 편집 모드에서만 드래그 가능
            if (editMode === "edit") {
              // 드래그 시작 시 시각적 피드백 추가
              annotationDiv.style.opacity = '1';
              annotationDiv.style.transform = 'translateZ(0) scale(1.02)';
              annotationDiv.style.boxShadow = '0 8px 24px rgba(37, 99, 235, 0.5), 0 0 0 2px rgba(37, 99, 235, 0.3)';
              annotationDiv.style.zIndex = '9999';
              annotationDiv.style.transition = 'none';
              annotationDiv.style.backgroundColor = 'rgba(255, 255, 255, 0.95)';
              annotationDiv.style.border = '2px solid #2563eb';
              
              // handleAnnotationMouseDown과 동일한 로직
              setIsDragging(true);
              setDraggedAnnotationId(annotation.id);
              setSelectedAnnotationId(annotation.id);
            } else if (editMode === "input") {
              // 입력 모드에서는 선택만 (드래그는 안 함)
              annotationDiv.style.border = '2px solid #2563eb';
              annotationDiv.style.backgroundColor = 'rgba(37, 99, 235, 0.1)';
            }
            
            if (!pdfContainerRef.current) return;
            
            const pdfPages = pdfContainerRef.current.querySelector(`.${styles.pdfPages}`);
            if (!pdfPages) return;
            
            const pageElements = pdfPages.querySelectorAll(`.${styles.pdfPage}`);
            let targetPage: HTMLElement | null = null;
            let pageOffsetX = 0;
            let pageOffsetY = 0;
            
            for (const pageEl of Array.from(pageElements)) {
              const pageRect = (pageEl as HTMLElement).getBoundingClientRect();
              if (
                e.clientX >= pageRect.left &&
                e.clientX <= pageRect.right &&
                e.clientY >= pageRect.top &&
                e.clientY <= pageRect.bottom
              ) {
                targetPage = pageEl as HTMLElement;
                const canvas = pageEl.querySelector('canvas');
                if (canvas) {
                  const canvasRect = canvas.getBoundingClientRect();
                  pageOffsetX = canvasRect.left - pageRect.left;
                  pageOffsetY = canvasRect.top - pageRect.top;
                }
                break;
              }
            }
            
            if (!targetPage) return;
            const pageRect = targetPage.getBoundingClientRect();
            const startX = e.clientX - pageRect.left - pageOffsetX - annotation.x;
            const startY = e.clientY - pageRect.top - pageOffsetY - annotation.y;
            setDragStart({ x: startX, y: startY });
          });
          
          // 클릭 이벤트도 유지 (더블 클릭 등 대비)
          annotationDiv.addEventListener('click', (e) => {
            // 삭제 버튼, 설정 버튼, 리사이즈 핸들, 툴바 클릭이면 무시
            const target = e.target as HTMLElement;
            // 툴바나 그 자식 요소 클릭 시 어노테이션 선택 방지
            if (
              target.closest(`.${styles.resizeHandle}`) ||
              target.closest(`.${styles.annotationDelete}`) ||
              target.closest(`.${styles.annotationToolbar}`) ||
              target.classList.contains(styles.annotationDelete) ||
              target.classList.contains(styles.annotationToolbar)
            ) {
              e.stopPropagation();
              e.preventDefault();
              return;
            }
            e.stopPropagation();
            e.preventDefault(); // 더블클릭 이벤트 방지
            // 편집 모드와 입력 모드 모두에서 선택 및 리사이즈 핸들 추가
            if (editMode === "edit" || editMode === "input") {
              setSelectedAnnotationId(annotation.id);
              // 즉시 리사이즈 핸들 추가
              addResizeHandles(annotationDiv);
            }
          });
          
          // 더블클릭 이벤트도 막기
          annotationDiv.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            e.preventDefault();
          });
          
          // mousedown 이벤트에서도 전파 방지 (리사이즈 핸들 클릭 시)
          annotationDiv.addEventListener('mousedown', (e) => {
            const target = e.target as HTMLElement;
            // 리사이즈 핸들, 삭제 버튼, 툴바 클릭 시 이벤트 전파 완전 차단
            if (
              target.closest(`.${styles.resizeHandle}`) ||
              target.closest(`.${styles.annotationDelete}`) ||
              target.closest(`.${styles.annotationToolbar}`) ||
              (target as any).__isResizeHandle
            ) {
              e.stopPropagation();
              e.preventDefault();
              return;
            }
          });

          // 선택된 어노테이션이면 핸들과 삭제 버튼도 함께 생성 (리렌더링 시에도 표시)
          // 편집 모드와 입력 모드 모두에서 리사이즈 핸들 표시
          if (selectedAnnotationId === annotation.id && (editMode === "edit" || editMode === "input")) {
            // 리사이즈 핸들 추가 (이미 있으면 추가하지 않음)
            const existingHandles = annotationDiv.querySelectorAll(`.${styles.resizeHandle}`);
            if (existingHandles.length === 0) {
              addResizeHandles(annotationDiv);
            }
          } else {
            // 선택되지 않은 어노테이션의 리사이즈 핸들 제거
            const existingHandles = annotationDiv.querySelectorAll(`.${styles.resizeHandle}`);
            existingHandles.forEach(handle => handle.remove());
          }

          // 툴바 컨테이너 (삭제 버튼 + 크기 입력 필드) - 모든 어노테이션에 추가
          const toolbar = document.createElement('div');
          toolbar.className = styles.annotationToolbar;
          toolbar.style.cssText = `
              position: absolute;
              top: -90px;
              left: 50%;
              transform: translateX(-50%);
              display: none;
              flex-direction: column;
              gap: 4px;
              background: #ffffff;
              border: 1px solid #d1d5db;
              border-radius: 6px;
              padding: 8px;
              z-index: 1000;
              box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
              opacity: 0;
              transition: opacity 0.2s, transform 0.2s;
              pointer-events: none;
              min-width: 200px;
            `;
            
            // 크기 입력 필드 컨테이너
            const sizeInputContainer = document.createElement('div');
            sizeInputContainer.style.cssText = `
              display: flex;
              gap: 8px;
              align-items: center;
              pointer-events: auto;
            `;
            
            // 너비 입력 필드
            const widthLabel = document.createElement('label');
            widthLabel.textContent = 'W:';
            widthLabel.style.cssText = `
              font-size: 12px;
              color: #6b7280;
              font-weight: 500;
              min-width: 20px;
            `;
            
            const widthInput = document.createElement('input');
            widthInput.type = 'number';
            widthInput.min = '15';
            widthInput.style.cssText = `
              width: 60px;
              padding: 4px 6px;
              border: 1px solid #d1d5db;
              border-radius: 4px;
              font-size: 12px;
              text-align: center;
              outline: none;
            `;
            
            // 초기값 설정 (정규화된 값 사용)
            widthInput.value = String(Math.round(annotation.width || 200));
            
            widthInput.addEventListener('change', (e) => {
              const newWidth = parseFloat((e.target as HTMLInputElement).value) || 200;
              if (newWidth < 15) {
                (e.target as HTMLInputElement).value = '15';
                return;
              }
              
              const pageDiv = annotationDiv.closest(`.${styles.pdfPage}`) as HTMLElement;
              if (pageDiv) {
                const canvas = pageDiv.querySelector('canvas');
                if (canvas) {
                  const canvasRect = canvas.getBoundingClientRect();
                  const scaleX = canvasRect.width / canvas.width;
                  const actualWidth = newWidth * scaleX;
                  annotationDiv.style.width = `${actualWidth}px`;
                  
                  // 상태 업데이트 (정규화된 값 저장)
                  setAnnotationsSafe((prev) =>
                    prev.map((ann) =>
                      ann.id === annotation.id
                        ? { ...ann, width: newWidth }
                        : ann
                    )
                  );
                }
              }
            });
            
            // 높이 입력 필드
            const heightLabel = document.createElement('label');
            heightLabel.textContent = 'H:';
            heightLabel.style.cssText = `
              font-size: 12px;
              color: #6b7280;
              font-weight: 500;
              min-width: 20px;
            `;
            
            const heightInput = document.createElement('input');
            heightInput.type = 'number';
            heightInput.min = '15';
            heightInput.style.cssText = `
              width: 60px;
              padding: 4px 6px;
              border: 1px solid #d1d5db;
              border-radius: 4px;
              font-size: 12px;
              text-align: center;
              outline: none;
            `;
            
            // 초기값 설정 (정규화된 값 사용)
            heightInput.value = String(Math.round(annotation.height || 30));
            
            heightInput.addEventListener('change', (e) => {
              const newHeight = parseFloat((e.target as HTMLInputElement).value) || 30;
              if (newHeight < 15) {
                (e.target as HTMLInputElement).value = '15';
                return;
              }
              
              const pageDiv = annotationDiv.closest(`.${styles.pdfPage}`) as HTMLElement;
              if (pageDiv) {
                const canvas = pageDiv.querySelector('canvas');
                if (canvas) {
                  const canvasRect = canvas.getBoundingClientRect();
                  const scaleY = canvasRect.height / canvas.height;
                  const actualHeight = newHeight * scaleY;
                  annotationDiv.style.height = `${actualHeight}px`;
                  
                  // 상태 업데이트 (정규화된 값 저장)
                  setAnnotationsSafe((prev) =>
                    prev.map((ann) =>
                      ann.id === annotation.id
                        ? { ...ann, height: newHeight }
                        : ann
                    )
                  );
                }
              }
            });
            
            sizeInputContainer.appendChild(widthLabel);
            sizeInputContainer.appendChild(widthInput);
            sizeInputContainer.appendChild(heightLabel);
            sizeInputContainer.appendChild(heightInput);
            
            // 삭제 버튼 컨테이너
            const buttonContainer = document.createElement('div');
            buttonContainer.style.cssText = `
              display: flex;
              justify-content: center;
              pointer-events: auto;
            `;
            
            // 삭제 버튼 (휴지통 모양)
            const deleteBtn = document.createElement('button');
            deleteBtn.style.cssText = `
              width: 28px;
              height: 28px;
              background: transparent;
              color: #6b7280;
              border: none;
              border-radius: 4px;
              cursor: pointer;
              display: flex;
              align-items: center;
              justify-content: center;
              padding: 0;
              transition: background-color 0.2s, color 0.2s;
              pointer-events: auto;
              position: relative;
              z-index: 41;
            `;
            deleteBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';
            
            deleteBtn.addEventListener('mouseenter', () => {
              deleteBtn.style.backgroundColor = '#fee2e2';
              deleteBtn.style.color = '#ef4444';
            });
            
            deleteBtn.addEventListener('mouseleave', () => {
              deleteBtn.style.backgroundColor = 'transparent';
              deleteBtn.style.color = '#6b7280';
            });
            
            deleteBtn.addEventListener('mousedown', (e) => {
              e.stopPropagation();
              e.preventDefault();
              // mousedown에서도 삭제 처리 (더 빠른 반응)
              const annotationIdToDelete = annotation.id;
              setAnnotationsSafe((prev) => prev.filter((ann) => ann.id !== annotationIdToDelete));
              setSelectedAnnotationId(null);
            });
            
            deleteBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              e.preventDefault();
              const annotationIdToDelete = annotation.id;
              // 즉시 삭제
              setAnnotationsSafe((prev) => prev.filter((ann) => ann.id !== annotationIdToDelete));
              // 삭제 후 선택 해제
              setSelectedAnnotationId(null);
            });
            
            // 터치 이벤트도 처리
            deleteBtn.addEventListener('touchend', (e) => {
              e.stopPropagation();
              e.preventDefault();
              const annotationIdToDelete = annotation.id;
              setAnnotationsSafe((prev) => prev.filter((ann) => ann.id !== annotationIdToDelete));
              setSelectedAnnotationId(null);
            });
            
            buttonContainer.appendChild(deleteBtn);
            toolbar.appendChild(sizeInputContainer);
            toolbar.appendChild(buttonContainer);
            
            // 크기 입력 필드 업데이트 함수 (정규화된 값으로 표시)
            const updateSizeInputs = () => {
              // 상태에서 최신 값 가져오기
              const currentAnnotation = annotations.find(ann => ann.id === annotation.id);
              if (currentAnnotation) {
                widthInput.value = String(Math.round(currentAnnotation.width || 200));
                heightInput.value = String(Math.round(currentAnnotation.height || 30));
              } else {
                // 상태에 없으면 DOM에서 계산
                const pageDiv = annotationDiv.closest(`.${styles.pdfPage}`) as HTMLElement;
                if (pageDiv) {
                  const canvas = pageDiv.querySelector('canvas');
                  if (canvas) {
                    const canvasRect = canvas.getBoundingClientRect();
                    const scaleX = canvasRect.width / canvas.width;
                    const scaleY = canvasRect.height / canvas.height;
                    
                    const currentWidth = parseFloat(annotationDiv.style.width) || 0;
                    const currentHeight = parseFloat(annotationDiv.style.height) || 0;
                    
                    const actualWidth = currentWidth / scaleX;
                    const actualHeight = currentHeight / scaleY;
                    
                    widthInput.value = String(Math.round(actualWidth));
                    heightInput.value = String(Math.round(actualHeight));
                  }
                }
              }
            };
            
            // 툴바 표시/숨김 처리
            const updateToolbarVisibility = () => {
              if (selectedAnnotationId === annotation.id && (editMode === "edit" || editMode === "input")) {
                toolbar.style.display = 'flex';
                // 약간의 지연 후 opacity 변경 (display 변경 후)
                setTimeout(() => {
                  toolbar.style.opacity = '1';
                  toolbar.style.pointerEvents = 'auto';
                }, 10);
                deleteBtn.style.pointerEvents = 'auto';
                widthInput.style.pointerEvents = 'auto';
                heightInput.style.pointerEvents = 'auto';
                // 크기 입력 필드 값 업데이트
                updateSizeInputs();
              } else {
                toolbar.style.opacity = '0';
                toolbar.style.pointerEvents = 'none';
                deleteBtn.style.pointerEvents = 'none';
                widthInput.style.pointerEvents = 'none';
                heightInput.style.pointerEvents = 'none';
                // opacity 전환 후 display: none으로 완전히 숨김
                setTimeout(() => {
                  if (selectedAnnotationId !== annotation.id) {
                    toolbar.style.display = 'none';
                  }
                }, 200);
              }
            };
            
            updateToolbarVisibility();
            
            annotationDiv.appendChild(toolbar);
            
            // 선택 상태 변경 감지를 위해 annotationDiv에 업데이트 함수 저장
            (annotationDiv as any).__updateToolbarVisibility = updateToolbarVisibility;
            (annotationDiv as any).__updateSizeInputs = updateSizeInputs;
            
            // 선택된 상태 스타일 적용
          if (selectedAnnotationId === annotation.id && editMode === "edit") {
            annotationDiv.className = `${styles.annotation} ${styles.annotationSelected}`;
          }

          annotationLayer.appendChild(annotationDiv);
        });

        pageDiv.appendChild(annotationLayer);
      });
    };

    setTimeout(setupAnnotations, 500);
  }, [pdfFileUrl, numPages, annotations, editMode, sanitizeAnnotations, isDragging, draggedAnnotationId, selectedAnnotationId]);
  
  // 선택 상태 변경 시 툴바 표시/숨김 업데이트 및 입력 필드 값 초기화
  useEffect(() => {
    if (!pdfContainerRef.current) return;
    
    // 선택된 어노테이션이 변경되면 입력 필드 값 초기화
    if (selectedAnnotationId) {
      const selectedAnnotation = annotations.find(ann => ann.id === selectedAnnotationId);
      if (selectedAnnotation) {
        setWidthInputValue(String(Math.round(selectedAnnotation.width || 200)));
        setHeightInputValue(String(Math.round(selectedAnnotation.height || 30)));
        setXInputValue(String(Math.round(selectedAnnotation.x || 0)));
        setYInputValue(String(Math.round(selectedAnnotation.y || 0)));
      }
    } else {
      setWidthInputValue("");
      setHeightInputValue("");
      setXInputValue("");
      setYInputValue("");
    }
    
    const updateAllToolbars = () => {
      const annotationDivs = pdfContainerRef.current?.querySelectorAll('[data-annotation-id]');
      annotationDivs?.forEach((div) => {
        const updateFn = (div as any).__updateToolbarVisibility;
        if (typeof updateFn === 'function') {
          updateFn();
        }
        const updateSizeFn = (div as any).__updateSizeInputs;
        if (typeof updateSizeFn === 'function') {
          updateSizeFn();
        }
      });
    };
    
    // 약간의 지연 후 업데이트 (DOM 업데이트 완료 후)
    const timeoutId = setTimeout(updateAllToolbars, 50);
    
    return () => clearTimeout(timeoutId);
  }, [selectedAnnotationId, editMode, annotations]);

  // 텍스트 필드 드래그 미리보기는 handleDocumentMouseMove에서만 처리
  // useEffect는 제거하여 중복 렌더링 방지

  // 선택 상태만 업데이트 (성능 최적화) - 드래그 중에는 업데이트하지 않음
  useEffect(() => {
    // 드래그 중이면 업데이트하지 않음 (성능 최적화)
    if (isDragging || draggedAnnotationId) return;
    
    if (!pdfContainerRef.current) return;
    
    const pdfPages = pdfContainerRef.current.querySelector(`.${styles.pdfPages}`);
    if (!pdfPages) return;
    
    const pageElements = pdfPages.querySelectorAll(`.${styles.pdfPage}`);
    pageElements.forEach((pageEl) => {
      const annotationLayer = (pageEl as HTMLElement).querySelector(`.${styles.annotationLayer}`);
      if (!annotationLayer) return;
      
      const annotationDivs = annotationLayer.querySelectorAll(`[data-annotation-id]`);
      annotationDivs.forEach((div) => {
        const annotationId = div.getAttribute('data-annotation-id');
        if (!annotationId) return;
        
        const annotationDiv = div as HTMLElement;
        
        // 드래그 중인 어노테이션은 스타일을 건드리지 않음
        if (annotationId === draggedAnnotationId) return;
        
        // 선택 상태 업데이트
        if (selectedAnnotationId === annotationId) {
          annotationDiv.className = `${styles.annotation} ${styles.annotationSelected}`;
        } else {
          annotationDiv.className = styles.annotation;
        }
        
        // 핸들과 삭제 버튼은 첫 번째 useEffect에서 생성되므로 여기서는 아무것도 하지 않음
        // 선택 해제된 경우 핸들과 삭제 버튼 제거 (첫 번째 useEffect가 재실행되면 자동으로 제거됨)
      });
    });
  }, [selectedAnnotationId, editMode, annotations, isDragging, draggedAnnotationId]);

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

          {/* 드래그 앤 드롭 필드 */}
          <div className={styles.toolbox} style={{ marginTop: '1rem' }}>
            <div className={styles.toolboxHeader}>필드 드래그</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div
                draggable
                onDragStart={(e) => handleDragStart(e, 'text')}
                style={{
                  padding: '10px',
                  border: '1px solid rgba(255, 255, 255, 0.3)',
                  borderRadius: '8px',
                  cursor: 'grab',
                  backgroundColor: 'rgba(255, 255, 255, 0.1)',
                  color: 'white',
                  textAlign: 'center',
                  userSelect: 'none',
                }}
                onMouseDown={(e) => e.stopPropagation()}
              >
                <Type size={20} style={{ marginBottom: '4px' }} />
                <div style={{ fontSize: '0.75rem' }}>텍스트 필드</div>
              </div>
              <div
                draggable
                onDragStart={(e) => handleDragStart(e, 'signature')}
                style={{
                  padding: '10px',
                  border: '1px solid rgba(255, 255, 255, 0.3)',
                  borderRadius: '8px',
                  cursor: 'grab',
                  backgroundColor: 'rgba(255, 255, 255, 0.1)',
                  color: 'white',
                  textAlign: 'center',
                  userSelect: 'none',
                }}
                onMouseDown={(e) => e.stopPropagation()}
              >
                <Pen size={20} style={{ marginBottom: '4px' }} />
                <div style={{ fontSize: '0.75rem' }}>서명 필드</div>
              </div>
            </div>
          </div>

          {/* 위치 조절 패널 (선택된 어노테이션이 있을 때만 표시) */}
          {selectedAnnotationId && (editMode === "edit" || editMode === "input") && (() => {
            const selectedAnnotation = annotations.find(ann => ann.id === selectedAnnotationId);
            if (!selectedAnnotation) return null;
            
            return (
              <div 
                className={styles.toolbox} 
                style={{ marginTop: '1rem' }}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                <div className={styles.toolboxHeader}>위치 조절</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '0.5rem 0', width: '100%', boxSizing: 'border-box' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%' }}>
                    <label 
                      style={{ fontSize: '0.875rem', color: '#ffffff', width: '35px', flexShrink: 0, fontWeight: '500' }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      X:
                    </label>
                    <input
                      type="number"
                      value={xInputValue}
                      onChange={(e) => {
                        const inputValue = e.target.value;
                        setXInputValue(inputValue);
                        
                        // 유효한 숫자일 때만 업데이트
                        const newX = parseFloat(inputValue);
                        if (!isNaN(newX)) {
                          // 상태 업데이트
                          setAnnotationsSafe((prev) =>
                            prev.map((ann) =>
                              ann.id === selectedAnnotationId
                                ? { ...ann, x: newX }
                                : ann
                            )
                          );
                          
                          // DOM도 즉시 업데이트
                          if (pdfContainerRef.current) {
                            const annotationDiv = pdfContainerRef.current.querySelector(`[data-annotation-id="${selectedAnnotationId}"]`) as HTMLElement;
                            if (annotationDiv) {
                              const pageDiv = annotationDiv.closest(`.${styles.pdfPage}`) as HTMLElement;
                              if (pageDiv) {
                                const canvas = pageDiv.querySelector('canvas');
                                if (canvas) {
                                  const canvasRect = canvas.getBoundingClientRect();
                                  const scaleX = canvasRect.width / canvas.width;
                                  const actualX = newX * scaleX;
                                  annotationDiv.style.left = `${actualX}px`;
                                }
                              }
                            }
                          }
                        }
                      }}
                      onBlur={(e) => {
                        const inputValue = e.target.value;
                        const newX = parseFloat(inputValue);
                        if (isNaN(newX)) {
                          const defaultValue = Math.round(selectedAnnotation.x || 0);
                          setXInputValue(String(defaultValue));
                        }
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        maxWidth: '100%',
                        padding: '6px 8px',
                        border: '1px solid rgba(0, 0, 0, 0.2)',
                        borderRadius: '4px',
                        background: '#ffffff',
                        color: '#000000',
                        fontSize: '0.875rem',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                      onFocus={(e) => e.target.select()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%' }}>
                    <label 
                      style={{ fontSize: '0.875rem', color: '#ffffff', width: '35px', flexShrink: 0, fontWeight: '500' }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      Y:
                    </label>
                    <input
                      type="number"
                      value={yInputValue}
                      onChange={(e) => {
                        const inputValue = e.target.value;
                        setYInputValue(inputValue);
                        
                        // 유효한 숫자일 때만 업데이트
                        const newY = parseFloat(inputValue);
                        if (!isNaN(newY)) {
                          // 상태 업데이트
                          setAnnotationsSafe((prev) =>
                            prev.map((ann) =>
                              ann.id === selectedAnnotationId
                                ? { ...ann, y: newY }
                                : ann
                            )
                          );
                          
                          // DOM도 즉시 업데이트
                          if (pdfContainerRef.current) {
                            const annotationDiv = pdfContainerRef.current.querySelector(`[data-annotation-id="${selectedAnnotationId}"]`) as HTMLElement;
                            if (annotationDiv) {
                              const pageDiv = annotationDiv.closest(`.${styles.pdfPage}`) as HTMLElement;
                              if (pageDiv) {
                                const canvas = pageDiv.querySelector('canvas');
                                if (canvas) {
                                  const canvasRect = canvas.getBoundingClientRect();
                                  const scaleY = canvasRect.height / canvas.height;
                                  const actualY = newY * scaleY;
                                  annotationDiv.style.top = `${actualY}px`;
                                }
                              }
                            }
                          }
                        }
                      }}
                      onBlur={(e) => {
                        const inputValue = e.target.value;
                        const newY = parseFloat(inputValue);
                        if (isNaN(newY)) {
                          const defaultValue = Math.round(selectedAnnotation.y || 0);
                          setYInputValue(String(defaultValue));
                        }
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        maxWidth: '100%',
                        padding: '6px 8px',
                        border: '1px solid rgba(0, 0, 0, 0.2)',
                        borderRadius: '4px',
                        background: '#ffffff',
                        color: '#000000',
                        fontSize: '0.875rem',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                      onFocus={(e) => e.target.select()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    />
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 크기 조절 패널 (선택된 어노테이션이 있을 때만 표시) */}
          {selectedAnnotationId && (editMode === "edit" || editMode === "input") && (() => {
            const selectedAnnotation = annotations.find(ann => ann.id === selectedAnnotationId);
            if (!selectedAnnotation) return null;
            
            return (
              <div 
                className={styles.toolbox} 
                style={{ marginTop: '1rem' }}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                <div className={styles.toolboxHeader}>크기 조절</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '0.5rem 0', width: '100%', boxSizing: 'border-box' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%' }}>
                    <label 
                      style={{ fontSize: '0.875rem', color: '#ffffff', width: '35px', flexShrink: 0, fontWeight: '500' }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      너비:
                    </label>
                    <input
                      type="number"
                      min="15"
                      value={widthInputValue}
                      onChange={(e) => {
                        const inputValue = e.target.value;
                        setWidthInputValue(inputValue); // 입력 중인 값 저장 (빈 문자열도 허용)
                        
                        // 유효한 숫자일 때만 업데이트
                        const newWidth = parseFloat(inputValue);
                        if (!isNaN(newWidth) && newWidth >= 15) {
                          // 상태 업데이트
                          setAnnotationsSafe((prev) =>
                            prev.map((ann) =>
                              ann.id === selectedAnnotationId
                                ? { ...ann, width: newWidth }
                                : ann
                            )
                          );
                          
                          // DOM도 즉시 업데이트
                          if (pdfContainerRef.current) {
                            const annotationDiv = pdfContainerRef.current.querySelector(`[data-annotation-id="${selectedAnnotationId}"]`) as HTMLElement;
                            if (annotationDiv) {
                              const pageDiv = annotationDiv.closest(`.${styles.pdfPage}`) as HTMLElement;
                              if (pageDiv) {
                                const canvas = pageDiv.querySelector('canvas');
                                if (canvas) {
                                  const canvasRect = canvas.getBoundingClientRect();
                                  const scaleX = canvasRect.width / canvas.width;
                                  const actualWidth = newWidth * scaleX;
                                  annotationDiv.style.width = `${actualWidth}px`;
                                  
                                  // 크기 입력 필드도 업데이트
                                  const updateSizeFn = (annotationDiv as any).__updateSizeInputs;
                                  if (typeof updateSizeFn === 'function') {
                                    updateSizeFn();
                                  }
                                }
                              }
                            }
                          }
                        }
                      }}
                      onBlur={(e) => {
                        // 포커스를 잃을 때 유효하지 않은 값이면 기본값으로 복원
                        const inputValue = e.target.value;
                        const newWidth = parseFloat(inputValue);
                        if (isNaN(newWidth) || newWidth < 15) {
                          const defaultValue = Math.round(selectedAnnotation.width || 200);
                          setWidthInputValue(String(defaultValue));
                        }
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        maxWidth: '100%',
                        padding: '6px 8px',
                        border: '1px solid rgba(0, 0, 0, 0.2)',
                        borderRadius: '4px',
                        background: '#ffffff',
                        color: '#000000',
                        fontSize: '0.875rem',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                      onFocus={(e) => e.target.select()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%' }}>
                    <label 
                      style={{ fontSize: '0.875rem', color: '#ffffff', width: '35px', flexShrink: 0, fontWeight: '500' }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      높이:
                    </label>
                    <input
                      type="number"
                      min="15"
                      value={heightInputValue}
                      onChange={(e) => {
                        const inputValue = e.target.value;
                        setHeightInputValue(inputValue); // 입력 중인 값 저장 (빈 문자열도 허용)
                        
                        // 유효한 숫자일 때만 업데이트
                        const newHeight = parseFloat(inputValue);
                        if (!isNaN(newHeight) && newHeight >= 15) {
                          // 상태 업데이트
                          setAnnotationsSafe((prev) =>
                            prev.map((ann) =>
                              ann.id === selectedAnnotationId
                                ? { ...ann, height: newHeight }
                                : ann
                            )
                          );
                          
                          // DOM도 즉시 업데이트
                          if (pdfContainerRef.current) {
                            const annotationDiv = pdfContainerRef.current.querySelector(`[data-annotation-id="${selectedAnnotationId}"]`) as HTMLElement;
                            if (annotationDiv) {
                              const pageDiv = annotationDiv.closest(`.${styles.pdfPage}`) as HTMLElement;
                              if (pageDiv) {
                                const canvas = pageDiv.querySelector('canvas');
                                if (canvas) {
                                  const canvasRect = canvas.getBoundingClientRect();
                                  const scaleY = canvasRect.height / canvas.height;
                                  const actualHeight = newHeight * scaleY;
                                  annotationDiv.style.height = `${actualHeight}px`;
                                  
                                  // 크기 입력 필드도 업데이트
                                  const updateSizeFn = (annotationDiv as any).__updateSizeInputs;
                                  if (typeof updateSizeFn === 'function') {
                                    updateSizeFn();
                                  }
                                }
                              }
                            }
                          }
                        }
                      }}
                      onBlur={(e) => {
                        // 포커스를 잃을 때 유효하지 않은 값이면 기본값으로 복원
                        const inputValue = e.target.value;
                        const newHeight = parseFloat(inputValue);
                        if (isNaN(newHeight) || newHeight < 15) {
                          const defaultValue = Math.round(selectedAnnotation.height || 30);
                          setHeightInputValue(String(defaultValue));
                        }
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        maxWidth: '100%',
                        padding: '6px 8px',
                        border: '1px solid rgba(0, 0, 0, 0.2)',
                        borderRadius: '4px',
                        background: '#ffffff',
                        color: '#000000',
                        fontSize: '0.875rem',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                      onFocus={(e) => e.target.select()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    />
                  </div>
                </div>
              </div>
            );
          })()}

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
            onDoubleClick={handleDocumentDoubleClick}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            style={{ cursor: selectedTool === "text" && editMode === "edit" ? "crosshair" : "default" }}
          >
            <div
              ref={pdfContainerRef}
              className={styles.documentContainer}
              style={{ transform: "scale(1)", transformOrigin: "top center" }}
            >
              {fileType === "pdf" && pdfFileUrl ? (
                <div className={styles.pdfPages} style={{ position: "relative" }} key={pdfFileUrl}>
                  <DynamicPDFViewer
                    file={pdfFileUrl}
                    onLoadSuccess={onDocumentLoadSuccess}
                    numPages={numPages}
                    zoom={zoom}
                  />
                  {/* 어노테이션들은 useEffect로 각 페이지에 동적으로 배치됨 */}
                </div>
              ) : fileType === "docx" && documentContent ? (
                <div className={styles.htmlViewerContainer}>
                  <div
                    className={styles.htmlViewer}
                    dangerouslySetInnerHTML={{ __html: documentContent }}
                  />
                  {/* DOCX 문서의 어노테이션 레이어 */}
                  <div className={styles.annotationLayer}>
                    {/* 텍스트 필드 드래그 미리보기는 PDF에서만 handleDocumentMouseMove로 처리 */}
                    {/* DOCX에서는 미리보기 없음 - PDF와 동일하게 DOM 조작으로만 처리 */}
                    {/* 어노테이션들은 useEffect로 각 페이지에 동적으로 배치됨 */}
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
        <div className={styles.modal} onClick={(e) => {
          // 배경 클릭 시에만 모달 닫기 (실수로 닫히는 것 방지)
          if (e.target === e.currentTarget) {
            setShowSignaturePad(false);
            setPendingSignaturePosition(null);
          }
        }}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2>서명 입력</h2>
              <button
                className={styles.modalClose}
                onClick={() => {
                  setShowSignaturePad(false);
                  setPendingSignaturePosition(null);
                }}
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
              <h2>{currentTemplateId ? "템플릿 수정" : "템플릿으로 저장"}</h2>
              <button
                className={styles.modalClose}
                onClick={() => setShowTemplateModal(false)}
              >
                <X size={24} />
              </button>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.formGroup}>
                <label htmlFor="templateName" data-required="true">템플릿 이름</label>
                <input
                  id="templateName"
                  type="text"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="예: 근로계약서 양식"
                  className={styles.input}
                  required
                  autoFocus
                />
              </div>
              <div className={styles.formGroup}>
                <label htmlFor="templateDescription">설명</label>
                <textarea
                  id="templateDescription"
                  value={templateDescription}
                  onChange={(e) => setTemplateDescription(e.target.value)}
                  placeholder="템플릿에 대한 설명을 입력하세요"
                  className={styles.textarea}
                  rows={4}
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
                  {isSaving ? "저장 중..." : (currentTemplateId ? "템플릿 수정" : "템플릿 저장")}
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

