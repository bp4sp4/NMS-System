"use client";

import { useEffect, useRef, useState } from "react";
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
}

export default function ToastEditor({
  content = "",
  onChange,
  placeholder = "내용을 입력하세요...",
  className = "",
}: ToastEditorProps) {
  const [isClient, setIsClient] = useState(false);
  const editorRef = useRef<ToastUIEditor | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // 클라이언트 사이드에서만 렌더링
  useEffect(() => {
    setIsClient(true);
  }, []);

  // 에디터 초기화
  useEffect(() => {
    if (!isClient || !containerRef.current) return;

    const initEditor = async () => {
      try {
        // 동적으로 TOAST UI Editor import
        const { Editor } = (await import("@toast-ui/editor")) as {
          Editor: new (options: ToastUIEditorOptions) => ToastUIEditor;
        };

        // 기존 에디터가 있다면 제거
        if (editorRef.current) {
          editorRef.current.destroy();
        }

        // 새 에디터 인스턴스 생성
        const editor = new Editor({
          el: containerRef.current!,
          initialValue: content || "",
          previewStyle: "vertical",
          height: "400px",
          initialEditType: "wysiwyg",
          useCommandShortcut: true,
          language: "ko-KR",
          hideModeSwitch: false,
          toolbarItems: [
            ["heading", "bold", "italic", "strike"],
            ["hr", "quote"],
            ["ul", "ol", "task", "indent", "outdent"],
            ["table", "image", "link"],
            ["code", "codeblock"],
          ],
          usageStatistics: false,
          placeholder: placeholder,
          events: {
            change: () => {
              if (onChange && editorRef.current) {
                const content = editorRef.current.getMarkdown();
                onChange(content);
              }
            },
          },
        });

        editorRef.current = editor;
      } catch (error) {
        console.error("TOAST UI Editor 초기화 오류:", error);
      }
    };

    initEditor();

    // 컴포넌트 언마운트 시 에디터 정리
    return () => {
      if (editorRef.current) {
        editorRef.current.destroy();
        editorRef.current = null;
      }
    };
  }, [isClient, content, onChange, placeholder]);

  // content가 변경될 때 에디터 내용 업데이트
  useEffect(() => {
    if (editorRef.current && content !== undefined) {
      const currentContent = editorRef.current.getMarkdown();
      if (currentContent !== content) {
        editorRef.current.setMarkdown(content);
      }
    }
  }, [content]);

  if (!isClient) {
    return (
      <div className={`${styles.editorContainer} ${className}`}>
        <div className={styles.loadingContainer}>
          <div className={styles.loadingSpinner}></div>
          <p>에디터 로딩 중...</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`${styles.editorContainer} ${className}`}>
      <div ref={containerRef} />
    </div>
  );
}
