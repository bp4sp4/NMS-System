"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import "@toast-ui/editor/dist/toastui-editor.css";
import styles from "./ToastEditor.module.css";

// TOAST UI Editor를 동적으로 import (SSR 문제 방지)
const Editor = dynamic(
  () => import("@toast-ui/react-editor").then((mod) => mod.Editor),
  {
    ssr: false,
    loading: () => (
      <div className={styles.loadingContainer}>
        <div className={styles.loadingSpinner}></div>
        <p>에디터 로딩 중...</p>
      </div>
    ),
  }
);

interface ToastEditorProps {
  content?: string;
  onChange?: (content: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

const ToastEditor = ({
  content = "",
  onChange,
  placeholder = "내용을 입력하세요...",
  className = "",
  disabled = false,
}: ToastEditorProps) => {
  const [value, setValue] = useState(content);
  const [isClient, setIsClient] = useState(false);
  const editorRef = useRef<any>(null);

  // 클라이언트 사이드에서만 렌더링
  useEffect(() => {
    setIsClient(true);

    // 클라이언트에서만 i18n 로드
    if (typeof window !== "undefined") {
      import("@toast-ui/editor/dist/i18n/ko-kr");
    }
  }, []);

  // 에디터가 마운트된 후 content 설정
  useEffect(() => {
    if (editorRef.current) {
      const editorInstance = editorRef.current.getInstance();
      if (editorInstance) {
        if (content) {
          editorInstance.setHTML(content);
          setValue(content);
        } else {
          // content가 없으면 빈 내용으로 설정
          editorInstance.setHTML("");
          setValue("");
        }
      }
    }
  }, [isClient, content]);

  // 에디터 내용 변경 핸들러
  const handleChange = () => {
    if (editorRef.current) {
      const htmlContent = editorRef.current.getInstance().getHTML();
      setValue(htmlContent);
      if (onChange) {
        onChange(htmlContent);
      }
    }
  };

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
      <Editor
        ref={editorRef}
        initialValue={content || ""}
        previewStyle="vertical"
        height="530px"
        initialEditType="wysiwyg"
        useCommandShortcut={true}
        language="ko-KR"
        onChange={handleChange}
        hideModeSwitch={false}
        customHTMLRenderer={{
          paragraph: {
            iframe: true,
          },
          bulletList: {
            iframe: true,
          },
          orderedList: {
            iframe: true,
          },
          listItem: {
            iframe: true,
          },
        }}
        events={{
          load: function () {
            console.log("Editor loaded");
          },
          change: function () {
            console.log("Content changed");
          },
        }}
        hooks={{
          addImageBlobHook: function (blob, callback) {
            // 이미지 업로드 처리
            const formData = new FormData();
            formData.append("file", blob);

            fetch("/api/upload", {
              method: "POST",
              body: formData,
            })
              .then((response) => response.json())
              .then((data) => {
                if (data.success && data.data && data.data.url) {
                  console.log("이미지 업로드 성공, URL:", data.data.url);
                  callback(data.data.url, "이미지");
                } else {
                  console.error(
                    "이미지 업로드 실패:",
                    data.error || "URL을 찾을 수 없습니다"
                  );
                }
              })
              .catch((error) => {
                console.error("이미지 업로드 오류:", error);
              });
          },
        }}
        toolbarItems={[
          ["heading", "bold", "italic", "strike"],
          ["hr", "quote"],
          ["ul", "ol", "task", "indent", "outdent"],
          ["table", "image", "link"],
          ["code", "codeblock"],
        ]}
        usageStatistics={false}
        placeholder={placeholder}
        plugins={[]}
      />
    </div>
  );
};

export default ToastEditor;
