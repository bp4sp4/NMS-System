"use client";

import { useState, useEffect, useRef } from "react";
// ❌ 상단에서 정적으로 import * as pdfjs from "pdfjs-dist"; 제거!
import styles from "../app/contracts/document-editor/page.module.css";

interface PDFViewerProps {
  file: string | null;
  onLoadSuccess: (info: { numPages: number }) => void;
  // numPages와 zoom은 렌더링 로직 내에서 직접 사용되므로,
  // 부모 컴포넌트에서 상태를 관리하기 위해 여전히 필요합니다.
  numPages: number; 
  zoom: number;
}

export default function PDFViewer({ file, onLoadSuccess, numPages, zoom }: PDFViewerProps) {
  const [renderedPages, setRenderedPages] = useState<HTMLCanvasElement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);
  
  // 뷰포트 변경 시 캔버스 재생성을 막고, 렌더링만 다시 수행하도록 useRef에 캔버스 배열 저장
  const canvasRefs = useRef<HTMLCanvasElement[]>([]);
  // PDF Document 객체를 저장하여 재사용
  const pdfRef = useRef<any>(null);
  // 현재 로드된 파일 URL을 저장하여 파일 변경 감지
  const currentFileRef = useRef<string | null>(null);
  // pdfjs 라이브러리 객체를 저장할 ref
  const pdfjsLibRef = useRef<any>(null);

  /**
   * PDF 페이지를 캔버스에 렌더링하는 함수
   * @param pdf PDF Document Proxy 객체
   * @param pageNum 렌더링할 페이지 번호
   * @param canvas 렌더링에 사용할 캔버스 요소
   */
  const renderPage = async (pdf: any, pageNum: number, canvas: HTMLCanvasElement) => {
    try {
      const page = await pdf.getPage(pageNum);
      // zoom을 viewport에 적용하여 해상도와 크기 결정
      const viewport = page.getViewport({ scale: zoom }); 
      
      const context = canvas.getContext("2d");
      if (!context) return;
      
      // 이전 렌더링 작업 취소
      if ((page as any)._renderTask) {
        try {
          (page as any)._renderTask.cancel();
        } catch (e) {
          // 취소 실패는 무시
        }
      }
      
      // 캔버스 크기 업데이트
      canvas.height = viewport.height;
      canvas.width = viewport.width;
      canvas.className = styles.pdfCanvas;
      
      // 페이지 렌더링
      const renderTask = page.render({
        canvasContext: context,
        viewport: viewport,
      });
      
      // 렌더링 작업 저장 (나중에 취소할 수 있도록)
      (page as any)._renderTask = renderTask;
      
      await renderTask.promise;
      
      page.cleanup(); // 메모리 정리
      delete (page as any)._renderTask;
    } catch (error) {
      // 렌더링 취소 오류는 무시
      if ((error as any).name !== 'RenderingCancelledException') {
        console.error(`페이지 ${pageNum} 렌더링 오류:`, error);
      }
    }
  };

  // PDF.js를 동적으로 로드하는 useEffect
  useEffect(() => {
    if (typeof window === "undefined") return;
    
    // 이미 로드되어 있으면 스킵
    if (pdfjsLibRef.current) {
      return;
    }
    
    // 전역 이벤트 리스너로 PDF.js 로드 완료 감지
    const handlePDFJSLoaded = (event: CustomEvent) => {
      const pdfjs = (event.detail as any);
      if (pdfjs && !pdfjsLibRef.current) {
        pdfjsLibRef.current = pdfjs;
        if (pdfjs.GlobalWorkerOptions) {
          pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
        }
        console.log("PDF.js 로드 완료 (이벤트):", pdfjs);
      }
    };
    
    window.addEventListener('pdfjs-loaded', handlePDFJSLoaded as EventListener);
    
    // 스크립트 태그로 PDF.js 로드
    const script = document.createElement('script');
    script.type = 'module';
    script.textContent = `
      (async () => {
        try {
          const response = await fetch('/pdfjs/pdf.min.mjs');
          const blob = await response.blob();
          const moduleUrl = URL.createObjectURL(blob);
          const pdfjsModule = await import(moduleUrl);
          const pdfjs = pdfjsModule.default || pdfjsModule;
          
          window.pdfjsLib = pdfjs;
          if (pdfjs.GlobalWorkerOptions) {
            pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
          }
          
          // 커스텀 이벤트 발생
          window.dispatchEvent(new CustomEvent('pdfjs-loaded', { detail: pdfjs }));
          console.log('PDF.js 스크립트 로드 완료');
        } catch (error) {
          console.error('PDF.js 스크립트 로드 실패:', error);
          // 폴백: node_modules에서 직접 import (이것도 실패할 가능성이 높음)
          console.log('PDF.js는 window.pdfjsLib을 통해 접근하세요');
        }
      })();
    `;
    
    document.head.appendChild(script);
    
    return () => {
      window.removeEventListener('pdfjs-loaded', handlePDFJSLoaded as EventListener);
    };
  }, []);

  /**
   * 전체 PDF 문서를 로드하고 모든 페이지의 캔버스를 준비/렌더링하는 함수
   */
  useEffect(() => {
    if (typeof window === "undefined" || !file) {
      return;
    }
    
    // PDF.js가 로드될 때까지 대기
    const waitForPDFJS = async () => {
      let attempts = 0;
      const maxAttempts = 100; // 10초 대기
      
      while (!pdfjsLibRef.current && attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 100));
        if ((window as any).pdfjsLib && !pdfjsLibRef.current) {
          pdfjsLibRef.current = (window as any).pdfjsLib;
          if (pdfjsLibRef.current && !pdfjsLibRef.current.GlobalWorkerOptions.workerSrc) {
            pdfjsLibRef.current.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
          }
        }
        attempts++;
      }
      
      if (!pdfjsLibRef.current) {
        console.error("PDF.js를 로드할 수 없습니다. 시도 횟수:", attempts);
        setIsLoading(false);
        return;
      }
      
      console.log("PDF.js 준비 완료, PDF 로드 시작");
      
      // 이제 PDF 로드 시작
      const currentFile = file;
      setIsLoading(true);
      
      const loadPDF = async () => {
        try {
          const pdfjsLib = pdfjsLibRef.current;
          if (!pdfjsLib || !pdfjsLib.getDocument) {
            console.error("PDF.js 객체:", pdfjsLib);
            throw new Error("PDF.js가 올바르게 로드되지 않았습니다.");
          }
          
          console.log("PDF 파일 로드 시작:", file);
          
          // 파일 변경 시에만 PDF 객체 새로 로드
          if (!pdfRef.current || currentFileRef.current !== file) {
            const arrayBuffer = await fetch(file).then(res => res.arrayBuffer());
            console.log("PDF ArrayBuffer 로드 완료, 크기:", arrayBuffer.byteLength);
            
            const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
            const pdf = await loadingTask.promise;
            
            if (currentFile !== file) return; // 파일이 변경되었으면 중단
            
            console.log("PDF 문서 로드 완료, 페이지 수:", pdf.numPages);
            
            pdfRef.current = pdf;
            currentFileRef.current = file;
            onLoadSuccess({ numPages: pdf.numPages });
            
            // 파일 변경 시 캔버스 배열 초기화 및 재생성
            canvasRefs.current = [];
            for (let i = 1; i <= pdf.numPages; i++) {
              const canvas = document.createElement("canvas");
              canvas.setAttribute('data-page-number', String(i));
              canvasRefs.current.push(canvas);
            }
            console.log("캔버스 생성 완료, 개수:", canvasRefs.current.length);
            setRenderedPages(canvasRefs.current); // DOM 마운트를 위해 상태 업데이트
          }
          
          const pdf = pdfRef.current;
          if (!pdf) {
            console.error("PDF 객체가 없습니다");
            return;
          }
          
          console.log("PDF 페이지 렌더링 시작, 줌:", zoom);
          
          // 줌 변경 또는 초기 로드 시 모든 캔버스 렌더링
          const renderPromises = canvasRefs.current.map((canvas, index) => 
            renderPage(pdf, index + 1, canvas)
          );
          
          await Promise.all(renderPromises);
          
          console.log("PDF 페이지 렌더링 완료");
          console.log("렌더링된 캔버스 확인:", canvasRefs.current.map((c, i) => ({
            index: i,
            width: c.width,
            height: c.height,
            hasContent: c.width > 0 && c.height > 0
          })));
          
          if (currentFile === file) {
            console.log("isLoading을 false로 설정");
            setIsLoading(false);
          }

        } catch (error) {
          console.error("PDF 로드 오류:", error);
          if (currentFile === file) {
            setIsLoading(false);
          }
        }
      };

      loadPDF();
    };

    waitForPDFJS();

    return () => {
        // 클린업은 필요시 추가
    };
  }, [file, zoom, onLoadSuccess]); // file이나 zoom이 바뀌면 전체 재실행

  // 캔버스를 DOM에 마운트하고 텍스트 레이어를 추가하는 useEffect
  useEffect(() => {
    // 마운트 중 플래그로 중복 실행 방지
    let isMounting = false;
    
    // containerRef가 준비될 때까지 기다림
    const mountCanvases = async () => {
      // 이미 마운트 중이면 스킵
      if (isMounting) {
        return;
      }
      
      let attempts = 0;
      while (!containerRef.current && attempts < 50) {
        await new Promise(resolve => setTimeout(resolve, 50));
        attempts++;
      }
      
      if (containerRef.current && renderedPages.length > 0 && pdfRef.current && !isLoading) {
        // 중복 마운트 방지
        if (isMounting) {
          return;
        }
        isMounting = true;
        
        console.log("DOM 마운트 시작, 캔버스 개수:", renderedPages.length);
        
        // 기존 DOM 정리 (중복 방지)
        if (containerRef.current) {
          containerRef.current.innerHTML = '';
        }
        
        const pdf = pdfRef.current;
        
        // 기존 페이지가 있는지 확인하고 제거
        const existingPages = containerRef.current?.querySelectorAll(`.${styles.pdfPage}`);
        if (existingPages && existingPages.length > 0) {
          existingPages.forEach(page => page.remove());
        }
        
        // 모든 페이지를 순차적으로 추가 (비동기 처리)
        for (let index = 0; index < renderedPages.length; index++) {
          const canvas = renderedPages[index];
          
          // 이미 추가된 페이지인지 확인
          const existingPage = containerRef.current?.querySelector(`[data-page-index="${index}"]`);
          if (existingPage) {
            continue; // 이미 있으면 스킵
          }
          
          const pageDiv = document.createElement('div');
          pageDiv.className = styles.pdfPage;
          // 페이지 번호는 1부터 시작 (index + 1)
          pageDiv.setAttribute('data-page-index', String(index));
          
          // 캔버스 래퍼 생성
          const canvasWrapper = document.createElement('div');
          canvasWrapper.style.position = 'relative';
          canvasWrapper.style.display = 'inline-block';
          canvasWrapper.appendChild(canvas);
          
          // 텍스트 레이어 div 생성 (텍스트 선택을 위해, 하지만 시각적으로는 완전히 숨김)
          const textLayerDiv = document.createElement('div');
          textLayerDiv.className = 'textLayer';
          textLayerDiv.setAttribute('data-cursor-element-id', `text-layer-${index}`);
          textLayerDiv.style.cssText = `
            position: absolute;
            left: 0px;
            top: 0px;
            width: ${canvas.width}px;
            height: ${canvas.height}px;
            user-select: text;
            -webkit-user-select: text;
            pointer-events: auto;
            opacity: 0;
            cursor: text;
            overflow: hidden;
            font-size: 0;
            color: transparent;
            background: transparent;
            z-index: 1;
          `;
          
          // 텍스트 레이어에 텍스트 추가
          try {
            const page = await pdf.getPage(index + 1);
            const viewport = page.getViewport({ scale: zoom });
            const textContent = await page.getTextContent();
            
            // 텍스트 항목들을 그룹화하여 렌더링 (공백 문제 해결)
            let currentLine: any[] = [];
            let lastY = null;
            
            textContent.items.forEach((item: any, idx: number) => {
              if (!item.str) return;
              
              const y = item.transform[5];
              const isNewLine = lastY !== null && Math.abs(y - lastY) > 5;
              
              if (isNewLine && currentLine.length > 0) {
                // 현재 라인을 하나의 span으로 렌더링
                const span = document.createElement('span');
                span.textContent = currentLine.map(i => i.str).join('');
                span.style.cssText = `
                  position: absolute;
                  left: ${currentLine[0].transform[4]}px;
                  top: ${viewport.height - currentLine[0].transform[5]}px;
                  font-size: ${currentLine[0].height || 12}px;
                  font-family: ${currentLine[0].fontName || 'sans-serif'};
                  transform: scale(${currentLine[0].transform[0] || 1}, ${currentLine[0].transform[3] || 1});
                  transform-origin: top left;
                  white-space: pre;
                  cursor: text;
                  color: transparent;
                  opacity: 0;
                  user-select: text;
                  -webkit-user-select: text;
                  background: transparent;
                  pointer-events: auto;
                `;
                textLayerDiv.appendChild(span);
                currentLine = [];
              }
              
              currentLine.push(item);
              lastY = y;
            });
            
            // 마지막 라인 처리
            if (currentLine.length > 0) {
              const span = document.createElement('span');
              span.textContent = currentLine.map(i => i.str).join('');
              span.style.cssText = `
                position: absolute;
                left: ${currentLine[0].transform[4]}px;
                top: ${viewport.height - currentLine[0].transform[5]}px;
                font-size: ${currentLine[0].height || 12}px;
                font-family: ${currentLine[0].fontName || 'sans-serif'};
                transform: scale(${currentLine[0].transform[0] || 1}, ${currentLine[0].transform[3] || 1});
                transform-origin: top left;
                white-space: pre;
                cursor: text;
                color: transparent;
                opacity: 0;
                user-select: text;
                -webkit-user-select: text;
                background: transparent;
                pointer-events: auto;
              `;
              textLayerDiv.appendChild(span);
            }
          } catch (error) {
            console.error(`페이지 ${index + 1} 텍스트 레이어 생성 오류:`, error);
            // 오류 발생 시 텍스트 레이어를 빈 상태로 유지
          }
          
          canvasWrapper.appendChild(textLayerDiv);
          pageDiv.appendChild(canvasWrapper);
          containerRef.current?.appendChild(pageDiv);
          console.log(`페이지 ${index + 1} DOM에 추가됨, 캔버스 크기:`, canvas.width, 'x', canvas.height);
        }
        
        isMounting = false;
        console.log("DOM 마운트 완료, 총 페이지:", renderedPages.length);
      } else {
        console.log("DOM 마운트 조건 불만족:", {
          hasContainer: !!containerRef.current,
          pagesLength: renderedPages.length,
          hasPdf: !!pdfRef.current,
          isLoading,
          attempts
        });
      }
    };
    
    if (renderedPages.length > 0 && !isLoading) {
      mountCanvases();
    }
  }, [renderedPages, isLoading, zoom]); // renderedPages, isLoading, zoom이 변경될 때마다 실행

  if (isLoading || !file) {
    return (
      <div className={styles.emptyState}>
        <p>PDF 로딩 중...</p>
      </div>
    );
  }

  return <div ref={containerRef} className={styles.pdfPages} />;
}