"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { 
  ArrowLeft, 
  Save, 
  X,
  Upload,
  Paperclip,
  Download,
  XCircle
} from "lucide-react";
import styles from "./page.module.css";

interface User {
  id: string;
  name: string;
  email: string;
  branch: string;
  team: string;
}

interface Consultation {
  id: string;
  title: string;
  content: string;
  status: 'pending' | 'in_progress' | 'completed' | 'closed';
  category?: string;
  author: {
    id: string;
    name: string;
    email: string;
    branch: string;
    team: string;
  };
  assigned_user?: {
    id: string;
    name: string;
    email: string;
    branch: string;
    team: string;
  };
  files?: Array<{
    id: string;
    file_name: string;
    file_path: string;
    file_type: string;
    file_category: string;
    file_size?: number;
    created_at: string;
  }>;
}

export default function EditConsultationPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [resolvedParams, setResolvedParams] = useState<{ id: string } | null>(null);

  const [consultation, setConsultation] = useState<Consultation | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 폼 데이터
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [category, setCategory] = useState("");
  
  // 파일 관련 상태
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [fileCategories, setFileCategories] = useState<string[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);

  useEffect(() => {
    params.then(setResolvedParams);
  }, [params]);

  useEffect(() => {
    if (!user && !isLoading) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (resolvedParams && user) {
      loadConsultation();
      loadUsers();
    }
  }, [resolvedParams, user]);

  const loadConsultation = async () => {
    if (!resolvedParams) return;
    
    try {
      setLoading(true);
      
      // 사용자 정보를 쿠키에 저장
      if (user) {
        document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;
        document.cookie = `userBranch=${encodeURIComponent(user.branch)}; path=/; max-age=3600`;
      }

      const response = await fetch(`/api/sales-consultations/${resolvedParams.id}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json'
        }
      });

      if (response.ok) {
        const data = await response.json();
        const consultationData = data.consultation;
        setConsultation(consultationData);
        
        // 폼 데이터 초기화
        setTitle(consultationData.title);
        setContent(consultationData.content);
        setAssignedTo(consultationData.assigned_user?.id || "");
        setCategory(consultationData.category || "");
      } else if (response.status === 401) {
        setError('인증이 필요합니다.');
        router.push('/auth/login');
      } else if (response.status === 403) {
        setError('이 상담게시판에 접근할 권한이 없습니다.');
      } else {
        const errorData = await response.json();
        setError(errorData.error || '상담게시판을 불러오는데 실패했습니다.');
      }
    } catch (error) {
      logger.error('상담게시판 로드 오류:', error);
      setError('상담게시판을 불러오는 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const loadUsers = async () => {
    try {
      const response = await fetch('/api/users', {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json'
        }
      });

      if (response.ok) {
        const data = await response.json();
        setUsers(data.users || []);
      } else {
        console.error('사용자 목록 로드 실패:', response.status);
      }
    } catch (error) {
      console.error('사용자 목록 로드 오류:', error);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!consultation || !title.trim() || !content.trim()) return;

    try {
      setSubmitting(true);

      const response = await fetch(`/api/sales-consultations/${consultation.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          title: title.trim(),
          content: content.trim(),
          assigned_to: assignedTo || null,
          category: category.trim() || null
        })
      });

      if (response.ok) {
        router.push(`/sales-consultations/${consultation.id}`);
      } else {
        const errorData = await response.json();
        setError(errorData.error || '수정에 실패했습니다.');
      }
    } catch (error) {
      logger.error('상담게시판 수정 오류:', error);
      setError('수정 중 오류가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setSelectedFiles(prev => [...prev, ...files]);
    setFileCategories(prev => [...prev, ...files.map(() => 'other')]);
  };

  const removeFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    setFileCategories(prev => prev.filter((_, i) => i !== index));
  };

  const updateFileCategory = (index: number, category: string) => {
    setFileCategories(prev => prev.map((cat, i) => i === index ? category : cat));
  };

  const uploadFiles = async () => {
    if (!consultation || selectedFiles.length === 0) return;

    try {
      setUploadingFiles(true);

      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        const category = fileCategories[i] || 'other';

        const formData = new FormData();
        formData.append('file', file);
        formData.append('file_category', category);

        const response = await fetch(`/api/sales-consultations/${consultation.id}/files`, {
          method: 'POST',
          body: formData
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || '파일 업로드에 실패했습니다.');
        }
      }

      // 파일 업로드 완료 후 상태 초기화
      setSelectedFiles([]);
      setFileCategories([]);
      
      // 상담게시판 데이터 새로고침
      await loadConsultation();
    } catch (error) {
      logger.error('파일 업로드 오류:', error);
      setError(error instanceof Error ? error.message : '파일 업로드 중 오류가 발생했습니다.');
    } finally {
      setUploadingFiles(false);
    }
  };

  const canEdit = consultation?.author.id === user?.id || consultation?.assigned_user?.id === user?.id;

  if (isLoading) {
    return (
      <div className={styles.loading}>
        <div className={styles.loadingSpinner}></div>
        <p>상담게시판을 불러오는 중...</p>
      </div>
    );
  }

  if (error || !consultation) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.content}>
          <div className={styles.errorState}>
            <h3>오류가 발생했습니다</h3>
            <p>{error || '상담게시판을 찾을 수 없습니다.'}</p>
            <button
              className={styles.backBtn}
              onClick={() => router.push('/sales-consultations')}
            >
              <ArrowLeft size={16} />
              목록으로 돌아가기
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!canEdit) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.content}>
          <div className={styles.errorState}>
            <h3>권한이 없습니다</h3>
            <p>이 상담게시판을 수정할 권한이 없습니다.</p>
            <button
              className={styles.backBtn}
              onClick={() => router.push(`/sales-consultations/${consultation.id}`)}
            >
              <ArrowLeft size={16} />
              상세보기로 돌아가기
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Header />
      
      <div className={styles.content}>
        <div className={styles.header}>
          <button
            className={styles.backBtn}
            onClick={() => router.push(`/sales-consultations/${consultation.id}`)}
          >
            <ArrowLeft size={16} />
            상세보기로
          </button>
          
          <h1>상담게시판 수정</h1>
        </div>

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.formSection}>
            <h3 className={styles.sectionTitle}>기본 정보</h3>
            
            <div className={styles.formGroup}>
              <label htmlFor="title" className={styles.label}>
                제목 *
              </label>
              <input
                id="title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={styles.input}
                placeholder="제목을 입력하세요"
                required
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="content" className={styles.label}>
                내용 *
              </label>
              <textarea
                id="content"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className={styles.textarea}
                placeholder="내용을 입력하세요"
                rows={8}
                required
              />
            </div>
          </div>

          <div className={styles.formSection}>
            <h3 className={styles.sectionTitle}>상세 설정</h3>
            
            <div className={styles.formRow}>

              <div className={styles.formGroup}>
                <label htmlFor="category" className={styles.label}>
                  카테고리
                </label>
                <input
                  id="category"
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className={styles.input}
                  placeholder="카테고리를 입력하세요"
                />
              </div>
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="assignedTo" className={styles.label}>
                담당자 지정
              </label>
              <select
                id="assignedTo"
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className={styles.select}
              >
                <option value="">담당자 선택</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name} ({user.branch} {user.team})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={styles.formSection}>
            <h3 className={styles.sectionTitle}>첨부파일</h3>
            
            <div className={styles.fileUploadSection}>
              <input
                type="file"
                id="file-upload"
                multiple
                onChange={handleFileChange}
                className={styles.fileInput}
                accept="image/*,audio/*,.pdf,.doc,.docx,.txt"
              />
              <label htmlFor="file-upload" className={styles.fileUploadLabel}>
                <Upload size={20} />
                파일 선택 (다중 선택 가능)
              </label>
              <p className={styles.fileUploadHint}>
                이미지, 오디오, PDF, 문서 파일을 업로드할 수 있습니다. (최대 10MB)
              </p>
            </div>

            {selectedFiles.length > 0 && (
              <div className={styles.selectedFiles}>
                <h4>선택된 파일 ({selectedFiles.length}개)</h4>
                {selectedFiles.map((file, index) => (
                  <div key={index} className={styles.fileItem}>
                    <div className={styles.fileInfo}>
                      <span className={styles.fileName}>{file.name}</span>
                      <span className={styles.fileSize}>
                        {(file.size / 1024).toFixed(1)} KB
                      </span>
                    </div>
                    <div className={styles.fileActions}>
                      <button
                        type="button"
                        onClick={() => removeFile(index)}
                        className={styles.removeFileBtn}
                      >
                        <XCircle size={16} />
                      </button>
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={uploadFiles}
                  disabled={uploadingFiles}
                  className={styles.uploadBtn}
                >
                  {uploadingFiles ? '업로드 중...' : '파일 업로드'}
                </button>
              </div>
            )}

            {/* 기존 파일 목록 */}
            {consultation?.files && consultation.files.length > 0 && (
              <div className={styles.existingFiles}>
                <h4>기존 첨부파일 ({consultation.files.length}개)</h4>
                <div className={styles.filesList}>
                  {consultation.files.map((file) => (
                    <div key={file.id} className={styles.fileItem}>
                      <div className={styles.fileInfo}>
                        <span className={styles.fileName}>{file.file_name}</span>
                        <span className={styles.fileSize}>
                          {file.file_size ? `${(file.file_size / 1024).toFixed(1)} KB` : '크기 정보 없음'}
                        </span>
                      </div>
                      <button 
                        className={styles.downloadBtn}
                        onClick={() => {
                          const downloadUrl = `/api/sales-consultations/${consultation.id}/files/${file.id}/download`;
                          window.open(downloadUrl, '_blank');
                        }}
                      >
                        <Download size={16} />
                        다운로드
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className={styles.formActions}>
            <button
              type="button"
              onClick={() => router.push(`/sales-consultations/${consultation.id}`)}
              className={styles.cancelBtn}
              disabled={submitting}
            >
              <X size={16} />
              취소
            </button>
            <button
              type="submit"
              disabled={submitting || !title.trim() || !content.trim()}
              className={styles.submitBtn}
            >
              {submitting ? (
                <>
                  <div className={styles.loadingSpinner}></div>
                  수정 중...
                </>
              ) : (
                <>
                  <Save size={16} />
                  수정 완료
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
