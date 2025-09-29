"use client";

import { useAuth } from "@/components/AuthContext";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, Suspense } from "react";
import Header from "@/components/Navigation";
import { createPost, canWritePost } from "@/lib/board";
import { ArrowLeft, Save, X } from "lucide-react";
import ToastEditor from "@/components/ToastEditor";

import styles from "./page.module.css";

function WritePostForm() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const defaultCategory = searchParams.get("category") || "일반";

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
  const prefixes = ["전체", "공지사항", "업무공지", "회사알림", "일반"];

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
        console.error("권한 확인 오류:", error);
        setCanWrite(false);
      }
    };

    checkPermission();
  }, [user, formData.category]);

  // 카테고리 변경 시 권한 재확인
  const handleCategoryChange = async (category: string) => {
    setFormData((prev) => ({ ...prev, category }));

    if (user) {
      try {
        const hasPermission = await canWritePost(user.id, category);
        setCanWrite(hasPermission);
      } catch (error) {
        console.error("권한 확인 오류:", error);
        setCanWrite(false);
      }
    }
  };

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

    if (!formData.title.trim()) {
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

      const result = await createPost(user.id, formData, attachedFiles);

      if (result.success) {
        alert("게시글이 성공적으로 작성되었습니다!");
        router.push("/board");
      } else {
        setError(result.error || "게시글 작성에 실패했습니다.");
      }
    } catch (error) {
      console.error("게시글 작성 오류:", error);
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
          <button onClick={handleCancel} className={styles.backButton}>
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h1 className={styles.title}>게시판 글쓰기</h1>
          <div className={styles.headerButtons}>
            <button type="button" className={styles.tempSaveButton}>
              임시등록 {tempSaveCount}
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
              {prefixes.map((prefix) => (
                <option key={prefix} value={prefix}>
                  {prefix}
                </option>
              ))}
            </select>
          </div>

          {/* 제목 입력 */}
          <div className={styles.formGroup}>
            <input
              type="text"
              value={formData.title}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, title: e.target.value }))
              }
              className={styles.titleInput}
              placeholder="제목을 입력해 주세요."
              disabled={loading}
              required
            />
          </div>

          {/* 내용 입력 */}
          <div className={styles.formGroup}>
            <ToastEditor
              content={formData.content}
              onChange={(content) =>
                setFormData((prev) => ({ ...prev, content }))
              }
              placeholder="내용을 입력하세요..."
              disabled={loading}
              className={styles.editorContainer}
            />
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
