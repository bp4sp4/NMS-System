"use client";

import { useState, useEffect, useRef } from "react";
import { X, Trash2, Paperclip, MessageSquare, MoreVertical, Image as ImageIcon, File } from "lucide-react";
import styles from "./CardDetailModal.module.css";
import { logger } from "@/lib/logger";

interface Card {
  id: string;
  board_id: string;
  title: string;
  description: string | null;
  status: string;
  position: number;
  created_at: string;
  updated_at: string;
  cover_image?: string | null;
}

interface Board {
  id: string;
  name: string;
  custom_columns?: Array<{ id: string; label: string; position: number }>;
}

interface CardDetailModalProps {
  card: Card;
  board: Board;
  userId: string;
  onClose: () => void;
  onUpdate: (card: Card) => void;
  onDelete: (cardId: string) => void;
}


export default function CardDetailModal({ card, board, userId, onUpdate, onDelete, onClose }: CardDetailModalProps) {
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description || '');
  const [status, setStatus] = useState(card.status);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [showStatusDropdown, setShowStatusDropdown] = useState(false);
  const [coverImage, setCoverImage] = useState(card.cover_image);
  const [attachments, setAttachments] = useState<Array<{ id: string; file_name: string; file_url: string; file_size: number; mime_type: string }>>([]);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [showFileSizeError, setShowFileSizeError] = useState(false);
  const driverRef = useRef<any>(null);

  const getAllStatusOptions = () => {
    const defaultOptions = [
      { value: 'todo', label: 'To Do' },
      { value: 'doing', label: 'Doing' },
      { value: 'done', label: 'Done' },
    ];
    const customOptions = (board.custom_columns || []).map(col => ({
      value: col.id,
      label: col.label,
    }));
    return [...defaultOptions, ...customOptions];
  };

  useEffect(() => {
    setTitle(card.title);
    setDescription(card.description || '');
    setStatus(card.status);
    setCoverImage(card.cover_image);
    // 첨부파일 목록 로드 (카드에 attachments 필드가 있다면)
    let loadedAttachments: any[] = [];
    try {
      if ((card as any).attachments) {
        if (typeof (card as any).attachments === 'string') {
          loadedAttachments = JSON.parse((card as any).attachments);
        } else if (Array.isArray((card as any).attachments)) {
          loadedAttachments = (card as any).attachments;
        }
      }
    } catch (error) {
      logger.error('첨부파일 파싱 오류:', error);
      loadedAttachments = [];
    }
    setAttachments(loadedAttachments);
  }, [card]);

  // Driver.js 가이드 초기화
  useEffect(() => {
    // 로컬 스토리지에서 가이드 완료 여부 확인
    const hasSeenCardGuide = localStorage.getItem('todo-card-guide-seen');
    if (hasSeenCardGuide) return;

    // 약간의 지연 후 가이드 시작 (DOM 렌더링 완료 대기)
    const timer = setTimeout(async () => {
      try {
        // CSS 동적 로드
        const existingLink = document.querySelector('link[href*="driver.css"]');
        if (!existingLink) {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.type = 'text/css';
          link.href = 'https://cdn.jsdelivr.net/npm/driver.js@1.4.0/dist/driver.css';
          link.crossOrigin = 'anonymous';
          
          await new Promise<void>((resolve) => {
            let resolved = false;
            const resolveOnce = () => {
              if (!resolved) {
                resolved = true;
                resolve();
              }
            };
            
            link.onload = resolveOnce;
            link.onerror = resolveOnce;
            document.head.appendChild(link);
            setTimeout(resolveOnce, 2000);
          });
          
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        
        // 호버 효과를 위한 커스텀 스타일 추가
        const styleId = 'driver-hover-effect';
        if (!document.getElementById(styleId)) {
          const style = document.createElement('style');
          style.id = styleId;
          style.textContent = `
            /* Driver.js 호버 효과 스타일 */
            .driver-hover-highlight {
              transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1) !important;
              transform: scale(1.02) !important;
              box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.4), 0 8px 24px rgba(0, 0, 0, 0.4) !important;
              z-index: 1000 !important;
              position: relative !important;
              border-radius: 0.5rem !important;
            }
            
            .driver-hover-highlight:hover {
              transform: scale(1.05) !important;
              box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.6), 0 12px 32px rgba(0, 0, 0, 0.5) !important;
            }
            
            /* driver.js 기본 하이라이트 클래스도 스타일 적용 */
            .driver-highlighted-element {
              transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1) !important;
              transform: scale(1.02) !important;
              box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.4), 0 8px 24px rgba(0, 0, 0, 0.4) !important;
              z-index: 1000 !important;
              position: relative !important;
            }
            
            .driver-highlighted-element:hover {
              transform: scale(1.05) !important;
              box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.6), 0 12px 32px rgba(0, 0, 0, 0.5) !important;
            }
            
            .driver-overlay {
              background: rgba(0, 0, 0, 0.1) !important;
              backdrop-filter: none !important;
            }
            
            .driver-popover {
              border-radius: 0.75rem !important;
              box-shadow: 0 20px 40px rgba(0, 0, 0, 0.3) !important;
              animation: fadeInScale 0.3s ease !important;
            }
            
            @keyframes fadeInScale {
              from {
                opacity: 0;
                transform: scale(0.95);
              }
              to {
                opacity: 1;
                transform: scale(1);
              }
            }
          `;
          document.head.appendChild(style);
        }
        
        const { driver } = await import('driver.js');
        
        const driverObj: any = driver({
          showProgress: true,
          showButtons: ['next', 'previous', 'close'],
          allowClose: true,
          overlayOpacity: 0.1,
          highlightClass: 'driver-hover-highlight',
          popoverClass: 'driver-hover-popover',
          steps: [
            {
              element: `[data-driver="card-title"]`,
              popover: {
                title: '카드 제목',
                description: '제목을 클릭하면 수정할 수 있습니다.',
                side: 'bottom',
                align: 'start'
              }
            },
            {
              element: `[data-driver="card-status"]`,
              popover: {
                title: '상태 변경',
                description: '이 버튼을 클릭하여 카드의 상태(컬럼)를 변경할 수 있습니다.',
                side: 'left',
                align: 'start'
              }
            },
            {
              element: `[data-driver="card-description"]`,
              popover: {
                title: '설명',
                description: '설명을 클릭하면 상세 내용을 추가하거나 수정할 수 있습니다.',
                side: 'top',
                align: 'start'
              }
            },
            {
              element: `[data-driver="cover-image-btn"]`,
              popover: {
                title: '커버 이미지',
                description: '이 버튼을 클릭하면 카드의 배경 이미지(커버 이미지)를 업로드할 수 있습니다. 카드 목록에서도 표시됩니다.',
                side: 'left',
                align: 'start'
              }
            },
            {
              element: `[data-driver="card-attachment"]`,
              popover: {
                title: '첨부파일',
                description: '여기서 PDF나 문서 등 실제 파일을 첨부할 수 있습니다. 커버 이미지와는 별도로 관리됩니다.',
                side: 'top',
                align: 'start'
              }
            },
            {
              element: `[data-driver="card-delete"]`,
              popover: {
                title: '카드 삭제',
                description: '이 버튼을 클릭하면 카드를 삭제할 수 있습니다.',
                side: 'top',
                align: 'start'
              }
            }
          ],
          onDestroyStarted: () => {
            localStorage.setItem('todo-card-guide-seen', 'true');
          },
          onDestroyed: () => {
            localStorage.setItem('todo-card-guide-seen', 'true');
            driverRef.current = null;
          },
          onNextClick: (element: any, step: any, context: any) => {
            if (context.driver.isLastStep()) {
              localStorage.setItem('todo-card-guide-seen', 'true');
              context.driver.destroy();
              driverRef.current = null;
            } else {
              context.driver.moveNext();
            }
          }
        });

        driverRef.current = driverObj;
        driverObj.drive();
      } catch (error) {
        logger.error('Driver.js 로드 실패:', error);
      }
    }, 500);

    return () => {
      clearTimeout(timer);
      if (driverRef.current) {
        driverRef.current.destroy();
      }
    };
  }, []);

  const handleSave = async () => {
    try {
      const response = await fetch('/api/todo/cards', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: card.id,
          title: title.trim(),
          description: description.trim() || null,
          status,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '카드 업데이트 실패');
      }

      const { card: updatedCard } = await response.json();
      onUpdate(updatedCard);
      setIsEditingTitle(false);
      setIsEditingDescription(false);
    } catch (error) {
      logger.error('카드 업데이트 오류:', error);
      alert('카드 업데이트에 실패했습니다.');
    }
  };

  const handleDelete = async () => {
    if (!confirm('정말로 이 카드를 삭제하시겠습니까?')) return;

    try {
      const response = await fetch(`/api/todo/cards?id=${card.id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '카드 삭제 실패');
      }

      onDelete(card.id);
      onClose();
    } catch (error) {
      logger.error('카드 삭제 오류:', error);
      alert('카드 삭제에 실패했습니다.');
    }
  };

  const handleStatusChange = async (newStatus: string) => {
    if (status === newStatus) {
      setShowStatusDropdown(false);
      return;
    }

    try {
      const response = await fetch('/api/todo/cards', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: card.id,
          status: newStatus,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '상태 변경 실패');
      }

      const { card: updatedCard } = await response.json();
      setStatus(newStatus);
      onUpdate(updatedCard);
      setShowStatusDropdown(false);
    } catch (error) {
      logger.error('상태 변경 오류:', error);
      alert('상태 변경에 실패했습니다.');
    }
  };

  const handleCoverImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // 파일 크기 체크 (10MB)
    const maxSize = 10 * 1024 * 1024;
    if (file.size > maxSize) {
      setShowFileSizeError(true);
      e.target.value = '';
      return;
    }

    try {
      // FormData 생성
      const formData = new FormData();
      formData.append('file', file);
      formData.append('userId', userId);
      formData.append('cardId', card.id);

      // API 라우트를 통해 업로드
      const uploadResponse = await fetch('/api/todo/upload-cover', {
        method: 'POST',
        body: formData,
      });

      if (!uploadResponse.ok) {
        const errorData = await uploadResponse.json();
        throw new Error(errorData.error || '커버 이미지 업로드 실패');
      }

      const { url } = await uploadResponse.json();

      // 카드 업데이트
      const response = await fetch('/api/todo/cards', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: card.id,
          cover_image: url,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '카드 업데이트 실패');
      }

      const { card: updatedCard } = await response.json();
      setCoverImage(url);
      onUpdate(updatedCard);
    } catch (error) {
      logger.error('커버 이미지 업로드 오류:', error);
      alert('커버 이미지 업로드에 실패했습니다.');
    }
  };

  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // 파일 크기 체크 (10MB)
    const maxSize = 10 * 1024 * 1024;
    if (file.size > maxSize) {
      setShowFileSizeError(true);
      e.target.value = '';
      return;
    }

    try {
      setIsUploadingAttachment(true);
      const formData = new FormData();
      formData.append('file', file);
      formData.append('userId', userId);
      formData.append('cardId', card.id);

      const uploadResponse = await fetch('/api/todo/upload-attachment', {
        method: 'POST',
        body: formData,
      });

      if (!uploadResponse.ok) {
        const errorData = await uploadResponse.json();
        throw new Error(errorData.error || '첨부파일 업로드 실패');
      }

      const { attachment } = await uploadResponse.json();
      setAttachments(prev => [...prev, attachment]);
      
      // 카드 정보도 업데이트하여 새로고침 시에도 유지되도록
      const updatedCard = { ...card, attachments: [...attachments, attachment] };
      onUpdate(updatedCard as Card);
      
      // 파일 입력 초기화
      e.target.value = '';
    } catch (error) {
      logger.error('첨부파일 업로드 오류:', error);
      alert('첨부파일 업로드에 실패했습니다.');
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const handleAttachmentDelete = async (attachmentId: string) => {
    if (!confirm('첨부파일을 삭제하시겠습니까?')) return;

    try {
      const response = await fetch(`/api/todo/attachments?id=${attachmentId}&cardId=${card.id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '첨부파일 삭제 실패');
      }

      const updatedAttachments = attachments.filter(a => a.id !== attachmentId);
      setAttachments(updatedAttachments);
      
      // 카드 정보도 업데이트하여 새로고침 시에도 유지되도록
      const updatedCard = { ...card, attachments: updatedAttachments };
      onUpdate(updatedCard as Card);
    } catch (error) {
      logger.error('첨부파일 삭제 오류:', error);
      alert('첨부파일 삭제에 실패했습니다.');
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  return (
    <>
      {/* 파일 크기 오류 팝업 */}
      {showFileSizeError && (
        <div className={styles.errorPopupOverlay} onClick={() => setShowFileSizeError(false)}>
          <div className={styles.errorPopup} onClick={(e) => e.stopPropagation()}>
            <h3 className={styles.errorPopupTitle}>파일 크기 제한</h3>
            <p className={styles.errorPopupMessage}>
              파일 크기는 10MB를 초과할 수 없습니다.
            </p>
            <button 
              className={styles.errorPopupButton}
              onClick={() => setShowFileSizeError(false)}
            >
              확인
            </button>
          </div>
        </div>
      )}
      
      <div className={styles.overlay} onClick={onClose}>
        <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        {/* Status Dropdown */}
        <div className={styles.statusBar}>
          <div className={styles.statusDropdown}>
            <button
              className={styles.statusButton}
              data-driver="card-status"
              onClick={() => setShowStatusDropdown(!showStatusDropdown)}
            >
              {getAllStatusOptions().find(s => s.value === status)?.label || status}
              <span className={styles.chevron}>⌄</span>
            </button>
            {showStatusDropdown && (
              <div className={styles.statusMenu}>
                {getAllStatusOptions().map((option) => (
                  <button
                    key={option.value}
                    className={`${styles.statusOption} ${status === option.value ? styles.active : ''}`}
                    onClick={() => handleStatusChange(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className={styles.headerActions}>
            <input
              type="file"
              id="cover-image-input"
              accept="image/*"
              onChange={handleCoverImageChange}
              className={styles.hiddenInput}
            />
            <label htmlFor="cover-image-input" className={styles.iconButton} data-driver="cover-image-btn">
              <ImageIcon size={18} />
            </label>
            <button className={styles.iconButton}>
              <MoreVertical size={18} />
            </button>
            <button className={styles.closeButton} onClick={onClose}>
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Cover Image */}
        {coverImage && (
          <div className={styles.coverImage} data-driver="cover-image">
            <img 
              src={coverImage} 
              alt="Cover" 
              onError={(e) => {
                logger.error('이미지 로드 실패:', coverImage);
                console.error('이미지 URL:', coverImage);
                // 이미지 로드 실패 시 숨김
                (e.target as HTMLImageElement).style.display = 'none';
              }}
              onLoad={() => {
                logger.log('이미지 로드 성공:', coverImage);
              }}
            />
          </div>
        )}

        <div className={styles.content}>
          {/* Title */}
          <div className={styles.titleSection}>
            {isEditingTitle ? (
              <div className={styles.titleEdit}>
                <input
                  type="text"
                  className={styles.titleInput}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onBlur={handleSave}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleSave();
                    } else if (e.key === 'Escape') {
                      setIsEditingTitle(false);
                      setTitle(card.title);
                    }
                  }}
                  autoFocus
                />
              </div>
            ) : (
              <h2 className={styles.title} data-driver="card-title" onClick={() => setIsEditingTitle(true)}>
                {title}
              </h2>
            )}
          </div>

          {/* Description */}
          <div className={styles.section}>
            <div className={styles.sectionHeader}>
            
              <h3 className={styles.sectionTitle}>상세 설명</h3>
              {!isEditingDescription && (
                <button
                  className={styles.editButton}
                  onClick={() => setIsEditingDescription(true)}
                >
                  Edit
                </button>
              )}
            </div>
            {isEditingDescription ? (
              <div className={styles.descriptionEdit}>
                <textarea
                  className={styles.descriptionInput}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  onBlur={handleSave}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setIsEditingDescription(false);
                      setDescription(card.description || '');
                    }
                  }}
                  rows={4}
                  autoFocus
                />
              </div>
            ) : (
              <div
                className={styles.description}
                data-driver="card-description"
                onClick={() => setIsEditingDescription(true)}
              >
                {description || '더 자세한 설명을 추가하세요...'}
              </div>
            )}
          </div>

          {/* Attachments */}
          <div className={styles.section} data-driver="card-attachment">
            <div className={styles.sectionHeader}>
              <Paperclip size={18} className={styles.sectionIcon} />
              <h3 className={styles.sectionTitle}>첨부파일</h3>
              <label htmlFor="attachment-file-input" className={styles.addButton}>
                {isUploadingAttachment ? '업로드 중...' : '추가'}
              </label>
              <input
                type="file"
                id="attachment-file-input"
                accept="*/*"
                onChange={handleAttachmentUpload}
                className={styles.hiddenInput}
                style={{ display: 'none' }}
                disabled={isUploadingAttachment}
              />
            </div>
            {attachments.length > 0 && (
              <div className={styles.attachmentsList}>
                {attachments.map((attachment) => (
                  <div key={attachment.id} className={styles.attachment}>
                    <div className={styles.attachmentInfo}>
                      <div className={styles.attachmentName}>{attachment.file_name}</div>
                      <div className={styles.attachmentMeta}>
                        {formatFileSize(attachment.file_size)} • {attachment.mime_type}
                      </div>
                    </div>
                    <div className={styles.attachmentActions}>
                      <a
                        href={attachment.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.attachmentButton}
                        title="다운로드"
                      >
                        →
                      </a>
                      <button
                        className={styles.attachmentButton}
                        onClick={() => handleAttachmentDelete(attachment.id)}
                        title="삭제"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {attachments.length === 0 && (
              <div className={styles.emptyAttachments}>
                <p>첨부된 파일이 없습니다</p>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className={styles.actions}>
            <button className={styles.deleteButton} data-driver="card-delete" onClick={handleDelete}>
              <Trash2 size={16} />
              카드 삭제
            </button>
          </div>
        </div>
      </div>
      </div>
    </>
  );
}

