"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, Suspense } from "react";
import dynamic from "next/dynamic";
import Header from "@/components/Navigation";
import { createPost, canWritePost } from "@/lib/board";
import { ArrowLeft, Save, X } from "lucide-react";
import Image from "next/image";
import styles from "./page.module.css";

// ToastEditor를 dynamic import로 로드 (SSR 비활성화)
const ToastEditor = dynamic(() => import("@/components/ToastEditor"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        height: "400px",
        background: "#f5f5f5",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      에디터 로딩 중...
    </div>
  ),
});

function WritePostForm() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const defaultCategory = searchParams.get("category") || "";

  const [formData, setFormData] = useState({
    title: "",
    content: "",
    category: defaultCategory,
    is_pinned: false,
  });
  const [attachedFiles, setAttachedFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const [canWrite, setCanWrite] = useState(false);
  const [error, setError] = useState("");
  const [tempSaveCount, setTempSaveCount] = useState(0);

  const categories = ["공지사항", "업무 공지", "회사 알림", "일반"];
  const prefixes = ["전체", "공지사항", "업무 공지", "회사 알림", "일반"];

  // 파일 크기 포맷팅
  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  // 권한 확인
  useEffect(() => {
    const checkPermission = async () => {
      if (!user) return;

      try {
        const hasPermission = await canWritePost(user.id, formData.category);
        setCanWrite(hasPermission);
      } catch (error) {
        logger.error("권한 확인 오류:", error);
        setCanWrite(false);
      }
    };

    checkPermission();
  }, [user, formData.category]);

  // 카테고리 변경 시 권한 재확인
  const handleCategoryChange = async (category: string) => {
    // "전체"는 카테고리가 아니라 필터이므로, 실제 카테고리를 선택하도록 안내
    if (category === "전체") {
      alert("게시글을 작성하려면 구체적인 카테고리를 선택해주세요.");
      return;
    }

    setFormData((prev) => ({ ...prev, category }));

    if (user) {
      try {
        const hasPermission = await canWritePost(user.id, category);
        setCanWrite(hasPermission);
      } catch (error) {
        logger.error("권한 확인 오류:", error);
        setCanWrite(false);
      }
    }
  };

  // 포커스 변경 디버깅
  useEffect(() => {
    const handleFocusChange = (event: FocusEvent) => {
      logger.log("포커스 변경:", {
        from: event.relatedTarget,
        to: event.target,
        timestamp: new Date().toISOString(),
      });
    };

    document.addEventListener("focusin", handleFocusChange);
    return () => {
      document.removeEventListener("focusin", handleFocusChange);
    };
  }, []);

  // 폼 제출
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user) {
      setError("로그인이 필요합니다.");
      return;
    }

    if (!canWrite) {
      setError("해당 카테고리에 글을 쓸 권한이 없습니다.");
      return;
    }

    if (formData.category !== "회사 알림" && !formData.title.trim()) {
      setError("제목을 입력해주세요.");
      return;
    }

    if (!formData.content.trim()) {
      setError("내용을 입력해주세요.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      logger.log("게시글 작성 데이터:", formData);
      logger.log("제목:", formData.title);
      logger.log("내용:", formData.content);

      const result = await createPost(user.id, formData, attachedFiles);

      if (result.success) {
        alert("게시글이 성공적으로 작성되었습니다!");
        router.push("/board");
      } else {
        setError(result.error || "게시글 작성에 실패했습니다.");
      }
    } catch (error) {
      logger.error("게시글 작성 오류:", error);
      setError("게시글 작성 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };

  // 파일 첨부
  const handleFileAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const totalSize =
      attachedFiles.reduce((sum, file) => sum + file.size, 0) +
      files.reduce((sum, file) => sum + file.size, 0);

    // 파일 크기 제한 (10MB)
    if (totalSize > 10 * 1024 * 1024) {
      alert("첨부 파일의 총 크기는 10MB를 초과할 수 없습니다.");
      return;
    }

    // 파일 개수 제한 (5개)
    if (attachedFiles.length + files.length > 5) {
      alert("첨부 파일은 최대 5개까지 가능합니다.");
      return;
    }

    setAttachedFiles((prev) => [...prev, ...files]);
    e.target.value = ""; // 파일 입력 초기화
  };

  // 파일 제거
  const handleFileRemove = (index: number) => {
    setAttachedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  // 취소
  const handleCancel = () => {
    if (
      formData.title.trim() ||
      formData.content.trim() ||
      attachedFiles.length > 0
    ) {
      if (confirm("작성 중인 내용이 있습니다. 정말 취소하시겠습니까?")) {
        router.push("/board");
      }
    } else {
      router.push("/board");
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">인증 상태 확인 중...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    router.push("/auth/login");
    return null;
  }

  return (
    <div className="min-h-screen">
      <Header />

      <div className={styles.container}>
        {/* 헤더 */}
        <div className={styles.header}>
          <h1 className={styles.title}>게시판 글쓰기</h1>
          <div className={styles.headerButtons}>
            <button
              type="button"
              onClick={handleCancel}
              className={styles.tempSaveButton}
            >
              취소
            </button>
            <button
              type="submit"
              form="writeForm"
              className={styles.submitButton}
            >
              등록
            </button>
          </div>
        </div>

        {/* 메인 폼 영역 */}
        <form id="writeForm" onSubmit={handleSubmit} className={styles.form}>
          {/* 말머리 선택 */}
          <div className={styles.formGroup}>
            <select
              value={formData.category}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className={styles.prefixSelect}
              disabled={loading}
            >
              <option value="">말머리 선택</option>
              {prefixes
                .filter((prefix) => prefix !== "전체")
                .map((prefix) => (
                  <option key={prefix} value={prefix}>
                    {prefix}
                  </option>
                ))}
            </select>
          </div>

          {/* 제목 입력 (회사 알림 제외) */}
          {formData.category !== "회사 알림" && (
            <div className={styles.formGroup}>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => {
                  logger.log("제목 입력 onChange:", e.target.value);
                  setFormData((prev) => ({ ...prev, title: e.target.value }));
                }}
                onKeyDown={(e) => {
                  logger.log("제목 입력 onKeyDown:", e.key);
                  if (e.key === "Enter") {
                    e.preventDefault();
                  }
                }}
                onFocus={(e) => {
                  logger.log("제목 입력 onFocus");
                }}
                onBlur={(e) => {
                  logger.log(
                    "제목 입력 onBlur, 다음 포커스:",
                    document.activeElement
                  );

                  // 에디터로 포커스가 이동한 경우 제목 필드로 다시 포커스
                  const activeElement = document.activeElement;
                  const editorElement = document.querySelector(
                    ".toastui-editor .ProseMirror"
                  );

                  if (editorElement && activeElement === editorElement) {
                    logger.log("에디터로 포커스 이동 감지, 제목 필드로 복원");
                    setTimeout(() => {
                      e.currentTarget.focus();
                    }, 10);
                  }
                }}
                className={styles.titleInput}
                placeholder="제목을 입력해 주세요."
                disabled={loading}
                required
                autoFocus
              />
            </div>
          )}

          {/* 내용 입력 */}
          <div className={styles.formGroup}>
            <ToastEditor
              content={formData.content}
              onChange={(content) => {
                logger.log("ToastEditor onChange:", content);
                setFormData((prev) => ({ ...prev, content }));
              }}
              placeholder="내용을 입력하세요..."
              className={styles.editorContainer}
            />
          </div>

          {/* 핀 설정 (공지사항, 업무 공지) */}
          {(formData.category === "공지사항" ||
            formData.category === "업무 공지") && (
            <div className={styles.formGroup}>
              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  checked={formData.is_pinned}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      is_pinned: e.target.checked,
                    }))
                  }
                  className={styles.checkbox}
                  disabled={loading}
                />
                <span className={styles.checkboxText}>
                  <Image
                    src="/images/megaphone.png"
                    alt="중요"
                    width={16}
                    height={16}
                    style={{ marginRight: "4px" }}
                  />
                  중요 공지사항으로 상단 고정
                </span>
              </label>
            </div>
          )}

          {/* 파일 첨부 */}
          <div className={styles.formGroup}>
            <div className={styles.fileSection}>
              <div className={styles.fileUploadRow}>
                <input
                  type="file"
                  id="fileInput"
                  multiple
                  onChange={handleFileAttach}
                  className={styles.fileInput}
                  disabled={loading}
                />
                <label htmlFor="fileInput" className={styles.fileButton}>
                  파일 첨부
                </label>
                <span className={styles.fileInfo}>
                  최대 5개, 총 10MB까지 첨부 가능
                </span>
              </div>

              {/* 첨부된 파일 목록 */}
              {attachedFiles.length > 0 && (
                <div className={styles.attachedFiles}>
                  <div className={styles.attachedFilesTitle}>
                    첨부된 파일 ({attachedFiles.length}개)
                  </div>
                  <div className={styles.fileList}>
                    {attachedFiles.map((file, index) => (
                      <div key={index} className={styles.fileItem}>
                        <div className={styles.fileInfo}>
                          <div className={styles.fileIcon}>
                            {file.type.startsWith("image/") ? "🖼️" : "📄"}
                          </div>
                          <div className={styles.fileDetails}>
                            <div className={styles.fileName}>{file.name}</div>
                            <div className={styles.fileSize}>
                              {formatFileSize(file.size)}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleFileRemove(index)}
                          className={styles.removeButton}
                          disabled={loading}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </form>

        {/* 오류 메시지 */}
        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-red-600">{error}</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function WritePostPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <WritePostForm />
    </Suspense>
  );
}
