"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { MessageSquare, Plus, Search, Filter, User as UserIcon, Clock, AlertCircle, CheckCircle, XCircle, Paperclip, Eye, Calendar, Edit, Trash2, Upload, X, FileText, RotateCcw } from "lucide-react";
import { User } from "@/types/user";
import Pagination from "@/components/Pagination";
import styles from "./page.module.css";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import { useMaintenanceCheck } from "@/utils/maintenanceCheck";

interface Consultation {
  id: string;
  title: string;
  content: string;
  status: 'pending' | 'in_progress' | 'completed' | 'closed';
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
    user_profiles?: {
      avatar?: string | null;
    };
  };
  assigned_user?: {
    id: string;
    name: string;
    email: string;
    branch: string;
    team: string;
    user_profiles?: {
      avatar?: string | null;
    };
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
      user_profiles?: {
        avatar?: string | null;
      };
    };
  }>;
  files?: Array<{
    id: string;
    file_name: string;
    file_path: string;
    file_type: string;
    file_category: string;
    created_at: string;
  }>;
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export default function SalesConsultationsPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const { MaintenanceGuard } = useMaintenanceCheck();

  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0
  });

  // 필터 상태
  const [filters, setFilters] = useState({
    status: '',
    category: '',
    search: ''
  });
  const [showStatusDropdown, setShowStatusDropdown] = useState(false);
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);
  const [showDetailStatusDropdown, setShowDetailStatusDropdown] = useState(false);
  const statusOptions = [
    { value: '', label: '전체 상태' },
    { value: 'pending', label: '대기' },
    { value: 'in_progress', label: '진행중' },
    { value: 'completed', label: '완료' },
    { value: 'closed', label: '종료' },
  ];
  const categoryOptions = [
    { value: '', label: '전체 카테고리' },
    { value: '영업', label: '영업' },
    { value: '고객지원', label: '고객지원' },
    { value: '기술', label: '기술' },
    { value: '면담', label: '면담' },
    { value: '기타', label: '기타' },
  ];
  
  // 모달 상태
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedConsultation, setSelectedConsultation] = useState<Consultation | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [users, setUsers] = useState<User[]>([]);
  
  // 폼 데이터
  const [formData, setFormData] = useState({
    title: '',
    content: '',
    assigned_to: '',
    category: '',
    tags: '',
    is_public: true
  });
  
  // 파일 관련 상태
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [fileCategories, setFileCategories] = useState<string[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  
  // 담당자 검색 관련 상태
  const [assigneeSearch, setAssigneeSearch] = useState('');
  const [showAssigneeDropdown, setShowAssigneeDropdown] = useState(false);
  const [filteredUsers, setFilteredUsers] = useState<User[]>([]);
  
  // 답변 관련 상태
  const [replyContent, setReplyContent] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);
  const [editReplyContent, setEditReplyContent] = useState('');
  const [deletingReplyId, setDeletingReplyId] = useState<string | null>(null);
  
  // 상태 변경 관련 상태
  const [isChangingStatus, setIsChangingStatus] = useState(false);
  
  // 수정 팝업 관련 상태
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editFormData, setEditFormData] = useState({
    title: '',
    content: '',
    assigned_to: '',
    category: '',
    tags: '',
    is_public: true
  });
  const [editSelectedFiles, setEditSelectedFiles] = useState<File[]>([]);
  const [editExistingFiles, setEditExistingFiles] = useState<any[]>([]);
  const [editSubmitting, setEditSubmitting] = useState(false);

  useEffect(() => {
    if (!user && !isLoading) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  // 사용자 목록 로드
  const loadUsers = async () => {
    try {
      if (user) {
        document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;
        document.cookie = `userBranch=${encodeURIComponent(user.branch)}; path=/; max-age=3600`;
      }
      
      const response = await fetch('/api/users');
      
      if (!response.ok) {
        let errorData;
        try {
          errorData = await response.json();
        } catch (parseError) {
          console.error('JSON 파싱 오류:', parseError);
          errorData = { error: '응답을 파싱할 수 없습니다.' };
        }
        throw new Error(`사용자 목록을 불러오는데 실패했습니다: ${errorData.error || response.statusText}`);
      }
      
      const data = await response.json();
      const allUsers: User[] = (data.users || []) as User[];
      // 임시 정책: 담당자는 양병웅만 노출
      const allowed = allUsers.filter(u => u.name === '양병웅' || u.name === '양병웅 대표이사');
      setUsers(allowed);
      // 기본 선택값/검색어 설정
      if (allowed.length > 0) {
        setFormData(prev => ({ ...prev, assigned_to: allowed[0].id }));
        setAssigneeSearch(allowed[0].name);
        setFilteredUsers(allowed);
      } else {
        setFormData(prev => ({ ...prev, assigned_to: '' }));
        setAssigneeSearch('');
        setFilteredUsers([]);
      }
    } catch (error) {
      console.error('사용자 목록 로드 오류:', error);
      const errorMessage = error instanceof Error ? error.message : '사용자 목록을 불러오는 중 오류가 발생했습니다.';
      setError(errorMessage);
    }
  };

  useEffect(() => {
    if (user) {
      loadConsultations();
      loadUsers();
    }
  }, [user, filters, pagination.page, pagination.limit]);

  // 담당자 검색 필터링 (임시: 양병웅만 노출)
  useEffect(() => {
    // users는 이미 허용된 사용자만 들어있도록 loadUsers에서 제한함
    setFilteredUsers(users);
  }, [assigneeSearch, users]);

  // ESC 키로 모달 닫기
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isDetailModalOpen) {
          closeDetailModal();
        } else if (isModalOpen) {
          closeModal();
        }
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isDetailModalOpen, isModalOpen]);

  // 담당자 드롭다운 외부 클릭 시 닫기
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.assigneeSearchContainer')) {
        setShowAssigneeDropdown(false);
      }
    };

    if (showAssigneeDropdown) {
      // mousedown 대신 click 이벤트 사용하고 약간의 지연 추가
      setTimeout(() => {
        document.addEventListener('click', handleClickOutside);
      }, 100);
      return () => document.removeEventListener('click', handleClickOutside);
    }
  }, [showAssigneeDropdown]);

  // 모달이 열릴 때 body 스크롤 막기
  useEffect(() => {
    if (isModalOpen || isDetailModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }

    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isModalOpen, isDetailModalOpen]);

  const loadConsultations = async () => {
    try {
      setLoading(true);
      
      // 사용자 정보를 쿠키에 저장
      if (user) {
        document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;
        document.cookie = `userBranch=${encodeURIComponent(user.branch)}; path=/; max-age=3600`;
      
      }
      
      // 쿼리 파라미터 구성
      const params = new URLSearchParams();
      if (filters.status) params.append('status', filters.status);
      if (filters.category) params.append('category', filters.category);
      if (filters.search) params.append('search', filters.search);
      params.append('page', pagination.page.toString());
      params.append('limit', pagination.limit.toString());

      const response = await fetch(`/api/sales-consultations?${params.toString()}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json'
        }
      });
      
      if (response.ok) {
        const data = await response.json();
        setConsultations(data.consultations || []);
        setPagination(data.pagination || pagination);
      } else {
        const errorData = await response.json();
        setError(errorData.error || '상담게시판을 불러오는 중 오류가 발생했습니다.');
      }
    } catch (error) {
      logger.error('상담게시판 로드 오류:', error);
      setError('상담게시판을 불러오는 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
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


  // 모달 열기
  const openModal = () => {
    setIsModalOpen(true);
  };

  // 모달 닫기
  const closeModal = () => {
    try {
      setIsModalOpen(false);
      setFormData({
        title: '',
        content: '',
        assigned_to: '',
        category: '',
        tags: '',
        is_public: true
      });
      setSelectedFiles([]);
      setFileCategories([]);
      setAssigneeSearch('');
      setShowAssigneeDropdown(false);
    } catch (error) {
      console.error('모달 닫기 오류:', error);
    }
  };

  // 담당자 선택 핸들러
  const handleAssigneeSelect = (selectedUser: User) => {
    console.log('담당자 선택됨:', selectedUser);
    setFormData({...formData, assigned_to: selectedUser.id});
    setAssigneeSearch(selectedUser.name);
    setShowAssigneeDropdown(false);
  };

  // 담당자 검색 핸들러
  const handleAssigneeSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    // 임시: 검색 입력을 무시하고 양병웅만 노출
    setShowAssigneeDropdown(true);
  };

  // 상세 모달 열기
  const openDetailModal = (consultation: Consultation) => {
    try {
      setSelectedConsultation(consultation);
      setIsDetailModalOpen(true);
    } catch (error) {
      console.error('상세 모달 열기 오류:', error);
    }
  };

  // 상세 모달 닫기
  const closeDetailModal = () => {
    try {
      setIsDetailModalOpen(false);
      setSelectedConsultation(null);
      setReplyContent('');
      setShowDetailStatusDropdown(false);
    } catch (error) {
      console.error('상세 모달 닫기 오류:', error);
    }
  };

  // 파일 선택 핸들러
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setSelectedFiles(prev => [...prev, ...files]);
    setFileCategories(prev => [...prev, ...files.map(() => '')]);
  };

  // 파일 제거
  const removeFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    setFileCategories(prev => prev.filter((_, i) => i !== index));
  };

  // 파일 카테고리 업데이트
  const updateFileCategory = (index: number, category: string) => {
    setFileCategories(prev => prev.map((cat, i) => i === index ? category : cat));
  };

  // 파일 업로드
  const uploadFiles = async (consultationId: string) => {
    if (selectedFiles.length === 0) return;

    setUploadingFiles(true);
    try {
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        const category = fileCategories[i] || '기타';
        
        const formData = new FormData();
        formData.append('file', file);
        formData.append('category', category);

        const response = await fetch(`/api/sales-consultations/${consultationId}/files`, {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(`파일 ${file.name} 업로드 실패: ${errorData.error || '알 수 없는 오류'}`);
        }
      }
    } catch (error) {
      console.error('파일 업로드 오류:', error);
      throw error;
    } finally {
      setUploadingFiles(false);
    }
  };

  // 폼 제출
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setSubmitting(true);
    try {
      const requestData = {
        title: formData.title,
        content: formData.content,
        assigned_to: formData.assigned_to || null,
        category: formData.category,
        tags: formData.tags
          ? formData.tags.split(',').map(tag => tag.trim()).filter(Boolean)
          : [],
        is_public: formData.is_public,
        author_id: user.id,
        author_branch: user.branch,
        author_team: user.team
      };
      
      console.log('상담 작성 요청 데이터:', requestData);
      
      // 상담 생성
      const response = await fetch('/api/sales-consultations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestData),
      });

      console.log('API 응답 상태:', response.status, response.statusText);
      
      if (!response.ok) {
        const errorData = await response.json();
        console.error('상담 등록 API 오류:', errorData);
        console.error('응답 상태:', response.status);
        throw new Error(errorData.error || `상담 등록에 실패했습니다. (${response.status})`);
      }

      const result = await response.json();
      console.log('상담 등록 성공:', result);
      
      // 파일 업로드
      if (selectedFiles.length > 0) {
        await uploadFiles(result.consultation.id);
      }

      // 성공 후 처리
      closeModal();
      loadConsultations(); // 목록 새로고침
      
    } catch (error) {
      console.error('상담 등록 오류:', error);
      setError(error instanceof Error ? error.message : '상담 등록 중 오류가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  // 답변 제출
  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConsultation || !user || !replyContent.trim()) return;

    setSubmittingReply(true);
    try {
      const response = await fetch(`/api/sales-consultations/${selectedConsultation.id}/replies`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          content: replyContent,
          author_id: user.id,
          is_internal: false
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '답변 등록에 실패했습니다.');
      }

      const newReply = await response.json();
      console.log('새 답변 생성됨:', newReply);

      // 성공 후 처리 - 즉시 UI 업데이트
      setReplyContent('');
      
      // 선택된 상담의 답변 목록에 새 답변 추가
      if (selectedConsultation) {
        const updatedConsultation = {
          ...selectedConsultation,
          replies: [
            ...(selectedConsultation.replies || []),
            {
              id: newReply.reply?.id || Date.now().toString(),
              content: replyContent,
              is_internal: false,
              created_at: new Date().toISOString(),
              author: {
                id: user.id,
                name: user.name,
                email: user.email,
                branch: user.branch,
                team: user.team
              }
            }
          ]
        };
        setSelectedConsultation(updatedConsultation);
      }
      
      // 목록도 새로고침 (백그라운드에서)
      loadConsultations();
      
    } catch (error) {
      console.error('답변 등록 오류:', error);
      setError(error instanceof Error ? error.message : '답변 등록 중 오류가 발생했습니다.');
    } finally {
      setSubmittingReply(false);
    }
  };

  // 답변 수정 시작
  const startEditReply = (replyId: string, content: string) => {
    setEditingReplyId(replyId);
    setEditReplyContent(content);
  };

  // 답변 수정 취소
  const cancelEditReply = () => {
    setEditingReplyId(null);
    setEditReplyContent('');
  };

  // 답변 수정 제출
  const handleEditReplySubmit = async (replyId: string) => {
    if (!editReplyContent.trim()) return;

    try {
      const response = await fetch(`/api/sales-consultations/${selectedConsultation?.id}/replies/${replyId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          content: editReplyContent.trim()
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '답변 수정에 실패했습니다.');
      }

      // 성공 후 처리 - 즉시 UI 업데이트
      if (selectedConsultation) {
        const updatedConsultation = {
          ...selectedConsultation,
          replies: selectedConsultation.replies?.map(reply => 
            reply.id === replyId 
              ? { ...reply, content: editReplyContent.trim() }
              : reply
          ) || []
        };
        setSelectedConsultation(updatedConsultation);
      }

      setEditingReplyId(null);
      setEditReplyContent('');
    } catch (error) {
      console.error('답변 수정 오류:', error);
      setError('답변 수정 중 오류가 발생했습니다.');
    }
  };

  // 답변 삭제
  const handleDeleteReply = async (replyId: string) => {
    if (!confirm('정말로 이 답변을 삭제하시겠습니까?')) return;

    setDeletingReplyId(replyId);
    try {
      const response = await fetch(`/api/sales-consultations/${selectedConsultation?.id}/replies/${replyId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '답변 삭제에 실패했습니다.');
      }

      // 성공 후 처리 - 즉시 UI 업데이트
      if (selectedConsultation) {
        const updatedConsultation = {
          ...selectedConsultation,
          replies: selectedConsultation.replies?.filter(reply => reply.id !== replyId) || []
        };
        setSelectedConsultation(updatedConsultation);
      }
    } catch (error) {
      console.error('답변 삭제 오류:', error);
      setError('답변 삭제 중 오류가 발생했습니다.');
    } finally {
      setDeletingReplyId(null);
    }
  };

  // 상태 변경
  const handleStatusChange = async (newStatus: string) => {
    if (!selectedConsultation) return;

    try {
      setIsChangingStatus(true);
      setShowDetailStatusDropdown(false);

      const response = await fetch(`/api/sales-consultations/${selectedConsultation.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          status: newStatus
        })
      });

      if (response.ok) {
        loadConsultations(); // 목록 새로고침
        // 선택된 상담 정보도 업데이트
        const updatedConsultation = { ...selectedConsultation, status: newStatus as any };
        setSelectedConsultation(updatedConsultation);
      } else {
        const errorData = await response.json();
        setError(errorData.error || '상태 변경에 실패했습니다.');
      }
    } catch (error) {
      console.error('상태 변경 오류:', error);
      setError('상태 변경 중 오류가 발생했습니다.');
    } finally {
      setIsChangingStatus(false);
    }
  };

  // 상담 삭제
  const handleDeleteConsultation = async (consultationId: string) => {
    try {
      const response = await fetch(`/api/sales-consultations/${consultationId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json'
        }
      });

      if (response.ok) {
        // 성공 후 처리
        closeDetailModal();
        loadConsultations(); // 목록 새로고침
      } else {
        const errorData = await response.json();
        setError(errorData.error || '상담 삭제에 실패했습니다.');
      }
    } catch (error) {
      console.error('상담 삭제 오류:', error);
      setError('상담 삭제 중 오류가 발생했습니다.');
    }
  };

  // 수정 팝업 열기
  const openEditModal = async (consultation: any) => {
    try {
      setIsEditModalOpen(true);
      
      // 기존 데이터로 폼 초기화
      setEditFormData({
        title: consultation.title,
        content: consultation.content,
        assigned_to: consultation.assigned_user?.id || '',
        category: consultation.category || '',
        tags: Array.isArray(consultation.tags) ? consultation.tags.join(', ') : (consultation.tags || ''),
        is_public: consultation.is_public !== undefined ? consultation.is_public : true
      });
      
      // 기존 파일 목록 설정
      setEditExistingFiles(consultation.files || []);
      setEditSelectedFiles([]);
    } catch (error) {
      console.error('수정 모달 열기 오류:', error);
      setError('수정 모달을 열 수 없습니다.');
    }
  };

  // 수정 팝업 닫기
  const closeEditModal = () => {
    setIsEditModalOpen(false);
    setEditFormData({
      title: '',
      content: '',
      assigned_to: '',
      category: '',
      tags: '',
      is_public: true
    });
    setEditSelectedFiles([]);
    setEditExistingFiles([]);
  };

  // 기존 파일 삭제
  const removeExistingFile = (fileId: string) => {
    setEditExistingFiles(prev => prev.filter(file => file.id !== fileId));
  };

  // 새 파일 선택
  const handleEditFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setEditSelectedFiles(prev => [...prev, ...files]);
  };

  // 새 파일 삭제
  const removeNewFile = (index: number) => {
    setEditSelectedFiles(prev => prev.filter((_, i) => i !== index));
  };

  // 수정 제출
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConsultation || !user) return;

    try {
      setEditSubmitting(true);

      // 파일 업로드 (새 파일이 있는 경우)
      let uploadedFiles: any[] = [];
      if (editSelectedFiles.length > 0) {
        const formData = new FormData();
        editSelectedFiles.forEach((file, index) => {
          formData.append('files', file);
          formData.append('file_category', 'other');
        });
        formData.append('uploaded_by', user.id); // 사용자 ID 추가

        console.log('파일 업로드 시작:', editSelectedFiles.length, '개 파일');

        const uploadResponse = await fetch('/api/sales-consultations/upload', {
          method: 'POST',
          body: formData,
        });

        if (uploadResponse.ok) {
          const uploadResult = await uploadResponse.json();
          uploadedFiles = uploadResult.files || [];
          console.log('파일 업로드 성공:', uploadedFiles);
        } else {
          const errorData = await uploadResponse.json();
          console.error('파일 업로드 실패:', errorData);
          setError('파일 업로드에 실패했습니다: ' + errorData.error);
          return;
        }
      }

      // 수정 데이터 준비 - 기존 파일과 새 파일을 합쳐서 전송
      const finalFiles = [...editExistingFiles, ...uploadedFiles];
      console.log('최종 파일 목록:', finalFiles);

      const updateData = {
        title: editFormData.title.trim(),
        content: editFormData.content.trim(),
        assigned_to: editFormData.assigned_to || null,
        category: editFormData.category.trim() || null,
        tags: typeof editFormData.tags === 'string' ? editFormData.tags.trim() : editFormData.tags,
        is_public: editFormData.is_public,
        files: finalFiles
      };

      // API 호출
      const response = await fetch(`/api/sales-consultations/${selectedConsultation.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updateData),
      });

      if (response.ok) {
        closeEditModal();
        closeDetailModal();
        loadConsultations();
      } else {
        const errorData = await response.json();
        setError(errorData.error || '상담 수정에 실패했습니다.');
      }
    } catch (error) {
      console.error('상담 수정 오류:', error);
      setError('상담 수정 중 오류가 발생했습니다.');
    } finally {
      setEditSubmitting(false);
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
    <MaintenanceGuard>
    <ThemeWrapper>
      <div className={styles.container}>
        <Header />
        
        <div className={styles.content}>
        <div className={styles.header}>
          <h1 className={styles.title}>상담게시판</h1>
          <p className={styles.subtitle}>
            업무 관련 상담을 요청하세요!(현재는 대표님만 가능합니다.)
          </p>
        </div>

        {error && (
          <div className={styles.errorAlert}>
            <p>{error}</p>
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        <div className={styles.actionsSection}>
          <div className={styles.filters}>
            <div className={styles.filterGroup}>
              <div className={styles.dropdownWrapper}>
                <button
                  type="button"
                  className={`${styles.filterButton} ${showStatusDropdown ? styles.filterButtonOpen : ""}`}
                  onClick={() => {
                    setShowStatusDropdown(!showStatusDropdown);
                    setShowCategoryDropdown(false);
                  }}
                >
                  {statusOptions.find((o) => o.value === filters.status)?.label || "전체 상태"}
                  <span className={styles.chevron}>⌄</span>
                </button>
                {showStatusDropdown && (
                  <div className={styles.filterDropdown}>
                    {statusOptions.map((opt) => (
                      <label
                        key={opt.value || "all-status"}
                        className={`${styles.dropdownOption} ${filters.status === opt.value ? styles.dropdownOptionActive : ""}`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={filters.status === opt.value}
                          onChange={() => {
                            setFilters({ ...filters, status: opt.value });
                            setPagination({ ...pagination, page: 1 });
                            setShowStatusDropdown(false);
                          }}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className={styles.dropdownWrapper}>
                <button
                  type="button"
                  className={`${styles.filterButton} ${showCategoryDropdown ? styles.filterButtonOpen : ""}`}
                  onClick={() => {
                    setShowCategoryDropdown(!showCategoryDropdown);
                    setShowStatusDropdown(false);
                  }}
                >
                  {categoryOptions.find((o) => o.value === filters.category)?.label || "전체 카테고리"}
                  <span className={styles.chevron}>⌄</span>
                </button>
                {showCategoryDropdown && (
                  <div className={styles.filterDropdown}>
                    {categoryOptions.map((opt) => (
                      <label
                        key={opt.value || "all-category"}
                        className={`${styles.dropdownOption} ${filters.category === opt.value ? styles.dropdownOptionActive : ""}`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={filters.category === opt.value}
                          onChange={() => {
                            setFilters({ ...filters, category: opt.value });
                            setPagination({ ...pagination, page: 1 });
                            setShowCategoryDropdown(false);
                          }}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
            
            <div className={styles.searchGroup}>
              <div className={styles.searchWrapper}>
                <Search size={18} className={styles.searchIcon} />
                <input
                  type="text"
                  placeholder="제목 또는 내용 검색..."
                  value={filters.search}
                  onChange={(e) => {
                    setFilters({ ...filters, search: e.target.value });
                    setPagination({ ...pagination, page: 1 });
                  }}
                  className={styles.searchInput}
                />
              </div>
              <button
                className={styles.searchReset}
                onClick={() => {
                  setFilters({ status: '', category: '', search: '' });
                  setPagination({ ...pagination, page: 1 });
                }}
                title="필터 초기화"
              >
                <RotateCcw size={16} />
              </button>
            </div>
          </div>

          <button
            className={styles.createBtn}
            onClick={openModal}
          >
            <Plus size={16} />
            새 상담 작성
          </button>
        </div>

        {loading ? (
          <div className={styles.loading}>
            <div className={styles.loadingSpinner}></div>
            <p>로딩 중...</p>
          </div>
        ) : consultations.length === 0 ? (
          <div className={styles.emptyState}>
            <MessageSquare size={48} className={styles.emptyIcon} />
            <h3>상담게시판이 비어있습니다</h3>
            <p>첫 번째 상담을 작성해보세요.</p>
            <button
              className={styles.createFirstBtn}
              onClick={() => router.push('/sales-consultations/create')}
            >
              <Plus size={16} />
              상담 작성하기
            </button>
          </div>
        ) : (
          <div className={styles.consultationsList}>
            {consultations.map((consultation) => (
              <div 
                key={consultation.id} 
                className={styles.consultationCard}
                onClick={() => openDetailModal(consultation)}
              >
                <div className={styles.cardHeader}>
                  <div className={styles.cardTitle}>
                    <div className={styles.titleRow}>
                      <h3 className={styles.title}>{consultation.title}</h3>
                      <span className={styles.consultationId}>CS-{consultation.id.slice(-3).padStart(3, '0')}</span>
                    </div>
                    <div className={styles.cardMeta}>
                      <span className={styles.author}>
                        <UserIcon size={14} />
                        {consultation.author.name} ({consultation.author.branch} {consultation.author.team})
                      </span>
                      <span className={styles.date}>
                        <Clock size={14} />
                        {new Date(consultation.created_at).toLocaleString('ko-KR')}
                      </span>
                      <span className={styles.replyCount}>
                        <MessageSquare size={14} />
                        답변 {consultation.replies?.length || 0}개
                      </span>
                    </div>
                  </div>
                  
                  <div className={styles.cardBadges}>
                    <div className={`${styles.statusBadge} ${getStatusClass(consultation.status)}`}>
                      {getStatusIcon(consultation.status)}
                      {getStatusText(consultation.status)}
                    </div>
                  </div>
                </div>

                <div className={styles.cardContent}>
                  <div className={styles.cardInfo}>
                    {consultation.category && (
                      <span className={styles.categoryTag}>{consultation.category}</span>
                    )}
                    {consultation.assigned_user ? (
                      <span className={styles.assignee}>
                        담당자: {consultation.assigned_user.name} ({consultation.assigned_user.branch} {consultation.assigned_user.team})
                      </span>
                    ) : (
                      <span className={styles.noAssignee}>담당자 미지정</span>
                    )}
                  </div>
                  
                  <p className={styles.description}>{consultation.content}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {pagination.totalPages > 1 && (
          <Pagination
            currentPage={pagination.page}
            totalPages={pagination.totalPages}
            totalCount={pagination.total}
            pageSize={pagination.limit}
            onPageChange={(page) => {
              setPagination({...pagination, page});
            }}
            onPageSizeChange={(pageSize) => {
              setPagination({...pagination, limit: pageSize, page: 1});
            }}
            pageSizeOptions={[10, 20, 50]}
            showPageSizeSelector={true}
          />
        )}
      </div>

      {/* 상담 작성 모달 */}
      {isModalOpen && (
        <div className={styles.modalOverlay} onClick={(e) => {
          if (e.target === e.currentTarget) {
            closeModal();
          }
        }}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>새 상담 등록</h2>
              <p className={styles.modalSubtitle}>업무 상담 또는 지원이 필요한 내용을 등록해주세요.</p>
              <button className={styles.modalClose} onClick={closeModal}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className={styles.modalForm}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>
                  제목 <span className={styles.required}>*</span>
                </label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({...formData, title: e.target.value})}
                  placeholder="상담 제목을 입력하세요"
                  className={styles.formInput}
                  required
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>
                  내용 <span className={styles.required}>*</span>
                </label>
                <textarea
                  value={formData.content}
                  onChange={(e) => setFormData({...formData, content: e.target.value})}
                  placeholder="상담 내용을 자세히 입력하세요"
                  rows={8}
                  className={styles.formTextarea}
                  required
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>
                  담당자 지정
                </label>
                <div className={styles.assigneeSearchContainer}>
                  <input
                    type="text"
                    value={assigneeSearch}
                    onChange={handleAssigneeSearch}
                    onFocus={() => setShowAssigneeDropdown(true)}
                    placeholder="담당자 이름, 이메일, 부서로 검색..."
                    className={styles.assigneeSearchInput}
                  />
                  {showAssigneeDropdown && (
                    <div className={styles.assigneeDropdown}>
                      {filteredUsers.length > 0 ? (
                        filteredUsers.map((user) => (
                          <div
                            key={user.id}
                            className={styles.assigneeOption}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleAssigneeSelect(user);
                            }}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleAssigneeSelect(user);
                            }}
                          >
                            <div className={styles.assigneeName}>{user.name}</div>
                            <div className={styles.assigneeInfo}>
                              {user.email} • {user.branch} {user.team && `(${user.team})`}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className={styles.noResults}>검색 결과가 없습니다</div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className={styles.formRow}>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>
                    카테고리
                  </label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({...formData, category: e.target.value})}
                    className={styles.formSelect}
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
                  <label className={styles.formLabel}>
                    태그 (쉼표로 구분)
                  </label>
                  <input
                    type="text"
                    value={formData.tags}
                    onChange={(e) => setFormData({...formData, tags: e.target.value})}
                    placeholder="예: 긴급, 고객문의, 기술지원"
                    className={styles.formInput}
                  />
                </div>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={formData.is_public}
                    onChange={(e) => setFormData({ ...formData, is_public: e.target.checked })}
                    className={styles.checkbox}
                  />
                  공개 게시물 (다른 사용자들이 볼 수 있음)
                </label>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>첨부파일</label>
                <div className={styles.fileUploadSection}>
                  <input
                    type="file"
                    id="fileInput"
                    multiple
                    onChange={handleFileChange}
                    className={styles.fileInput}
                    accept="image/*,audio/*,.pdf,.doc,.docx,.txt,.mp3,.wav,.aac,.amr,.m4a"
                  />
                  <label htmlFor="fileInput" className={styles.fileUploadLabel}>
                    <Upload size={20} />
                    파일 선택 (다중 선택 가능)
                  </label>
                  <p className={styles.fileUploadHint}>
                    이미지, 오디오(MP3, WAV, AAC, AMR, M4A), PDF, 문서 파일을 업로드할 수 있습니다. (최대 10MB)
                  </p>
                  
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
              </div>

              <div className={styles.modalFooter}>
                <button
                  type="button"
                  onClick={closeModal}
                  className={styles.cancelBtn}
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploadingFiles}
                  className={styles.submitBtn}
                >
                  {submitting ? '등록 중...' : '등록'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 상담 상세 모달 */}
      {isDetailModalOpen && selectedConsultation && (
        <div className={styles.modalOverlay} onClick={(e) => {
          if (e.target === e.currentTarget) {
            closeDetailModal();
          }
        }}>
          <div className={styles.detailModal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.detailModalHeader}>
              <div className={styles.detailTitleSection}>
                <h2 className={styles.detailTitle}>{selectedConsultation.title}</h2>
                <div className={styles.detailBadges}>
                  <div className={`${styles.statusBadge} ${getStatusClass(selectedConsultation.status)}`}>
                    {getStatusIcon(selectedConsultation.status)}
                    {getStatusText(selectedConsultation.status)}
                  </div>
                </div>
              </div>
              <button className={styles.modalClose} onClick={closeDetailModal}>
                <X size={20} />
              </button>
            </div>

            <div className={styles.detailContent}>
              <div className={styles.detailInfo}>
                <div className={styles.detailMeta}>
                  <div className={styles.detailDate}>
                    <Calendar size={16} />
                    {new Date(selectedConsultation.created_at).toLocaleString('ko-KR')}
                  </div>
                  {selectedConsultation.category && (
                    <div className={styles.categoryTag}>{selectedConsultation.category}</div>
                  )}
                </div>

                <div className={styles.detailUsers}>
                  <div className={styles.detailAuthor}>
                    <div className={styles.userAvatar}>
                      {selectedConsultation.author.user_profiles?.avatar ? (
                        <img 
                          src={selectedConsultation.author.user_profiles.avatar} 
                          alt={selectedConsultation.author.name}
                          className={styles.avatarImage}
                        />
                      ) : (
                        <UserIcon size={20} />
                      )}
                    </div>
                    <div className={styles.userInfo}>
                      <div className={styles.userName}>{selectedConsultation.author.name}</div>
                      <div className={styles.userEmail}>{selectedConsultation.author.email}</div>
                    </div>
                  </div>

                  {selectedConsultation.assigned_user && (
                    <div className={styles.detailAssignee}>
                      <div className={styles.userAvatar}>
                        {selectedConsultation.assigned_user.user_profiles?.avatar ? (
                          <img 
                            src={selectedConsultation.assigned_user.user_profiles.avatar} 
                            alt={selectedConsultation.assigned_user.name}
                            className={styles.avatarImage}
                          />
                        ) : (
                          <UserIcon size={20} />
                        )}
                      </div>
                      <div className={styles.userInfo}>
                        <div className={styles.userName}>{selectedConsultation.assigned_user.name}</div>
                        <div className={styles.userRole}>담당자</div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className={styles.detailMessage}>
                <div className={styles.messageContent}>
                  {selectedConsultation.content}
                </div>
              </div>

              {selectedConsultation.files && selectedConsultation.files.length > 0 && (
                <div className={styles.detailFiles}>
                  <h4 className={styles.filesTitle}>첨부파일</h4>
                  <div className={styles.filesList}>
                    {selectedConsultation.files.map((file) => (
                      <div key={file.id} className={styles.fileItem}>
                        <Paperclip size={16} />
                        <span className={styles.fileName}>{file.file_name}</span>
                        <button
                          className={styles.downloadBtn}
                          onClick={() => window.open(`/api/sales-consultations/${selectedConsultation.id}/files/${file.id}/download`)}
                        >
                          다운로드
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className={styles.detailReplies}>
                <h4 className={styles.repliesTitle}>
                  답변 ({selectedConsultation.replies?.length || 0})
                </h4>
                
                {selectedConsultation.replies && selectedConsultation.replies.length > 0 ? (
                  <div className={styles.repliesList}>
                    {selectedConsultation.replies.map((reply) => (
                      <div key={reply.id} className={styles.replyItem}>
                        <div className={styles.replyAvatar}>
                          {reply.author.user_profiles?.avatar ? (
                            <img 
                              src={reply.author.user_profiles.avatar} 
                              alt={reply.author.name}
                              className={styles.avatarImage}
                            />
                          ) : (
                            <UserIcon size={20} />
                          )}
                        </div>
                        <div className={styles.replyContent}>
                          <div className={styles.replyHeader}>
                            <div className={styles.replyInfo}>
                              <span className={styles.replyAuthor}>{reply.author.name}</span>
                              <span className={styles.replyDate}>
                                {new Date(reply.created_at).toLocaleString('ko-KR')}
                              </span>
                            </div>
                            {/* 내가 작성한 답변만 수정/삭제 버튼 표시 */}
                            {reply.author.id === user?.id && editingReplyId !== reply.id && (
                              <div className={styles.replyActions}>
                                <div className={styles.replyButtons}>
                                  <button
                                    type="button"
                                    onClick={() => startEditReply(reply.id, reply.content)}
                                    className={styles.editReplyBtn}
                                    title="답변 수정"
                                  >
                                    <Edit size={14} />
                                    수정
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteReply(reply.id)}
                                    className={styles.deleteReplyBtn}
                                    disabled={deletingReplyId === reply.id}
                                    title="답변 삭제"
                                  >
                                    {deletingReplyId === reply.id ? (
                                      <>
                                        <div className={styles.loadingSpinner}></div>
                                        삭제 중...
                                      </>
                                    ) : (
                                      <>
                                        <Trash2 size={14} />
                                        삭제
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                          
                          {editingReplyId === reply.id ? (
                            <div className={styles.editReplyForm}>
                              <div className={styles.editReplyHeader}>
                                <span className={styles.editReplyTitle}>답변 수정</span>
                              </div>
                              <textarea
                                value={editReplyContent}
                                onChange={(e) => setEditReplyContent(e.target.value)}
                                className={styles.editReplyTextarea}
                                rows={3}
                                placeholder="수정할 내용을 입력하세요..."
                              />
                              <div className={styles.editReplyButtons}>
                                <button
                                  type="button"
                                  onClick={() => handleEditReplySubmit(reply.id)}
                                  className={styles.saveReplyBtn}
                                >
                                  <CheckCircle size={16} />
                                  저장
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelEditReply}
                                  className={styles.cancelReplyBtn}
                                >
                                  <X size={16} />
                                  취소
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className={styles.replyText}>{reply.content}</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className={styles.noReplies}>아직 답변이 없습니다.</div>
                )}

                <form onSubmit={handleReplySubmit} className={styles.replyForm}>
                  <div className={styles.replyInputGroup}>
                    <label className={styles.replyLabel}>답변 작성</label>
                    <textarea
                      value={replyContent}
                      onChange={(e) => setReplyContent(e.target.value)}
                      placeholder="답변을 입력하세요..."
                      rows={4}
                      className={styles.replyTextarea}
                      required
                    />
                  </div>
                  <div className={styles.replyActions}>
                    <button
                      type="submit"
                      disabled={submittingReply || !replyContent.trim()}
                      className={styles.replySubmitBtn}
                    >
                      {submittingReply ? '전송 중...' : '답변 전송'}
                    </button>
                  </div>
                </form>
              </div>

              {/* 상담 관리 섹션 - 작성자만 */}
              {selectedConsultation.author.id === user?.id && (
                <div className={styles.consultationManagement}>
                  <div className={styles.managementHeader}>
                    <h4 className={styles.managementTitle}>상담 관리</h4>
                    <p className={styles.managementDescription}>
                      작성한 상담을 수정하거나 삭제할 수 있습니다.
                    </p>
                  </div>
                  
                  <div className={styles.managementActions}>
                    <button
                      className={styles.editBtn}
                      onClick={() => openEditModal(selectedConsultation)}
                    >
                      <Edit size={16} />
                      수정하기
                    </button>
                    
                    <button
                      className={styles.deleteBtn}
                      onClick={() => {
                        if (confirm('정말로 이 상담을 삭제하시겠습니까?')) {
                          handleDeleteConsultation(selectedConsultation.id);
                        }
                      }}
                    >
                      <Trash2 size={16} />
                      삭제하기
                    </button>
                  </div>
                </div>
              )}

              {/* 진행 상태 변경 섹션 - 상세 팝업 내부 */}
              {(selectedConsultation.author.id === user?.id || (selectedConsultation.assigned_user && selectedConsultation.assigned_user.id === user?.id)) && (
                <div className={styles.statusChangeSection}>
                  <div className={styles.statusChangeHeader}>
                    <h4 className={styles.statusChangeTitle}>진행 상태 관리</h4>
                    <p className={styles.statusChangeDescription}>
                      현재 상태를 변경하여 상담 진행 상황을 업데이트하세요.
                    </p>
                  </div>
                  
                  <div className={styles.statusChangeWrapper}>
                    <button
                      className={styles.statusChangeBtn}
                      onClick={() => setShowDetailStatusDropdown(!showDetailStatusDropdown)}
                      disabled={isChangingStatus}
                    >
                      {isChangingStatus ? (
                        <>
                          <div className={styles.loadingSpinner}></div>
                          변경 중...
                        </>
                      ) : (
                        <>
                          {getStatusIcon(selectedConsultation.status)}
                          {getStatusText(selectedConsultation.status)}
                        </>
                      )}
                    </button>
                    
                    {showDetailStatusDropdown && (
                      <div className={styles.statusDropdown} onClick={(e) => e.stopPropagation()}>
                        <div className={styles.statusDropdownHeader}>
                          <span>진행 상태 변경</span>
                          <button
                            className={styles.closeBtn}
                            onClick={() => setShowDetailStatusDropdown(false)}
                          >
                            ×
                          </button>
                        </div>
                        <div className={styles.statusOptions}>
                          <button
                            className={`${styles.statusOption} ${selectedConsultation.status === 'pending' ? styles.active : ''}`}
                            onClick={() => handleStatusChange('pending')}
                          >
                            <Clock size={16} />
                            대기중
                          </button>
                          <button
                            className={`${styles.statusOption} ${selectedConsultation.status === 'in_progress' ? styles.active : ''}`}
                            onClick={() => handleStatusChange('in_progress')}
                          >
                            <AlertCircle size={16} />
                            진행중
                          </button>
                          <button
                            className={`${styles.statusOption} ${selectedConsultation.status === 'completed' ? styles.active : ''}`}
                            onClick={() => handleStatusChange('completed')}
                          >
                            <CheckCircle size={16} />
                            해결됨
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 수정 팝업 */}
      {isEditModalOpen && (
        <div className={styles.modalOverlay} onClick={(e) => {
          if (e.target === e.currentTarget) {
            closeEditModal();
          }
        }}>
          <div className={styles.editModal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>상담 수정</h2>
              <p className={styles.modalSubtitle}>상담 내용을 수정하세요.</p>
              <button
                className={styles.modalClose}
                onClick={closeEditModal}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className={styles.modalForm}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>제목</label>
                <input
                  type="text"
                  value={editFormData.title}
                  onChange={(e) => setEditFormData({...editFormData, title: e.target.value})}
                  className={styles.formInput}
                  required
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>내용</label>
                <textarea
                  value={editFormData.content}
                  onChange={(e) => setEditFormData({...editFormData, content: e.target.value})}
                  className={styles.formTextarea}
                  rows={6}
                  required
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>담당자</label>
                <select
                  value={editFormData.assigned_to}
                  onChange={(e) => setEditFormData({...editFormData, assigned_to: e.target.value})}
                  className={styles.formSelect}
                >
                  <option value="">담당자 선택</option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name} ({user.branch} - {user.team})
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>카테고리</label>
                <input
                  type="text"
                  value={editFormData.category}
                  onChange={(e) => setEditFormData({...editFormData, category: e.target.value})}
                  className={styles.formInput}
                  placeholder="카테고리를 입력하세요"
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>태그</label>
                <input
                  type="text"
                  value={editFormData.tags}
                  onChange={(e) => setEditFormData({...editFormData, tags: e.target.value})}
                  className={styles.formInput}
                  placeholder="태그를 쉼표로 구분하여 입력하세요"
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={editFormData.is_public}
                    onChange={(e) => setEditFormData({ ...editFormData, is_public: e.target.checked })}
                    className={styles.checkbox}
                  />
                  공개 게시물 (다른 사용자들이 볼 수 있음)
                </label>
              </div>

              {/* 기존 파일 목록 */}
              {editExistingFiles.length > 0 && (
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>기존 파일</label>
                  <div className={styles.existingFilesList}>
                    {editExistingFiles.map((file) => (
                      <div key={file.id} className={styles.existingFileItem}>
                        <div className={styles.fileInfo}>
                          <FileText size={16} />
                          <span className={styles.fileName}>{file.file_name}</span>
                        </div>
                        <button
                          type="button"
                          className={styles.removeFileBtn}
                          onClick={() => removeExistingFile(file.id)}
                        >
                          <X size={16} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 새 파일 추가 */}
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>새 파일 추가</label>
                <div className={styles.fileUploadArea}>
                  <input
                    type="file"
                    id="edit-file-upload"
                    multiple
                    onChange={handleEditFileSelect}
                    className={styles.fileInput}
                  />
                  <label htmlFor="edit-file-upload" className={styles.fileUploadLabel}>
                    <Upload size={20} />
                    파일 선택
                  </label>
                </div>
                
                {editSelectedFiles.length > 0 && (
                  <div className={styles.selectedFilesList}>
                    {editSelectedFiles.map((file, index) => (
                      <div key={index} className={styles.selectedFileItem}>
                        <div className={styles.fileInfo}>
                          <FileText size={16} />
                          <span className={styles.fileName}>{file.name}</span>
                        </div>
                        <button
                          type="button"
                          className={styles.removeFileBtn}
                          onClick={() => removeNewFile(index)}
                        >
                          <X size={16} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className={styles.modalFooter}>
                <button
                  type="button"
                  className={styles.cancelBtn}
                  onClick={closeEditModal}
                >
                  취소
                </button>
                <button
                  type="submit"
                  className={styles.submitBtn}
                  disabled={editSubmitting}
                >
                  {editSubmitting ? (
                    <>
                      <div className={styles.loadingSpinner}></div>
                      수정 중...
                    </>
                  ) : (
                    '수정하기'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </div>
    </ThemeWrapper>
    </MaintenanceGuard>
  );
}
