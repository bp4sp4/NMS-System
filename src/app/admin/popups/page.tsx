"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { Plus, Save, Eye, Trash2, Edit, MessageSquare, Settings, Upload } from "lucide-react";
import styles from "./page.module.css";

interface Popup {
  id: string;
  name: string;
  description: string;
  template_type: string;
  template_image?: string;
  center_image?: string;
  bottom_title?: string;
  bottom_subtitle?: string;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export default function AdminPopupsPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  // 상태 관리
  const [popups, setPopups] = useState<Popup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // 팝업 생성/편집 상태
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingPopup, setEditingPopup] = useState<Popup | null>(null);
  const [popupName, setPopupName] = useState("");
  const [popupDescription, setPopupDescription] = useState("");
  const [templateType, setTemplateType] = useState("gradient");
  const [templateImage, setTemplateImage] = useState("");
  const [templateImageFile, setTemplateImageFile] = useState<File | null>(null);
  const [centerImage, setCenterImage] = useState("");
  const [centerImageFile, setCenterImageFile] = useState<File | null>(null);
  const [bottomTitle, setBottomTitle] = useState("");
  const [bottomSubtitle, setBottomSubtitle] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [displayOrder, setDisplayOrder] = useState(0);
  const [uploadingImage, setUploadingImage] = useState(false);
  
  // 미리보기 상태
  const [showPreview, setShowPreview] = useState(false);

  // 템플릿 옵션
  const templateOptions = [
    { value: "gradient", label: "그라데이션 템플릿", preview: "gradient" },
    { value: "dark", label: "다크 템플릿", preview: "dark" },
    { value: "custom", label: "커스텀 템플릿", preview: "custom" },
  ];

  useEffect(() => {
    if (!isLoading && (!user || (!user.is_admin && !user.is_super_admin))) {
      router.push("/");
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    loadPopups();
  }, []);

  // 팝업 목록 로드
  const loadPopups = async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/popups');
      if (response.ok) {
        const data = await response.json();
        setPopups(data.popups || []);
      }
    } catch (error) {
      logger.error('팝업 로드 오류:', error);
      setError('팝업을 불러오는 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  // 템플릿 이미지 업로드
  const handleTemplateImageUpload = async (file: File) => {
    try {
      setUploadingImage(true);
      const formData = new FormData();
      formData.append('file', file);
      
      const response = await fetch('/api/popups/upload', {
        method: 'POST',
        body: formData,
      });

      const result = await response.json();
      logger.log('템플릿 이미지 업로드 응답:', result);

      if (response.ok) {
        if (result.success) {
          setTemplateImage(result.data.url);
          setTemplateImageFile(null);
          alert('템플릿 이미지가 성공적으로 업로드되었습니다!');
          return result.data.url;
        } else {
          throw new Error(result.error || '템플릿 이미지 업로드 실패');
        }
      } else {
        throw new Error(result.error || `서버 오류: ${response.status}`);
      }
    } catch (error) {
      logger.error('템플릿 이미지 업로드 오류:', error);
      setError('템플릿 이미지 업로드에 실패했습니다.');
      return null;
    } finally {
      setUploadingImage(false);
    }
  };

  // 중앙 이미지 업로드
  const handleImageUpload = async (file: File) => {
    try {
      setUploadingImage(true);
      const formData = new FormData();
      formData.append('file', file);
      
      const response = await fetch('/api/popups/upload', {
        method: 'POST',
        body: formData,
      });

      const result = await response.json();
      logger.log('이미지 업로드 응답:', result);

      if (response.ok) {
        if (result.success) {
          setCenterImage(result.data.url);
          setCenterImageFile(null);
          alert('이미지가 성공적으로 업로드되었습니다!');
          return result.data.url;
        } else {
          throw new Error(result.error || '이미지 업로드 실패');
        }
      } else {
        throw new Error(result.error || `서버 오류: ${response.status}`);
      }
    } catch (error) {
      logger.error('이미지 업로드 오류:', error);
      setError('이미지 업로드에 실패했습니다.');
      return null;
    } finally {
      setUploadingImage(false);
    }
  };

  // 템플릿 파일 선택 처리
  const handleTemplateFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // 파일 크기 체크 (5MB 제한)
      if (file.size > 5 * 1024 * 1024) {
        setError('파일 크기는 5MB 이하여야 합니다.');
        return;
      }
      
      // 이미지 파일 타입 체크
      if (!file.type.startsWith('image/')) {
        setError('이미지 파일만 업로드 가능합니다.');
        return;
      }
      
      setTemplateImageFile(file);
      // 파일 선택 시에는 templateImage를 초기화 (업로드 후에만 URL 설정)
      setTemplateImage('');
    }
  };

  // 중앙 이미지 파일 선택 처리
  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // 파일 크기 체크 (5MB 제한)
      if (file.size > 5 * 1024 * 1024) {
        setError('파일 크기는 5MB 이하여야 합니다.');
        return;
      }
      
      // 이미지 파일 타입 체크
      if (!file.type.startsWith('image/')) {
        setError('이미지 파일만 업로드 가능합니다.');
        return;
      }
      
      setCenterImageFile(file);
      // 파일 선택 시에는 centerImage를 초기화 (업로드 후에만 URL 설정)
      setCenterImage('');
    }
  };

  // 팝업 저장
  const handleSavePopup = async () => {
    try {
      let finalTemplateImage = templateImage;
      let finalCenterImage = centerImage;
      
      // 템플릿 이미지 업로드
      if (templateImageFile) {
        const uploadedTemplateUrl = await handleTemplateImageUpload(templateImageFile);
        if (uploadedTemplateUrl) {
          finalTemplateImage = uploadedTemplateUrl;
        } else {
          return; // 업로드 실패시 중단
        }
      }
      
      // 중앙 이미지 업로드
      if (centerImageFile) {
        const uploadedUrl = await handleImageUpload(centerImageFile);
        if (uploadedUrl) {
          finalCenterImage = uploadedUrl;
        } else {
          return; // 업로드 실패시 중단
        }
      }

      const popupData = {
        name: popupName,
        description: popupDescription,
        template_type: templateType,
        template_image: finalTemplateImage,
        center_image: finalCenterImage,
        bottom_title: bottomTitle,
        bottom_subtitle: bottomSubtitle,
        is_active: isActive,
        display_order: displayOrder
      };

      const url = editingPopup ? `/api/popups/${editingPopup.id}` : '/api/popups';
      const method = editingPopup ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(popupData),
      });

      if (response.ok) {
        setShowCreateModal(false);
        setEditingPopup(null);
        resetForm();
        loadPopups();
        setError(null);
        alert(editingPopup ? '팝업이 성공적으로 수정되었습니다!' : '팝업이 성공적으로 생성되었습니다!');
      } else {
        const errorData = await response.json();
        setError(errorData.error || '팝업 저장에 실패했습니다.');
      }
    } catch (error) {
      logger.error('팝업 저장 오류:', error);
      setError('팝업 저장 중 오류가 발생했습니다.');
    }
  };

  // 폼 리셋
  const resetForm = () => {
    setPopupName("");
    setPopupDescription("");
    setTemplateType("gradient");
    setTemplateImage("");
    setTemplateImageFile(null);
    setCenterImage("");
    setCenterImageFile(null);
    setBottomTitle("");
    setBottomSubtitle("");
    setIsActive(true);
    setDisplayOrder(0);
    setShowPreview(false);
  };

  // 미리보기 팝업 데이터 생성
  const getPreviewPopup = (): Popup => {
    // 템플릿 이미지 처리: URL이 있으면 사용, 없으면 선택된 파일이 있으면 임시 URL 생성
    let templateImageUrl = templateImage && templateImage.startsWith('http') ? templateImage : undefined;
    if (!templateImageUrl && templateImageFile) {
      templateImageUrl = URL.createObjectURL(templateImageFile);
    }
    
    // 중앙 이미지 처리: URL이 있으면 사용, 없으면 선택된 파일이 있으면 임시 URL 생성
    let centerImageUrl = centerImage && centerImage.startsWith('http') ? centerImage : undefined;
    if (!centerImageUrl && centerImageFile) {
      centerImageUrl = URL.createObjectURL(centerImageFile);
    }
    
    return {
      id: "preview",
      name: popupName || "미리보기",
      description: popupDescription || "",
      template_type: templateType,
      template_image: templateImageUrl,
      center_image: centerImageUrl,
      bottom_title: bottomTitle,
      bottom_subtitle: bottomSubtitle,
      is_active: true,
      display_order: displayOrder,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
  };

  // 팝업 편집 시작
  const handleEditPopup = (popup: Popup) => {
    setEditingPopup(popup);
    setPopupName(popup.name);
    setPopupDescription(popup.description);
    setTemplateType(popup.template_type || "default");
    setTemplateImage(popup.template_image || "");
    setCenterImage(popup.center_image || "");
    setBottomTitle(popup.bottom_title || "");
    setBottomSubtitle(popup.bottom_subtitle || "");
    setIsActive(popup.is_active);
    setDisplayOrder(popup.display_order || 0);
    setShowCreateModal(true);
  };

  // 팝업 삭제
  const handleDeletePopup = async (popupId: string) => {
    if (!confirm('정말로 이 팝업을 삭제하시겠습니까?')) return;

    try {
      const response = await fetch(`/api/popups/${popupId}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        loadPopups();
        setError(null);
        alert('팝업이 성공적으로 삭제되었습니다!');
      } else {
        const errorData = await response.json();
        setError(errorData.error || '팝업 삭제에 실패했습니다.');
      }
    } catch (error) {
      logger.error('팝업 삭제 오류:', error);
      setError('팝업 삭제 중 오류가 발생했습니다.');
    }
  };

  // 팝업 활성화/비활성화
  const handleToggleActive = async (popupId: string, currentStatus: boolean) => {
    try {
      const response = await fetch(`/api/popups/${popupId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ is_active: !currentStatus }),
      });

      if (response.ok) {
        loadPopups();
        setError(null);
        alert(`팝업이 ${!currentStatus ? '활성화' : '비활성화'}되었습니다!`);
      } else {
        const errorData = await response.json();
        setError(errorData.error || '팝업 상태 변경에 실패했습니다.');
      }
    } catch (error) {
      logger.error('팝업 상태 변경 오류:', error);
      setError('팝업 상태 변경 중 오류가 발생했습니다.');
    }
  };


  if (isLoading) {
    return (
      <div className={styles.loading}>
        <div className={styles.loadingSpinner}></div>
        <p>로딩 중...</p>
      </div>
    );
  }

  if (!user || (!user.is_admin && !user.is_super_admin)) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-500 text-6xl mb-4">🚫</div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">
            접근 권한이 없습니다
          </h1>
          <p className="text-gray-600">
            관리자만 접근할 수 있는 페이지입니다.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      
      
      <div className={styles.content}>
        <div className={styles.header}>
          <h1 className={styles.title}>🎯 팝업 관리</h1>
          <p className={styles.subtitle}>
            홈페이지 팝업을 생성하고 관리하세요
          </p>
        </div>

        {error && (
          <div className={styles.errorAlert}>
            <p>{error}</p>
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        {/* 팝업 목록 */}
        <div className={styles.popupsSection}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>팝업 목록</h2>
            <button
              className={styles.createBtn}
              onClick={() => {
                resetForm();
                setEditingPopup(null);
                setShowCreateModal(true);
              }}
            >
              <Plus size={16} />
              새 팝업 생성
            </button>
          </div>

          {(!popups || popups.length === 0) ? (
            <div className={styles.emptyState}>
              <MessageSquare size={48} className={styles.emptyIcon} />
              <h3>생성된 팝업이 없습니다</h3>
              <p>새 팝업을 생성하여 시작하세요.</p>
            </div>
          ) : (
            <div className={styles.popupsGrid}>
              {popups.map((popup) => (
                <div key={popup.id} className={styles.popupCard}>
                  <div className={styles.popupHeader}>
                    <div className={styles.popupInfo}>
                      <h3 className={styles.popupName}>{popup.name}</h3>
                      <p className={styles.popupDescription}>{popup.description}</p>
                      <div className={styles.popupStatus}>
                        <span className={`${styles.statusBadge} ${popup.is_active ? styles.active : styles.inactive}`}>
                          {popup.is_active ? '활성' : '비활성'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className={styles.popupPreview}>
                    {popup.center_image && (
                      <div className={styles.previewImage}>
                        <img 
                          src={popup.center_image} 
                          alt="중앙 이미지" 
                          className={styles.imagePreview}
                        />
                      </div>
                    )}
                    {(popup.bottom_title || popup.bottom_subtitle) && (
                      <div className={styles.previewText}>
                        {popup.bottom_title && (
                          <h4 className={styles.previewTitle}>{popup.bottom_title}</h4>
                        )}
                        {popup.bottom_subtitle && (
                          <p className={styles.previewSubtitle}>{popup.bottom_subtitle}</p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className={styles.popupActions}>
                    <button
                      className={styles.actionBtn}
                      onClick={() => handleEditPopup(popup)}
                      title="편집"
                    >
                      <Edit size={16} />
                    </button>
                    <button
                      className={styles.actionBtn}
                      onClick={() => handleToggleActive(popup.id, popup.is_active)}
                      title={popup.is_active ? "비활성화" : "활성화"}
                    >
                      <Settings size={16} />
                    </button>
                    <button
                      className={styles.actionBtn}
                      onClick={() => handleDeletePopup(popup.id)}
                      title="삭제"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 팝업 생성/편집 모달 */}
        {showCreateModal && (
          <div className={styles.modalOverlay}>
            <div className={styles.modalWithPreview}>
              <div className={styles.modalLeft}>
                <div className={styles.modalHeader}>
                  <h2>{editingPopup ? '팝업 편집' : '새 팝업 생성'}</h2>
                  <button
                    className={styles.closeBtn}
                    onClick={() => {
                      setShowCreateModal(false);
                      setEditingPopup(null);
                      resetForm();
                    }}
                  >
                    ×
                  </button>
                </div>

                <div className={styles.modalContent}>
                <div className={styles.formGroup}>
                  <label className={styles.label}>팝업 이름</label>
                  <input
                    type="text"
                    value={popupName}
                    onChange={(e) => setPopupName(e.target.value)}
                    placeholder="팝업 이름을 입력하세요"
                    className={styles.input}
                  />
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.label}>설명</label>
                  <textarea
                    value={popupDescription}
                    onChange={(e) => setPopupDescription(e.target.value)}
                    placeholder="팝업 설명을 입력하세요"
                    className={styles.textarea}
                    rows={3}
                  />
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.label}>템플릿 선택</label>
                  <div className={styles.templateGrid}>
                    {templateOptions.map((template) => (
                      <div
                        key={template.value}
                        className={`${styles.templateOption} ${templateType === template.value ? styles.selected : ''}`}
                        onClick={() => setTemplateType(template.value)}
                      >
                        <div className={styles.templatePreview}>
                          {template.preview === "custom" ? (
                            templateImage && templateImage.startsWith('http') ? (
                              <img src={templateImage} alt={template.label} className={styles.templateImage} />
                            ) : (
                              <div className={styles.customTemplatePlaceholder}>
                                {templateImageFile ? templateImageFile.name : "템플릿 이미지"}
                              </div>
                            )
                          ) : template.preview === "gradient" ? (
                            <div className={styles.gradientPreview}></div>
                          ) : template.preview === "dark" ? (
                            <div className={styles.darkPreview}></div>
                          ) : (
                            <img src={template.preview} alt={template.label} className={styles.templateImage} />
                          )}
                        </div>
                        <span className={styles.templateLabel}>{template.label}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {templateType === "custom" && (
                  <div className={styles.formGroup}>
                    <label className={styles.label}>템플릿 이미지</label>
                    <div className={styles.imageUploadContainer}>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleTemplateFileSelect}
                        className={styles.fileInput}
                        id="template-image-upload"
                      />
                      <label htmlFor="template-image-upload" className={styles.uploadButton}>
                        <Upload size={16} />
                        {uploadingImage ? "업로드 중..." : templateImageFile ? templateImageFile.name : "템플릿 이미지 선택"}
                      </label>
                      {templateImage && templateImage.startsWith('http') && (
                        <div className={styles.imagePreviewContainer}>
                          <img 
                            src={templateImage} 
                            alt="템플릿 이미지" 
                            className={styles.imagePreview}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setTemplateImage("");
                              setTemplateImageFile(null);
                            }}
                            className={styles.removeImageBtn}
                          >
                            ×
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className={styles.formGroup}>
                  <label className={styles.label}>중앙 이미지</label>
                  <div className={styles.imageUploadContainer}>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileSelect}
                      className={styles.fileInput}
                      id="center-image-upload"
                    />
                    <label htmlFor="center-image-upload" className={styles.uploadButton}>
                      <Upload size={20} />
                      {centerImageFile ? centerImageFile.name : '이미지 파일 선택'}
                    </label>
                    {centerImage && (
                      <div className={styles.imagePreview}>
                        <img src={centerImage} alt="미리보기" className={styles.previewImg} />
                        <button
                          type="button"
                          onClick={() => setCenterImage("")}
                          className={styles.removeImageBtn}
                        >
                          ×
                        </button>
                      </div>
                    )}
                    {uploadingImage && (
                      <div className={styles.uploadingIndicator}>
                        업로드 중...
                      </div>
                    )}
                  </div>
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.label}>하단 제목</label>
                  <textarea
                    value={bottomTitle}
                    onChange={(e) => setBottomTitle(e.target.value)}
                    placeholder="하단에 표시할 제목을 입력하세요 (두 줄 가능)"
                    className={styles.textarea}
                    rows={2}
                  />
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.label}>하단 부제목</label>
                  <textarea
                    value={bottomSubtitle}
                    onChange={(e) => setBottomSubtitle(e.target.value)}
                    placeholder="하단에 표시할 부제목을 입력하세요 (두 줄 가능)"
                    className={styles.textarea}
                    rows={2}
                  />
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.label}>표시 순서</label>
                  <input
                    type="number"
                    value={displayOrder}
                    onChange={(e) => setDisplayOrder(parseInt(e.target.value) || 0)}
                    placeholder="팝업 표시 순서 (숫자가 작을수록 먼저 표시)"
                    className={styles.input}
                    min="0"
                  />
                  <small className={styles.helpText}>
                    숫자가 작을수록 먼저 표시됩니다. (0이 가장 먼저)
                  </small>
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.checkboxLabel}>
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className={styles.checkbox}
                    />
                    활성 상태
                  </label>
                </div>
              </div>

                <div className={styles.modalActions}>
                  <button
                    className={styles.cancelBtn}
                    onClick={() => {
                      setShowCreateModal(false);
                      setEditingPopup(null);
                      resetForm();
                    }}
                  >
                    취소
                  </button>
                  <button
                    className={styles.saveBtn}
                    onClick={handleSavePopup}
                    disabled={!popupName.trim()}
                  >
                    <Save size={16} />
                    {editingPopup ? '수정' : '생성'}
                  </button>
                </div>
              </div>
            </div>

            {/* 실시간 미리보기 */}
            <div className={styles.modalRight}>
              <div className={styles.livePreviewHeader}>
                <h3>실시간 미리보기</h3>
              </div>
              <div className={styles.livePreviewContent}>
                <PopupPreview popup={getPreviewPopup()} />
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

// 미리보기 컴포넌트
function PopupPreview({ popup }: { popup: Popup }) {
  
  const getBackgroundStyle = () => {
    // 커스텀 템플릿이고 이미지가 있는 경우 (URL 또는 임시 URL)
    if (popup.template_type === "custom" && popup.template_image) {
      return {
        backgroundImage: `url(${popup.template_image})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat'
      };
    }
    
    // 기본 템플릿들
    switch (popup.template_type) {
      case "gradient":
        return {
          backgroundImage: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat'
        };
      case "dark":
        return {
          backgroundImage: 'linear-gradient(135deg, #2c3e50 0%, #34495e 100%)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat'
        };
      case "custom":
        // 커스텀 템플릿이지만 이미지가 없는 경우 기본 배경
        return {
          backgroundImage: 'linear-gradient(135deg, #1e3a8a 0%, #1e40af 100%)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat'
        };
      default:
        return {
          backgroundImage: 'linear-gradient(135deg, #1e3a8a 0%, #1e40af 100%)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat'
        };
    }
  };

  return (
    <div className={styles.previewPopup} style={getBackgroundStyle()}>
      <div className={styles.previewPopupContent}>
        {popup.center_image && (
          <div className={styles.previewCenterImage}>
            <img src={popup.center_image} alt="중앙 이미지" />
          </div>
        )}
        
        {(popup.bottom_title || popup.bottom_subtitle) && (
          <div className={styles.previewBottomText}>
            <div className={styles.previewTextHeader}>
              {popup.bottom_title && (
                <h3 className={styles.previewBottomTitle}>{popup.bottom_title}</h3>
              )}
              {popup.bottom_subtitle && (
                <p className={styles.previewBottomSubtitle}>{popup.bottom_subtitle}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
