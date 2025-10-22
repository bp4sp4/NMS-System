"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { 
  ArrowLeft, 
  Edit, 
  Trash2, 
  MessageSquare, 
  Paperclip, 
  User, 
  Clock, 
  AlertCircle, 
  CheckCircle, 
  XCircle,
  Download,
  Upload,
  Send
} from "lucide-react";
import styles from "./page.module.css";

interface Consultation {
  id: string;
  title: string;
  content: string;
  status: 'pending' | 'in_progress' | 'completed' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  category?: string;
  tags?: string[];
  is_public: boolean;
  created_at: string;
  updated_at: string;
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
  replies?: Array<{
    id: string;
    content: string;
    is_internal: boolean;
    created_at: string;
    author: {
      id: string;
      name: string;
      email: string;
    };
  }>;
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

export default function ConsultationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [resolvedParams, setResolvedParams] = useState<{ id: string } | null>(null);

  const [consultation, setConsultation] = useState<Consultation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // 답글 관련 상태
  const [replyContent, setReplyContent] = useState("");
  const [isInternalReply, setIsInternalReply] = useState(false);
  const [submittingReply, setSubmittingReply] = useState(false);
  
  // 파일 업로드 관련 상태
  const [uploadingFile, setUploadingFile] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  
  // 상태 변경 관련 상태
  const [isChangingStatus, setIsChangingStatus] = useState(false);
  const [showStatusDropdown, setShowStatusDropdown] = useState(false);
  

  useEffect(() => {
    params.then(setResolvedParams);
  }, [params]);

  useEffect(() => {
    if (!user && !isLoading) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (user && resolvedParams) {
      loadConsultation();
    }
  }, [user, resolvedParams]);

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
        console.log('상담게시판 데이터:', data.consultation);
        console.log('파일 정보:', data.consultation?.files);
        console.log('파일 개수:', data.consultation?.files?.length);
        setConsultation(data.consultation);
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


  const handleDelete = async () => {
    if (!consultation) return;
    
    if (!confirm('정말로 이 상담게시판을 삭제하시겠습니까?')) {
      return;
    }

    try {
      const response = await fetch(`/api/sales-consultations/${consultation.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json'
        }
      });

      if (response.ok) {
        router.push('/sales-consultations');
      } else {
        const errorData = await response.json();
        setError(errorData.error || '삭제에 실패했습니다.');
      }
    } catch (error) {
      logger.error('상담게시판 삭제 오류:', error);
      setError('삭제 중 오류가 발생했습니다.');
    }
  };

  const handleSubmitReply = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!replyContent.trim()) return;

    try {
      setSubmittingReply(true);

      const response = await fetch(`/api/sales-consultations/${consultation?.id}/replies`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          content: replyContent,
          is_internal: isInternalReply
        })
      });

      if (response.ok) {
        setReplyContent("");
        setIsInternalReply(false);
        loadConsultation(); // 상담게시판 다시 로드
      } else {
        const errorData = await response.json();
        setError(errorData.error || '답글 작성에 실패했습니다.');
      }
    } catch (error) {
      logger.error('답글 작성 오류:', error);
      setError('답글 작성 중 오류가 발생했습니다.');
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!selectedFile) return;

    try {
      setUploadingFile(true);

      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('file_category', 'other');

      const response = await fetch(`/api/sales-consultations/${consultation?.id}/files`, {
        method: 'POST',
        body: formData
      });

      if (response.ok) {
        setSelectedFile(null);
        loadConsultation(); // 상담게시판 다시 로드
      } else {
        const errorData = await response.json();
        setError(errorData.error || '파일 업로드에 실패했습니다.');
      }
    } catch (error) {
      logger.error('파일 업로드 오류:', error);
      setError('파일 업로드 중 오류가 발생했습니다.');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleStatusChange = async (newStatus: string) => {
    if (!consultation) return;

    try {
      setIsChangingStatus(true);
      setShowStatusDropdown(false);

      const response = await fetch(`/api/sales-consultations/${consultation.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          status: newStatus
        })
      });

      if (response.ok) {
        loadConsultation(); // 상담게시판 다시 로드
        
        // 완료 상태로 변경된 경우 연차 차감 알림
        if (newStatus === 'completed') {
          alert('상담이 완료 처리되었습니다. 연차가 1일 차감되었습니다.');
        }
      } else {
        const errorData = await response.json();
        setError(errorData.error || '상태 변경에 실패했습니다.');
      }
    } catch (error) {
      logger.error('상태 변경 오류:', error);
      setError('상태 변경 중 오류가 발생했습니다.');
    } finally {
      setIsChangingStatus(false);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'pending': return <Clock className={styles.statusIcon} />;
      case 'in_progress': return <AlertCircle className={styles.statusIcon} />;
      case 'completed': return <CheckCircle className={styles.statusIcon} />;
      case 'closed': return <XCircle className={styles.statusIcon} />;
      default: return <Clock className={styles.statusIcon} />;
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'pending': return '대기';
      case 'in_progress': return '진행중';
      case 'completed': return '완료';
      case 'closed': return '종료';
      default: return status;
    }
  };

  const getStatusClass = (status: string) => {
    switch (status) {
      case 'pending': return styles.pending;
      case 'in_progress': return styles.in_progress;
      case 'completed': return styles.completed;
      case 'closed': return styles.closed;
      default: return styles.pending;
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'urgent': return styles.priorityUrgent;
      case 'high': return styles.priorityHigh;
      case 'normal': return styles.priorityNormal;
      case 'low': return styles.priorityLow;
      default: return styles.priorityNormal;
    }
  };

  if (isLoading || (!user && !isLoading) || !resolvedParams) {
    return (
      <div className={styles.loading}>
        <div className={styles.loadingSpinner}></div>
        <p>로딩 중...</p>
      </div>
    );
  }

  if (loading) {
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
            <AlertCircle size={48} className={styles.errorIcon} />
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

  const canEdit = consultation?.author.id === user?.id || consultation?.assigned_user?.id === user?.id;

  return (
    <div className={styles.container}>
      <Header />
      
      <div className={styles.content}>
        <div className={styles.header}>
          <button
            className={styles.backBtn}
            onClick={() => router.push('/sales-consultations')}
          >
            <ArrowLeft size={16} />
            목록으로
          </button>
          
          {canEdit && (
            <div className={styles.actions}>
              <button
                className={styles.editBtn}
                onClick={() => router.push(`/sales-consultations/${consultation.id}/edit`)}
              >
                <Edit size={16} />
                수정
              </button>
              <button
                className={styles.deleteBtn}
                onClick={handleDelete}
              >
                <Trash2 size={16} />
                삭제
              </button>
            </div>
          )}
        </div>

        <div className={styles.consultation}>
          <div className={styles.consultationHeader}>
            <div className={styles.consultationTitle}>
              <h1>{consultation.title}</h1>
              <div className={styles.consultationMeta}>
                <span className={styles.author}>
                  <User size={16} />
                  {consultation.author.name} ({consultation.author.branch} {consultation.author.team})
                </span>
                <span className={styles.date}>
                  {new Date(consultation.created_at).toLocaleString('ko-KR')}
                </span>
              </div>
            </div>
            
            <div className={styles.consultationStatus}>
              <div className={`${styles.status} ${getStatusClass(consultation.status)}`}>
                {getStatusIcon(consultation.status)}
                {getStatusText(consultation.status)}
              </div>
              <div className={`${styles.priority} ${getPriorityColor(consultation.priority)}`}>
                {consultation.priority}
              </div>
            </div>
          </div>

          <div className={styles.consultationContent}>
            <p>{consultation.content}</p>
          </div>

          <div className={styles.consultationInfo}>
            {consultation.category && (
              <span className={styles.category}>{consultation.category}</span>
            )}
            {consultation.tags && consultation.tags.length > 0 && (
              <div className={styles.tags}>
                {consultation.tags.map((tag, index) => (
                  <span key={index} className={styles.tag}>{tag}</span>
                ))}
              </div>
            )}
            {consultation.assigned_user && (
              <span className={styles.assigned}>
                담당자: {consultation.assigned_user.name}
              </span>
            )}
          </div>
        </div>

        {/* 파일 섹션 */}
        <div className={styles.filesSection}>
          <h3 className={styles.sectionTitle}>
            <Paperclip size={20} />
            첨부파일 ({consultation.files?.length || 0})
          </h3>
          {consultation.files && consultation.files.length > 0 ? (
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
          ) : (
            <div className={styles.noFiles}>
              <p>첨부된 파일이 없습니다.</p>
            </div>
          )}
        </div>

        {/* 답글 섹션 */}
        <div className={styles.repliesSection}>
          <h3 className={styles.sectionTitle}>
            <MessageSquare size={20} />
            답글 ({consultation.replies?.length || 0})
          </h3>
          
          {consultation.replies && consultation.replies.length > 0 && (
            <div className={styles.repliesList}>
              {consultation.replies.map((reply) => (
                <div key={reply.id} className={styles.replyItem}>
                  <div className={styles.replyHeader}>
                    <span className={styles.replyAuthor}>{reply.author.name}</span>
                    <span className={styles.replyDate}>
                      {new Date(reply.created_at).toLocaleString('ko-KR')}
                    </span>
                    {reply.is_internal && (
                      <span className={styles.internalBadge}>내부</span>
                    )}
                  </div>
                  <div className={styles.replyContent}>
                    <p>{reply.content}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 답글 작성 폼 */}
          <form onSubmit={handleSubmitReply} className={styles.replyForm}>
            <div className={styles.replyFormHeader}>
              <h4>답글 작성</h4>
              <label className={styles.internalCheckbox}>
                <input
                  type="checkbox"
                  checked={isInternalReply}
                  onChange={(e) => setIsInternalReply(e.target.checked)}
                />
                내부 답글
              </label>
            </div>
            <textarea
              value={replyContent}
              onChange={(e) => setReplyContent(e.target.value)}
              placeholder="답글을 입력하세요..."
              className={styles.replyTextarea}
              rows={4}
              required
            />
            <button
              type="submit"
              disabled={submittingReply || !replyContent.trim()}
              className={styles.replySubmitBtn}
            >
              {submittingReply ? (
                <>
                  <div className={styles.loadingSpinner}></div>
                  작성 중...
                </>
              ) : (
                <>
                  <Send size={16} />
                  답글 작성
                </>
              )}
            </button>
          </form>
        </div>

        {/* 파일 업로드 섹션 */}
        <div className={styles.uploadSection}>
          <h3 className={styles.sectionTitle}>
            <Upload size={20} />
            파일 업로드
          </h3>
          
          <form onSubmit={handleFileUpload} className={styles.uploadForm}>
            <div className={styles.uploadFormRow}>
              <input
                type="file"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className={styles.fileInput}
                accept="image/*,audio/*,.pdf,.doc,.docx,.txt"
              />
            </div>
            <button
              type="submit"
              disabled={uploadingFile || !selectedFile}
              className={styles.uploadBtn}
            >
              {uploadingFile ? (
                <>
                  <div className={styles.loadingSpinner}></div>
                  업로드 중...
                </>
              ) : (
                <>
                  <Upload size={16} />
                  파일 업로드
                </>
              )}
            </button>
          </form>
        </div>
      </div>

      {/* 진행 상태 변경 버튼 - 왼쪽 아래 고정 */}
      {canEdit && (
        <div className={styles.statusChangeContainer}>
          <div className={styles.statusChangeWrapper}>
            <button
              className={styles.statusChangeBtn}
              onClick={() => setShowStatusDropdown(!showStatusDropdown)}
              disabled={isChangingStatus}
            >
              {isChangingStatus ? (
                <>
                  <div className={styles.loadingSpinner}></div>
                  변경 중...
                </>
              ) : (
                <>
                  {getStatusIcon(consultation.status)}
                  {getStatusText(consultation.status)}
                </>
              )}
            </button>
            
            {showStatusDropdown && (
              <div className={styles.statusDropdown}>
                <div className={styles.statusDropdownHeader}>
                  <span>진행 상태 변경</span>
                  <button
                    className={styles.closeBtn}
                    onClick={() => setShowStatusDropdown(false)}
                  >
                    ×
                  </button>
                </div>
                <div className={styles.statusOptions}>
                  <button
                    className={`${styles.statusOption} ${consultation.status === 'pending' ? styles.active : ''}`}
                    onClick={() => handleStatusChange('pending')}
                  >
                    <Clock size={16} />
                    대기중
                  </button>
                  <button
                    className={`${styles.statusOption} ${consultation.status === 'in_progress' ? styles.active : ''}`}
                    onClick={() => handleStatusChange('in_progress')}
                  >
                    <AlertCircle size={16} />
                    진행중
                  </button>
                  <button
                    className={`${styles.statusOption} ${consultation.status === 'completed' ? styles.active : ''}`}
                    onClick={() => handleStatusChange('completed')}
                  >
                    <CheckCircle size={16} />
                    해결됨
                  </button>
                  <button
                    className={`${styles.statusOption} ${consultation.status === 'closed' ? styles.active : ''}`}
                    onClick={() => handleStatusChange('closed')}
                  >
                    <XCircle size={16} />
                    종료됨
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
