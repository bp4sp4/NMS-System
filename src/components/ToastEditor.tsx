"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { logger } from "@/lib/logger";
import dynamic from "next/dynamic";
import "@toast-ui/editor/dist/toastui-editor.css";
import styles from "./ToastEditor.module.css";

// TOAST UI Editor 타입 정의
interface ToastUIEditor {
  getMarkdown(): string;
  setMarkdown(content: string): void;
  destroy(): void;
}

interface ToastUIEditorOptions {
  el: HTMLElement;
  initialValue?: string;
  previewStyle?: string;
  height?: string;
  initialEditType?: string;
  useCommandShortcut?: boolean;
  language?: string;
  hideModeSwitch?: boolean;
  toolbarItems?: string[][];
  usageStatistics?: boolean;
  placeholder?: string;
  events?: {
    change?: () => void;
  };
}

interface ToastEditorProps {
  content?: string;
  onChange?: (content: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

export default function ToastEditor({
  content = "",
  onChange,
  placeholder = "내용을 입력하세요...",
  className = "",
  disabled = false,
}: ToastEditorProps) {
  const editorRef = useRef<ToastUIEditor | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isInitializedRef = useRef<boolean>(false);

  // debounce된 change 핸들러
  const debouncedChangeHandler = useCallback(() => {
    logger.log("ToastEditor change 이벤트 발생");
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
    }

    debounceTimeoutRef.current = setTimeout(() => {
      if (onChange && editorRef.current) {
        try {
          const content = editorRef.current.getMarkdown();
          logger.log("ToastEditor 내용 변경:", content);
          onChange(content);
        } catch (error) {
          logger.error("ToastEditor change 이벤트 오류:", error);
        }
      }
    }, 300); // 300ms debounce
  }, []); // onChange 의존성 제거

  // 에디터 초기화 (한 번만)
  useEffect(() => {
    if (!containerRef.current || isInitializedRef.current) return;

    // 에디터 초기화를 지연시켜 포커스 문제 방지
    const initEditor = async () => {
      try {
        // 동적으로 TOAST UI Editor import
        const { Editor } = (await import("@toast-ui/editor")) as {
          Editor: new (options: ToastUIEditorOptions) => ToastUIEditor;
        };

        // 기존 에디터가 있다면 안전하게 제거
        if (editorRef.current) {
          try {
            // DOM에서 에디터 요소 제거 전에 destroy 호출
            const editorElement =
              containerRef.current?.querySelector(".toastui-editor");
            if (editorElement && editorElement.parentNode) {
              editorRef.current.destroy();
            }
          } catch (error) {
            logger.warn("에디터 제거 중 오류 (무시됨):", error);
          } finally {
            editorRef.current = null;
          }
        }

        // 새 에디터 인스턴스 생성
        const editor = new Editor({
          el: containerRef.current!,
          initialValue: content || "",
          previewStyle: "vertical",
          height: "500px",
          initialEditType: "wysiwyg",
          useCommandShortcut: true, // 키보드 단축키 활성화 (Ctrl+1, Ctrl+2 등으로 헤딩 사용 가능)
          language: "ko-KR",
          hideModeSwitch: false,
          toolbarItems: [
            ["bold", "italic", "strike"],
            ["hr", "quote"],
            ["ul", "ol", "task", "indent", "outdent"],
            ["table", "image", "link"],
            ["code", "codeblock"],
          ],
          usageStatistics: false,
          placeholder: placeholder,
          events: {
            change: debouncedChangeHandler,
          }
        });

        editorRef.current = editor;
        isInitializedRef.current = true;
        logger.log("ToastEditor 초기화 완료");

        // 테이블에서 엔터 두 번으로 빠져나가기
        let lastEnterTime = 0;
        const doubleEnterDelay = 500; // 500ms 이내에 두 번 입력

        setTimeout(() => {
          const editorElement = containerRef.current?.querySelector(
            ".toastui-editor .ProseMirror"
          ) as HTMLElement;

          if (editorElement) {
            editorElement.addEventListener("keydown", (e: KeyboardEvent) => {
              if (e.key === "Enter") {
                const currentTime = Date.now();

                // 테이블 안에 있는지 확인
                const selection = window.getSelection();
                if (selection && selection.anchorNode) {
                  const tableCell = (
                    selection.anchorNode as HTMLElement
                  ).closest?.("td, th");

                  if (tableCell) {
                    // 테이블 안에서 Enter 키 감지
                    if (currentTime - lastEnterTime < doubleEnterDelay) {
                      // 두 번째 Enter: 테이블 밖으로 나가기
                      e.preventDefault();

                      // 테이블 요소 찾기
                      const table = tableCell.closest("table");
                      if (table) {
                        // 새로운 paragraph 생성
                        const newParagraph = document.createElement("p");
                        newParagraph.innerHTML = "<br>";

                        // 테이블 다음에 삽입
                        if (table.nextSibling) {
                          table.parentNode?.insertBefore(
                            newParagraph,
                            table.nextSibling
                          );
                        } else {
                          table.parentNode?.appendChild(newParagraph);
                        }

                        // 새 paragraph로 포커스 이동
                        const range = document.createRange();
                        range.setStart(newParagraph, 0);
                        range.collapse(true);
                        selection.removeAllRanges();
                        selection.addRange(range);

                        // 에디터 내용 업데이트 트리거
                        debouncedChangeHandler();
                      }

                      lastEnterTime = 0; // 리셋
                    } else {
                      // 첫 번째 Enter: 시간 기록
                      lastEnterTime = currentTime;
                    }
                  } else {
                    // 테이블 밖이면 리셋
                    lastEnterTime = 0;
                  }
                }
              } else {
                // Enter가 아닌 다른 키면 리셋
                lastEnterTime = 0;
              }
            });
          }
        }, 100);

        // 에디터 초기화 후 즉시 포커스 제거
        setTimeout(() => {
          if (containerRef.current && containerRef.current.parentNode) {
            const editorElement = containerRef.current.querySelector(
              ".toastui-editor .ProseMirror"
            ) as HTMLElement;
            if (editorElement && editorElement.parentNode) {
              logger.log("에디터 포커스 강제 제거");
              editorElement.blur();
              // 포커스를 받지 않도록 설정
              editorElement.setAttribute("tabindex", "-1");
            }
          }
        }, 10);
      } catch (error) {
        logger.error("TOAST UI Editor 초기화 오류:", error);
      }
    };

    // 에디터 즉시 초기화
    initEditor();

    // 컴포넌트 언마운트 시 에디터 정리
    return () => {
      if (debounceTimeoutRef.current) {
        clearTimeout(debounceTimeoutRef.current);
      }
      if (editorRef.current) {
        try {
          // DOM 요소가 존재하는지 확인 후 destroy 호출
          const editorElement =
            containerRef.current?.querySelector(".toastui-editor");
          if (editorElement && editorElement.parentNode) {
            editorRef.current.destroy();
          }
        } catch (error) {
          logger.warn("에디터 정리 중 오류 (무시됨):", error);
        } finally {
          editorRef.current = null;
        }
      }
      isInitializedRef.current = false;
    };
  }, [placeholder]); // onChange 제거하여 재초기화 방지

  // content가 변경될 때 에디터 내용 업데이트 (초기 로드 시에만)
  useEffect(() => {
    if (editorRef.current && content !== undefined && content !== "") {
      const currentContent = editorRef.current.getMarkdown();
      if (currentContent !== content && currentContent.trim() === "") {
        // 에디터가 비어있을 때만 내용 설정
        editorRef.current.setMarkdown(content);
      }
    }
  }, [content]);

  // disabled 상태 처리 (커서 위치 보존)
  useEffect(() => {
    if (containerRef.current && containerRef.current.parentNode) {
      const editorElement = containerRef.current.querySelector(
        ".toastui-editor .ProseMirror"
      ) as HTMLElement;
      if (editorElement && editorElement.parentNode) {
        if (disabled) {
          // disabled 시에만 포인터 이벤트 차단
          editorElement.style.pointerEvents = "none";
          editorElement.setAttribute("tabindex", "-1");
        } else {
          // 활성화 시 정상 작동
          editorElement.style.pointerEvents = "auto";
          editorElement.removeAttribute("tabindex");
        }
      }
    }
  }, [disabled]);

  return (
    <div className={`${styles.editorContainer} ${className}`}>
      <div ref={containerRef} />
    </div>
  );
}
