"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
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
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [draggedAnnotationId, setDraggedAnnotationId] = useState<string | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [contractTitle, setContractTitle] = useState("");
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
    setAnnotations([...annotations, newAnnotation]);
  };

  // 문서 클릭 시 어노테이션 추가
  const handleDocumentClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // 드래그 중이면 클릭 이벤트 무시
    if (isDragging || draggedAnnotationId) {
      return;
    }

    if (!selectedTool || editMode !== "edit") return;
    if (!pdfContainerRef.current) return;

    const containerRect = pdfContainerRef.current.getBoundingClientRect();
    const x = (e.clientX - containerRect.left) / zoom;
    const y = (e.clientY - containerRect.top) / zoom;

    if (selectedTool === "text") {
      const text = prompt("텍스트를 입력하세요:");
      if (text) {
        const newAnnotation: Annotation = {
          id: Date.now().toString(),
          type: "text",
          x,
          y,
          content: text,
        };
        setAnnotations([...annotations, newAnnotation]);
      }
    } else if (selectedTool === "checkbox") {
      const newAnnotation: Annotation = {
        id: Date.now().toString(),
        type: "checkbox",
        x,
        y,
        width: 20,
        height: 20,
      };
      setAnnotations([...annotations, newAnnotation]);
    } else if (selectedTool === "select") {
      const newAnnotation: Annotation = {
        id: Date.now().toString(),
        type: "select",
        x,
        y,
        width: 100,
        height: 30,
      };
      setAnnotations([...annotations, newAnnotation]);
    }
  };

  // 어노테이션 드래그 시작
  const handleAnnotationMouseDown = (e: React.MouseEvent<HTMLDivElement>, annotationId: string) => {
    if (editMode !== "edit") return;
    
    e.stopPropagation();
    setIsDragging(true);
    setDraggedAnnotationId(annotationId);
    
    if (!pdfContainerRef.current) return;
    
    const containerRect = pdfContainerRef.current.getBoundingClientRect();
    const annotation = annotations.find((ann) => ann.id === annotationId);
    if (!annotation) return;
    
    const startX = (e.clientX - containerRect.left) / zoom - annotation.x;
    const startY = (e.clientY - containerRect.top) / zoom - annotation.y;
    setDragStart({ x: startX, y: startY });
  };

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

    setAnnotations((prev) =>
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
    setAnnotations(annotations.filter((ann) => ann.id !== id));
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
              const pageAnnotations = annotations
                .map(ann => {
                  if (ann.type === "signature" && ann.data) {
                    return `<div style="position: absolute; left: ${ann.x}px; top: ${ann.y}px; z-index: 10;"><img src="${ann.data}" alt="서명" style="max-width: ${ann.width || 200}px; max-height: ${ann.height || 100}px;" /></div>`;
                  } else if (ann.type === "text") {
                    return `<div style="position: absolute; left: ${ann.x}px; top: ${ann.y}px; z-index: 10; background: rgba(255, 255, 0, 0.3); padding: 2px 4px; border-radius: 2px;">${ann.content}</div>`;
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
        const annotationsHtml = annotations
          .map(ann => {
            if (ann.type === "signature" && ann.data) {
              return `<div style="position: absolute; left: ${ann.x}px; top: ${ann.y}px; z-index: 10;"><img src="${ann.data}" alt="서명" style="max-width: ${ann.width || 200}px; max-height: ${ann.height || 100}px;" /></div>`;
            } else if (ann.type === "text") {
              return `<div style="position: absolute; left: ${ann.x}px; top: ${ann.y}px; z-index: 10; background: rgba(255, 255, 0, 0.3); padding: 2px 4px; border-radius: 2px;">${ann.content}</div>`;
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

      // 세션 가져오기
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        throw new Error("인증 세션이 없습니다.");
      }

      // 계약서 저장 API 호출
      const response = await fetch("/api/contracts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          template_id: "00000000-0000-0000-0000-000000000000", // 파일 업로드 방식이므로 임시 ID
          title: contractTitle,
          form_data: {
            annotations: annotations,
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

  // 드래그 이벤트 리스너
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
          >
            <div
              ref={pdfContainerRef}
              className={styles.documentContainer}
              style={{ transform: `scale(${zoom})`, transformOrigin: "top center" }}
            >
              {fileType === "pdf" && pdfFileUrl ? (
                <div className={styles.pdfPages}>
                  <DynamicPDFViewer
                    file={pdfFileUrl}
                    onLoadSuccess={onDocumentLoadSuccess}
                    numPages={numPages}
                    zoom={zoom}
                  />
                  {/* 어노테이션 레이어 */}
                  {numPages > 0 && annotations.map((annotation) => (
                    <div
                      key={annotation.id}
                      className={`${styles.annotation} ${draggedAnnotationId === annotation.id ? styles.annotationDragging : ""}`}
                      style={{
                        position: "absolute",
                        left: `${annotation.x}px`,
                        top: `${annotation.y}px`,
                        width: annotation.width ? `${annotation.width}px` : "auto",
                        height: annotation.height ? `${annotation.height}px` : "auto",
                        zIndex: draggedAnnotationId === annotation.id ? 20 : 10,
                        cursor: editMode === "edit" ? "move" : "default",
                      }}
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
                        <span className={styles.textAnnotation}>
                          {annotation.content}
                        </span>
                      )}
                      {annotation.type === "checkbox" && (
                        <input type="checkbox" className={styles.checkboxAnnotation} />
                      )}
                      {annotation.type === "select" && (
                        <select className={styles.selectAnnotation}>
                          <option>선택하세요</option>
                        </select>
                      )}
                      {editMode === "edit" && (
                        <button
                          className={styles.annotationDelete}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAnnotationDelete(annotation.id);
                          }}
                        >
                          <X size={16} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : fileType === "docx" && documentContent ? (
                <div className={styles.htmlViewerContainer}>
                  <div
                    className={styles.htmlViewer}
                    dangerouslySetInnerHTML={{ __html: documentContent }}
                  />
                  {/* DOCX 문서의 어노테이션 레이어 */}
                  <div className={styles.annotationLayer}>
                    {annotations.map((annotation) => (
                      <div
                        key={annotation.id}
                        className={`${styles.annotation} ${draggedAnnotationId === annotation.id ? styles.annotationDragging : ""}`}
                        style={{
                          position: "absolute",
                          left: `${annotation.x}px`,
                          top: `${annotation.y}px`,
                          width: annotation.width ? `${annotation.width}px` : "auto",
                          height: annotation.height ? `${annotation.height}px` : "auto",
                          zIndex: draggedAnnotationId === annotation.id ? 20 : 10,
                          cursor: editMode === "edit" ? "move" : "default",
                        }}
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
                          <span className={styles.textAnnotation}>
                            {annotation.content}
                          </span>
                        )}
                        {annotation.type === "checkbox" && (
                          <input type="checkbox" className={styles.checkboxAnnotation} />
                        )}
                        {annotation.type === "select" && (
                          <select className={styles.selectAnnotation}>
                            <option>선택하세요</option>
                          </select>
                        )}
                        {editMode === "edit" && (
                          <button
                            className={styles.annotationDelete}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAnnotationDelete(annotation.id);
                            }}
                          >
                            <X size={16} />
                          </button>
                        )}
                      </div>
                    ))}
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
              title="서버에 저장"
            >
              <Save size={20} />
              저장
            </button>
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

