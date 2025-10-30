"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { ArrowLeft, Save, User, Tag, AlertCircle, Upload, XCircle } from "lucide-react";
import styles from "./page.module.css";

interface User {
  id: string;
  name: string;
  email: string;
  branch: string;
  team: string;
}

export default function CreateConsultationPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  const [formData, setFormData] = useState({
    title: "",
    content: "",
    assigned_to: "",
    category: "",
    tags: "",
    is_public: true
  });

  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // 파일 업로드 관련 상태
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [fileCategories, setFileCategories] = useState<string[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);

  useEffect(() => {
    if (!user && !isLoading) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (user) {
      loadUsers();
    }
  }, [user]);

  const loadUsers = async () => {
    if (!user) return;
    
    try {
      // 사용자 정보를 쿠키에 저장
      document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;
      document.cookie = `userBranch=${encodeURIComponent(user.branch)}; path=/; max-age=3600`;
      
      const response = await fetch('/api/users', {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json'
        }
      });

      if (response.ok) {
        const data = await response.json();
        console.log('사용자 목록 로드 성공:', data);
        // 임시 정책: 담당자 지정은 양병웅만 가능하도록 제한
        const allUsers: User[] = (data.users || []) as User[];
        const allowed = allUsers.filter(u => u.name === '양병웅' || u.name === '양병웅 대표이사');
        setUsers(allowed);
        // 기본 선택값 설정
        if (allowed.length > 0) {
          setFormData(prev => ({ ...prev, assigned_to: allowed[0].id }));
        } else {
          // 허용 유저가 없으면 비워둠
          setFormData(prev => ({ ...prev, assigned_to: '' }));
        }
      } else {
        const errorData = await response.json();
        console.error('사용자 목록 로드 오류:', {
          status: response.status,
          statusText: response.statusText,
          error: errorData
        });
        console.error('상세 오류 정보:', errorData);
        setError(`사용자 목록을 불러오는데 실패했습니다: ${errorData.error || errorData.details || '알 수 없는 오류'}`);
      }
    } catch (error) {
      logger.error('사용자 목록 로드 오류:', error);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    
    if (type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData(prev => ({ ...prev, [name]: checked }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.title.trim() || !formData.content.trim()) {
      setError('제목과 내용은 필수입니다.');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      // 사용자 정보를 쿠키에 저장
      if (user) {
        document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;
        document.cookie = `userBranch=${encodeURIComponent(user.branch)}; path=/; max-age=3600`;
      }

      const submitData = {
        ...formData,
        tags: formData.tags ? formData.tags.split(',').map(tag => tag.trim()).filter(tag => tag) : []
      };

      // 상담게시판 작성
      const response = await fetch('/api/sales-consultations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(submitData)
      });

      if (response.ok) {
        const data = await response.json();
        const consultationId = data.consultation.id;

        // 파일이 있는 경우 업로드
        if (selectedFiles.length > 0) {
          setUploadingFiles(true);
          try {
            for (let i = 0; i < selectedFiles.length; i++) {
              const file = selectedFiles[i];
              const category = fileCategories[i] || 'other';
              
              const formData = new FormData();
              formData.append('file', file);
              formData.append('file_category', category);

              const fileResponse = await fetch(`/api/sales-consultations/${consultationId}/files`, {
                method: 'POST',
                body: formData
              });

              if (!fileResponse.ok) {
                const errorData = await fileResponse.json();
                console.error(`파일 ${file.name} 업로드 실패:`, errorData);
                throw new Error(`파일 ${file.name} 업로드 실패: ${errorData.error || '알 수 없는 오류'}`);
              }
            }
          } catch (fileError) {
            console.error('파일 업로드 오류:', fileError);
            setError(`파일 업로드 중 오류가 발생했습니다: ${fileError instanceof Error ? fileError.message : '알 수 없는 오류'}`);
            return; // 파일 업로드 실패 시 전체 프로세스 중단
          } finally {
            setUploadingFiles(false);
          }
        }

        router.push(`/sales-consultations/${consultationId}`);
      } else {
        const errorData = await response.json();
        setError(errorData.error || '상담게시판 작성에 실패했습니다.');
      }
    } catch (error) {
      logger.error('상담게시판 작성 오류:', error);
      setError('상담게시판 작성 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  if (isLoading || (!user && !isLoading)) {
    return (
      <div className={styles.loading}>
        <div className={styles.loadingSpinner}></div>
        <p>로딩 중...</p>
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
            onClick={() => router.back()}
          >
            <ArrowLeft size={16} />
            뒤로가기
          </button>
          <h1 className={styles.title}>새 상담 작성</h1>
        </div>

        {error && (
          <div className={styles.errorAlert}>
            <AlertCircle size={16} />
            <p>{error}</p>
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.formSection}>
            <h3 className={styles.sectionTitle}>기본 정보</h3>
            
            <div className={styles.formGroup}>
              <label className={styles.label}>
                제목 <span className={styles.required}>*</span>
              </label>
              <input
                type="text"
                name="title"
                value={formData.title}
                onChange={handleInputChange}
                className={styles.input}
                placeholder="상담 제목을 입력하세요"
                required
              />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label}>
                내용 <span className={styles.required}>*</span>
              </label>
              <textarea
                name="content"
                value={formData.content}
                onChange={handleInputChange}
                className={styles.textarea}
                placeholder="상담 내용을 자세히 입력하세요"
                rows={8}
                required
              />
            </div>
          </div>

          <div className={styles.formSection}>
            <h3 className={styles.sectionTitle}>상세 설정</h3>
            
            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label className={styles.label}>
                  담당자 지정
                </label>
              <select
                name="assigned_to"
                value={formData.assigned_to}
                onChange={handleInputChange}
                className={styles.select}
              >
                {users
                  .sort((a, b) => {
                    // 부서별로 정렬
                    if (a.branch !== b.branch) {
                      return a.branch.localeCompare(b.branch);
                    }
                    // 같은 부서 내에서는 팀별로 정렬
                    if (a.team !== b.team) {
                      return a.team.localeCompare(b.team);
                    }
                    // 같은 팀 내에서는 이름으로 정렬
                    return a.name.localeCompare(b.name);
                  })
                  .map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name} - {user.branch} {user.team && `(${user.team})`}
                    </option>
                  ))}
              </select>
              </div>

            </div>

            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label className={styles.label}>
                  카테고리
                </label>
                <select
                  name="category"
                  value={formData.category}
                  onChange={handleInputChange}
                  className={styles.select}
                >
                  <option value="">카테고리 선택</option>
                  <option value="영업">영업</option>
                  <option value="고객지원">고객지원</option>
                  <option value="기술">기술</option>
                  <option value="면담">면담</option>
                  <option value="기타">기타</option>
                </select>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>
                  태그 (쉼표로 구분)
                </label>
                <input
                  type="text"
                  name="tags"
                  value={formData.tags}
                  onChange={handleInputChange}
                  className={styles.input}
                  placeholder="예: 긴급, 고객문의, 기술지원"
                />
              </div>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  name="is_public"
                  checked={formData.is_public}
                  onChange={handleInputChange}
                  className={styles.checkbox}
                />
                공개 게시물 (다른 사용자들이 볼 수 있음)
              </label>
            </div>
          </div>

          {/* 파일 업로드 섹션 */}
          <div className={styles.formSection}>
            <h3 className={styles.sectionTitle}>첨부파일</h3>
            
            <div className={styles.fileUploadSection}>
              <input
                type="file"
                id="file-upload"
                multiple
                onChange={handleFileChange}
                className={styles.fileInput}
                accept="image/*,audio/*,.pdf,.doc,.docx,.txt,.mp3,.wav,.aac,.amr,.m4a"
              />
              <label htmlFor="file-upload" className={styles.fileUploadLabel}>
                <Upload size={20} />
                파일 선택 (다중 선택 가능)
              </label>
              <p className={styles.fileUploadHint}>
                이미지, 오디오(MP3, WAV, AAC, AMR, M4A), PDF, 문서 파일을 업로드할 수 있습니다. (최대 10MB)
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
              </div>
            )}
          </div>

          <div className={styles.formActions}>
            <button
              type="button"
              onClick={() => router.back()}
              className={styles.cancelBtn}
            >
              취소
            </button>
            <button
              type="submit"
              disabled={loading || uploadingFiles}
              className={styles.submitBtn}
            >
              {loading || uploadingFiles ? (
                <>
                  <div className={styles.loadingSpinner}></div>
                  {uploadingFiles ? '파일 업로드 중...' : '작성 중...'}
                </>
              ) : (
                <>
                  <Save size={16} />
                  상담 작성
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
